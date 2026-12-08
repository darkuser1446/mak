import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { deriveInternalPinPassword } from '@/lib/pin';
import { isValidIndianMobile, isValidPin, normalizePhone, phoneToAuthEmail } from '@/lib/validation';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { searchParams } = new URL(request.url);
  const includeAll = searchParams.get('include') === 'all';
  const adminClient = createAdminServiceClient();

  if (!includeAll) {
    const [mrsRes, hqsRes] = await Promise.all([
      adminClient
        .from('profiles')
        .select('id, name, phone, email, hq_id, is_active, locked_until, failed_pin_attempts, created_at, hqs(name)')
        .eq('role', 'mr')
        .order('is_active', { ascending: false })
        .order('name'),
      adminClient.from('hqs').select('id, name, is_active').order('name'),
    ]);

    const mrs = (mrsRes.data ?? []).map((m) => {
      const hqObj = m.hqs as unknown as { name: string } | null;
      return {
        ...m,
        hq_name: hqObj?.name ?? 'Unassigned',
      };
    });

    return NextResponse.json({ mrs, hqs: hqsRes.data ?? [] });
  }

  const [mrsRes, hqsRes, areasRes, settingRes, auditRes] = await Promise.all([
    adminClient
      .from('profiles')
      .select('id, name, phone, email, hq_id, is_active, locked_until, failed_pin_attempts, created_at, hqs(name)')
      .eq('role', 'mr')
      .order('is_active', { ascending: false })
      .order('name'),
    adminClient.from('hqs').select('id, name, is_active').order('name'),
    adminClient.from('working_areas').select('*, hqs(name)').order('name'),
    adminClient.from('app_settings').select('*').eq('key', 'photo_required').maybeSingle(),
    adminClient.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100),
  ]);

  const mrs = (mrsRes.data ?? []).map((m) => {
    const hqObj = m.hqs as unknown as { name: string } | null;
    return {
      ...m,
      hq_name: hqObj?.name ?? 'Unassigned',
    };
  });

  const workingAreas = (areasRes.data ?? []).map((a) => {
    const hqObj = a.hqs as unknown as { name: string } | null;
    return { ...a, hq_name: hqObj?.name ?? null };
  });

  return NextResponse.json({
    mrs,
    hqs: hqsRes.data ?? [],
    workingAreas,
    photoRequired: settingRes.data?.value !== false,
    auditLogs: auditRes.data ?? [],
  });
}

export async function POST(request: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const adminClient = createAdminServiceClient();

  try {
    const body = await request.json();
    const name = String(body?.name ?? '').trim();
    const phone = normalizePhone(String(body?.phone ?? ''));
    const hqId = String(body?.hq_id ?? '').trim();
    const pin = String(body?.pin ?? '').trim();

    if (!name) {
      return NextResponse.json({ error: 'Name is required.' }, { status: 400 });
    }
    if (!isValidIndianMobile(phone)) {
      return NextResponse.json({ error: 'Valid 10-digit mobile number is required.' }, { status: 400 });
    }
    if (!hqId) {
      return NextResponse.json({ error: 'HQ is required.' }, { status: 400 });
    }
    if (!isValidPin(pin)) {
      return NextResponse.json({ error: 'Initial 4-digit PIN is required.' }, { status: 400 });
    }

    const { data: existingPhone } = await adminClient
      .from('profiles')
      .select('id')
      .eq('phone', phone)
      .maybeSingle();

    if (existingPhone) {
      return NextResponse.json(
        { error: 'An MR with this mobile number already exists.' },
        { status: 409 }
      );
    }

    const fakeEmail = phoneToAuthEmail(phone);
    const password = deriveInternalPinPassword(pin);

    const { data: createdAuth, error: authErr } = await adminClient.auth.admin.createUser({
      email: fakeEmail,
      password,
      email_confirm: true,
      user_metadata: { role: 'mr', name },
    });

    if (authErr || !createdAuth.user) {
      return NextResponse.json(
        { error: authErr?.message || 'Failed to create MR auth account.' },
        { status: 500 }
      );
    }

    const { data: profile, error: profErr } = await adminClient
      .from('profiles')
      .insert({
        id: createdAuth.user.id,
        company_id: auth.profile.company_id,
        role: 'mr',
        name,
        phone,
        email: fakeEmail,
        hq_id: hqId,
        is_active: true,
      })
      .select('*, hqs(name)')
      .single();

    if (profErr) {
      await adminClient.auth.admin.deleteUser(createdAuth.user.id);
      return NextResponse.json({ error: profErr.message }, { status: 500 });
    }

    await adminClient.from('audit_logs').insert({
      actor_id: auth.userId,
      actor_name: auth.profile.name,
      actor_role: 'admin',
      entity_type: 'profile',
      entity_id: profile.id,
      action: 'create_mr',
      field_name: 'profile',
      old_value: null,
      new_value: `${name} (${phone})`,
    });

    const hqObj = profile.hqs as unknown as { name: string } | null;
    return NextResponse.json(
      { ok: true, mr: { ...profile, hq_name: hqObj?.name ?? '' } },
      { status: 201 }
    );
  } catch (err) {
    console.error('Create MR error:', err);
    return NextResponse.json({ error: 'Failed to create MR.' }, { status: 500 });
  }
}
