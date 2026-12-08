import { NextResponse } from 'next/server';
import { requireMR } from '@/lib/auth';
import { getISTDateString } from '@/lib/ist';
import { formatReadableLocation } from '@/lib/location';
import { calculateDayTotals } from '@/lib/metrics';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const gate = await requireMR();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const todayDate = getISTDateString();
  const adminClient = createAdminServiceClient();

  try {
    const body = await request.json().catch(() => ({}));
    const remarks = body?.remarks ? String(body.remarks).trim() : null;
    const lat = typeof body?.lat === 'number' ? body.lat : null;
    const lng = typeof body?.lng === 'number' ? body.lng : null;
    const accuracyM = typeof body?.accuracy_m === 'number' ? body.accuracy_m : null;

    const { data: dayLog } = await adminClient
      .from('day_logs')
      .select('*')
      .eq('mr_id', auth.userId)
      .eq('log_date', todayDate)
      .maybeSingle();

    if (!dayLog) {
      return NextResponse.json({ error: 'No day started for today.' }, { status: 400 });
    }

    if (dayLog.status === 'closed') {
      return NextResponse.json({ error: 'Day is already closed.' }, { status: 400 });
    }

    const { data: visits } = await adminClient
      .from('visits')
      .select('is_productive, order_value')
      .eq('day_log_id', dayLog.id);

    const totals = calculateDayTotals(
      (visits ?? []) as { is_productive: boolean; order_value: number }[]
    );

    const endLocationLabel = formatReadableLocation(lat, lng, accuracyM);

    const { data: updated, error: updateErr } = await adminClient
      .from('day_logs')
      .update({
        status: 'closed',
        end_time: new Date().toISOString(),
        end_lat: lat,
        end_lng: lng,
        end_accuracy_m: accuracyM,
        end_location_label: endLocationLabel,
        remarks,
      })
      .eq('id', dayLog.id)
      .eq('mr_id', auth.userId)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, dayLog: updated, totals });
  } catch (err) {
    console.error('End day error:', err);
    return NextResponse.json({ error: 'Failed to close day.' }, { status: 500 });
  }
}
