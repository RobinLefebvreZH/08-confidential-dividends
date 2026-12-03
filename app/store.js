// Local state of the company, outside the repository, owner-only permissions:
//   company-ed25519.pem       the key that signs dividend statements (created on first start)
//   statements/<sha256>.json  signed statements, one file each
// Back-ups of this folder would keep the signing key: keep it out of them.

import { mkdirSync, readFileSync, writeFileSync, existsSync, chmodSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { generateKeyPairSync, createPrivateKey, createPublicKey } from 'node:crypto';

export function defaultStateDir(env = process.env) {
  return env.STATE_DIR || join(homedir(), '.local', 'share', 'confidential-dividends');
}

export class Store {
  #dir;

  constructor(dir) {
    this.#dir = dir;
    for (const d of [dir, join(dir, 'statements')]) {
      mkdirSync(d, { recursive: true, mode: 0o700 });
      chmodSync(d, 0o700);
    }
  }

  signingKey() {
    const file = join(this.#dir, 'company-ed25519.pem');
    if (!existsSync(file)) {
      const { privateKey } = generateKeyPairSync('ed25519');
      writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    }
    const privateKey = createPrivateKey(readFileSync(file, 'utf8'));
    return { privateKey, publicKeyPem: createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }) };
  }

  saveStatement(signed) {
    writeFileSync(join(this.#dir, 'statements', `${signed.sha256}.json`), JSON.stringify(signed, null, 2), { mode: 0o600 });
  }

  statements() {
    return readdirSync(join(this.#dir, 'statements'))
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(readFileSync(join(this.#dir, 'statements', f), 'utf8')))
      .sort((a, b) => b.document.issuedAt.localeCompare(a.document.issuedAt));
  }
}
