// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IEscrowVault {
    function deposit(
        bytes32 orderId,
        address token,
        address buyerRefund,
        address merchantWallet,
        uint128 expectedAmount,
        uint16 platformFeeBps,
        uint40 confirmDeadline
    ) external payable;
}

/// @title OrderDepositForwarder
/// @notice Keyless CREATE2 forwarder deployed per order to sweep CEX / QR withdrawals into EscrowVault.
contract OrderDepositForwarder {
    address public immutable factory;

    error OnlyFactory();
    error ApproveFailed();
    error BalanceQueryFailed();

    constructor() {
        factory = msg.sender;
    }

    receive() external payable {}

    /// @notice Sweeps either native ETH/BNB/POL or ERC-20 balance directly into EscrowVault.
    function sweepToVault(
        address vault,
        bytes32 orderId,
        address token,
        address buyerRefund,
        address merchantWallet,
        uint16 platformFeeBps,
        uint40 confirmDeadline
    ) external {
        if (msg.sender != factory) revert OnlyFactory();

        if (token == address(0)) {
            uint256 bal = address(this).balance;
            IEscrowVault(vault).deposit{value: bal}(
                orderId,
                address(0),
                buyerRefund,
                merchantWallet,
                uint128(bal),
                platformFeeBps,
                confirmDeadline
            );
        } else {
            (bool balOk, bytes memory balData) =
                token.staticcall(abi.encodeWithSelector(0x70a08231, address(this)));
            if (!balOk || balData.length < 32) revert BalanceQueryFailed();
            uint256 bal = abi.decode(balData, (uint256));

            // Reset allowance to 0 first for non-standard tokens (e.g., Ethereum USDT).
            _safeApprove(token, vault, 0);
            _safeApprove(token, vault, bal);

            IEscrowVault(vault).deposit(
                orderId,
                token,
                buyerRefund,
                merchantWallet,
                uint128(bal),
                platformFeeBps,
                confirmDeadline
            );
        }
    }

    function _safeApprove(address token, address spender, uint256 value) private {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(0x095ea7b3, spender, value));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) {
            revert ApproveFailed();
        }
    }
}

/// @title DepositForwarderFactory
/// @notice Computes deterministic CREATE2 addresses for CEX withdrawals and lazily deploys/sweeps them.
contract DepositForwarderFactory {
    address public immutable escrowVault;

    event ForwarderSwept(bytes32 indexed orderId, address indexed forwarder, address indexed token);

    error ZeroAddress();

    constructor(address escrowVault_) {
        if (escrowVault_ == address(0)) revert ZeroAddress();
        escrowVault = escrowVault_;
    }

    /// @notice Computes the deterministic deposit address for a given order salt before deployment.
    function computeDepositAddress(bytes32 salt) public view returns (address) {
        bytes32 bytecodeHash = keccak256(type(OrderDepositForwarder).creationCode);
        bytes32 hash = keccak256(
            abi.encodePacked(bytes1(0xff), address(this), salt, bytecodeHash)
        );
        return address(uint160(uint256(hash)));
    }

    /// @notice Deploys the forwarder (if not yet deployed) and sweeps funds into EscrowVault.
    function deployAndSweep(
        bytes32 salt,
        bytes32 orderId,
        address token,
        address buyerRefund,
        address merchantWallet,
        uint16 platformFeeBps,
        uint40 confirmDeadline
    ) external returns (address forwarderAddr) {
        forwarderAddr = computeDepositAddress(salt);
        if (forwarderAddr.code.length == 0) {
            OrderDepositForwarder deployed = new OrderDepositForwarder{salt: salt}();
            forwarderAddr = address(deployed);
        }

        OrderDepositForwarder(payable(forwarderAddr)).sweepToVault(
            escrowVault,
            orderId,
            token,
            buyerRefund,
            merchantWallet,
            platformFeeBps,
            confirmDeadline
        );

        emit ForwarderSwept(orderId, forwarderAddr, token);
    }
}
