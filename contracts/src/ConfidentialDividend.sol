// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Robin Gregory Lefebvre. See NOTICE and TERMS.md.
pragma solidity ^0.8.27;

import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "../vendor/cmtat-confidential-v0.3.0/lib/openzeppelin-confidential-contracts/contracts/interfaces/IERC7984.sol";

/// @dev The two functions this contract reads from the share register (CMTAT-Confidential v0.3.0).
interface IShareRegister {
    function confidentialBalanceOf(address account) external view returns (euint64);
    function paused() external view returns (bool);
}

/**
 * @title ConfidentialDividend
 * @notice One dividend distribution on a confidential share register, with Swiss withholding tax.
 * For each holder: gross = shares x dividend per share; tax = 35 % of gross, rounded down
 * (Art. 13 para. 1 lit. a VStG); net = gross - tax, paid in a confidential payment token.
 * Every amount stays encrypted. The holder and the company can decrypt the holder's figures;
 * the company can decrypt the totals for its withholding tax return.
 *
 * @dev Same arithmetic as src/withholding.js (computeEntitlement). Record date: the company closes
 * the share register (pauses the share token) and opens claims; holdings cannot move while claims
 * are open. Claims end for good with closeClaims(), or at the first claim made after the register
 * was reopened, so that a later closing can never start a second payout on moved holdings.
 * Each holder opts in by naming this contract as its observer on the share token, which lets the
 * contract compute on its encrypted balance, then calls claim().
 * The company funds the payment by making this contract an operator of its payment-token balance.
 * If that balance is too low, the token transfers zero: `paid` records what actually moved.
 * Not audited. Do not use with real assets.
 */
contract ConfidentialDividend is ZamaEthereumConfig {
    uint64 public constant TAX_RATE_PERCENT = 35;

    IShareRegister public immutable SHARES;
    IERC7984 public immutable PAYMENT_TOKEN;
    address public immutable COMPANY;
    /// @notice Gross dividend per share, in the smallest unit of the payment token (for example Rappen).
    uint64 public immutable DIVIDEND_PER_SHARE;
    /// @notice Bound that keeps every product below 2^64; a larger holding is paid nothing.
    uint64 public immutable MAX_SHARES_PER_HOLDER;

    struct Entitlement {
        euint64 gross;
        euint64 tax;
        euint64 net;
        euint64 paid;
    }

    bool public claimsOpen;
    uint64 public recordTime;
    uint256 public claimCount;
    mapping(address holder => bool) public claimed;
    mapping(address holder => Entitlement) private _entitlements;
    euint64 private _totalGross;
    euint64 private _totalTax;
    euint64 private _totalPaid;

    event ClaimsOpened(uint64 recordTime);
    event ClaimsClosed(uint256 claimCount);
    event Claimed(address indexed holder);

    error OnlyCompany();
    error RegisterNotClosed();
    error ClaimsNotOpen();
    error AlreadyClaimed();
    error NoAccessToShares();
    error InvalidConfiguration();

    modifier onlyCompany() {
        if (msg.sender != COMPANY) revert OnlyCompany();
        _;
    }

    constructor(IShareRegister shares, IERC7984 paymentToken, address company, uint64 dividendPerShare, uint64 maxSharesPerHolder) {
        if (address(shares) == address(0) || address(paymentToken) == address(0) || company == address(0)) revert InvalidConfiguration();
        if (dividendPerShare == 0 || maxSharesPerHolder == 0) revert InvalidConfiguration();
        // maxShares x dividend x 35 must fit in 64 bits: encrypted arithmetic wraps silently.
        if (uint256(maxSharesPerHolder) * dividendPerShare * TAX_RATE_PERCENT > type(uint64).max) revert InvalidConfiguration();
        SHARES = shares;
        PAYMENT_TOKEN = paymentToken;
        COMPANY = company;
        DIVIDEND_PER_SHARE = dividendPerShare;
        MAX_SHARES_PER_HOLDER = maxSharesPerHolder;
    }

    /// @notice Opens claims once the share register is closed. The closing time is the record date.
    function openClaims() external onlyCompany {
        if (!SHARES.paused()) revert RegisterNotClosed();
        if (recordTime != 0) revert InvalidConfiguration();
        claimsOpen = true;
        recordTime = uint64(block.timestamp);
        emit ClaimsOpened(recordTime);
    }

    /// @notice Ends the distribution for good. Call it before reopening the register.
    function closeClaims() external onlyCompany {
        if (!claimsOpen) revert ClaimsNotOpen();
        claimsOpen = false;
        emit ClaimsClosed(claimCount);
    }

    function claim() external {
        if (!claimsOpen) revert ClaimsNotOpen();
        // Holdings may have moved once the register is reopened: the distribution ends for good,
        // even if the company forgot to close it, so that a later closing cannot reopen it.
        if (!SHARES.paused()) {
            claimsOpen = false;
            emit ClaimsClosed(claimCount);
            return;
        }
        if (claimed[msg.sender]) revert AlreadyClaimed();
        euint64 shares = SHARES.confidentialBalanceOf(msg.sender);
        if (!FHE.isAllowed(shares, address(this))) revert NoAccessToShares();
        claimed[msg.sender] = true;
        claimCount += 1;

        ebool withinBound = FHE.le(shares, MAX_SHARES_PER_HOLDER);
        euint64 gross = FHE.select(withinBound, FHE.mul(shares, DIVIDEND_PER_SHARE), FHE.asEuint64(0));
        euint64 tax = FHE.div(FHE.mul(gross, TAX_RATE_PERCENT), 100);
        euint64 net = FHE.sub(gross, tax);

        FHE.allowTransient(net, address(PAYMENT_TOKEN));
        euint64 paid = PAYMENT_TOKEN.confidentialTransferFrom(COMPANY, msg.sender, net);

        _entitlements[msg.sender] = Entitlement(gross, tax, net, paid);
        _grant(gross, msg.sender);
        _grant(tax, msg.sender);
        _grant(net, msg.sender);
        _grant(paid, msg.sender);

        _totalGross = _addToTotal(_totalGross, gross);
        _totalTax = _addToTotal(_totalTax, tax);
        _totalPaid = _addToTotal(_totalPaid, paid);
        emit Claimed(msg.sender);
    }

    /// @notice Encrypted handles of a holder's figures; readable by the holder and the company only.
    function entitlementOf(address holder) external view returns (euint64 gross, euint64 tax, euint64 net, euint64 paid) {
        Entitlement storage e = _entitlements[holder];
        return (e.gross, e.tax, e.net, e.paid);
    }

    /// @notice Encrypted totals over all claims so far; readable by the company only.
    function totals() external view returns (euint64 gross, euint64 tax, euint64 paid) {
        return (_totalGross, _totalTax, _totalPaid);
    }

    function _grant(euint64 value, address holder) private {
        FHE.allowThis(value);
        FHE.allow(value, holder);
        FHE.allow(value, COMPANY);
    }

    function _addToTotal(euint64 total, euint64 value) private returns (euint64 sum) {
        sum = FHE.isInitialized(total) ? FHE.add(total, value) : value;
        FHE.allowThis(sum);
        FHE.allow(sum, COMPANY);
    }
}
