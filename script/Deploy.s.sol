// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.27;

import {Script, console} from "forge-std/Script.sol";
import {CMTATConfidentialLite} from "../contracts/vendor/cmtat-confidential-v0.3.0/contracts/deployment/CMTATConfidentialLite.sol";
import {ICMTATConstructor} from "../contracts/vendor/cmtat-confidential-v0.3.0/lib/CMTAT/contracts/interfaces/technical/ICMTATConstructor.sol";
import {IERC1643CMTAT} from "../contracts/vendor/cmtat-confidential-v0.3.0/lib/CMTAT/contracts/interfaces/tokenization/draft-IERC1643CMTAT.sol";
import {IERC7984} from "../contracts/vendor/cmtat-confidential-v0.3.0/lib/openzeppelin-confidential-contracts/contracts/interfaces/IERC7984.sol";
import {ConfidentialDividend, IShareRegister} from "../contracts/src/ConfidentialDividend.sol";

/// @notice Sepolia deployment of one dividend on the share register of the 07 pilot:
///   1. a confidential test CHF, the audited CMTAT-Confidential v0.3.0 light variant, 2 decimals;
///   2. ConfidentialDividend: CHF 2.40 gross per share (DIVIDEND_PER_SHARE in Rappen), 35 % withheld.
/// The broadcaster must be the company, that is the admin of the share register.
///   forge script script/Deploy.s.sol --rpc-url sepolia --account <name> --broadcast --slow \
///     --skip-simulation --with-gas-price 100000 --priority-gas-price 10000
contract Deploy is Script {
    function run() external {
        require(block.chainid == 11155111, "Sepolia only");
        address shares = vm.envAddress("SHARE_REGISTER_ADDRESS");
        uint64 dividendPerShare = uint64(vm.envUint("DIVIDEND_PER_SHARE_RAPPEN"));
        uint64 maxShares = uint64(vm.envUint("MAX_SHARES_PER_HOLDER"));
        IERC1643CMTAT.DocumentInfo memory terms;
        vm.startBroadcast();
        CMTATConfidentialLite chf = new CMTATConfidentialLite(
            "Test CHF (synthetic)",
            "TCHF",
            "",
            2,
            msg.sender,
            ICMTATConstructor.ExtraInformationAttributes("TCHF", terms, "Sepolia pilot, synthetic currency, no value")
        );
        ConfidentialDividend dividend = new ConfidentialDividend(
            IShareRegister(shares), IERC7984(address(chf)), msg.sender, dividendPerShare, maxShares
        );
        vm.stopBroadcast();
        console.log("Test CHF (CMTATConfidentialLite v0.3.0)", address(chf));
        console.log("ConfidentialDividend", address(dividend));
    }
}
