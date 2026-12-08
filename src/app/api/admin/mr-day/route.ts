import { NextResponse } from 'next/server';
import { requireAdmin, signPrivatePhotoPaths } from '@/lib/auth';
import { getISTDateString } from '@/lib/ist';
import { calculateDayTotals } from '@/lib/metrics';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { searchParams } = new URL(request.url);
  const mrId = searchParams.get('mrId');
  const date = searchParams.get('date') || getISTDateString();

  if (!mrId) {
    return NextResponse.json({ error: 'mrId is required.' }, { status: 400 });
  }

  const adminClient = createAdminServiceClient();
  const { data: dayLog } = await adminClient
    .from('day_logs')
    .select('*')
    .eq('mr_id', mrId)
    .eq('log_date', date)
    .maybeSingle();

  if (!dayLog) {
    return NextResponse.json({
      date,
      dayLog: null,
      visits: [],
      totals: { tc: 0, pc: 0, pob: 0 },
      status: 'Absent',
    });
  }

  const { data: visitRows } = await adminClient
    .from('visits')
    .select('*')
    .eq('day_log_id', dayLog.id)
    .order('server_time', { ascending: false });

  const rows = visitRows ?? [];
  const signedMap = await signPrivatePhotoPaths([
    dayLog.selfie_path,
    ...rows.map((v) => v.photo_path as string | null),
  ]);

  const visits = rows.map((v) => ({
    ...v,
    order_value: Number(v.order_value ?? 0),
    photo_url: v.photo_path ? signedMap.get(v.photo_path) ?? null : null,
  }));

  const totals = calculateDayTotals(visits);

  return NextResponse.json({
    date,
    dayLog: {
      ...dayLog,
      selfie_url: dayLog.selfie_path ? signedMap.get(dayLog.selfie_path) ?? null : null,
    },
    visits,
    totals,
    status: dayLog.status === 'closed' ? 'Day closed' : 'Working',
  });
}
