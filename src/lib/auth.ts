import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { APP_SESSION_COOKIE, verifySessionToken } from './sessionToken';
import { createAdminServiceClient, createServerSupabase } from './supabase/server';
import type { Profile } from './types';

export interface AuthContext {
  userId: string;
  profile: Profile;
}

const PROFILE_CACHE_TTL_MS = 5000;
const profileCache = new Map<string, { profile: Profile; expiresAt: number }>();

export function invalidateProfileCache(userId?: string) {
  if (userId) {
    profileCache.delete(userId);
  } else {
    profileCache.clear();
  }
}

export async function getAuthenticatedProfile(): Promise<AuthContext | null> {
  let userId: string | null = null;

  // 1. Check signed app session cookie (24h Admin / 30d MR) so 1h Supabase JWT expiry never logs users out prematurely
  try {
    const cookieStore = await cookies();
    const appToken = cookieStore.get(APP_SESSION_COOKIE)?.value;
    const verified = await verifySessionToken(appToken);
    if (verified?.sub) {
      userId = verified.sub;
    }
  } catch {
    // Ignore cookie read failures
  }

  // 2. Fallback to Supabase SSR token if app session cookie is absent
  if (!userId) {
    const supabase = await createServerSupabase();
    const { data: claimsData } = await supabase.auth.getClaims();
    if (claimsData?.claims?.sub) {
      userId = claimsData.claims.sub;
    } else {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (!error && user) {
        userId = user.id;
      }
    }
  }

  if (!userId) return null;

  const cached = profileCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.profile.is_active) return null;
    return { userId, profile: cached.profile };
  }

  const adminClient = createAdminServiceClient();
  const { data: profile } = await adminClient
    .from('profiles')
    .select('*, hqs(name)')
    .eq('id', userId)
    .single();

  if (!profile || !profile.is_active) {
    profileCache.delete(userId);
    return null;
  }

  const hqObj = profile.hqs as unknown as { name: string } | null;
  const formatted: Profile = {
    ...profile,
    hq_name: hqObj?.name ?? null,
  } as Profile;

  profileCache.set(userId, {
    profile: formatted,
    expiresAt: Date.now() + PROFILE_CACHE_TTL_MS,
  });

  return {
    userId,
    profile: formatted,
  };
}

export async function requireMR(): Promise<
  { ok: true; auth: AuthContext } | { ok: false; response: NextResponse }
> {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (auth.profile.role !== 'mr') {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden: MR access only' }, { status: 403 }) };
  }
  return { ok: true, auth };
}

export async function requireAdmin(): Promise<
  { ok: true; auth: AuthContext } | { ok: false; response: NextResponse }
> {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (auth.profile.role !== 'admin') {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden: Admin access only' }, { status: 403 }) };
  }
  return { ok: true, auth };
}

/**
 * Generates signed URLs for private storage paths (24h expiry, never public URLs).
 */
export async function signPrivatePhotoPaths(
  paths: (string | null | undefined)[]
): Promise<Map<string, string>> {
  const cleanPaths = Array.from(new Set(paths.filter((p): p is string => Boolean(p))));
  const result = new Map<string, string>();
  if (cleanPaths.length === 0) return result;

  const adminClient = createAdminServiceClient();
  const { data, error } = await adminClient.storage
    .from('visit-photos')
    .createSignedUrls(cleanPaths, 60 * 60 * 24);

  if (error || !data) return result;

  for (const item of data) {
    if (item.path && item.signedUrl) {
      result.set(item.path, item.signedUrl);
    }
  }
  return result;
}
