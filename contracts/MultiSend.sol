// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// Sends one token from the caller to many recipients in one transaction.
/// The caller approves this contract for the total first.
contract MultiSend {
    using SafeERC20 for IERC20;

    error LengthMismatch(uint256 recipients, uint256 amounts);
    error AllowanceTooLow(uint256 allowance, uint256 needed);
    error BalanceTooLow(uint256 balance, uint256 needed);

    function send(IERC20 token, address[] calldata recipients, uint256[] calldata amounts) external {
        uint256 n = recipients.length;
        if (n != amounts.length) revert LengthMismatch(n, amounts.length);

        uint256 total;
        for (uint256 i; i < n; ++i) total += amounts[i];

        // Fail early with a clear error instead of halfway through the loop.
        uint256 allowance = token.allowance(msg.sender, address(this));
        if (allowance < total) revert AllowanceTooLow(allowance, total);
        uint256 balance = token.balanceOf(msg.sender);
        if (balance < total) revert BalanceTooLow(balance, total);

        // SafeERC20 also handles tokens that return false or nothing.
        for (uint256 i; i < n; ++i) {
            token.safeTransferFrom(msg.sender, recipients[i], amounts[i]);
        }
    }
}
