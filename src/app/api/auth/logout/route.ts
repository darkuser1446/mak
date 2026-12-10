import { NextResponse } from 'next/server';
import { invalidateProfileCache } from '@/lib/auth';
import { APP_SESSION_COOKIE } from '@/lib/sessionToken';
import { createServerSupabase } from '@/lib/supabase/server';

export async function POST() {
  try {
    const supabase = await createServerSupabase();
    await supabase.auth.signOut();
  } catch {
    // ignore signOut errors
  }
  invalidateProfileCache();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(APP_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
