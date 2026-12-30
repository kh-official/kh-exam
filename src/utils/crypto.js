/**
 * Cryptographic, Identity & Platform WebAuthn Biometric Helpers
 */
export async function sha256(text) {
  const enc = new TextEncoder().encode(String(text || ''));
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function gen6DigitCode() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function uid(prefix = 'id') {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const rnd = Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6);
    return `${prefix}_${Date.now().toString(36)}_${rnd}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// Triple Name (3 words minimum — Admin Rename available for moderation)
export function validateFullName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return parts.length >= 3 && parts.every((p) => p.length >= 2);
}

// Student Username: English letters/numbers/underscore, minimum 4 chars (Super Admin = 2 "KH", Sub-Admin = 3)
export function validateUsername(username) {
  return /^[a-zA-Z][a-zA-Z0-9_]{3,23}$/.test(String(username || '').trim());
}

// Sub-Admin Username: Exactly 3 English letters/numbers (e.g. KHA, AHM)
export function validateSubAdminUsername(username) {
  return /^[a-zA-Z][a-zA-Z0-9]{2}$/.test(String(username || '').trim());
}

// Generate 3 unique English username suggestions (>= 4 chars) when a username is taken
export function suggestUsernames(rawInput, existingUsers = {}) {
  const clean = String(rawInput || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
  const base = (clean && /^[a-z]/.test(clean) ? clean : `std_${clean || 'user'}`).slice(0, 14);
  const candidates = [
    `${base}26`,
    `${base}_2026`,
    `${base}101`,
    `${base}_kh`,
    `${base}_${Math.floor(10 + Math.random() * 89)}`,
    `${base}${Math.floor(100 + Math.random() * 899)}`
  ];
  const out = [];
  for (const c of candidates) {
    if (c.length >= 4 && !existingUsers[c.toLowerCase()] && !out.includes(c)) {
      out.push(c);
    }
    if (out.length === 3) break;
  }
  return out;
}

export function checkPasswordStrength(pw) {
  const s = String(pw || '');
  return s.length >= 6 && /[a-zA-Z]/.test(s) && /\d/.test(s);
}

function bufToB64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBuf(b64) {
  let norm = String(b64 || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  while (norm.length % 4 !== 0) norm += '=';
  const bin = atob(norm);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * Registers the phone/laptop's built-in Fingerprint / Face ID directly
 * (`authenticatorAttachment: 'platform'`) so Android never asks for NFC/USB keys,
 * and returns Base64 rawId so subsequent verify calls work 100% reliably!
 */
export async function registerWebAuthnBiometric(username) {
  if (!window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('المتصفح لا يدعم الدخول بالبصمة هنا (يتطلب HTTPS أو localhost)');
  }
  const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => true);
  if (available === false) {
    throw new Error('هذا الجهاز لا يحتوي على مستشعر بصمة أو Face ID مفعّل في النظام');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const rpId = window.location.hostname || 'localhost';
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'KH EXAM', id: rpId },
      user: { id: new TextEncoder().encode(String(username || 'user')), name: String(username || 'user'), displayName: String(username || 'user') },
      pubKeyCredParams: [{ alg: -7, type: 'public-key' }, { alg: -257, type: 'public-key' }],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred'
      },
      timeout: 60000
    }
  });
  if (!cred || !cred.rawId) throw new Error('تم إلغاء تسجيل البصمة');
  return bufToB64(cred.rawId);
}

/**
 * Verifies the registered built-in Fingerprint / Face ID using the stored Base64 rawId
 * (`allowCredentials` with `transports: ['internal']`) so Android never shows "No passkeys available".
 */
export async function verifyWebAuthnBiometric(savedRawIdB64) {
  if (!window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('المتصفح لا يدعم التحقق بالبصمة هنا (يتطلب HTTPS أو localhost)');
  }
  if (!savedRawIdB64) {
    throw new Error('لم يتم تسجيل بصمة على هذا الجهاز بعد — فعّلها أولاً من صفحة ملفي');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const rpId = window.location.hostname || 'localhost';
  await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId,
      allowCredentials: [
        {
          id: b64ToBuf(savedRawIdB64),
          type: 'public-key',
          transports: ['internal']
        }
      ],
      userVerification: 'required',
      timeout: 60000
    }
  });
  return true;
}
