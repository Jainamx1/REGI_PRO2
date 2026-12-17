import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const RECOVERY_KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function generateMasterKey(): Buffer {
  return crypto.randomBytes(32);
}

/**
 * Generates a readable 128-bit+ Recovery Key grouped in 4-char blocks:
 * e.g., PDK1-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX
 */
export function generateRecoveryKey(): string {
  const bytes = crypto.randomBytes(28);
  const chars: string[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    chars.push(RECOVERY_KEY_ALPHABET[bytes[i] % RECOVERY_KEY_ALPHABET.length]);
  }
  const groups: string[] = ['PDK1'];
  for (let i = 0; i < chars.length; i += 4) {
    groups.push(chars.slice(i, i + 4).join(''));
  }
  return groups.join('-');
}

function deriveKeyFromRecoveryKey(recoveryKey: string, salt: Buffer): Buffer {
  const normalized = recoveryKey.trim().toUpperCase();
  return crypto.argon2Sync('argon2id', {
    message: normalized,
    nonce: salt,
    parallelism: 1,
    passes: 3,
    memory: 32768,
    tagLength: 32,
  });
}

export function encryptBytes(plaintext: Buffer, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Format: [12B IV][16B TAG][CIPHERTEXT]
  return Buffer.concat([iv, tag, ciphertext]);
}

export function decryptBytes(payload: Buffer, key: Buffer): Buffer {
  if (payload.length < 28) {
    throw new Error('Encrypted payload is corrupted or truncated');
  }
  const iv = payload.subarray(0, 12);
  const tag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function encryptField(plaintext: string, key: Buffer): string {
  return encryptBytes(Buffer.from(plaintext, 'utf8'), key).toString('base64');
}

export function decryptField(encoded: string, key: Buffer): string {
  return decryptBytes(Buffer.from(encoded, 'base64'), key).toString('utf8');
}

/**
 * Wraps the Master Vault Key with the printed Recovery Key so encrypted
 * data and backups can be restored on a different Windows PC.
 */
export function wrapMasterKeyWithRecoveryKey(
  masterKey: Buffer,
  recoveryKey: string
): string {
  const salt = crypto.randomBytes(16);
  const wrappingKey = deriveKeyFromRecoveryKey(recoveryKey, salt);
  const wrapped = encryptBytes(masterKey, wrappingKey);
  return JSON.stringify({
    v: 1,
    salt: salt.toString('base64'),
    wrapped: wrapped.toString('base64'),
  });
}

export function unwrapMasterKeyWithRecoveryKey(
  wrappedJson: string,
  recoveryKey: string
): Buffer {
  const parsed = JSON.parse(wrappedJson) as {
    v: number;
    salt: string;
    wrapped: string;
  };
  const salt = Buffer.from(parsed.salt, 'base64');
  const wrappingKey = deriveKeyFromRecoveryKey(recoveryKey, salt);
  return decryptBytes(Buffer.from(parsed.wrapped, 'base64'), wrappingKey);
}

/**
 * Protects the Master Vault Key with Windows DPAPI (CurrentUser scope),
 * equivalent to Electron safeStorage, with a test-only fallback when explicitly opted in.
 */
export function protectKeyForCurrentUser(
  keyBytes: Buffer,
  allowInMemoryFallback = false
): string {
  if (process.platform === 'win32' && !allowInMemoryFallback) {
    const b64 = keyBytes.toString('base64');
    const script = [
      'Add-Type -AssemblyName System.Security',
      `$raw = [Convert]::FromBase64String('${b64}')`,
      "$enc = [System.Security.Cryptography.ProtectedData]::Protect($raw, $null, 'CurrentUser')",
      '[Convert]::ToBase64String($enc)',
    ].join('; ');
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-Command', script],
      { encoding: 'utf8', timeout: 10000 }
    ).trim();
    return JSON.stringify({ scheme: 'dpapi', payload: out });
  }

  return JSON.stringify({
    scheme: 'dev-test-only',
    payload: keyBytes.toString('base64'),
  });
}

export function unprotectKeyForCurrentUser(storedJson: string): Buffer {
  const parsed = JSON.parse(storedJson) as { scheme: string; payload: string };
  if (parsed.scheme === 'dpapi') {
    const script = [
      'Add-Type -AssemblyName System.Security',
      `$enc = [Convert]::FromBase64String('${parsed.payload}')`,
      "$raw = [System.Security.Cryptography.ProtectedData]::Unprotect($enc, $null, 'CurrentUser')",
      '[Convert]::ToBase64String($raw)',
    ].join('; ');
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-Command', script],
      { encoding: 'utf8', timeout: 10000 }
    ).trim();
    return Buffer.from(out, 'base64');
  }
  if (parsed.scheme === 'dev-test-only') {
    return Buffer.from(parsed.payload, 'base64');
  }
  throw new Error('Unsupported key protection scheme');
}
