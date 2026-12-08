import { NextResponse } from 'next/server';
import { requireAdmin, signPrivatePhotoPaths } from '@/lib/auth';
import { getISTDateString } from '@/lib/ist';
import { calculateDayTotals } from '@/lib/metrics';
import { createAdminServiceClient } from '@/lib/supabase/server';
import type { AdminMRStatus, Visit } from '@/lib/types';

const STATUS_ORDER: Record<AdminMRStatus, number> = {
  Working: 0,
  'Day closed': 1,
  Absent: 2,
};

export async function GET(request: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { searchParams } = new URL(request.url);
  const selectedDate = searchParams.get('date') || getISTDateString();
  const hqFilter = searchParams.get('hq') || '';
  const search = (searchParams.get('search') || '').trim().toLowerCase();

  const adminClient = createAdminServiceClient();

  const [mrsRes, hqsRes, dayLogsRes, visitsRes] = await Promise.all([
    adminClient
      .from('profiles')
      .select('id, name, phone, hq_id, is_active, hqs(name)')
      .eq('role', 'mr')
      .order('name'),
    adminClient.from('hqs').select('id, name, is_active').eq('is_active', true).order('name'),
    adminClient.from('day_logs').select('*').eq('log_date', selectedDate),
    adminClient
      .from('visits')
      .select('*')
      .eq('log_date', selectedDate)
      .order('server_time', { ascending: false }),
  ]);

  const allMRs = mrsRes.data ?? [];
  const dayLogs = dayLogsRes.data ?? [];
  const visits = visitsRes.data ?? [];

  const signedMap = await signPrivatePhotoPaths([
    ...dayLogs.map((d) => d.selfie_path as string | null),
    ...visits.map((v) => v.photo_path as string | null),
  ]);

  const dayLogByMr = new Map<string, (typeof dayLogs)[number]>();
  for (const dl of dayLogs) {
    dayLogByMr.set(dl.mr_id, dl);
  }

  const visitsByDayLog = new Map<string, Visit[]>();
  for (const v of visits) {
    const mapped: Visit = {
      ...v,
      order_value: Number(v.order_value ?? 0),
      photo_url: v.photo_path ? signedMap.get(v.photo_path) ?? null : null,
    };
    const arr = visitsByDayLog.get(v.day_log_id) ?? [];
    arr.push(mapped);
    visitsByDayLog.set(v.day_log_id, arr);
  }

  // Include active MRs, plus any inactive MR who actually has a day log on that historical date
  const relevantMRs = allMRs.filter((mr) => mr.is_active || dayLogByMr.has(mr.id));

  const fullRows = relevantMRs.map((mr) => {
    const hqObj = mr.hqs as unknown as { name: string } | null;
    const hqName = hqObj?.name ?? 'Unassigned';
    const dl = dayLogByMr.get(mr.id) ?? null;
    const mrVisits = dl ? visitsByDayLog.get(dl.id) ?? [] : [];
    const totals = calculateDayTotals(mrVisits);

    let status: AdminMRStatus = 'Absent';
    if (dl) {
      status = dl.status === 'closed' ? 'Day closed' : 'Working';
    }

    return {
      mrId: mr.id,
      name: mr.name,
      phone: mr.phone,
      hqId: mr.hq_id,
      hqName: dl?.hq_name || hqName,
      isActive: mr.is_active,
      status,
      startTime: dl?.start_time ?? null,
      endTime: dl?.end_time ?? null,
      tc: totals.tc,
      pc: totals.pc,
      pob: totals.pob,
      dayLog: dl
        ? {
            ...dl,
            selfie_url: dl.selfie_path ? signedMap.get(dl.selfie_path) ?? null : null,
          }
        : null,
      visits: mrVisits,
    };
  });

  // Summary cards across active MRs (filtered by HQ if selected, or all active MRs)
  const activeMRRows = fullRows.filter((r) => r.isActive);
  const summary = {
    totalActiveMRs: activeMRRows.length,
    presentCount: activeMRRows.filter((r) => r.status !== 'Absent').length,
    notStartedCount: activeMRRows.filter((r) => r.status === 'Absent').length,
    totalCalls: fullRows.reduce((sum, r) => sum + r.tc, 0),
    totalProductiveCalls: fullRows.reduce((sum, r) => sum + r.pc, 0),
    totalPob: Math.round(fullRows.reduce((sum, r) => sum + r.pob, 0) * 100) / 100,
  };

  // Apply HQ & Name search filters to the table
  const filteredRows = fullRows
    .filter((row) => {
      if (hqFilter && row.hqName !== hqFilter && row.hqId !== hqFilter) return false;
      if (search && !row.name.toLowerCase().includes(search)) return false;
      return true;
    })
    .sort((a, b) => {
      const statusDiff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      if (statusDiff !== 0) return statusDiff;
      return a.name.localeCompare(b.name);
    });

  return NextResponse.json({
    date: selectedDate,
    summary,
    rows: filteredRows,
    hqs: hqsRes.data ?? [],
  });
}
