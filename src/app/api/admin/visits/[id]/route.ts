import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { validateVisitPayload } from '@/lib/validation';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const { id } = await context.params;
  const adminClient = createAdminServiceClient();

  try {
    const { data: existing } = await adminClient
      .from('visits')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'Visit not found.' }, { status: 404 });
    }

    const body = await request.json();
    const nextPerson = body.person_met !== undefined ? String(body.person_met).trim() : existing.person_met;
    const nextFirm = body.firm_name !== undefined ? String(body.firm_name).trim() : existing.firm_name;
    const nextPlace = body.place !== undefined ? String(body.place).trim() : existing.place;
    const nextType = body.visit_type !== undefined ? String(body.visit_type).trim() : existing.visit_type;
    const nextProd = body.is_productive !== undefined ? Boolean(body.is_productive) : existing.is_productive;
    const nextOrderRaw = body.order_value !== undefined ? body.order_value : existing.order_value;
    const nextNotes = body.notes !== undefined ? (String(body.notes).trim() || null) : existing.notes;

    const validation = validateVisitPayload({
      person_met: nextPerson,
      firm_name: nextFirm,
      place: nextPlace,
      visit_type: nextType,
      is_productive: nextProd,
      order_value: nextOrderRaw,
      has_photo: true,
      photo_required: false,
    });

    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const nextFields: Record<string, unknown> = {
      person_met: nextPerson,
      firm_name: nextFirm,
      place: nextPlace,
      visit_type: nextType,
      is_productive: nextProd,
      order_value: validation.normalizedOrderValue,
      notes: nextNotes,
    };

    const auditEntries: Record<string, unknown>[] = [];
    for (const [key, newVal] of Object.entries(nextFields)) {
      const oldVal = existing[key];
      const oldStr = oldVal === null || oldVal === undefined ? '' : String(oldVal);
      const newStr = newVal === null || newVal === undefined ? '' : String(newVal);
      if (oldStr !== newStr) {
        auditEntries.push({
          actor_id: auth.userId,
          actor_name: auth.profile.name,
          actor_role: 'admin',
          entity_type: 'visit',
          entity_id: id,
          action: 'admin_edit_visit',
          field_name: key,
          old_value: oldStr,
          new_value: newStr,
        });
      }
    }

    const { data: updated, error: updateErr } = await adminClient
      .from('visits')
      .update(nextFields)
      .eq('id', id)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    if (auditEntries.length > 0) {
      await adminClient.from('audit_logs').insert(auditEntries);
    }

    return NextResponse.json({ ok: true, visit: updated });
  } catch (err) {
    console.error('Admin visit edit error:', err);
    return NextResponse.json({ error: 'Failed to update visit.' }, { status: 500 });
  }
}
