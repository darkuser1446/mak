'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, ExternalLink, Loader2, Search, X } from 'lucide-react';
import { AdminNav } from '@/components/AdminNav';
import { formatISTDateDisplay, formatISTTime, getISTDateString } from '@/lib/ist';
import { formatCurrencyINR } from '@/lib/metrics';
import type { HQ } from '@/lib/types';

interface MROption {
  id: string;
  name: string;
  hq_name: string;
  is_active: boolean;
}

interface DayReportRow {
  id: string;
  date: string;
  mrId: string;
  mrName: string;
  hq: string;
  area: string;
  jointWorking: string;
  startTime: string;
  endTime: string | null;
  status: string;
  tc: number;
  pc: number;
  pob: number;
}

interface VisitReportRow {
  id: string;
  date: string;
  mrName: string;
  hq: string;
  time: string;
  personMet: string;
  firmName: string;
  place: string;
  visitType: string;
  isProductive: boolean;
  orderValue: number;
  notes: string;
  locationLabel: string;
  mapLink: string;
  photoLink: string;
  photoUrl: string | null;
}

export default function AdminReportsPage() {
  const today = getISTDateString();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [hq, setHq] = useState('');
  const [mrId, setMrId] = useState('');
  const [reportType, setReportType] = useState<'day' | 'visit'>('day');

  const [hqs, setHqs] = useState<HQ[]>([]);
  const [mrs, setMrs] = useState<MROption[]>([]);
  const [loading, setLoading] = useState(true);
  const [dayRows, setDayRows] = useState<DayReportRow[]>([]);
  const [visitRows, setVisitRows] = useState<VisitReportRow[]>([]);
  const [totals, setTotals] = useState({ tc: 0, pc: 0, pob: 0 });
  const [photoModal, setPhotoModal] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/admin/mrs')
      .then((r) => r.json())
      .then((j) => {
        setMrs(j.mrs ?? []);
        setHqs(j.hqs ?? []);
      });
  }, []);

  const fetchReport = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        from,
        to,
        type: reportType,
        format: 'json',
      });
      if (hq) params.set('hq', hq);
      if (mrId) params.set('mrId', mrId);

      const res = await fetch(`/api/admin/reports?${params.toString()}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json.type === 'visit') {
          setVisitRows(json.rows ?? []);
        } else {
          setDayRows(json.rows ?? []);
        }
        setTotals(json.grandTotals ?? { tc: 0, pc: 0, pob: 0 });
      }
    } finally {
      setLoading(false);
    }
  }, [from, hq, mrId, reportType, to]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  function getExcelUrl() {
    const params = new URLSearchParams({
      from,
      to,
      type: reportType,
      format: 'xlsx',
    });
    if (hq) params.set('hq', hq);
    if (mrId) params.set('mrId', mrId);
    return `/api/admin/reports?${params.toString()}`;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AdminNav />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Reports &amp; Excel Export</h1>
            <p className="text-sm text-slate-500">
              Filter by date range, HQ, and MR. Exported Excel matches screen totals exactly.
            </p>
          </div>

          <a
            href={getExcelUrl()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-xs"
          >
            <Download className="w-4 h-4" />
            Export to Excel (.xlsx)
          </a>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">From Date</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">To Date</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">HQ</label>
            <select
              value={hq}
              onChange={(e) => setHq(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            >
              <option value="">All HQs</option>
              {hqs.map((h) => (
                <option key={h.id} value={h.name}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">MR</label>
            <select
              value={mrId}
              onChange={(e) => setMrId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            >
              <option value="">All MRs</option>
              {mrs.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {!m.is_active ? '(Inactive)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Report Type</label>
            <div className="inline-flex rounded-xl border border-slate-300 overflow-hidden">
              <button
                type="button"
                onClick={() => setReportType('day')}
                className={`px-3.5 py-2 text-sm font-medium ${
                  reportType === 'day' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
                }`}
              >
                Day-level
              </button>
              <button
                type="button"
                onClick={() => setReportType('visit')}
                className={`px-3.5 py-2 text-sm font-medium ${
                  reportType === 'visit' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
                }`}
              >
                Visit-level
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchReport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800"
          >
            <Search className="w-4 h-4" /> Apply
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-3 gap-3 max-w-lg">
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-xs text-slate-500">Total Calls (TC)</div>
            <div className="text-xl font-bold text-slate-900">{totals.tc}</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-xs text-slate-500">Productive (PC)</div>
            <div className="text-xl font-bold text-emerald-700">{totals.pc}</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-xs text-slate-500">Total POB ₹</div>
            <div className="text-xl font-bold text-teal-800">₹{formatCurrencyINR(totals.pob)}</div>
          </div>
        </div>

        {/* Result Table */}
        <div className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            {loading ? (
              <div className="py-12 text-center text-slate-500 text-sm">
                <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                Loading report…
              </div>
            ) : reportType === 'day' ? (
              <table className="w-full text-sm text-left data-grid">
                <thead className="bg-slate-100 text-xs uppercase text-slate-700">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">MR</th>
                    <th className="px-4 py-3">HQ</th>
                    <th className="px-4 py-3">Working Area</th>
                    <th className="px-4 py-3">Start</th>
                    <th className="px-4 py-3">End</th>
                    <th className="px-4 py-3">TC</th>
                    <th className="px-4 py-3">PC</th>
                    <th className="px-4 py-3">POB ₹</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dayRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                        No records found for selected filters.
                      </td>
                    </tr>
                  ) : (
                    dayRows.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap">
                          {formatISTDateDisplay(r.date)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                          {r.mrName}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{r.hq}</td>
                        <td className="px-4 py-3">{r.area}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatISTTime(r.startTime)}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatISTTime(r.endTime)}</td>
                        <td className="px-4 py-3 font-semibold">{r.tc}</td>
                        <td className="px-4 py-3 font-semibold text-emerald-700">{r.pc}</td>
                        <td className="px-4 py-3 font-semibold text-teal-800 whitespace-nowrap">
                          ₹{formatCurrencyINR(r.pob)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {dayRows.length > 0 && (
                  <tfoot className="bg-slate-100 border-t border-slate-200 font-bold">
                    <tr>
                      <td className="px-4 py-3" colSpan={6}>
                        Total
                      </td>
                      <td className="px-4 py-3">{totals.tc}</td>
                      <td className="px-4 py-3 text-emerald-700">{totals.pc}</td>
                      <td className="px-4 py-3 text-teal-800">₹{formatCurrencyINR(totals.pob)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            ) : (
              <table className="w-full text-sm text-left data-grid">
                <thead className="bg-slate-100 text-xs uppercase text-slate-700">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">MR</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Person Met</th>
                    <th className="px-4 py-3">Firm / Shop</th>
                    <th className="px-4 py-3">Place</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Productive</th>
                    <th className="px-4 py-3">POB ₹</th>
                    <th className="px-4 py-3">Map</th>
                    <th className="px-4 py-3">Photo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visitRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                        No visits found for selected filters.
                      </td>
                    </tr>
                  ) : (
                    visitRows.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap">
                          {formatISTDateDisplay(v.date)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                          {v.mrName}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatISTTime(v.time)}</td>
                        <td className="px-4 py-3">{v.personMet}</td>
                        <td className="px-4 py-3">{v.firmName}</td>
                        <td className="px-4 py-3">{v.place}</td>
                        <td className="px-4 py-3">{v.visitType}</td>
                        <td className="px-4 py-3">
                          {v.isProductive ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-bold">
                              Yes
                            </span>
                          ) : (
                            'No'
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold text-teal-800 whitespace-nowrap">
                          ₹{formatCurrencyINR(v.orderValue)}
                        </td>
                        <td className="px-4 py-3">
                          {v.mapLink ? (
                            <a
                              href={v.mapLink}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-teal-700 hover:underline text-xs"
                            >
                              Map <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {v.photoUrl ? (
                            <button
                              type="button"
                              onClick={() => setPhotoModal(v.photoUrl)}
                              className="text-teal-700 hover:underline text-xs font-medium"
                            >
                              View
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {visitRows.length > 0 && (
                  <tfoot className="bg-slate-100 font-bold">
                    <tr>
                      <td className="px-4 py-3" colSpan={7}>
                        Total ({totals.tc} calls)
                      </td>
                      <td className="px-4 py-3 text-emerald-700">{totals.pc}</td>
                      <td className="px-4 py-3 text-teal-800 whitespace-nowrap">
                        ₹{formatCurrencyINR(totals.pob)}
                      </td>
                      <td className="px-4 py-3" colSpan={2} />
                    </tr>
                  </tfoot>
                )}
              </table>
            )}
          </div>
        </div>
      </main>

      {photoModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPhotoModal(null)}
        >
          <div className="relative max-w-2xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPhotoModal(null)}
              className="absolute -top-10 right-0 text-white p-2"
            >
              <X className="w-6 h-6" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoModal}
              alt="Visit photo"
              className="w-full max-h-[82vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
