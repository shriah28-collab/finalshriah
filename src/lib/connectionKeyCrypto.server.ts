import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
function key() {
  const raw = process.env['APP_USER_CONNECTION_KEY_SECRET'];
  if (!raw) throw new Error('Google connection encryption is not configured.');
  const bytes = Buffer.from(raw, 'base64');
  if (bytes.length !== 32) throw new Error('Google connection encryption configuration is invalid.');
  return bytes;
}
export function encryptConnectionKey(plaintext: string) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}
export function decryptConnectionKey(stored: string) {
  const data = Buffer.from(stored, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
}