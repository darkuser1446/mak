import { NextResponse } from 'next/server';
import { requireMR, signPrivatePhotoPaths } from '@/lib/auth';
import { getISTDateString } from '@/lib/ist';
import { calculateDayTotals } from '@/lib/metrics';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function GET() {
  const gate = await requireMR();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const todayDate = getISTDateString();
  const adminClient = createAdminServiceClient();

  const [dayLogRes, workingAreasRes, settingsRes] = await Promise.all([
    adminClient
      .from('day_logs')
      .select('*')
      .eq('mr_id', auth.userId)
      .eq('log_date', todayDate)
      .maybeSingle(),
    adminClient
      .from('working_areas')
      .select('id, name, hq_id, is_active')
      .eq('is_active', true)
      .order('name'),
    adminClient.from('app_settings').select('key, value').eq('key', 'photo_required').maybeSingle(),
  ]);

  const dayLog = dayLogRes.data ?? null;
  let visits: Record<string, unknown>[] = [];

  if (dayLog) {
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

    visits = rows.map((v) => ({
      ...v,
      order_value: Number(v.order_value ?? 0),
      photo_url: v.photo_path ? signedMap.get(v.photo_path) ?? null : null,
    }));
  }

  const totals = calculateDayTotals(
    visits as { is_productive: boolean; order_value: number }[]
  );

  const photoRequired = settingsRes.data?.value !== false;

  return NextResponse.json({
    profile: auth.profile,
    todayDate,
    dayLog,
    visits,
    totals,
    workingAreas: workingAreasRes.data ?? [],
    photoRequired,
  });
}
