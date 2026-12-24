const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SESSION_STORAGE_KEY = 'tripvault_session';
export const DEFAULT_CODE_LENGTH = 8;

/**
 * Normalize a user-entered or generated secret code (trim + uppercase).
 */
export function normalizeSecretCode(code = '') {
  return String(code).trim().toUpperCase();
}

/**
 * Generate a cryptographically random uppercase secret code (default 8 chars).
 * Excludes ambiguous characters (0, O, 1, I) for easier sharing.
 */
export function generateSecretCode(length = DEFAULT_CODE_LENGTH) {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Secure random generator is unavailable in this browser.');
  }

  const randomBytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(randomBytes);

  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[randomBytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Hash a secret code using Web Crypto API (SHA-256) and return a hex digest.
 * Codes are normalized before hashing so lookups are case- and whitespace-insensitive.
 */
export async function hashSecretCode(code) {
  const normalized = normalizeSecretCode(code);
  if (!normalized) {
    throw new Error('Secret code cannot be empty.');
  }

  if (!globalThis.crypto?.subtle) {
    throw new Error(
      'Web Crypto API is unavailable. Open TripVault over HTTPS or localhost.'
    );
  }

  const data = new TextEncoder().encode(normalized);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Save the active album session to localStorage.
 */
export function saveSession(session) {
  const payload = {
    albumId: session.albumId,
    albumName: session.albumName,
    userName: session.userName,
    secretCode: session.secretCode ? normalizeSecretCode(session.secretCode) : null,
  };

  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
  return payload;
}

/**
 * Load the active album session from localStorage, or null if absent/invalid.
 */
export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed?.albumId || !parsed?.albumName || !parsed?.userName) {
      return null;
    }

    return {
      albumId: parsed.albumId,
      albumName: parsed.albumName,
      userName: parsed.userName,
      secretCode: parsed.secretCode ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Clear the active album session from localStorage.
 */
export function clearSession() {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}
