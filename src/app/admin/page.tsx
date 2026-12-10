'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { AdminNav } from '@/components/AdminNav';
import {
  formatISTDateDisplay,
  formatISTTime,
  getISTDateString,
  getYesterdayISTDateString,
  shiftISTDate,
} from '@/lib/ist';
import { buildGoogleMapsUrl } from '@/lib/location';
import { formatCurrencyINR } from '@/lib/metrics';
import type { AdminMRStatus, DayLog, HQ, Visit, VisitType } from '@/lib/types';
import { VISIT_TYPES } from '@/lib/validation';

interface DashboardMRRow {
  mrId: string;
  name: string;
  phone: string | null;
  hqId: string | null;
  hqName: string;
  isActive: boolean;
  status: AdminMRStatus;
  startTime: string | null;
  endTime: string | null;
  tc: number;
  pc: number;
  pob: number;
  dayLog: (DayLog & { selfie_url?: string | null }) | null;
  visits: Visit[];
}

interface DashboardResponse {
  date: string;
  summary: {
    totalActiveMRs: number;
    presentCount: number;
    notStartedCount: number;
    totalCalls: number;
    totalProductiveCalls: number;
    totalPob: number;
  };
  rows: DashboardMRRow[];
  hqs: HQ[];
}

interface RowHistoryOverride {
  date: string;
  loading: boolean;
  dayLog: (DayLog & { selfie_url?: string | null }) | null;
  visits: Visit[];
  totals: { tc: number; pc: number; pob: number };
  status: AdminMRStatus;
}

type SortKey = 'default' | 'name' | 'hqName' | 'startTime' | 'tc' | 'pc' | 'pob' | 'status';

export default function AdminDashboardPage() {
  const [selectedDate, setSelectedDate] = useState(getISTDateString());
  const [hqFilter, setHqFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [expandedMrId, setExpandedMrId] = useState<string | null>(null);
  const [rowOverrides, setRowOverrides] = useState<Record<string, RowHistoryOverride>>({});
  const [sortKey, setSortKey] = useState<SortKey>('default');
  const [sortAsc, setSortAsc] = useState(true);
  const [photoModal, setPhotoModal] = useState<string | null>(null);

  // Admin edit visit modal
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);
  const [editPerson, setEditPerson] = useState('');
  const [editFirm, setEditFirm] = useState('');
  const [editPlace, setEditPlace] = useState('');
  const [editType, setEditType] = useState<VisitType>('Chemist');
  const [editProd, setEditProd] = useState(false);
  const [editOrderVal, setEditOrderVal] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const params = new URLSearchParams({ date: selectedDate });
      if (hqFilter) params.set('hq', hqFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await fetch(`/api/admin/dashboard?${params.toString()}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const json: DashboardResponse = await res.json();
        setData(json);
        setRowOverrides({});
      }
    } finally {
      setLoading(false);
    }
  }, [hqFilter, search, selectedDate]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function loadMrDateInRow(mrId: string, date: string) {
    setRowOverrides((prev) => ({
      ...prev,
      [mrId]: {
        date,
        loading: true,
        dayLog: prev[mrId]?.dayLog ?? null,
        visits: prev[mrId]?.visits ?? [],
        totals: prev[mrId]?.totals ?? { tc: 0, pc: 0, pob: 0 },
        status: prev[mrId]?.status ?? 'Absent',
      },
    }));

    const res = await fetch(`/api/admin/mr-day?mrId=${encodeURIComponent(mrId)}&date=${date}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const json = await res.json();
      setRowOverrides((prev) => ({
        ...prev,
        [mrId]: {
          date,
          loading: false,
          dayLog: json.dayLog,
          visits: json.visits,
          totals: json.totals,
          status: json.status,
        },
      }));
    }
  }

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  const sortedRows = useMemo(() => {
    const rows = [...(data?.rows ?? [])];
    if (sortKey === 'default') return rows;
    const dir = sortAsc ? 1 : -1;
    return rows.sort((a, b) => {
      switch (sortKey) {
        case 'name':
          return a.name.localeCompare(b.name) * dir;
        case 'hqName':
          return a.hqName.localeCompare(b.hqName) * dir;
        case 'startTime':
          return (a.startTime || '9999').localeCompare(b.startTime || '9999') * dir;
        case 'tc':
          return (a.tc - b.tc) * dir;
        case 'pc':
          return (a.pc - b.pc) * dir;
        case 'pob':
          return (a.pob - b.pob) * dir;
        case 'status':
          return a.status.localeCompare(b.status) * dir;
        default:
          return 0;
      }
    });
  }, [data?.rows, sortAsc, sortKey]);

  const tableTotals = useMemo(
    () => ({
      tc: sortedRows.reduce((s, r) => s + r.tc, 0),
      pc: sortedRows.reduce((s, r) => s + r.pc, 0),
      pob: Math.round(sortedRows.reduce((s, r) => s + r.pob, 0) * 100) / 100,
    }),
    [sortedRows]
  );

  function openAdminEditVisit(v: Visit) {
    setEditingVisit(v);
    setEditPerson(v.person_met);
    setEditFirm(v.firm_name);
    setEditPlace(v.place);
    setEditType(v.visit_type);
    setEditProd(v.is_productive);
    setEditOrderVal(v.is_productive ? String(v.order_value) : '');
    setEditNotes(v.notes ?? '');
  }

  async function saveAdminEditVisit() {
    if (!editingVisit) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/visits/${editingVisit.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          person_met: editPerson,
          firm_name: editFirm,
          place: editPlace,
          visit_type: editType,
          is_productive: editProd,
          order_value: editProd ? Number(editOrderVal) : 0,
          notes: editNotes,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || 'Failed to update visit.');
        return;
      }
      const mrId = editingVisit.mr_id;
      const override = rowOverrides[mrId];
      setEditingVisit(null);
      await loadDashboard();
      if (override) {
        await loadMrDateInRow(mrId, override.date);
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function reopenDay(dayLogId: string, mrId: string) {
    if (!confirm('Reopen this closed day so the MR can add/edit visits?')) return;
    const res = await fetch(`/api/admin/day-logs/${dayLogId}/reopen`, { method: 'POST' });
    if (res.ok) {
      const override = rowOverrides[mrId];
      await loadDashboard();
      if (override) await loadMrDateInRow(mrId, override.date);
    } else {
      const json = await res.json().catch(() => ({}));
      alert(json.error || 'Failed to reopen day.');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AdminNav />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Header & Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Live Field Dashboard</h1>
            <p className="text-sm text-slate-500">
              Showing {formatISTDateDisplay(selectedDate)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value || getISTDateString())}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
            />
            <select
              value={hqFilter}
              onChange={(e) => setHqFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
            >
              <option value="">All HQs</option>
              {data?.hqs.map((h) => (
                <option key={h.id} value={h.name}>
                  {h.name}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search MR name…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-sm w-48"
              />
            </div>
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* 5 Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500 uppercase">Total Active MRs</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {data?.summary.totalActiveMRs ?? 0}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-emerald-700 uppercase">Present</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">
              {data?.summary.presentCount ?? 0}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-amber-700 uppercase">Not Started</div>
            <div className="text-2xl font-bold text-amber-700 mt-1">
              {data?.summary.notStartedCount ?? 0}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500 uppercase">Total Calls</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {data?.summary.totalCalls ?? 0}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 col-span-2 sm:col-span-1">
            <div className="text-xs font-medium text-teal-700 uppercase">Total POB ₹</div>
            <div className="text-2xl font-bold text-teal-800 mt-1">
              ₹{formatCurrencyINR(data?.summary.totalPob ?? 0)}
            </div>
          </div>
        </div>

        {/* MR Table with Accordion Expansion */}
        <div className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left data-grid">
              <thead className="bg-slate-100 text-xs uppercase text-slate-700">
                <tr>
                  {(
                    [
                      ['name', 'Name'],
                      ['hqName', 'HQ'],
                      ['startTime', 'Start time'],
                      ['tc', 'Calls'],
                      ['pc', 'Productive'],
                      ['pob', 'POB ₹'],
                      ['status', 'Status'],
                    ] as [SortKey, string][]
                  ).map(([key, label]) => (
                    <th key={key} className="px-4 py-3 font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort(key)}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        {label}
                        <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                      </button>
                    </th>
                  ))}
                  <th className="px-4 py-3 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && sortedRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                      Loading field activity…
                    </td>
                  </tr>
                ) : sortedRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No MRs match the current filters.
                    </td>
                  </tr>
                ) : (
                  sortedRows.map((row) => {
                    const isExpanded = expandedMrId === row.mrId;
                    const override = rowOverrides[row.mrId];
                    const activeDate = override ? override.date : selectedDate;
                    const activeDayLog = override ? override.dayLog : row.dayLog;
                    const activeVisits = override ? override.visits : row.visits;
                    const activeStatus = override ? override.status : row.status;

                    return (
                      <Fragment key={row.mrId}>
                        <tr
                          onClick={() => setExpandedMrId(isExpanded ? null : row.mrId)}
                          className={`cursor-pointer hover:bg-slate-50 transition ${
                            isExpanded ? 'bg-teal-50/40' : ''
                          }`}
                        >
                          <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                            {row.name}
                          </td>
                          <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.hqName}</td>
                          <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                            {formatISTTime(row.startTime)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">{row.tc}</td>
                          <td className="px-4 py-3 font-semibold text-emerald-700">{row.pc}</td>
                          <td className="px-4 py-3 font-semibold text-teal-800 whitespace-nowrap">
                            ₹{formatCurrencyINR(row.pob)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                                row.status === 'Working'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : row.status === 'Day closed'
                                  ? 'bg-slate-200 text-slate-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <ChevronDown
                              className={`w-4 h-4 text-slate-400 transition-transform ${
                                isExpanded ? 'rotate-180 text-teal-700' : ''
                              }`}
                            />
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={8} className="px-4 py-4">
                              <div className="space-y-4">
                                {/* Inline Date Controls inside Row */}
                                <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-bold text-slate-500 uppercase mr-1">
                                      Viewing Date:
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        loadMrDateInRow(row.mrId, shiftISTDate(activeDate, -1))
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-100"
                                    >
                                      <ChevronLeft className="w-3.5 h-3.5" /> Previous day
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        loadMrDateInRow(row.mrId, getYesterdayISTDateString())
                                      }
                                      className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-100"
                                    >
                                      Yesterday
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        loadMrDateInRow(row.mrId, shiftISTDate(activeDate, 1))
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-100"
                                    >
                                      Next day <ChevronRight className="w-3.5 h-3.5" />
                                    </button>
                                    <input
                                      type="date"
                                      value={activeDate}
                                      onChange={(e) =>
                                        e.target.value && loadMrDateInRow(row.mrId, e.target.value)
                                      }
                                      className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>

                                  {activeDayLog?.status === 'closed' && (
                                    <button
                                      type="button"
                                      onClick={() => reopenDay(activeDayLog.id, row.mrId)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-100 text-amber-900 text-xs font-semibold hover:bg-amber-200"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" /> Reopen Day
                                    </button>
                                  )}
                                </div>

                                {override?.loading ? (
                                  <div className="py-6 text-center text-xs text-slate-500">
                                    <Loader2 className="w-4 h-4 animate-spin inline mr-1.5" />
                                    Loading {formatISTDateDisplay(activeDate)}…
                                  </div>
                                ) : !activeDayLog ? (
                                  <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs text-slate-500">
                                    <strong>{row.name}</strong> was <strong>{activeStatus}</strong>{' '}
                                    on {formatISTDateDisplay(activeDate)} (no day log recorded).
                                  </div>
                                ) : (
                                  <>
                                    {/* Day Details */}
                                    <div className="bg-white rounded-xl border border-slate-200 p-3.5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-center">
                                      <div>
                                        <span className="text-slate-400 block">Working Area</span>
                                        <span className="font-semibold text-slate-800">
                                          {activeDayLog.working_areas?.join(', ') || '—'}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-400 block">Joint Working</span>
                                        <span className="font-semibold text-slate-800">
                                          {activeDayLog.joint_working || 'Solo'}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-400 block">Start / End Time</span>
                                        <span className="font-semibold text-slate-800">
                                          {formatISTTime(activeDayLog.start_time)} →{' '}
                                          {formatISTTime(activeDayLog.end_time)}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-400 block">Start Location</span>
                                        <span className="font-medium text-slate-700">
                                          {activeDayLog.start_location_label}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-400 block">Remarks</span>
                                        <span className="font-medium text-slate-700">
                                          {activeDayLog.remarks || '—'}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-400 block mb-1">Start Selfie</span>
                                        {activeDayLog.selfie_url ? (
                                          <button
                                            type="button"
                                            onClick={() => setPhotoModal(activeDayLog.selfie_url!)}
                                            className="inline-flex items-center gap-2 text-teal-700 font-semibold hover:underline"
                                          >
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                              src={activeDayLog.selfie_url}
                                              alt="Start selfie"
                                              className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                                            />
                                            <span>View</span>
                                          </button>
                                        ) : (
                                          <span className="font-medium text-slate-500">Not uploaded</span>
                                        )}
                                      </div>
                                    </div>

                                    {/* Visit Timeline (Row & Column Table) */}
                                    <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                                      {activeVisits.length === 0 ? (
                                        <div className="p-4 text-xs text-slate-500">
                                          No visits recorded on {formatISTDateDisplay(activeDate)}.
                                        </div>
                                      ) : (
                                        <div className="overflow-x-auto">
                                          <table className="w-full text-xs text-left data-grid">
                                            <thead className="bg-slate-100 uppercase text-slate-700">
                                              <tr>
                                                <th className="px-3 py-2.5 whitespace-nowrap">Time</th>
                                                <th className="px-3 py-2.5 whitespace-nowrap">Photo</th>
                                                <th className="px-3 py-2.5 whitespace-nowrap">Person Met</th>
                                                <th className="px-3 py-2.5 whitespace-nowrap">Firm / Shop</th>
                                                <th className="px-3 py-2.5 whitespace-nowrap">Place</th>
                                                <th className="px-3 py-2.5 whitespace-nowrap">Type</th>
                                                <th className="px-3 py-2.5 whitespace-nowrap">Productive</th>
                                                <th className="px-3 py-2.5 whitespace-nowrap">POB ₹</th>
                                                <th className="px-3 py-2.5">Location &amp; Notes</th>
                                                <th className="px-3 py-2.5 whitespace-nowrap text-right">Actions</th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {activeVisits.map((v) => {
                                                const mapUrl = buildGoogleMapsUrl(v.lat, v.lng);
                                                return (
                                                  <tr key={v.id} className="hover:bg-slate-50">
                                                    <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                                                      {formatISTTime(v.server_time)}
                                                    </td>
                                                    <td className="px-3 py-2.5 whitespace-nowrap">
                                                      {v.photo_url ? (
                                                        <button
                                                          type="button"
                                                          onClick={() => setPhotoModal(v.photo_url!)}
                                                          className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 block"
                                                        >
                                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                                          <img
                                                            src={v.photo_url}
                                                            alt={v.firm_name}
                                                            className="w-full h-full object-cover"
                                                          />
                                                        </button>
                                                      ) : (
                                                        <span className="text-slate-400">—</span>
                                                      )}
                                                    </td>
                                                    <td className="px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                                                      {v.person_met}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                                                      {v.firm_name}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                                                      {v.place}
                                                    </td>
                                                    <td className="px-3 py-2.5 whitespace-nowrap">
                                                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                                                        {v.visit_type}
                                                      </span>
                                                    </td>
                                                    <td className="px-3 py-2.5 whitespace-nowrap">
                                                      {v.is_productive ? (
                                                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                                                          Yes
                                                        </span>
                                                      ) : (
                                                        <span className="text-slate-500">No</span>
                                                      )}
                                                    </td>
                                                    <td className="px-3 py-2.5 font-semibold text-teal-800 whitespace-nowrap">
                                                      ₹{formatCurrencyINR(v.order_value)}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-slate-600 min-w-[200px]">
                                                      <div className="flex items-start gap-1">
                                                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                                                        <span>{v.location_label}</span>
                                                      </div>
                                                      {v.notes && (
                                                        <div className="text-slate-500 mt-0.5">
                                                          Note: {v.notes}
                                                        </div>
                                                      )}
                                                    </td>
                                                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                                                      <div className="inline-flex items-center gap-1.5">
                                                        {mapUrl && (
                                                          <a
                                                            href={mapUrl}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-teal-700 font-medium hover:bg-teal-50"
                                                          >
                                                            Map <ExternalLink className="w-3 h-3" />
                                                          </a>
                                                        )}
                                                        <button
                                                          type="button"
                                                          onClick={() => openAdminEditVisit(v)}
                                                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-slate-700 font-medium hover:bg-slate-100"
                                                        >
                                                          <Edit3 className="w-3 h-3" /> Edit
                                                        </button>
                                                      </div>
                                                    </td>
                                                  </tr>
                                                );
                                              })}
                                            </tbody>
                                          </table>
                                        </div>
                                      )}
                                    </div>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>

              {/* Total Row at Bottom */}
              {sortedRows.length > 0 && (
                <tfoot className="bg-slate-100 border-t border-slate-200 font-bold text-slate-900">
                  <tr>
                    <td className="px-4 py-3" colSpan={3}>
                      Total ({sortedRows.length} MRs)
                    </td>
                    <td className="px-4 py-3">{tableTotals.tc}</td>
                    <td className="px-4 py-3 text-emerald-700">{tableTotals.pc}</td>
                    <td className="px-4 py-3 text-teal-800">
                      ₹{formatCurrencyINR(tableTotals.pob)}
                    </td>
                    <td className="px-4 py-3" colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </main>

      {/* Full Photo Popup */}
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
              alt="Visit full photo"
              className="w-full max-h-[82vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}

      {/* Admin Edit Visit Modal */}
      {editingVisit && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Admin Edit Visit (Audited)</h2>
              <button type="button" onClick={() => setEditingVisit(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Person Met</label>
                <input
                  value={editPerson}
                  onChange={(e) => setEditPerson(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Firm / Shop</label>
                <input
                  value={editFirm}
                  onChange={(e) => setEditFirm(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Place</label>
                <input
                  value={editPlace}
                  onChange={(e) => setEditPlace(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Type</label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as VisitType)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                >
                  {VISIT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-3">
                <input
                  id="admin-edit-prod"
                  type="checkbox"
                  checked={editProd}
                  onChange={(e) => setEditProd(e.target.checked)}
                />
                <label htmlFor="admin-edit-prod" className="font-medium">
                  Productive Call
                </label>
              </div>
              {editProd && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Order Value (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editOrderVal}
                    onChange={(e) => setEditOrderVal(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingVisit(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={saveAdminEditVisit}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                {savingEdit ? 'Saving…' : 'Save & Log Audit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
