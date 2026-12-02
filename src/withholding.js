// Plaintext reference model of a distribution with Swiss withholding tax.
//
// It serves two purposes: it fixes the exact arithmetic that the encrypted (FHE) contract
// must reproduce, and it runs in parallel during a pilot so that encrypted and conventional
// results can be compared to the centime.
//
// Art. 13 para. 1 lit. a VStG: 35 % of the taxable amount.
// Art. 14 para. 1 VStG: the tax is deducted from the payment, whoever the creditor is.
// All amounts are BigInt in the smallest currency unit (Rappen / centimes). No floats.

export const RATE_NUMERATOR = 35n;
export const RATE_DENOMINATOR = 100n;

function assertNonNegativeBigInt(value, name) {
  if (typeof value !== 'bigint' || value < 0n) throw new TypeError(`${name} must be a non-negative BigInt`);
}

// Per-holder computation. Tax is rounded down per holder; the company bears the
// difference to the tax computed on the total (see reconcile). This rule is a proposal
// and must be confirmed with the ESTV (docs/OPEN_QUESTIONS.md).
export function computeEntitlement(sharesHeld, dividendPerShareMinor) {
  assertNonNegativeBigInt(sharesHeld, 'sharesHeld');
  assertNonNegativeBigInt(dividendPerShareMinor, 'dividendPerShareMinor');
  const gross = sharesHeld * dividendPerShareMinor;
  const tax = (gross * RATE_NUMERATOR) / RATE_DENOMINATOR;
  return { gross, tax, net: gross - tax };
}

// Company-level reconciliation for the withholding tax return filed with the ESTV.
// taxOnTotal is rounded half up; companyTopUp is what the company pays on top of the
// amounts withheld from holders so that the return matches the tax on the total.
export function reconcile(entitlements) {
  let totalGross = 0n;
  let totalWithheld = 0n;
  let totalNet = 0n;
  for (const e of entitlements) {
    totalGross += e.gross;
    totalWithheld += e.tax;
    totalNet += e.net;
  }
  const taxOnTotal = (totalGross * RATE_NUMERATOR + RATE_DENOMINATOR / 2n) / RATE_DENOMINATOR;
  const companyTopUp = taxOnTotal > totalWithheld ? taxOnTotal - totalWithheld : 0n;
  return { totalGross, totalWithheld, totalNet, taxOnTotal, companyTopUp };
}
