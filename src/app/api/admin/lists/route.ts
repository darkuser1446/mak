import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const adminClient = createAdminServiceClient();
  const [hqsRes, areasRes, settingRes] = await Promise.all([
    adminClient.from('hqs').select('*').order('name'),
    adminClient.from('working_areas').select('*, hqs(name)').order('name'),
    adminClient.from('app_settings').select('*').eq('key', 'photo_required').maybeSingle(),
  ]);

  return NextResponse.json({
    hqs: hqsRes.data ?? [],
    workingAreas: (areasRes.data ?? []).map((a) => {
      const hqObj = a.hqs as unknown as { name: string } | null;
      return { ...a, hq_name: hqObj?.name ?? null };
    }),
    photoRequired: settingRes.data?.value !== false,
  });
}

export async function POST(request: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const adminClient = createAdminServiceClient();

  try {
    const body = await request.json();
    const kind = body?.kind as 'hq' | 'working_area';
    const name = String(body?.name ?? '').trim();

    if (!name) {
      return NextResponse.json({ error: 'Name is required.' }, { status: 400 });
    }

    if (kind === 'hq') {
      const { data, error } = await adminClient
        .from('hqs')
        .insert({ company_id: auth.profile.company_id, name, is_active: true })
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, item: data }, { status: 201 });
    }

    if (kind === 'working_area') {
      const hqId = body?.hq_id ? String(body.hq_id) : null;
      const { data, error } = await adminClient
        .from('working_areas')
        .insert({ company_id: auth.profile.company_id, name, hq_id: hqId, is_active: true })
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, item: data }, { status: 201 });
    }

    return NextResponse.json({ error: 'Invalid list kind.' }, { status: 400 });
  } catch (err) {
    console.error('Create list item error:', err);
    return NextResponse.json({ error: 'Failed to create item.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const adminClient = createAdminServiceClient();

  try {
    const body = await request.json();

    if (body?.kind === 'setting' && body?.key === 'photo_required') {
      const val = Boolean(body.value);
      const { data: prev } = await adminClient
        .from('app_settings')
        .select('value')
        .eq('key', 'photo_required')
        .maybeSingle();

      const { error } = await adminClient
        .from('app_settings')
        .upsert({ key: 'photo_required', value: val, updated_at: new Date().toISOString() });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      await adminClient.from('audit_logs').insert({
        actor_id: auth.userId,
        actor_name: auth.profile.name,
        actor_role: 'admin',
        entity_type: 'setting',
        entity_id: auth.userId,
        action: 'update_setting',
        field_name: 'photo_required',
        old_value: String(prev?.value ?? true),
        new_value: String(val),
      });

      return NextResponse.json({ ok: true, photoRequired: val });
    }

    const kind = body?.kind as 'hq' | 'working_area';
    const id = String(body?.id ?? '');
    if (!id) return NextResponse.json({ error: 'ID is required.' }, { status: 400 });

    const table = kind === 'hq' ? 'hqs' : 'working_areas';
    const updates: Record<string, unknown> = {};
    if (body.is_active !== undefined) updates.is_active = Boolean(body.is_active);
    if (body.name !== undefined && String(body.name).trim()) updates.name = String(body.name).trim();

    const { data, error } = await adminClient
      .from(table)
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, item: data });
  } catch (err) {
    console.error('Update list item error:', err);
    return NextResponse.json({ error: 'Failed to update item.' }, { status: 500 });
  }
}
