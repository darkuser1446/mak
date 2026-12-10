import { NextResponse } from 'next/server';
import { createAdminServiceClient, createServerSupabase } from '@/lib/supabase/server';
import { deriveInternalPinPassword } from '@/lib/pin';
import {
  APP_SESSION_COOKIE,
  MR_SESSION_MAX_AGE_SEC,
  signSessionToken,
} from '@/lib/sessionToken';
import { isValidIndianMobile, isValidPin, normalizePhone, phoneToAuthEmail } from '@/lib/validation';

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const phone = normalizePhone(String(body?.phone ?? ''));
    const pin = String(body?.pin ?? '').trim();

    if (!isValidIndianMobile(phone)) {
      return NextResponse.json({ error: 'Enter a valid 10-digit mobile number.' }, { status: 400 });
    }
    if (!isValidPin(pin)) {
      return NextResponse.json({ error: 'Enter a valid 4-digit PIN.' }, { status: 400 });
    }

    const adminClient = createAdminServiceClient();
    const { data: profile, error: profileErr } = await adminClient
      .from('profiles')
      .select('id, role, name, phone, email, is_active, failed_pin_attempts, locked_until')
      .eq('phone', phone)
      .eq('role', 'mr')
      .maybeSingle();

    if (profileErr || !profile) {
      return NextResponse.json(
        { error: 'Mobile number not registered. Contact your Admin.' },
        { status: 401 }
      );
    }

    if (!profile.is_active) {
      return NextResponse.json(
        { error: 'Your account is deactivated. Contact your Admin.' },
        { status: 403 }
      );
    }

    if (profile.locked_until) {
      const lockUntil = new Date(profile.locked_until);
      if (lockUntil.getTime() > Date.now()) {
        const minsLeft = Math.max(1, Math.ceil((lockUntil.getTime() - Date.now()) / 60000));
        return NextResponse.json(
          {
            error: `Account locked due to too many wrong PIN attempts. Try again in ${minsLeft} minute${minsLeft === 1 ? '' : 's'}.`,
          },
          { status: 429 }
        );
      }
    }

    const supabase = await createServerSupabase();
    const authEmail = profile.email || phoneToAuthEmail(phone);
    const internalPassword = deriveInternalPinPassword(pin);

    const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: internalPassword,
    });

    if (signInErr || !signInData.user) {
      const nextAttempts = (profile.failed_pin_attempts || 0) + 1;
      if (nextAttempts >= MAX_PIN_ATTEMPTS) {
        const lockUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString();
        await adminClient
          .from('profiles')
          .update({ failed_pin_attempts: nextAttempts, locked_until: lockUntil })
          .eq('id', profile.id);

        return NextResponse.json(
          {
            error: `Too many wrong PIN attempts. Your account is locked for ${LOCKOUT_MINUTES} minutes.`,
          },
          { status: 429 }
        );
      }

      await adminClient
        .from('profiles')
        .update({ failed_pin_attempts: nextAttempts, locked_until: null })
        .eq('id', profile.id);

      const remaining = MAX_PIN_ATTEMPTS - nextAttempts;
      return NextResponse.json(
        {
          error: `Wrong PIN. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before 15-minute lock.`,
        },
        { status: 401 }
      );
    }

    // Reset failed attempts on successful login
    await adminClient
      .from('profiles')
      .update({ failed_pin_attempts: 0, locked_until: null })
      .eq('id', profile.id);

    const sessionToken = await signSessionToken(profile.id, 'mr', MR_SESSION_MAX_AGE_SEC);
    const response = NextResponse.json({
      ok: true,
      user: {
        id: profile.id,
        name: profile.name,
        phone: profile.phone,
        role: profile.role,
      },
    });
    response.cookies.set(APP_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: MR_SESSION_MAX_AGE_SEC,
    });
    return response;
  } catch (err) {
    console.error('MR login error:', err);
    return NextResponse.json({ error: 'Unable to sign in. Please try again.' }, { status: 500 });
  }
}
