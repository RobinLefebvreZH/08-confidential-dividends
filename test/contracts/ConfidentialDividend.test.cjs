// ConfidentialDividend in Zama's local FHE simulator, against the audited, unmodified
// CMTAT-Confidential v0.3.0 tokens. Every result is compared with the plaintext reference
// model src/withholding.js, to the centime. Synthetic data only.

const { expect } = require('chai');
const { ethers, fhevm } = require('hardhat');
const { FhevmType } = require('@fhevm/hardhat-plugin');

const EXTRA = { tokenId: 'TEST', terms: { name: '', uri: '', documentHash: ethers.ZeroHash }, information: 'test' };
const FAR = 2n ** 47n;

let reference;
before(async () => { reference = await import('../../src/withholding.js'); });

async function encrypt(contract, signer, amount) {
  return fhevm.createEncryptedInput(await contract.getAddress(), signer.address).add64(amount).encrypt();
}
async function mint(token, admin, to, amount) {
  const e = await encrypt(token, admin, amount);
  await token.connect(admin)['mint(address,bytes32,bytes)'](to.address, e.handles[0], e.inputProof);
}
const decrypt = (handle, contract, signer) => fhevm.userDecryptEuint(FhevmType.euint64, handle, contract, signer);

async function setup({ holdings, dividendPerShare = 240n, maxShares = 1_000_000n, funding = 100_000_000n }) {
  const [company, a, b, c] = await ethers.getSigners();
  const holders = [a, b, c].slice(0, holdings.length);
  const shares = await ethers.deployContract('CMTATConfidentialWhitelist', ['Pilot Share', 'PSH', '', 0, company.address, EXTRA]);
  const chf = await ethers.deployContract('CMTATConfidentialLite', ['Test CHF (synthetic)', 'TCHF', '', 2, company.address, EXTRA]);
  await shares.connect(company).enableAllowlist(true);
  for (const [i, h] of holders.entries()) {
    await shares.connect(company)['setAddressAllowlist(address,bool)'](h.address, true);
    if (holdings[i] > 0n) await mint(shares, company, h, holdings[i]);
  }
  await mint(chf, company, company, funding);
  const dividend = await ethers.deployContract('ConfidentialDividend', [
    await shares.getAddress(), await chf.getAddress(), company.address, dividendPerShare, maxShares,
  ]);
  const dAddr = await dividend.getAddress();
  await chf.connect(company).setOperator(dAddr, FAR);
  await shares.connect(company).pause();
  await dividend.connect(company).openClaims();
  return { company, holders, shares, chf, dividend, dAddr };
}

async function optInAndClaim(shares, dividend, dAddr, holder) {
  await shares.connect(holder).setObserver(holder.address, dAddr);
  await dividend.connect(holder).claim();
}

describe('ConfidentialDividend', function () {
  it('pays each holder its net dividend, encrypted, equal to the reference model to the centime', async function () {
    const holdings = [70n, 30n, 1250n];
    const { company, holders, shares, chf, dividend, dAddr } = await setup({ holdings });
    for (const h of holders) await optInAndClaim(shares, dividend, dAddr, h);

    const expected = holdings.map((n) => reference.computeEntitlement(n, 240n));
    for (const [i, h] of holders.entries()) {
      const [gross, tax, net, paid] = await dividend.entitlementOf(h.address);
      expect(await decrypt(gross, dAddr, h)).to.equal(expected[i].gross);
      expect(await decrypt(tax, dAddr, h)).to.equal(expected[i].tax);
      expect(await decrypt(net, dAddr, h)).to.equal(expected[i].net);
      expect(await decrypt(paid, dAddr, h)).to.equal(expected[i].net);
      expect(await decrypt(await chf.confidentialBalanceOf(h.address), await chf.getAddress(), h)).to.equal(expected[i].net);
      expect(await decrypt(tax, dAddr, company)).to.equal(expected[i].tax);
    }
    // The worked example of the paper: 1,250 shares at CHF 2.40.
    expect(expected[2]).to.deep.equal({ gross: 300000n, tax: 105000n, net: 195000n });

    const r = reference.reconcile(expected);
    const [tg, tt, tp] = await dividend.totals();
    expect(await decrypt(tg, dAddr, company)).to.equal(r.totalGross);
    expect(await decrypt(tt, dAddr, company)).to.equal(r.totalWithheld);
    expect(await decrypt(tp, dAddr, company)).to.equal(r.totalNet);
    expect(await dividend.claimCount()).to.equal(3n);
  });

  it('rounds the tax down per holder, like the reference model', async function () {
    const { holders, shares, dividend, dAddr } = await setup({ holdings: [7n], dividendPerShare: 13n });
    await optInAndClaim(shares, dividend, dAddr, holders[0]);
    const [, tax, net] = await dividend.entitlementOf(holders[0].address);
    const e = reference.computeEntitlement(7n, 13n);
    expect(e).to.deep.equal({ gross: 91n, tax: 31n, net: 60n });
    expect(await decrypt(tax, dAddr, holders[0])).to.equal(31n);
    expect(await decrypt(net, dAddr, holders[0])).to.equal(60n);
  });

  it('records what was actually paid when the company has not funded enough', async function () {
    const { holders, shares, dividend, dAddr } = await setup({ holdings: [70n], funding: 100n });
    await optInAndClaim(shares, dividend, dAddr, holders[0]);
    const [, , net, paid] = await dividend.entitlementOf(holders[0].address);
    expect(await decrypt(net, dAddr, holders[0])).to.equal(10920n);
    expect(await decrypt(paid, dAddr, holders[0])).to.equal(0n);
  });

  it('pays nothing above the holding bound, so that encrypted arithmetic can never overflow', async function () {
    const { holders, shares, dividend, dAddr } = await setup({ holdings: [101n], maxShares: 100n });
    await optInAndClaim(shares, dividend, dAddr, holders[0]);
    const [gross] = await dividend.entitlementOf(holders[0].address);
    expect(await decrypt(gross, dAddr, holders[0])).to.equal(0n);
    const [company] = await ethers.getSigners();
    await expect(ethers.deployContract('ConfidentialDividend', [company.address, company.address, company.address, 2n ** 40n, 2n ** 20n]))
      .to.be.revertedWithCustomError(dividend, 'InvalidConfiguration');
  });

  it('enforces the record date: claims only while the register is closed, once per holder', async function () {
    const { company, holders, shares, dividend, dAddr } = await setup({ holdings: [70n, 30n] });
    const [a, b] = holders;
    await expect(dividend.connect(a).claim()).to.be.revertedWithCustomError(dividend, 'NoAccessToShares');
    await optInAndClaim(shares, dividend, dAddr, a);
    await expect(dividend.connect(a).claim()).to.be.revertedWithCustomError(dividend, 'AlreadyClaimed');
    await expect(dividend.connect(a).closeClaims()).to.be.revertedWithCustomError(dividend, 'OnlyCompany');
    await dividend.connect(company).closeClaims();
    await shares.connect(b).setObserver(b.address, dAddr);
    await expect(dividend.connect(b).claim()).to.be.revertedWithCustomError(dividend, 'ClaimsNotOpen');
  });

  it('ends the distribution for good once the register is reopened, even if the company forgot to close it', async function () {
    const { company, holders, shares, dividend, dAddr } = await setup({ holdings: [70n] });
    await shares.connect(holders[0]).setObserver(holders[0].address, dAddr);
    await shares.connect(company).unpause();
    await expect(dividend.connect(holders[0]).claim()).to.emit(dividend, 'ClaimsClosed');
    expect(await dividend.claimsOpen()).to.equal(false);
    expect(await dividend.claimed(holders[0].address)).to.equal(false);
    await shares.connect(company).pause();
    await expect(dividend.connect(holders[0]).claim()).to.be.revertedWithCustomError(dividend, 'ClaimsNotOpen');
  });

  it('refuses to open claims while the register is open', async function () {
    const [company] = await ethers.getSigners();
    const shares = await ethers.deployContract('CMTATConfidentialWhitelist', ['S', 'S', '', 0, company.address, EXTRA]);
    const chf = await ethers.deployContract('CMTATConfidentialLite', ['C', 'C', '', 2, company.address, EXTRA]);
    const dividend = await ethers.deployContract('ConfidentialDividend', [await shares.getAddress(), await chf.getAddress(), company.address, 240n, 1000n]);
    await expect(dividend.connect(company).openClaims()).to.be.revertedWithCustomError(dividend, 'RegisterNotClosed');
  });

  it("does not let a holder decrypt another holder's figures", async function () {
    const { holders, shares, dividend, dAddr } = await setup({ holdings: [70n, 30n] });
    await optInAndClaim(shares, dividend, dAddr, holders[0]);
    const [gross] = await dividend.entitlementOf(holders[0].address);
    let refused = false;
    try { await decrypt(gross, dAddr, holders[1]); } catch { refused = true; }
    expect(refused).to.equal(true);
  });
});
