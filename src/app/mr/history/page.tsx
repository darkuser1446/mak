'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronDown, ChevronUp, Loader2, X } from 'lucide-react';
import { formatISTDateDisplay, formatISTTime } from '@/lib/ist';
import { formatCurrencyINR } from '@/lib/metrics';
import type { DayLog, DayTotals, Visit } from '@/lib/types';

interface HistoryEntry {
  dayLog: DayLog;
  visits: Visit[];
  totals: DayTotals;
}

export default function MRHistoryPage() {
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [photoPopup, setPhotoPopup] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/mr/history?days=60')
      .then((res) => res.json())
      .then((json) => setEntries(json.history ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 max-w-md mx-auto w-full overflow-x-hidden pb-10">
      <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-3.5 py-3 flex items-center gap-3">
        <Link href="/mr" className="p-2 -ml-2 rounded-lg hover:bg-slate-100 text-slate-700">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="font-bold text-slate-900 text-base">My History</h1>
          <p className="text-xs text-slate-500">Last 60 days (read-only)</p>
        </div>
      </header>

      <main className="px-3.5 pt-4 space-y-3">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-teal-700" />
          </div>
        ) : entries.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            No past days recorded yet.
          </div>
        ) : (
          entries.map(({ dayLog, visits, totals }) => {
            const isOpen = expandedId === dayLog.id;
            return (
              <div
                key={dayLog.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : dayLog.id)}
                  className="w-full p-4 flex items-center justify-between text-left gap-2"
                >
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {formatISTDateDisplay(dayLog.log_date)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {dayLog.working_areas?.join(', ') || dayLog.hq_name}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right text-xs">
                      <div className="font-bold text-slate-900">
                        {totals.tc} calls • {totals.pc} prod
                      </div>
                      <div className="text-teal-700 font-semibold">
                        ₹{formatCurrencyINR(totals.pob)}
                      </div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-100 bg-slate-50 p-3 space-y-2">
                    <div className="text-xs text-slate-600 flex justify-between">
                      <span>Start: {formatISTTime(dayLog.start_time)}</span>
                      <span>End: {formatISTTime(dayLog.end_time)}</span>
                    </div>
                    {visits.length === 0 ? (
                      <div className="text-xs text-slate-500 py-2">No visits on this day.</div>
                    ) : (
                      visits.map((v) => (
                        <div
                          key={v.id}
                          className="bg-white rounded-xl p-2.5 border border-slate-200 flex gap-2.5 items-start"
                        >
                          {v.photo_url && (
                            <button
                              type="button"
                              onClick={() => setPhotoPopup(v.photo_url!)}
                              className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-slate-200"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={v.photo_url}
                                alt={v.firm_name}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          )}
                          <div className="min-w-0 flex-1 text-xs">
                            <div className="flex justify-between gap-2">
                              <span className="font-bold text-slate-900 truncate">
                                {v.person_met}
                              </span>
                              <span className="text-slate-400 shrink-0">
                                {formatISTTime(v.server_time)}
                              </span>
                            </div>
                            <div className="text-slate-600 truncate">
                              {v.firm_name} • {v.place}
                            </div>
                            <div className="flex items-center gap-1.5 pt-1">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                {v.visit_type}
                              </span>
                              {v.is_productive && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                                  ₹{formatCurrencyINR(v.order_value)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </main>

      {photoPopup && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPhotoPopup(null)}
        >
          <div className="relative max-w-md w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPhotoPopup(null)}
              className="absolute -top-10 right-0 text-white p-2"
            >
              <X className="w-6 h-6" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoPopup}
              alt="Visit photo"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
