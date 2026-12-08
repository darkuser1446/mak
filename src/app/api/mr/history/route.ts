import { NextResponse } from 'next/server';
import { requireMR, signPrivatePhotoPaths } from '@/lib/auth';
import { getISTDateString, shiftISTDate } from '@/lib/ist';
import { calculateDayTotals } from '@/lib/metrics';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const gate = await requireMR();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const { searchParams } = new URL(request.url);
  const days = Math.min(180, Math.max(1, Number(searchParams.get('days') || 60)));

  const todayDate = getISTDateString();
  const fromDate = shiftISTDate(todayDate, -(days - 1));
  const adminClient = createAdminServiceClient();

  const { data: dayLogs, error: logErr } = await adminClient
    .from('day_logs')
    .select('*')
    .eq('mr_id', auth.userId)
    .gte('log_date', fromDate)
    .order('log_date', { ascending: false });

  if (logErr) {
    return NextResponse.json({ error: logErr.message }, { status: 500 });
  }

  const logs = dayLogs ?? [];
  const logIds = logs.map((l) => l.id);

  let allVisits: Record<string, unknown>[] = [];
  if (logIds.length > 0) {
    const { data: visitRows } = await adminClient
      .from('visits')
      .select('*')
      .in('day_log_id', logIds)
      .eq('mr_id', auth.userId)
      .order('server_time', { ascending: false });

    const rows = visitRows ?? [];
    const signedMap = await signPrivatePhotoPaths(rows.map((v) => v.photo_path as string | null));
    allVisits = rows.map((v) => ({
      ...v,
      order_value: Number(v.order_value ?? 0),
      photo_url: v.photo_path ? signedMap.get(v.photo_path) ?? null : null,
    }));
  }

  const visitsByDay = new Map<string, Record<string, unknown>[]>();
  for (const v of allVisits) {
    const key = String(v.day_log_id);
    const list = visitsByDay.get(key) ?? [];
    list.push(v);
    visitsByDay.set(key, list);
  }

  const history = logs.map((log) => {
    const visits = visitsByDay.get(log.id) ?? [];
    const totals = calculateDayTotals(
      visits as { is_productive: boolean; order_value: number }[]
    );
    return {
      dayLog: log,
      visits,
      totals,
    };
  });

  return NextResponse.json({ history });
}
