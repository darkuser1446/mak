import { NextResponse } from 'next/server';
import { createAdminServiceClient, createServerSupabase } from '@/lib/supabase/server';
import {
  ADMIN_SESSION_MAX_AGE_SEC,
  APP_SESSION_COOKIE,
  signSessionToken,
} from '@/lib/sessionToken';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.user) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    // Verify admin role strictly on server
    const adminClient = createAdminServiceClient();
    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, role, name, email, is_active')
      .eq('id', data.user.id)
      .single();

    if (!profile || !profile.is_active || profile.role !== 'admin') {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: 'Access denied. Admin privileges required.' },
        { status: 403 }
      );
    }

    const sessionToken = await signSessionToken(profile.id, 'admin', ADMIN_SESSION_MAX_AGE_SEC);
    const response = NextResponse.json({
      ok: true,
      user: {
        id: profile.id,
        name: profile.name,
        email: profile.email,
        role: profile.role,
      },
    });
    response.cookies.set(APP_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: ADMIN_SESSION_MAX_AGE_SEC,
    });
    return response;
  } catch (err) {
    console.error('Admin login error:', err);
    return NextResponse.json({ error: 'Unable to sign in.' }, { status: 500 });
  }
}
