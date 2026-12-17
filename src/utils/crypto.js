/**
 * Cryptographic, Identity & WebAuthn Biometric Helpers
 */
export async function sha256(text) {
  const enc = new TextEncoder().encode(String(text || ''));
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function gen6DigitCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// Triple Arabic Name (3 words minimum)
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

export async function registerWebAuthnBiometric(username) {
  if (!window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('المتصفح لا يدعم الدخول بالبصمة هنا (يتطلب HTTPS أو localhost)');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'KH EXAM' },
      user: { id: new TextEncoder().encode(username), name: username, displayName: username },
      pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
      authenticatorSelection: { userVerification: 'preferred' },
      timeout: 60000
    }
  });
  return cred?.id || 'biometric_ok';
}

export async function verifyWebAuthnBiometric() {
  if (!window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('المتصفح لا يدعم التحقق بالبصمة هنا (يتطلب HTTPS أو localhost)');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  await navigator.credentials.get({
    publicKey: {
      challenge,
      userVerification: 'preferred',
      timeout: 60000
    }
  });
  return true;
}
