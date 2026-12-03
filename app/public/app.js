// Local interface for the confidential dividends pilot. Values are rendered with textContent only.

const TOKEN = document.querySelector('meta[name="session-token"]').content;
let EXPLORER = 'https://sepolia.etherscan.io';
let holders = [];

async function api(path, body) {
  const res = await fetch(`/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Session-Token': TOKEN, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

function el(tag, text, attrs = {}) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

const txLink = (hash) => el('a', `${hash.slice(0, 10)}…`, { href: `${EXPLORER}/tx/${hash}`, target: '_blank', rel: 'noopener noreferrer' });
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const nameOf = (address) => holders.find((h) => h.address.toLowerCase() === String(address).toLowerCase())?.name ?? short(address);

// Rappen (string) to "CHF 1'950.00", Swiss style, without floats.
function chf(rappen) {
  const v = BigInt(rappen);
  const francs = (v / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  return `CHF ${francs}.${(v % 100n).toString().padStart(2, '0')}`;
}

function say(id, parts, kind = '') {
  const node = document.getElementById(id);
  node.replaceChildren(...parts.map((p) => (typeof p === 'string' ? document.createTextNode(p) : p)));
  node.className = `status ${kind}`;
}

function withTxs(prefix, txs) {
  const parts = [prefix];
  txs.forEach((t, i) => { parts.push(i ? ', ' : ' ', txLink(t)); });
  return parts;
}

function figures(id, rows) {
  const dl = document.getElementById(id);
  dl.replaceChildren(...rows.flatMap(([k, v]) => [el('dt', k), el('dd', v)]));
  dl.hidden = false;
}

async function busy(fn) {
  const all = document.querySelectorAll('button');
  all.forEach((b) => { b.disabled = true; });
  try { await fn(); } finally { all.forEach((b) => { b.disabled = false; }); }
}

function action(statusId, waiting, path, body, done) {
  return () => busy(async () => {
    say(statusId, [waiting]);
    try {
      const r = await api(path, body);
      if (r.blocked) say(statusId, [`Refused: ${r.blocked} Nothing was sent.`], 'error');
      else { say(statusId, withTxs(done, r.txs), 'ok'); await render(); }
    } catch (e) { say(statusId, [e.message], 'error'); }
  });
}

async function render() {
  const s = await api('status');
  holders = s.holders;
  const phase = {
    'not started': 'Not started. The share register is open.',
    'claims open': `Claims open since the record date, ${new Date(s.recordTime).toLocaleString('de-CH')}. The share register is closed.`,
    ended: `Ended after ${s.claimCount} claim(s). The share register is ${s.registerClosed ? 'still closed' : 'open again'}.`,
  }[s.phase];
  document.getElementById('phase').textContent = `Distribution ${s.distribution}. ${phase} Gross dividend ${chf(s.dividendPerShare)} per share. Payment ${s.funded ? 'funded' : 'not funded yet'}.`;

  const pub = document.querySelector('#holder-table tbody');
  const claims = document.querySelector('#claim-table tbody');
  pub.replaceChildren();
  claims.replaceChildren();
  for (const h of holders) {
    const addr = () => { const td = el('td'); td.append(el('code', short(h.address))); return td; };
    const handle = el('td');
    handle.append(el('code', /^0x0+$/.test(h.netHandle) ? 'none' : `${h.netHandle.slice(0, 14)}…`));
    const tr = el('tr');
    tr.append(el('td', h.name), addr(), el('td', h.optedIn ? 'yes' : h.otherObserver ? 'no, another observer' : 'no'), el('td', h.claimed ? 'yes' : 'no'), handle);
    pub.append(tr);

    const row = el('tr');
    const actions = el('td', undefined, { class: 'actions' });
    if (!h.claimed && s.phase === 'claims open') {
      const b = el('button', h.optedIn ? 'claim' : 'opt in and claim');
      b.onclick = action('holder-status', `${h.name}: ${h.optedIn ? '' : 'opting in, then '}claiming. The contract computes on the encrypted holding…`, `holders/${h.address}/claim`, {}, `${h.name} has claimed:`);
      actions.append(b);
    }
    if (h.claimed) {
      const mine = el('button', 'my figures');
      mine.onclick = () => busy(async () => {
        say('holder-status', [`Decrypting for ${h.name} only: its keystore signs the request, the Zama key management service answers…`]);
        try {
          const r = await api(`holders/${h.address}/figures`, {});
          if (r.blocked) { say('holder-status', [r.blocked], 'error'); return; }
          figures('holder-figures', [['Holder', h.name], ['Shares at the record date', r.shares], ['Gross', chf(r.gross)], ['Withholding tax 35 %', chf(r.tax)], ['Net', chf(r.net)], ['Received', chf(r.paid)], ['Test CHF balance', chf(r.balance)]]);
          say('holder-status', [r.paid === r.net ? `${h.name} sees its own figures. Nobody else can.` : `${h.name} received less than its net amount: the company had not funded enough.`], r.paid === r.net ? 'ok' : 'error');
        } catch (e) { say('holder-status', [e.message], 'error'); }
      });
      const sign = el('button', 'sign statement');
      sign.onclick = () => busy(async () => {
        say('holder-status', [`The company decrypts ${h.name}'s figures, checks them against the reference model, then signs…`]);
        try {
          const r = await api(`holders/${h.address}/statement`, {});
          if (r.blocked) { say('holder-status', [r.blocked], 'error'); return; }
          say('holder-status', [`Statement signed for ${h.name}: net ${chf(r.signed.document.netMinor)}.`], 'ok');
          await renderStatements();
        } catch (e) { say('holder-status', [e.message], 'error'); }
      });
      actions.append(mine, sign);
    }
    row.append(el('td', h.name), addr(), actions);
    claims.append(row);
  }
}

async function renderStatements() {
  const list = await api('statements');
  const table = document.getElementById('statement-table');
  const tbody = table.querySelector('tbody');
  tbody.replaceChildren();
  table.hidden = list.length === 0;
  document.getElementById('no-statements').hidden = list.length > 0;
  for (const s of list) {
    const d = s.document;
    const tr = el('tr');
    const sha = el('td'); sha.append(el('code', `${s.sha256.slice(0, 16)}…`));
    tr.append(el('td', nameOf(d.holderAddress)), el('td', d.shares), el('td', chf(d.grossMinor)), el('td', chf(d.withholdingTaxMinor)), el('td', chf(d.netMinor)), el('td', d.recordDate), sha);
    tbody.append(tr);
  }
}

document.getElementById('fund').onclick = () => {
  const amount = document.getElementById('fund-amount').value;
  return action('company-status', 'Encrypting the amount, minting test CHF to the company, then naming the dividend contract as operator…', 'fund', { amount }, `Funded with ${amount} test CHF, amount encrypted on-chain:`)();
};
document.getElementById('open').onclick = action('company-status', 'Pausing the share token (record date), then opening claims…', 'open', {}, 'Register closed and claims open:');
document.getElementById('new').onclick = () => {
  const chfPerShare = document.getElementById('new-dps').value;
  document.getElementById('totals-figures').hidden = true;
  document.getElementById('holder-figures').hidden = true;
  return action('company-status', 'Deploying a new dividend contract, then letting it pay from the company\'s test CHF…', 'new-distribution', { chfPerShare }, `New distribution at CHF ${chfPerShare} per share:`)();
};
document.getElementById('end').onclick = action('company-status', 'Closing claims for good, then reopening the share register…', 'end', {}, 'Distribution ended and register reopened:');

document.getElementById('totals').onclick = () => busy(async () => {
  say('company-status', ['Decrypting the totals for the company…']);
  try {
    const t = await api('totals', {});
    figures('totals-figures', [
      ['Claims', t.claims],
      ['Gross distributed', chf(t.gross)],
      ['Withheld from holders', chf(t.withheld)],
      ['35 % of the total gross, rounded', chf(t.taxOnTotal)],
      ['Rounding borne by the company', chf(t.companyTopUp)],
      ['Net owed to holders', chf(t.net)],
      ['Net actually paid', chf(t.paid)],
      ['Company test CHF left', chf(t.companyBalance)],
    ]);
    say('company-status', [t.unpaid === '0' ? 'Totals decrypted for the company only. Every claim was paid in full.' : `Totals decrypted. ${chf(t.unpaid)} owed but not paid: fund more and settle off-chain.`], t.unpaid === '0' ? 'ok' : 'error');
  } catch (e) { say('company-status', [e.message], 'error'); }
});

EXPLORER = (await api('config')).explorer;
await render();
await renderStatements();
