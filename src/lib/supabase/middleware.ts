import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const THIRTY_DAYS_SEC = 60 * 60 * 24 * 30;

export async function updateSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, {
            ...options,
            maxAge: options?.maxAge ?? THIRTY_DAYS_SEC,
            sameSite: 'lax',
            path: '/',
          });
        });
      },
    },
  });

  const { pathname } = request.nextUrl;
  const needsAuthGate =
    (pathname.startsWith('/admin') && pathname !== '/admin/login') ||
    (pathname.startsWith('/mr') && pathname !== '/mr/login');

  if (!needsAuthGate) {
    return response;
  }

  // Fast local JWKS JWT verification (~1ms); falls back to getUser() only if token needs refresh
  let userId: string | null = null;
  const { data: claimsData } = await supabase.auth.getClaims();
  if (claimsData?.claims?.sub) {
    userId = claimsData.claims.sub;
  } else {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  }

  // Protect Admin routes on the server
  if (pathname.startsWith('/admin') && pathname !== '/admin/login') {
    if (!userId) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/admin/login';
      return NextResponse.redirect(loginUrl);
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', userId)
      .single();

    if (!profile || !profile.is_active || profile.role !== 'admin') {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = profile?.role === 'mr' ? '/mr' : '/admin/login';
      return NextResponse.redirect(redirectUrl);
    }
  }

  // Protect MR routes on the server
  if (pathname.startsWith('/mr') && pathname !== '/mr/login') {
    if (!userId) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/mr/login';
      return NextResponse.redirect(loginUrl);
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', userId)
      .single();

    if (!profile || !profile.is_active || profile.role !== 'mr') {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = profile?.role === 'admin' && profile.is_active ? '/admin' : '/mr/login';
      return NextResponse.redirect(redirectUrl);
    }
  }

  return response;
}
