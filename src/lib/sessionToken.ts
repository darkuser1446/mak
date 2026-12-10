import type { UserRole } from './types';

export const APP_SESSION_COOKIE = 'mr_app_session';
export const ADMIN_SESSION_MAX_AGE_SEC = 60 * 60 * 24; // 24 hours
export const MR_SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

export interface AppSessionPayload {
  sub: string;
  role: UserRole;
  exp: number; // epoch ms
}

function getSigningSecret(): string {
  return (
    process.env.MR_PIN_PEPPER ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'mrapp_fallback_session_secret_change_me'
  );
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getHmacKey(): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(getSigningSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signSessionToken(
  userId: string,
  role: UserRole,
  maxAgeSeconds: number
): Promise<string> {
  const payload: AppSessionPayload = {
    sub: userId,
    role,
    exp: Date.now() + maxAgeSeconds * 1000,
  };
  const enc = new TextEncoder();
  const payloadPart = toBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await getHmacKey();
  const sigBuffer = await crypto.subtle.sign('HMAC', key, enc.encode(payloadPart));
  const sigPart = toBase64Url(new Uint8Array(sigBuffer));
  return `${payloadPart}.${sigPart}`;
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<AppSessionPayload | null> {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadPart = token.slice(0, dotIdx);
  const sigPart = token.slice(dotIdx + 1);
  if (!payloadPart || !sigPart) return null;

  try {
    const enc = new TextEncoder();
    const key = await getHmacKey();
    const sigBytes = fromBase64Url(sigPart);
    const sigArrayBuffer = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength
    ) as ArrayBuffer;

    const ok = await crypto.subtle.verify('HMAC', key, sigArrayBuffer, enc.encode(payloadPart));
    if (!ok) return null;

    const jsonBytes = fromBase64Url(payloadPart);
    const payload = JSON.parse(new TextDecoder().decode(jsonBytes)) as AppSessionPayload;
    if (!payload?.sub || (payload.role !== 'mr' && payload.role !== 'admin')) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;

    return payload;
  } catch {
    return null;
  }
}
