import crypto from 'crypto';

const ALGORITHM = 'aes-256-cbc';
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
const IV_LENGTH = 16;

function deriveKeyBuffer(rawKey: string): Buffer {
  const trimmed = rawKey.trim();
  if (/^[0-9a-fA-F]{64,}$/.test(trimmed)) {
    return Buffer.from(trimmed.slice(0, 64), 'hex');
  }
  return crypto.createHash('sha256').update(trimmed).digest();
}

const KEY_BUFFER = deriveKeyBuffer(ENCRYPTION_KEY);

/**
 * Encrypt a string using AES-256-CBC
 * @param text - Plain text to encrypt
 * @returns Encrypted text with IV (format: iv:encryptedText)
 */
export function encrypt(text: string): string {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, KEY_BUFFER, iv);

  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  return iv.toString('hex') + ':' + encrypted;
}

/**
 * Decrypt a string encrypted with AES-256-CBC
 * @param text - Encrypted text (format: iv:encryptedText)
 * @returns Decrypted plain text
 */
export function decrypt(text: string): string {
  const parts = text.split(':');
  const ivHex = parts.shift();
  if (!ivHex || parts.length === 0) {
    throw new Error('Invalid encrypted payload format');
  }
  const iv = Buffer.from(ivHex, 'hex');
  const encryptedText = parts.join(':');

  const decipher = crypto.createDecipheriv(ALGORITHM, KEY_BUFFER, iv);

  let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}
