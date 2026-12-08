import { NextResponse } from 'next/server';
import { requireMR, signPrivatePhotoPaths } from '@/lib/auth';
import { getISTDateString } from '@/lib/ist';
import { validateVisitPayload } from '@/lib/validation';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireMR();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const { id } = await context.params;
  const todayDate = getISTDateString();
  const adminClient = createAdminServiceClient();

  try {
    const { data: visit } = await adminClient
      .from('visits')
      .select('*, day_logs!inner(status, log_date)')
      .eq('id', id)
      .maybeSingle();

    if (!visit || visit.mr_id !== auth.userId) {
      return NextResponse.json({ error: 'Visit not found.' }, { status: 404 });
    }

    const parentDay = visit.day_logs as unknown as { status: string; log_date: string };
    if (parentDay.status !== 'open' || visit.log_date !== todayDate) {
      return NextResponse.json(
        { error: 'Visits can only be edited on the same day before closing.' },
        { status: 400 }
      );
    }

    const body = await request.json();
    const validation = validateVisitPayload({
      person_met: body.person_met ?? visit.person_met,
      firm_name: body.firm_name ?? visit.firm_name,
      place: body.place ?? visit.place,
      visit_type: body.visit_type ?? visit.visit_type,
      is_productive: body.is_productive ?? visit.is_productive,
      order_value: body.order_value ?? visit.order_value,
      has_photo: Boolean(visit.photo_path),
      photo_required: false,
    });

    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const { data: updated, error: updateErr } = await adminClient
      .from('visits')
      .update({
        person_met: String(body.person_met ?? visit.person_met).trim(),
        firm_name: String(body.firm_name ?? visit.firm_name).trim(),
        place: String(body.place ?? visit.place).trim(),
        visit_type: String(body.visit_type ?? visit.visit_type).trim(),
        is_productive: Boolean(body.is_productive ?? visit.is_productive),
        order_value: validation.normalizedOrderValue,
        notes: body.notes !== undefined ? (String(body.notes).trim() || null) : visit.notes,
      })
      .eq('id', id)
      .eq('mr_id', auth.userId)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    const signed = await signPrivatePhotoPaths([updated.photo_path]);
    return NextResponse.json({
      ok: true,
      visit: {
        ...updated,
        order_value: Number(updated.order_value ?? 0),
        photo_url: updated.photo_path ? signed.get(updated.photo_path) ?? null : null,
      },
    });
  } catch (err) {
    console.error('Update visit error:', err);
    return NextResponse.json({ error: 'Failed to update visit.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireMR();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const { id } = await context.params;
  const todayDate = getISTDateString();
  const adminClient = createAdminServiceClient();

  try {
    const { data: visit } = await adminClient
      .from('visits')
      .select('id, mr_id, log_date, photo_path, day_logs!inner(status)')
      .eq('id', id)
      .maybeSingle();

    if (!visit || visit.mr_id !== auth.userId) {
      return NextResponse.json({ error: 'Visit not found.' }, { status: 404 });
    }

    const parentDay = visit.day_logs as unknown as { status: string };
    if (parentDay.status !== 'open' || visit.log_date !== todayDate) {
      return NextResponse.json(
        { error: 'Visits can only be deleted on the same day before closing.' },
        { status: 400 }
      );
    }

    const { error: delErr } = await adminClient
      .from('visits')
      .delete()
      .eq('id', id)
      .eq('mr_id', auth.userId);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    if (visit.photo_path) {
      await adminClient.storage.from('visit-photos').remove([visit.photo_path]);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Delete visit error:', err);
    return NextResponse.json({ error: 'Failed to delete visit.' }, { status: 500 });
  }
}
