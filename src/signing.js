// Ed25519 signatures over canonical JSON, using the Node.js built-in crypto module.
// Ed25519 is specified in RFC 8032: https://www.rfc-editor.org/rfc/rfc8032
// Keys are loaded from PEM files kept outside the repository (see .env.example).

import { sign, verify, createHash, createPrivateKey, createPublicKey } from 'node:crypto';
import { canonicalize } from './canonical.js';

export function digest(document) {
  return createHash('sha256').update(canonicalize(document), 'utf8').digest('hex');
}

export function signDocument(document, privateKey) {
  const key = typeof privateKey === 'string' ? createPrivateKey(privateKey) : privateKey;
  if (key.asymmetricKeyType !== 'ed25519') throw new TypeError('An Ed25519 private key is required');
  const bytes = Buffer.from(canonicalize(document), 'utf8');
  return { document, alg: 'Ed25519', sha256: digest(document), signature: sign(null, bytes, key).toString('base64') };
}

export function verifyDocument(signed, publicKey) {
  const key = typeof publicKey === 'string' ? createPublicKey(publicKey) : publicKey;
  if (signed?.alg !== 'Ed25519') return false;
  if (digest(signed.document) !== signed.sha256) return false;
  return verify(null, Buffer.from(canonicalize(signed.document), 'utf8'), key, Buffer.from(signed.signature, 'base64'));
}
