// Holder dividend statement: the private equivalent of a bank's dividend voucher.
// Art. 14 para. 2 VStG requires the company to give the recipient the information needed
// to claim the refund and, on request, a certificate. The statement goes to the holder only;
// only its SHA-256 digest may be anchored on-chain.

import { signDocument, verifyDocument, digest } from './signing.js';

export function buildDividendStatement({ company, security, holderAddress, recordDate, paymentDate, shares, dividendPerShareMinor, currency, entitlement }) {
  if (!company?.name || !company?.uid) throw new TypeError('company.name and company.uid are required');
  if (!/^0x[0-9a-fA-F]{40}$/.test(holderAddress ?? '')) throw new TypeError('holderAddress must be an EVM address');
  if (currency !== 'CHF') throw new TypeError('Only CHF is supported at this stage');
  return {
    type: 'dividend-statement',
    version: 1,
    company: { name: company.name, uid: company.uid },
    security: { name: security?.name ?? null, isin: security?.isin ?? null },
    holderAddress: holderAddress.toLowerCase(),
    recordDate,
    paymentDate,
    shares: shares.toString(),
    dividendPerShareMinor: dividendPerShareMinor.toString(),
    currency,
    grossMinor: entitlement.gross.toString(),
    withholdingTaxMinor: entitlement.tax.toString(),
    netMinor: entitlement.net.toString(),
    withholdingTaxRate: '35%',
  };
}

export const signStatement = signDocument;
export const verifyStatement = verifyDocument;
export const statementDigest = digest;
