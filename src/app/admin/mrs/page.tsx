'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Edit3, History, KeyRound, Loader2, Plus, Power, Settings, X } from 'lucide-react';
import { AdminNav } from '@/components/AdminNav';
import { formatISTDateDisplay, formatISTTime } from '@/lib/ist';
import type { AuditLog, HQ, WorkingArea } from '@/lib/types';

interface MRRecord {
  id: string;
  name: string;
  phone: string;
  hq_id: string | null;
  hq_name: string;
  is_active: boolean;
  locked_until: string | null;
}

export default function ManageMRsPage() {
  const [tab, setTab] = useState<'mrs' | 'lists' | 'audit'>('mrs');
  const [loading, setLoading] = useState(true);
  const [mrs, setMrs] = useState<MRRecord[]>([]);
  const [hqs, setHqs] = useState<HQ[]>([]);
  const [areas, setAreas] = useState<(WorkingArea & { hq_name?: string | null })[]>([]);
  const [photoRequired, setPhotoRequired] = useState(true);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Add MR Form
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newHqId, setNewHqId] = useState('');
  const [newPin, setNewPin] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit MR Modal
  const [editMr, setEditMr] = useState<MRRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editHqId, setEditHqId] = useState('');

  // Reset PIN Modal
  const [pinMr, setPinMr] = useState<MRRecord | null>(null);
  const [resetPinValue, setResetPinValue] = useState('');

  // Add HQ / Area
  const [newHqName, setNewHqName] = useState('');
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaHqId, setNewAreaHqId] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/mrs?include=all', { cache: 'no-store' });
      if (res.ok) {
        const j = await res.json();
        setMrs(j.mrs ?? []);
        setHqs(j.hqs ?? []);
        setAreas(j.workingAreas ?? []);
        setPhotoRequired(j.photoRequired !== false);
        setNewHqId((prev) => prev || j.hqs?.[0]?.id || '');
        setAuditLogs(j.auditLogs ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleAddMR(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/mrs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          phone: newPhone,
          hq_id: newHqId,
          pin: newPin,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || 'Could not add MR.');
        return;
      }
      setShowAddModal(false);
      setNewName('');
      setNewPhone('');
      setNewPin('');
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEditMR(e: FormEvent) {
    e.preventDefault();
    if (!editMr) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/mrs/${editMr.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName,
          phone: editPhone,
          hq_id: editHqId,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || 'Failed to update MR.');
        return;
      }
      setEditMr(null);
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(mr: MRRecord) {
    const action = mr.is_active ? 'deactivate' : 'reactivate';
    if (!confirm(`Are you sure you want to ${action} ${mr.name}?`)) return;
    const res = await fetch(`/api/admin/mrs/${mr.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !mr.is_active }),
    });
    if (res.ok) await loadAll();
  }

  async function handleResetPin(e: FormEvent) {
    e.preventDefault();
    if (!pinMr) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/mrs/${pinMr.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reset_pin: resetPinValue }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || 'Failed to reset PIN.');
        return;
      }
      setPinMr(null);
      setResetPinValue('');
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function addHQ(e: FormEvent) {
    e.preventDefault();
    if (!newHqName.trim()) return;
    const res = await fetch('/api/admin/lists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'hq', name: newHqName.trim() }),
    });
    if (res.ok) {
      setNewHqName('');
      await loadAll();
    }
  }

  async function addArea(e: FormEvent) {
    e.preventDefault();
    if (!newAreaName.trim()) return;
    const res = await fetch('/api/admin/lists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'working_area',
        name: newAreaName.trim(),
        hq_id: newAreaHqId || null,
      }),
    });
    if (res.ok) {
      setNewAreaName('');
      await loadAll();
    }
  }

  async function toggleListItem(kind: 'hq' | 'working_area', id: string, current: boolean) {
    const res = await fetch('/api/admin/lists', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, id, is_active: !current }),
    });
    if (res.ok) await loadAll();
  }

  async function togglePhotoRequired() {
    const res = await fetch('/api/admin/lists', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'setting', key: 'photo_required', value: !photoRequired }),
    });
    if (res.ok) {
      setPhotoRequired(!photoRequired);
      await loadAll();
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AdminNav />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('mrs')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold ${
                tab === 'mrs' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Manage MRs ({mrs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('lists')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 ${
                tab === 'lists' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <Settings className="w-4 h-4" /> HQs, Areas &amp; Settings
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 ${
                tab === 'audit' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <History className="w-4 h-4" /> Audit Log
            </button>
          </div>

          {tab === 'mrs' && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
            >
              <Plus className="w-4 h-4" /> Add MR
            </button>
          )}
        </div>

        {/* TAB: MANAGE MRs */}
        {tab === 'mrs' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">HQ</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Loading MRs…
                      </td>
                    </tr>
                  ) : mrs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No MRs added yet.
                      </td>
                    </tr>
                  ) : (
                    mrs.map((mr) => (
                      <tr key={mr.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-slate-900">{mr.name}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{mr.phone}</td>
                        <td className="px-4 py-3 text-slate-600">{mr.hq_name}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                              mr.is_active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {mr.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditMr(mr);
                                setEditName(mr.name);
                                setEditPhone(mr.phone);
                                setEditHqId(mr.hq_id || hqs[0]?.id || '');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-100"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPinMr(mr);
                                setResetPinValue('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-100"
                            >
                              <KeyRound className="w-3.5 h-3.5" /> Reset PIN
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(mr)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                                mr.is_active
                                  ? 'border-red-200 text-red-700 hover:bg-red-50'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                              {mr.is_active ? 'Deactivate' : 'Reactivate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: HQs, WORKING AREAS & SETTINGS */}
        {tab === 'lists' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center justify-between">
              <div>
                <h2 className="font-bold text-slate-900">Require Photo on Every Visit (`photo_required`)</h2>
                <p className="text-xs text-slate-500">
                  When enabled, MRs must attach a compressed camera photo before saving a visit.
                </p>
              </div>
              <button
                type="button"
                onClick={togglePhotoRequired}
                className={`px-4 py-2 rounded-xl text-sm font-semibold ${
                  photoRequired ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {photoRequired ? 'Enabled (Required)' : 'Disabled (Optional)'}
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {/* HQs */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <h2 className="font-bold text-slate-900">Headquarters (HQs)</h2>
                <form onSubmit={addHQ} className="flex gap-2">
                  <input
                    value={newHqName}
                    onChange={(e) => setNewHqName(e.target.value)}
                    placeholder="New HQ name"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold"
                  >
                    Add
                  </button>
                </form>
                <div className="divide-y divide-slate-100">
                  {hqs.map((h) => (
                    <div key={h.id} className="py-2.5 flex items-center justify-between text-sm">
                      <span className={h.is_active ? 'text-slate-900 font-medium' : 'text-slate-400 line-through'}>
                        {h.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleListItem('hq', h.id, h.is_active)}
                        className="text-xs font-medium text-teal-700 hover:underline"
                      >
                        {h.is_active ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Working Areas */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <h2 className="font-bold text-slate-900">Working Areas</h2>
                <form onSubmit={addArea} className="flex flex-wrap gap-2">
                  <input
                    value={newAreaName}
                    onChange={(e) => setNewAreaName(e.target.value)}
                    placeholder="Town / Village name"
                    className="flex-1 min-w-[140px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <select
                    value={newAreaHqId}
                    onChange={(e) => setNewAreaHqId(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    <option value="">Any HQ</option>
                    {hqs.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold"
                  >
                    Add
                  </button>
                </form>
                <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                  {areas.map((a) => (
                    <div key={a.id} className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <span className={a.is_active ? 'text-slate-900 font-medium' : 'text-slate-400 line-through'}>
                          {a.name}
                        </span>
                        {a.hq_name && (
                          <span className="ml-2 text-xs text-slate-400">({a.hq_name})</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleListItem('working_area', a.id, a.is_active)}
                        className="text-xs font-medium text-teal-700 hover:underline"
                      >
                        {a.is_active ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: AUDIT LOG */}
        {tab === 'audit' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">When</th>
                    <th className="px-4 py-3">Who</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Field</th>
                    <th className="px-4 py-3">Old Value</th>
                    <th className="px-4 py-3">New Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No audit entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                          {formatISTDateDisplay(log.created_at.slice(0, 10))}{' '}
                          {formatISTTime(log.created_at)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">{log.actor_name}</td>
                        <td className="px-4 py-3 font-mono">{log.action}</td>
                        <td className="px-4 py-3">{log.field_name}</td>
                        <td className="px-4 py-3 text-red-700">{log.old_value ?? '—'}</td>
                        <td className="px-4 py-3 text-emerald-700">{log.new_value ?? '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* ADD MR MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddMR}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Add New MR</h2>
              <button type="button" onClick={() => setShowAddModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name *</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Mobile Number (10 digits) *
                </label>
                <input
                  required
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">HQ *</label>
                <select
                  required
                  value={newHqId}
                  onChange={(e) => setNewHqId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                >
                  {hqs
                    .filter((h) => h.is_active)
                    .map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Initial 4-Digit PIN *
                </label>
                <input
                  required
                  maxLength={4}
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 tracking-widest font-semibold"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold"
              >
                {saving ? 'Creating…' : 'Create MR'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT MR MODAL */}
      {editMr && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditMR}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Edit MR</h2>
              <button type="button" onClick={() => setEditMr(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Mobile Number</label>
                <input
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">HQ</label>
                <select
                  required
                  value={editHqId}
                  onChange={(e) => setEditHqId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                >
                  {hqs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditMr(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RESET PIN MODAL */}
      {pinMr && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPin}
            className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Reset PIN: {pinMr.name}</h2>
              <button type="button" onClick={() => setPinMr(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                New 4-Digit PIN
              </label>
              <input
                required
                maxLength={4}
                inputMode="numeric"
                pattern="[0-9]{4}"
                value={resetPinValue}
                onChange={(e) => setResetPinValue(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 tracking-widest font-semibold"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPinMr(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || resetPinValue.length !== 4}
                className="flex-1 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold"
              >
                {saving ? 'Updating…' : 'Update PIN'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
