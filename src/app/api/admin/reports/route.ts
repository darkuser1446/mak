import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { requireAdmin, signPrivatePhotoPaths } from '@/lib/auth';
import { formatISTDateDisplay, formatISTTime, getISTDateString } from '@/lib/ist';
import { buildGoogleMapsUrl } from '@/lib/location';
import { calculateDayTotals } from '@/lib/metrics';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { searchParams, origin } = new URL(request.url);
  const today = getISTDateString();
  const from = searchParams.get('from') || today;
  const to = searchParams.get('to') || today;
  const hq = searchParams.get('hq') || '';
  const mrId = searchParams.get('mrId') || '';
  const reportType = searchParams.get('type') === 'visit' ? 'visit' : 'day';
  const format = searchParams.get('format') === 'xlsx' ? 'xlsx' : 'json';

  const adminClient = createAdminServiceClient();

  let dlQuery = adminClient
    .from('day_logs')
    .select('*, profiles!day_logs_mr_id_fkey(id, name, phone, hq_id)')
    .gte('log_date', from)
    .lte('log_date', to)
    .order('log_date', { ascending: false });

  if (mrId) dlQuery = dlQuery.eq('mr_id', mrId);
  if (hq) dlQuery = dlQuery.eq('hq_name', hq);

  const { data: dayLogs, error: dlErr } = await dlQuery;
  if (dlErr) {
    return NextResponse.json({ error: dlErr.message }, { status: 500 });
  }

  const logs = dayLogs ?? [];
  const logIds = logs.map((l) => l.id);

  let visits: Record<string, unknown>[] = [];
  if (logIds.length > 0) {
    const { data: visitRows } = await adminClient
      .from('visits')
      .select('*')
      .in('day_log_id', logIds)
      .order('server_time', { ascending: true });
    visits = visitRows ?? [];
  }

  const signedMap = await signPrivatePhotoPaths(visits.map((v) => v.photo_path as string | null));

  const visitsByDayLog = new Map<string, Record<string, unknown>[]>();
  const dayLogById = new Map<string, (typeof logs)[number]>();
  for (const dl of logs) {
    dayLogById.set(dl.id, dl);
  }
  for (const v of visits) {
    const id = String(v.day_log_id);
    const list = visitsByDayLog.get(id) ?? [];
    list.push(v);
    visitsByDayLog.set(id, list);
  }

  if (reportType === 'day') {
    const rows = logs.map((dl) => {
      const mrProfile = dl.profiles as unknown as { name: string; phone: string | null } | null;
      const dayVisits = visitsByDayLog.get(dl.id) ?? [];
      const totals = calculateDayTotals(
        dayVisits as { is_productive: boolean; order_value: number }[]
      );
      return {
        id: dl.id,
        date: dl.log_date,
        mrId: dl.mr_id,
        mrName: mrProfile?.name ?? 'Unknown MR',
        hq: dl.hq_name,
        area: Array.isArray(dl.working_areas) ? dl.working_areas.join(', ') : '',
        jointWorking: dl.joint_working ?? '',
        startTime: dl.start_time,
        endTime: dl.end_time,
        status: dl.status === 'closed' ? 'Day closed' : 'Working',
        tc: totals.tc,
        pc: totals.pc,
        pob: totals.pob,
      };
    });

    const grandTotals = {
      tc: rows.reduce((s, r) => s + r.tc, 0),
      pc: rows.reduce((s, r) => s + r.pc, 0),
      pob: Math.round(rows.reduce((s, r) => s + r.pob, 0) * 100) / 100,
    };

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Day-Level Report');

      sheet.columns = [
        { header: 'Date', key: 'date', width: 14 },
        { header: 'MR', key: 'mrName', width: 22 },
        { header: 'HQ', key: 'hq', width: 20 },
        { header: 'Working Area', key: 'area', width: 26 },
        { header: 'Joint Working', key: 'jointWorking', width: 20 },
        { header: 'Start', key: 'start', width: 12 },
        { header: 'End', key: 'end', width: 12 },
        { header: 'TC', key: 'tc', width: 10 },
        { header: 'PC', key: 'pc', width: 10 },
        { header: 'POB (INR)', key: 'pob', width: 14 },
        { header: 'Status', key: 'status', width: 12 },
      ];

      sheet.getRow(1).font = { bold: true };

      for (const r of rows) {
        sheet.addRow({
          date: formatISTDateDisplay(r.date),
          mrName: r.mrName,
          hq: r.hq,
          area: r.area,
          jointWorking: r.jointWorking || '—',
          start: formatISTTime(r.startTime),
          end: formatISTTime(r.endTime),
          tc: r.tc,
          pc: r.pc,
          pob: r.pob,
          status: r.status,
        });
      }

      const totalRow = sheet.addRow({
        date: 'TOTAL',
        mrName: '',
        hq: '',
        area: '',
        jointWorking: '',
        start: '',
        end: '',
        tc: grandTotals.tc,
        pc: grandTotals.pc,
        pob: grandTotals.pob,
        status: '',
      });
      totalRow.font = { bold: true };

      const buffer = await workbook.xlsx.writeBuffer();
      return new NextResponse(Buffer.from(buffer), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="mr-day-report-${from}-to-${to}.xlsx"`,
        },
      });
    }

    return NextResponse.json({ type: 'day', rows, grandTotals });
  }

  // Visit-level report
  const visitRows = visits.map((v) => {
    const dl = dayLogById.get(String(v.day_log_id));
    const mrProfile = dl?.profiles as unknown as { name: string } | null;
    const lat = v.lat !== null && v.lat !== undefined ? Number(v.lat) : null;
    const lng = v.lng !== null && v.lng !== undefined ? Number(v.lng) : null;
    const mapLink = buildGoogleMapsUrl(lat, lng) || '';
    const photoPath = v.photo_path ? String(v.photo_path) : null;
    const photoLink = photoPath
      ? `${origin}/api/admin/photo?path=${encodeURIComponent(photoPath)}`
      : '';

    return {
      id: String(v.id),
      date: String(v.log_date),
      mrName: mrProfile?.name ?? 'Unknown MR',
      hq: dl?.hq_name ?? '',
      time: String(v.server_time),
      personMet: String(v.person_met),
      firmName: String(v.firm_name),
      place: String(v.place),
      visitType: String(v.visit_type),
      isProductive: Boolean(v.is_productive),
      orderValue: Number(v.order_value ?? 0),
      notes: v.notes ? String(v.notes) : '',
      locationLabel: String(v.location_label ?? 'not captured'),
      mapLink,
      photoLink,
      photoUrl: photoPath ? signedMap.get(photoPath) ?? null : null,
    };
  });

  const visitTotals = calculateDayTotals(
    visitRows.map((r) => ({ is_productive: r.isProductive, order_value: r.orderValue }))
  );

  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Visit-Level Report');

    sheet.columns = [
      { header: 'Date', key: 'date', width: 14 },
      { header: 'MR', key: 'mrName', width: 20 },
      { header: 'HQ', key: 'hq', width: 18 },
      { header: 'Time', key: 'time', width: 12 },
      { header: 'Person Met', key: 'personMet', width: 20 },
      { header: 'Firm / Shop', key: 'firmName', width: 24 },
      { header: 'Place', key: 'place', width: 18 },
      { header: 'Type', key: 'visitType', width: 12 },
      { header: 'Productive', key: 'productive', width: 12 },
      { header: 'Order Value (INR)', key: 'orderValue', width: 16 },
      { header: 'Notes', key: 'notes', width: 24 },
      { header: 'Location', key: 'locationLabel', width: 28 },
      { header: 'Map Link', key: 'mapLink', width: 34 },
      { header: 'Photo Link', key: 'photoLink', width: 34 },
    ];
    sheet.getRow(1).font = { bold: true };

    for (const r of visitRows) {
      sheet.addRow({
        date: formatISTDateDisplay(r.date),
        mrName: r.mrName,
        hq: r.hq,
        time: formatISTTime(r.time),
        personMet: r.personMet,
        firmName: r.firmName,
        place: r.place,
        visitType: r.visitType,
        productive: r.isProductive ? 'Yes' : 'No',
        orderValue: r.orderValue,
        notes: r.notes,
        locationLabel: r.locationLabel,
        mapLink: r.mapLink,
        photoLink: r.photoLink,
      });
    }

    const totalRow = sheet.addRow({
      date: 'TOTAL',
      mrName: `TC: ${visitTotals.tc}`,
      hq: `PC: ${visitTotals.pc}`,
      time: '',
      personMet: '',
      firmName: '',
      place: '',
      visitType: '',
      productive: visitTotals.pc,
      orderValue: visitTotals.pob,
      notes: '',
      locationLabel: '',
      mapLink: '',
      photoLink: '',
    });
    totalRow.font = { bold: true };

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="mr-visit-report-${from}-to-${to}.xlsx"`,
      },
    });
  }

  return NextResponse.json({ type: 'visit', rows: visitRows, grandTotals: visitTotals });
}
