// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// A plain test token for BSC testnet. The whole supply goes to the deployer.
contract TestToken is ERC20 {
    constructor() ERC20("Airdrop Test Token", "ADT") {
        _mint(msg.sender, 1_000_000 * 10 ** decimals());
    }
}
