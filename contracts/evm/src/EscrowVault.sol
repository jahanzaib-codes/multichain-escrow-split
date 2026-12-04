// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title EscrowVault
/// @notice Non-custodial multi-token EVM escrow with atomic basis-point split payouts,
///         permissionless timeout refunds, and multi-sig dispute arbitration.
/// @dev Uses low-level token calls to handle non-standard ERC-20s (e.g., Ethereum USDT)
///      that omit a boolean return value on transfer/transferFrom.
contract EscrowVault {
    uint16 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant MAX_PLATFORM_FEE_BPS = 5_000; // 50.00% safety cap

    enum Status {
        NONE,
        FUNDED,
        SETTLED,
        REFUNDED,
        DISPUTED,
        RESOLVED
    }

    struct OrderEscrow {
        address buyerRefund;
        address merchantWallet;
        address token; // address(0) denotes native gas asset (ETH / BNB / POL)
        uint128 amount;
        uint16 platformFeeBps;
        uint40 confirmDeadline;
        Status status;
    }

    address public immutable platformTreasury;
    address public arbiter;
    address public pendingArbiter;
    uint256 private _reentrancyStatus = 1;

    mapping(bytes32 => OrderEscrow) public orders;

    event OrderFunded(
        bytes32 indexed orderId,
        address indexed token,
        address indexed buyerRefund,
        address merchantWallet,
        uint128 amount,
        uint16 platformFeeBps,
        uint40 confirmDeadline
    );
    event OrderSettled(
        bytes32 indexed orderId,
        uint256 platformFeeAmount,
        uint256 merchantNetAmount
    );
    event OrderRefunded(bytes32 indexed orderId, address indexed recipient, uint128 amount);
    event OrderDisputed(bytes32 indexed orderId, address indexed raisedBy);
    event OrderResolved(
        bytes32 indexed orderId,
        uint256 buyerAmount,
        uint256 merchantAmount,
        uint256 platformFeeAmount
    );
    event ArbiterTransferProposed(address indexed currentArbiter, address indexed proposedArbiter);
    event ArbiterUpdated(address indexed previousArbiter, address indexed newArbiter);

    error ReentrancyBlocked();
    error ZeroAddress();
    error InvalidFeeBps();
    error InvalidAmount();
    error InvalidDeadline();
    error OrderAlreadyExists();
    error InvalidOrderState();
    error Unauthorized();
    error DeadlineNotReached();
    error InvalidDisputeSplit();
    error TokenTransferFailed();
    error NativeTransferFailed();

    modifier nonReentrant() {
        if (_reentrancyStatus == 2) revert ReentrancyBlocked();
        _reentrancyStatus = 2;
        _;
        _reentrancyStatus = 1;
    }

    modifier onlyArbiter() {
        if (msg.sender != arbiter) revert Unauthorized();
        _;
    }

    /// @param treasury_ Immutable multi-sig treasury receiving platform split fees.
    /// @param arbiter_ Multi-sig address (e.g., 3-of-5 Safe) authorized to resolve disputes.
    constructor(address treasury_, address arbiter_) {
        if (treasury_ == address(0) || arbiter_ == address(0)) revert ZeroAddress();
        platformTreasury = treasury_;
        arbiter = arbiter_;
    }

    /// @notice Proposes a new multi-sig arbiter (two-step rotation).
    function proposeArbiter(address newArbiter) external onlyArbiter {
        if (newArbiter == address(0)) revert ZeroAddress();
        pendingArbiter = newArbiter;
        emit ArbiterTransferProposed(arbiter, newArbiter);
    }

    /// @notice Accepts a pending arbiter role transfer.
    function acceptArbiter() external {
        if (msg.sender != pendingArbiter) revert Unauthorized();
        address previous = arbiter;
        arbiter = pendingArbiter;
        pendingArbiter = address(0);
        emit ArbiterUpdated(previous, arbiter);
    }

    /// @notice Locks ERC-20 or native funds into an immutable escrow order.
    function deposit(
        bytes32 orderId,
        address token,
        address buyerRefund,
        address merchantWallet,
        uint128 expectedAmount,
        uint16 platformFeeBps,
        uint40 confirmDeadline
    ) external payable nonReentrant {
        if (orders[orderId].status != Status.NONE) revert OrderAlreadyExists();
        if (buyerRefund == address(0) || merchantWallet == address(0)) revert ZeroAddress();
        if (platformFeeBps > MAX_PLATFORM_FEE_BPS) revert InvalidFeeBps();
        if (confirmDeadline <= block.timestamp) revert InvalidDeadline();
        if (expectedAmount == 0) revert InvalidAmount();

        uint128 lockedAmount;
        if (token == address(0)) {
            if (msg.value != expectedAmount) revert InvalidAmount();
            lockedAmount = expectedAmount;
        } else {
            if (msg.value != 0) revert InvalidAmount();
            uint256 balanceBefore = _balanceOf(token, address(this));
            _safeTransferFrom(token, msg.sender, address(this), expectedAmount);
            uint256 received = _balanceOf(token, address(this)) - balanceBefore;
            if (received == 0 || received > type(uint128).max) revert InvalidAmount();
            lockedAmount = uint128(received);
        }

        orders[orderId] = OrderEscrow({
            buyerRefund: buyerRefund,
            merchantWallet: merchantWallet,
            token: token,
            amount: lockedAmount,
            platformFeeBps: platformFeeBps,
            confirmDeadline: confirmDeadline,
            status: Status.FUNDED
        });

        emit OrderFunded(
            orderId,
            token,
            buyerRefund,
            merchantWallet,
            lockedAmount,
            platformFeeBps,
            confirmDeadline
        );
    }

    /// @notice Atomically splits locked funds between platformTreasury and merchantWallet.
    /// @dev Callable by the buyer (confirming delivery) or the multi-sig arbiter.
    function confirmAndSettle(bytes32 orderId) external nonReentrant {
        OrderEscrow storage order = orders[orderId];
        if (order.status != Status.FUNDED) revert InvalidOrderState();
        if (msg.sender != order.buyerRefund && msg.sender != arbiter) revert Unauthorized();

        order.status = Status.SETTLED;

        uint256 total = order.amount;
        uint256 feeAmount = (total * order.platformFeeBps) / BPS_DENOMINATOR;
        uint256 merchantAmount = total - feeAmount;

        _payout(order.token, platformTreasury, feeAmount);
        _payout(order.token, order.merchantWallet, merchantAmount);

        emit OrderSettled(orderId, feeAmount, merchantAmount);
    }

    /// @notice Allows the merchant to voluntarily cancel and refund the buyer in full.
    function refundByMerchant(bytes32 orderId) external nonReentrant {
        OrderEscrow storage order = orders[orderId];
        if (order.status != Status.FUNDED) revert InvalidOrderState();
        if (msg.sender != order.merchantWallet) revert Unauthorized();

        order.status = Status.REFUNDED;
        _payout(order.token, order.buyerRefund, order.amount);

        emit OrderRefunded(orderId, order.buyerRefund, order.amount);
    }

    /// @notice Permissionless timeout refund once confirmDeadline has elapsed.
    function claimTimeoutRefund(bytes32 orderId) external nonReentrant {
        OrderEscrow storage order = orders[orderId];
        if (order.status != Status.FUNDED) revert InvalidOrderState();
        if (block.timestamp <= order.confirmDeadline) revert DeadlineNotReached();

        order.status = Status.REFUNDED;
        _payout(order.token, order.buyerRefund, order.amount);

        emit OrderRefunded(orderId, order.buyerRefund, order.amount);
    }

    /// @notice Freezes a funded order into DISPUTED state for multi-sig arbitration.
    function raiseDispute(bytes32 orderId) external {
        OrderEscrow storage order = orders[orderId];
        if (order.status != Status.FUNDED) revert InvalidOrderState();
        if (
            msg.sender != order.buyerRefund &&
            msg.sender != order.merchantWallet &&
            msg.sender != arbiter
        ) {
            revert Unauthorized();
        }

        order.status = Status.DISPUTED;
        emit OrderDisputed(orderId, msg.sender);
    }

    /// @notice Resolves a disputed order with an explicit basis-point split summing to 10000 bps.
    function resolveDispute(
        bytes32 orderId,
        uint16 buyerBps,
        uint16 merchantBps,
        uint16 feeBps
    ) external onlyArbiter nonReentrant {
        OrderEscrow storage order = orders[orderId];
        if (order.status != Status.DISPUTED) revert InvalidOrderState();
        if (uint256(buyerBps) + uint256(merchantBps) + uint256(feeBps) != BPS_DENOMINATOR) {
            revert InvalidDisputeSplit();
        }

        order.status = Status.RESOLVED;

        uint256 total = order.amount;
        uint256 buyerAmount = (total * buyerBps) / BPS_DENOMINATOR;
        uint256 feeAmount = (total * feeBps) / BPS_DENOMINATOR;
        uint256 merchantAmount = total - buyerAmount - feeAmount;

        _payout(order.token, order.buyerRefund, buyerAmount);
        _payout(order.token, platformTreasury, feeAmount);
        _payout(order.token, order.merchantWallet, merchantAmount);

        emit OrderResolved(orderId, buyerAmount, merchantAmount, feeAmount);
    }

    function _payout(address token, address recipient, uint256 amount) private {
        if (amount == 0) return;
        if (token == address(0)) {
            (bool ok, ) = recipient.call{value: amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            _safeTransfer(token, recipient, amount);
        }
    }

    function _balanceOf(address token, address account) private view returns (uint256) {
        (bool ok, bytes memory data) =
            token.staticcall(abi.encodeWithSelector(0x70a08231, account)); // balanceOf(address)
        if (!ok || data.length < 32) revert TokenTransferFailed();
        return abi.decode(data, (uint256));
    }

    function _safeTransfer(address token, address to, uint256 value) private {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(0xa9059cbb, to, value)); // transfer(address,uint256)
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) {
            revert TokenTransferFailed();
        }
    }

    function _safeTransferFrom(address token, address from, address to, uint256 value) private {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(0x23b872dd, from, to, value)); // transferFrom(address,address,uint256)
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) {
            revert TokenTransferFailed();
        }
    }
}
