// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title TronEscrowVault
/// @notice Non-custodial TRON (TVM) TRC-20 escrow & atomic split-payment contract.
/// @dev Optimized for TRON USDT (TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t, 6 decimals):
///      - SafeTRC20 low-level call wrapper handles missing bool returns on Tether transfer/transferFrom.
///      - Keep >= 1 sun (0.000001 USDT) in platformTreasury and merchant wallets to halve Energy usage.
contract TronEscrowVault {
    uint16 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant MAX_PLATFORM_FEE_BPS = 5_000;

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
        address token;
        uint128 amount;
        uint16 platformFeeBps;
        uint40 confirmDeadline;
        Status status;
    }

    address public immutable platformTreasury;
    address public arbiter; // 3-of-5 TRON Multi-Sig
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
    event OrderSettled(bytes32 indexed orderId, uint256 feeAmount, uint256 merchantAmount);
    event OrderRefunded(bytes32 indexed orderId, address indexed recipient, uint128 amount);
    event OrderDisputed(bytes32 indexed orderId, address indexed raisedBy);
    event OrderResolved(
        bytes32 indexed orderId,
        uint256 buyerAmount,
        uint256 merchantAmount,
        uint256 feeAmount
    );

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
    error Trc20CallFailed();

    modifier nonReentrant() {
        if (_reentrancyStatus == 2) revert ReentrancyBlocked();
        _reentrancyStatus = 2;
        _;
        _reentrancyStatus = 1;
    }

    constructor(address treasury_, address arbiter_) {
        if (treasury_ == address(0) || arbiter_ == address(0)) revert ZeroAddress();
        platformTreasury = treasury_;
        arbiter = arbiter_;
    }

    /// @notice Deposits TRC-20 tokens (e.g., USDT TRC20) into immutable escrow for orderId.
    function deposit(
        bytes32 orderId,
        address token,
        address buyerRefund,
        address merchantWallet,
        uint128 expectedAmount,
        uint16 platformFeeBps,
        uint40 confirmDeadline
    ) external nonReentrant {
        if (orders[orderId].status != Status.NONE) revert OrderAlreadyExists();
        if (token == address(0) || buyerRefund == address(0) || merchantWallet == address(0)) {
            revert ZeroAddress();
        }
        if (platformFeeBps > MAX_PLATFORM_FEE_BPS) revert InvalidFeeBps();
        if (confirmDeadline <= block.timestamp) revert InvalidDeadline();
        if (expectedAmount == 0) revert InvalidAmount();

        uint256 beforeBal = _trc20BalanceOf(token, address(this));
        _safeTrc20TransferFrom(token, msg.sender, address(this), expectedAmount);
        uint256 received = _trc20BalanceOf(token, address(this)) - beforeBal;
        if (received == 0 || received > type(uint128).max) revert InvalidAmount();

        uint128 lockedAmount = uint128(received);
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

    /// @notice Atomically settles TRC-20 funds between platformTreasury and merchantWallet.
    function confirmAndSettle(bytes32 orderId) external nonReentrant {
        OrderEscrow storage order = orders[orderId];
        if (order.status != Status.FUNDED) revert InvalidOrderState();
        if (msg.sender != order.buyerRefund && msg.sender != arbiter) revert Unauthorized();

        order.status = Status.SETTLED;

        uint256 total = order.amount;
        uint256 feeAmount = (total * order.platformFeeBps) / BPS_DENOMINATOR;
        uint256 merchantAmount = total - feeAmount;

        if (feeAmount > 0) _safeTrc20Transfer(order.token, platformTreasury, feeAmount);
        if (merchantAmount > 0) _safeTrc20Transfer(order.token, order.merchantWallet, merchantAmount);

        emit OrderSettled(orderId, feeAmount, merchantAmount);
    }

    /// @notice Refunds buyer either by merchant cancellation or permissionless post-deadline timeout.
    function refund(bytes32 orderId) external nonReentrant {
        OrderEscrow storage order = orders[orderId];
        if (order.status != Status.FUNDED) revert InvalidOrderState();

        bool isMerchant = msg.sender == order.merchantWallet;
        if (!isMerchant && block.timestamp <= order.confirmDeadline) revert DeadlineNotReached();

        order.status = Status.REFUNDED;
        _safeTrc20Transfer(order.token, order.buyerRefund, order.amount);

        emit OrderRefunded(orderId, order.buyerRefund, order.amount);
    }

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

    function resolveDispute(
        bytes32 orderId,
        uint16 buyerBps,
        uint16 merchantBps,
        uint16 feeBps
    ) external nonReentrant {
        if (msg.sender != arbiter) revert Unauthorized();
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

        if (buyerAmount > 0) _safeTrc20Transfer(order.token, order.buyerRefund, buyerAmount);
        if (feeAmount > 0) _safeTrc20Transfer(order.token, platformTreasury, feeAmount);
        if (merchantAmount > 0) _safeTrc20Transfer(order.token, order.merchantWallet, merchantAmount);

        emit OrderResolved(orderId, buyerAmount, merchantAmount, feeAmount);
    }

    function _trc20BalanceOf(address token, address account) private view returns (uint256) {
        (bool ok, bytes memory data) =
            token.staticcall(abi.encodeWithSelector(0x70a08231, account));
        if (!ok || data.length < 32) revert Trc20CallFailed();
        return abi.decode(data, (uint256));
    }

    function _safeTrc20Transfer(address token, address to, uint256 value) private {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(0xa9059cbb, to, value));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) {
            revert Trc20CallFailed();
        }
    }

    function _safeTrc20TransferFrom(address token, address from, address to, uint256 value) private {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(0x23b872dd, from, to, value));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) {
            revert Trc20CallFailed();
        }
    }
}
