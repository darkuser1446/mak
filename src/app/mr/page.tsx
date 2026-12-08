'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Loader2,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  AlertTriangle,
  X,
} from 'lucide-react';
import { CameraCaptureModal } from '@/components/CameraCaptureModal';
import { captureBrowserLocation } from '@/lib/client/geolocation';
import { compressVisitPhoto } from '@/lib/client/imageCompress';
import {
  enqueueOfflineVisit,
  listPendingOfflineVisits,
  loadTodaySnapshot,
  saveTodaySnapshot,
  syncPendingOfflineVisits,
} from '@/lib/client/offlineQueue';
import { formatISTDateDisplay, formatISTTime, getISTDateString } from '@/lib/ist';
import { calculateDayTotals, formatCurrencyINR } from '@/lib/metrics';
import type {
  DayLog,
  PendingOfflineVisit,
  Profile,
  Visit,
  VisitType,
  WorkingArea,
} from '@/lib/types';
import { VISIT_TYPES, validateVisitPayload } from '@/lib/validation';

interface TodayResponse {
  profile: Profile;
  todayDate: string;
  dayLog: DayLog | null;
  visits: Visit[];
  workingAreas: WorkingArea[];
  photoRequired: boolean;
}

type ActivePanel = 'today' | 'start-day' | 'visit-form' | 'end-day';

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getOnlineServerSnapshot() {
  return true;
}

export default function MRTodayPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<TodayResponse | null>(null);
  const profileIdRef = useRef<string | undefined>(undefined);
  const [pendingVisits, setPendingVisits] = useState<PendingOfflineVisit[]>([]);
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getOnlineServerSnapshot
  );
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'warn'; text: string } | null>(
    null
  );
  const [panel, setPanel] = useState<ActivePanel>('today');
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  // Start Day form state
  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);
  const [customAreaInput, setCustomAreaInput] = useState('');
  const [jointWorking, setJointWorking] = useState('');
  const [selfieBlob, setSelfieBlob] = useState<Blob | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [startGps, setStartGps] = useState<{
    lat: number | null;
    lng: number | null;
    accuracy_m: number | null;
    location_captured: boolean;
    error?: string;
  } | null>(null);
  const [submittingStart, setSubmittingStart] = useState(false);

  // Add / Edit Visit form state
  const [editingVisitId, setEditingVisitId] = useState<string | null>(null);
  const [visitPhotoBlob, setVisitPhotoBlob] = useState<Blob | null>(null);
  const [visitPhotoPreview, setVisitPhotoPreview] = useState<string | null>(null);
  const [visitPhotoSizeKb, setVisitPhotoSizeKb] = useState<number | null>(null);
  const [personMet, setPersonMet] = useState('');
  const [firmName, setFirmName] = useState('');
  const [place, setPlace] = useState('');
  const [visitType, setVisitType] = useState<VisitType | ''>('');
  const [isProductive, setIsProductive] = useState(false);
  const [orderValue, setOrderValue] = useState('');
  const [notes, setNotes] = useState('');
  const [visitGps, setVisitGps] = useState<{
    lat: number | null;
    lng: number | null;
    accuracy_m: number | null;
    location_captured: boolean;
    error?: string;
  } | null>(null);
  const [submittingVisit, setSubmittingVisit] = useState(false);
  const [compressingPhoto, setCompressingPhoto] = useState(false);

  // End Day state
  const [remarks, setRemarks] = useState('');
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [submittingEnd, setSubmittingEnd] = useState(false);

  const visitPhotoInputRef = useRef<HTMLInputElement>(null);
  const selfieInputRef = useRef<HTMLInputElement>(null);
  const [cameraTarget, setCameraTarget] = useState<'selfie' | 'visit' | null>(null);

  const showToast = useCallback((type: 'success' | 'error' | 'warn', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const refreshPending = useCallback(async (mrId?: string) => {
    const pending = await listPendingOfflineVisits(mrId);
    setPendingVisits(pending);
  }, []);

  const loadToday = useCallback(async () => {
    // Hydrate cached snapshot immediately for instant render on slow mobile connections
    const cachedId =
      profileIdRef.current ||
      (typeof window !== 'undefined' ? window.localStorage.getItem('mr_last_profile_id') || undefined : undefined);
    if (cachedId) {
      profileIdRef.current = cachedId;
      const cached = await loadTodaySnapshot<TodayResponse>(cachedId);
      if (cached) {
        setData(cached);
        setLoading(false);
        await refreshPending(cachedId);
      }
    }

    try {
      const res = await fetch('/api/mr/today', { cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        router.replace('/mr/login');
        return;
      }
      if (!res.ok) throw new Error('Failed to load today data');
      const json: TodayResponse = await res.json();
      profileIdRef.current = json.profile.id;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('mr_last_profile_id', json.profile.id);
      }
      setData(json);
      await saveTodaySnapshot(json.profile.id, json);
      await refreshPending(json.profile.id);
    } catch {
      const mrId = profileIdRef.current;
      if (mrId) {
        const cached = await loadTodaySnapshot<TodayResponse>(mrId);
        if (cached) setData(cached);
        await refreshPending(mrId);
      } else {
        const allPending = await listPendingOfflineVisits();
        setPendingVisits(allPending);
      }
    } finally {
      setLoading(false);
    }
  }, [refreshPending, router]);

  const runSync = useCallback(
    async (silent = false) => {
      if (!navigator.onLine || syncing) return;
      const mrId = profileIdRef.current;
      const pending = await listPendingOfflineVisits(mrId);
      if (pending.length === 0) return;

      setSyncing(true);
      try {
        const result = await syncPendingOfflineVisits(mrId);
        await refreshPending(mrId);
        if (result.synced > 0) {
          await loadToday();
          if (!silent) {
            showToast(
              'success',
              `Synced ${result.synced} offline visit${result.synced > 1 ? 's' : ''}.`
            );
          }
        } else if (result.failed > 0 && !silent) {
          showToast('error', `Sync failed: ${result.errors[0] || 'Try again later.'}`);
        }
      } finally {
        setSyncing(false);
      }
    },
    [loadToday, refreshPending, showToast, syncing]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadToday();
    });
    return () => {
      active = false;
    };
  }, [loadToday]);

  useEffect(() => {
    function handleOnline() {
      void runSync(false);
    }
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, [runSync]);

  // Combined visits (pending offline visits + server visits), newest first
  const combinedVisits: Visit[] = useMemo(() => {
    const serverVisits = data?.visits ?? [];
    const serverClientIds = new Set(serverVisits.map((v) => v.client_id));

    const offlineMapped: Visit[] = pendingVisits
      .filter((p) => !serverClientIds.has(p.client_id))
      .map((p) => ({
        id: `offline-${p.client_id}`,
        client_id: p.client_id,
        day_log_id: p.day_log_id,
        mr_id: p.mr_id,
        log_date: p.log_date,
        photo_path: null,
        photo_url: p.photo_preview_data_url,
        person_met: p.person_met,
        firm_name: p.firm_name,
        place: p.place,
        visit_type: p.visit_type,
        is_productive: p.is_productive,
        order_value: p.order_value,
        notes: p.notes,
        client_time: p.client_time,
        server_time: p.client_time,
        lat: p.lat,
        lng: p.lng,
        accuracy_m: p.accuracy_m,
        location_label: p.location_label,
        location_captured: p.location_captured,
        created_at: p.client_time,
        updated_at: p.client_time,
        pending_sync: true,
      }));

    return [...offlineMapped, ...serverVisits].sort((a, b) =>
      (b.client_time || b.server_time).localeCompare(a.client_time || a.server_time)
    );
  }, [data?.visits, pendingVisits]);

  const totals = useMemo(() => calculateDayTotals(combinedVisits), [combinedVisits]);

  const isDayStarted = Boolean(data?.dayLog);
  const isDayClosed = data?.dayLog?.status === 'closed';

  function openStartDay() {
    setSelectedAreas(data?.profile.hq_name ? [data.profile.hq_name] : []);
    setCustomAreaInput('');
    setJointWorking('');
    setSelfieBlob(null);
    setSelfiePreview(null);
    setPanel('start-day');
    // Prompt location permission immediately
    captureBrowserLocation(data?.profile.hq_name || undefined).then(setStartGps);
  }

  async function handleSelfieChange(file: File | null) {
    if (!file) return;
    try {
      const res = await compressVisitPhoto(file);
      setSelfieBlob(res.blob);
      setSelfiePreview(res.previewDataUrl);
    } catch {
      showToast('error', 'Could not process selfie image.');
    }
  }

  function addCustomArea() {
    const val = customAreaInput.trim();
    if (!val) return;
    if (!selectedAreas.includes(val)) {
      setSelectedAreas((prev) => [...prev, val]);
    }
    setCustomAreaInput('');
  }

  function toggleArea(name: string) {
    setSelectedAreas((prev) =>
      prev.includes(name) ? prev.filter((a) => a !== name) : [...prev, name]
    );
  }

  async function handleStartDaySubmit(e: FormEvent) {
    e.preventDefault();
    if (selectedAreas.length === 0) {
      showToast('error', 'Select or add at least one working area.');
      return;
    }

    setSubmittingStart(true);
    try {
      const gps = startGps ?? (await captureBrowserLocation(selectedAreas.join(', ')));
      const formData = new FormData();
      formData.append('working_areas', JSON.stringify(selectedAreas));
      if (jointWorking.trim()) formData.append('joint_working', jointWorking.trim());
      if (gps.lat !== null) formData.append('lat', String(gps.lat));
      if (gps.lng !== null) formData.append('lng', String(gps.lng));
      if (gps.accuracy_m !== null) formData.append('accuracy_m', String(gps.accuracy_m));
      formData.append('location_captured', String(gps.location_captured));
      if (selfieBlob) formData.append('selfie', selfieBlob, 'selfie.jpg');

      const res = await fetch('/api/mr/start-day', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) {
          await loadToday();
          setPanel('today');
          return;
        }
        showToast('error', json.error || 'Could not start day.');
        return;
      }

      await loadToday();
      setPanel('today');
      showToast('success', 'Day started! You can now add visits.');
    } catch {
      showToast('error', 'Network error while starting day. Please retry when online.');
    } finally {
      setSubmittingStart(false);
    }
  }

  function openAddVisit() {
    setEditingVisitId(null);
    setVisitPhotoBlob(null);
    setVisitPhotoPreview(null);
    setVisitPhotoSizeKb(null);
    setPersonMet('');
    setFirmName('');
    setPlace(data?.dayLog?.working_areas?.[0] || data?.profile.hq_name || '');
    setVisitType('');
    setIsProductive(false);
    setOrderValue('');
    setNotes('');
    setVisitGps(null);
    setPanel('visit-form');

    captureBrowserLocation(data?.dayLog?.working_areas?.[0] || undefined).then(setVisitGps);
  }

  function openEditVisit(visit: Visit) {
    setEditingVisitId(visit.id);
    setVisitPhotoBlob(null);
    setVisitPhotoPreview(visit.photo_url ?? null);
    setVisitPhotoSizeKb(null);
    setPersonMet(visit.person_met);
    setFirmName(visit.firm_name);
    setPlace(visit.place);
    setVisitType(visit.visit_type);
    setIsProductive(visit.is_productive);
    setOrderValue(visit.is_productive && visit.order_value > 0 ? String(visit.order_value) : '');
    setNotes(visit.notes ?? '');
    setVisitGps({
      lat: visit.lat,
      lng: visit.lng,
      accuracy_m: visit.accuracy_m,
      location_captured: visit.location_captured,
    });
    setPanel('visit-form');
  }

  async function handleVisitPhotoChange(file: File | null) {
    if (!file) return;
    setCompressingPhoto(true);
    try {
      const compressed = await compressVisitPhoto(file);
      setVisitPhotoBlob(compressed.blob);
      setVisitPhotoPreview(compressed.previewDataUrl);
      setVisitPhotoSizeKb(compressed.sizeKb);
    } catch {
      showToast('error', 'Failed to compress photo. Please try another photo.');
    } finally {
      setCompressingPhoto(false);
    }
  }

  async function handleVisitSubmit(e: FormEvent) {
    e.preventDefault();
    if (!data?.dayLog) return;

    const photoRequired = editingVisitId ? false : data.photoRequired;
    const hasPhoto = Boolean(visitPhotoBlob || visitPhotoPreview);

    const validation = validateVisitPayload({
      person_met: personMet,
      firm_name: firmName,
      place,
      visit_type: visitType,
      is_productive: isProductive,
      order_value: orderValue,
      has_photo: hasPhoto,
      photo_required: photoRequired,
    });

    if (!validation.valid) {
      showToast('error', validation.error || 'Please fill all required fields.');
      return;
    }

    setSubmittingVisit(true);
    try {
      if (editingVisitId) {
        const res = await fetch(`/api/mr/visits/${editingVisitId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            person_met: personMet.trim(),
            firm_name: firmName.trim(),
            place: place.trim(),
            visit_type: visitType,
            is_productive: isProductive,
            order_value: validation.normalizedOrderValue,
            notes: notes.trim() || null,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast('error', json.error || 'Failed to update visit.');
          return;
        }
        await loadToday();
        setPanel('today');
        showToast('success', 'Visit updated.');
        return;
      }

      const gps = visitGps ?? (await captureBrowserLocation(place.trim()));
      const clientId = crypto.randomUUID();
      const clientTime = new Date().toISOString();
      const logDate = data.todayDate || getISTDateString();

      const saveOffline = async () => {
        await enqueueOfflineVisit({
          client_id: clientId,
          day_log_id: data.dayLog!.id,
          mr_id: data.profile.id,
          log_date: logDate,
          person_met: personMet.trim(),
          firm_name: firmName.trim(),
          place: place.trim(),
          visit_type: visitType as VisitType,
          is_productive: isProductive,
          order_value: validation.normalizedOrderValue,
          notes: notes.trim() || null,
          client_time: clientTime,
          lat: gps.lat,
          lng: gps.lng,
          accuracy_m: gps.accuracy_m,
          location_label: gps.location_captured ? `${place.trim()} (GPS)` : 'not captured',
          location_captured: gps.location_captured,
          photo_blob: visitPhotoBlob,
          photo_preview_data_url: visitPhotoPreview,
          sync_attempts: 0,
          last_error: null,
        });
        await refreshPending(data.profile.id);
        setPanel('today');
        showToast('warn', 'Visit saved offline (Pending sync).');
      };

      if (!navigator.onLine) {
        await saveOffline();
        return;
      }

      const formData = new FormData();
      formData.append('client_id', clientId);
      formData.append('log_date', logDate);
      formData.append('person_met', personMet.trim());
      formData.append('firm_name', firmName.trim());
      formData.append('place', place.trim());
      formData.append('visit_type', visitType);
      formData.append('is_productive', String(isProductive));
      formData.append('order_value', String(validation.normalizedOrderValue));
      if (notes.trim()) formData.append('notes', notes.trim());
      formData.append('client_time', clientTime);
      if (gps.lat !== null) formData.append('lat', String(gps.lat));
      if (gps.lng !== null) formData.append('lng', String(gps.lng));
      if (gps.accuracy_m !== null) formData.append('accuracy_m', String(gps.accuracy_m));
      formData.append('location_captured', String(gps.location_captured));
      if (visitPhotoBlob) {
        formData.append('photo', visitPhotoBlob, `${clientId}.jpg`);
      }

      try {
        const res = await fetch('/api/mr/visits', {
          method: 'POST',
          body: formData,
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          if (res.status >= 400 && res.status < 500) {
            showToast('error', json.error || 'Could not save visit.');
            return;
          }
          await saveOffline();
          return;
        }
        await loadToday();
        setPanel('today');
        showToast('success', 'Visit saved');
      } catch {
        await saveOffline();
      }
    } finally {
      setSubmittingVisit(false);
    }
  }

  async function handleDeleteVisit(visitId: string) {
    if (!confirm('Delete this visit?')) return;
    try {
      const res = await fetch(`/api/mr/visits/${visitId}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', json.error || 'Could not delete visit.');
        return;
      }
      await loadToday();
      showToast('success', 'Visit deleted.');
    } catch {
      showToast('error', 'Network error.');
    }
  }

  async function handleCloseDay() {
    if (pendingVisits.length > 0) {
      showToast('error', 'Sync pending offline visits before closing the day.');
      setConfirmEndOpen(false);
      return;
    }

    setSubmittingEnd(true);
    try {
      const gps = await captureBrowserLocation();
      const res = await fetch('/api/mr/end-day', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remarks: remarks.trim() || null,
          lat: gps.lat,
          lng: gps.lng,
          accuracy_m: gps.accuracy_m,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', json.error || 'Failed to close day.');
        return;
      }
      setConfirmEndOpen(false);
      setPanel('today');
      await loadToday();
      showToast('success', 'Day closed successfully.');
    } catch {
      showToast('error', 'Network error while closing day.');
    } finally {
      setSubmittingEnd(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/mr/login');
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
      </div>
    );
  }

  const areaSuggestions = Array.from(
    new Set([
      ...(data?.profile.hq_name ? [data.profile.hq_name] : []),
      ...(data?.workingAreas.map((a) => a.name) ?? []),
    ])
  );

  return (
    <div className="min-h-screen bg-slate-50 max-w-md mx-auto w-full overflow-x-hidden pb-28">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-3.5 py-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-slate-900 truncate text-sm">
            {data?.profile.name || 'MR'}
          </div>
          <div className="text-xs text-slate-500 truncate">
            {data?.profile.hq_name || 'HQ'} • {formatISTDateDisplay(data?.todayDate || getISTDateString())}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {pendingVisits.length > 0 && (
            <button
              type="button"
              onClick={() => runSync(false)}
              disabled={!isOnline || syncing}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-900 text-xs font-semibold disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sync ({pendingVisits.length})
            </button>
          )}
          <span
            title={isOnline ? 'Online' : 'Offline'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium ${
              isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? 'Online' : 'Offline'}
          </span>
          <Link
            href="/mr/history"
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="History"
          >
            <History className="w-4 h-4" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="px-3.5 pt-3">
          <div
            className={`p-3 rounded-xl text-sm font-medium flex items-center gap-2 border ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : toast.type === 'warn'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* PANEL: TODAY HOME */}
      {panel === 'today' && (
        <main className="px-3.5 pt-4 space-y-4">
          {!isDayStarted ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-5 shadow-sm">
              <div className="space-y-1">
                <h1 className="text-lg font-bold text-slate-900">Ready to start your day?</h1>
                <p className="text-sm text-slate-500">
                  HQ: <span className="font-medium text-slate-700">{data?.profile.hq_name}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={openStartDay}
                className="w-full py-4 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-lg shadow-sm active:scale-[0.99] transition"
              >
                Start Day
              </button>
            </div>
          ) : (
            <>
              {/* Live Summary Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="min-w-0 truncate">
                    Started {formatISTTime(data?.dayLog?.start_time)} •{' '}
                    {data?.dayLog?.working_areas?.join(', ')}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold whitespace-nowrap shrink-0 ${
                      isDayClosed
                        ? 'bg-slate-100 text-slate-700'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {isDayClosed ? 'Day Closed' : 'Working'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-slate-50 rounded-xl py-2.5 px-1">
                    <div className="text-2xl font-extrabold text-slate-900">{totals.tc}</div>
                    <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                      Calls
                    </div>
                  </div>
                  <div className="bg-emerald-50 rounded-xl py-2.5 px-1">
                    <div className="text-2xl font-extrabold text-emerald-700">{totals.pc}</div>
                    <div className="text-[11px] font-medium text-emerald-700 uppercase tracking-wide">
                      Productive
                    </div>
                  </div>
                  <div className="bg-teal-50 rounded-xl py-2.5 px-1">
                    <div className="text-xl font-extrabold text-teal-800 truncate">
                      ₹{formatCurrencyINR(totals.pob)}
                    </div>
                    <div className="text-[11px] font-medium text-teal-700 uppercase tracking-wide">
                      POB ₹
                    </div>
                  </div>
                </div>
              </div>

              {/* Today's Visits List (Newest First) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-800">
                    Today&apos;s Visits ({combinedVisits.length})
                  </h2>
                </div>

                {combinedVisits.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                    No visits logged yet. Tap <strong>+ Add Visit</strong> below.
                  </div>
                ) : (
                  combinedVisits.map((visit) => (
                    <div
                      key={visit.client_id || visit.id}
                      className="bg-white rounded-2xl border border-slate-200 p-3 flex gap-3 items-start shadow-xs"
                    >
                      {visit.photo_url ? (
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoUrl(visit.photo_url!)}
                          className="w-14 h-14 rounded-xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={visit.photo_url}
                            alt={visit.firm_name}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="w-14 h-14 rounded-xl bg-slate-100 shrink-0 flex items-center justify-center text-slate-400 text-xs">
                          No photo
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 truncate">
                              {visit.person_met}
                            </div>
                            <div className="text-xs text-slate-600 truncate">{visit.firm_name}</div>
                          </div>
                          <span className="text-[11px] text-slate-500 shrink-0 flex items-center gap-0.5">
                            <Clock className="w-3 h-3" />
                            {formatISTTime(visit.pending_sync ? visit.client_time : visit.server_time)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium">
                            {visit.visit_type}
                          </span>
                          <span className="text-[11px] text-slate-500 truncate max-w-[120px]">
                            {visit.place}
                          </span>
                          {visit.is_productive && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                              ₹{formatCurrencyINR(visit.order_value)}
                            </span>
                          )}
                          {visit.pending_sync && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[11px] font-semibold">
                              Pending sync
                            </span>
                          )}
                        </div>

                        {!isDayClosed && !visit.pending_sync && (
                          <div className="flex items-center gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => openEditVisit(visit)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteVisit(visit.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Red Outlined End Day Button at bottom of list */}
              {!isDayClosed && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setPanel('end-day')}
                    className="w-full py-3 rounded-xl border-2 border-red-500 text-red-600 font-bold text-sm hover:bg-red-50 transition"
                  >
                    End Day
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      )}

      {/* Fixed Bottom + Add Visit Button when Day is Open */}
      {panel === 'today' && isDayStarted && !isDayClosed && (
        <div className="fixed bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 px-3.5 py-3 max-w-md mx-auto">
          <button
            type="button"
            onClick={openAddVisit}
            className="w-full py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-base flex items-center justify-center gap-2 shadow-sm"
          >
            <Plus className="w-5 h-5" /> Add Visit
          </button>
        </div>
      )}

      {/* PANEL: START DAY */}
      {panel === 'start-day' && (
        <main className="px-3.5 pt-4">
          <form
            onSubmit={handleStartDaySubmit}
            className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-bold text-slate-900">Start Day</h1>
              <button
                type="button"
                onClick={() => setPanel('today')}
                className="text-sm text-slate-500 hover:text-slate-700"
              >
                Cancel
              </button>
            </div>

            {/* 1. HQ (read-only) */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-600 uppercase">HQ</label>
              <input
                type="text"
                readOnly
                value={data?.profile.hq_name || 'Unassigned HQ'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 font-medium"
              />
            </div>

            {/* 2. Working Area (multi-select chips + custom) */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                Working Area *
              </label>
              <div className="flex flex-wrap gap-2">
                {Array.from(new Set([...areaSuggestions, ...selectedAreas])).map((area) => {
                  const active = selectedAreas.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => toggleArea(area)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                        active
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      {area}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Type another town / village"
                  value={customAreaInput}
                  onChange={(e) => setCustomAreaInput(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="button"
                  onClick={addCustomArea}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold shrink-0"
                >
                  Add
                </button>
              </div>
            </div>

            {/* 3. Joint working with */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                Joint Working With (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Baldev sir"
                value={jointWorking}
                onChange={(e) => setJointWorking(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
              />
            </div>

            {/* 4. Selfie (optional) */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                Selfie (Optional)
              </label>
              <input
                ref={selfieInputRef}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={(e) => handleSelfieChange(e.target.files?.[0] ?? null)}
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCameraTarget('selfie')}
                  className="py-3 rounded-xl border border-teal-600 bg-teal-50 text-teal-800 text-sm font-semibold flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-4 h-4" />
                  {selfiePreview ? 'Retake Camera' : 'Take Selfie'}
                </button>
                <button
                  type="button"
                  onClick={() => selfieInputRef.current?.click()}
                  className="py-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-700 text-sm font-medium flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-4 h-4" />
                  Upload File
                </button>
              </div>
              {selfiePreview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selfiePreview}
                  alt="Selfie preview"
                  className="w-24 h-24 rounded-xl object-cover border border-slate-200"
                />
              )}
            </div>

            {/* GPS status */}
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                startGps?.location_captured
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-amber-50 text-amber-900'
              }`}
            >
              {startGps?.location_captured ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Location captured ✓</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {startGps
                      ? startGps.error || 'GPS off — day will start with location not captured'
                      : 'Requesting GPS location…'}
                  </span>
                </>
              )}
            </div>

            <button
              type="submit"
              disabled={submittingStart || selectedAreas.length === 0}
              className="w-full py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold text-base flex items-center justify-center gap-2"
            >
              {submittingStart && <Loader2 className="w-5 h-5 animate-spin" />}
              Confirm Start Day
            </button>
          </form>
        </main>
      )}

      {/* PANEL: ADD / EDIT VISIT */}
      {panel === 'visit-form' && (
        <main className="px-3.5 pt-4">
          <form
            onSubmit={handleVisitSubmit}
            className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-bold text-slate-900">
                {editingVisitId ? 'Edit Visit' : 'Add Visit'}
              </h1>
              <button
                type="button"
                onClick={() => setPanel('today')}
                className="text-sm text-slate-500 hover:text-slate-700"
              >
                Cancel
              </button>
            </div>

            {/* GPS Banner */}
            {!editingVisitId && (
              <div
                className={`p-2.5 rounded-xl text-xs flex items-center justify-between gap-2 ${
                  visitGps?.location_captured
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-amber-50 text-amber-900'
                }`}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <MapPin className="w-4 h-4 shrink-0" />
                  {visitGps?.location_captured
                    ? 'Location captured ✓'
                    : visitGps?.error || 'Capturing GPS…'}
                </span>
                {!visitGps?.location_captured && (
                  <button
                    type="button"
                    onClick={() => captureBrowserLocation(place).then(setVisitGps)}
                    className="underline font-semibold shrink-0"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {/* 1. Photo */}
            {!editingVisitId && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600 uppercase">
                  1. Photo {data?.photoRequired ? '*' : '(Optional)'}
                </label>
                <input
                  ref={visitPhotoInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handleVisitPhotoChange(e.target.files?.[0] ?? null)}
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraTarget('visit')}
                    className="py-3.5 rounded-xl border-2 border-teal-600 bg-teal-50 text-teal-800 font-semibold text-sm flex items-center justify-center gap-1.5"
                  >
                    {compressingPhoto ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Camera className="w-5 h-5" />
                    )}
                    {visitPhotoPreview ? 'Retake Camera' : 'Take Photo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => visitPhotoInputRef.current?.click()}
                    className="py-3.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-slate-700 font-semibold text-sm flex items-center justify-center gap-1.5"
                  >
                    <Upload className="w-4 h-4" />
                    Upload File
                  </button>
                </div>
                {visitPhotoPreview && (
                  <div className="flex items-center gap-3 pt-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={visitPhotoPreview}
                      alt="Visit preview"
                      className="w-20 h-20 rounded-xl object-cover border border-slate-200"
                    />
                    {visitPhotoSizeKb && (
                      <span className="text-xs text-slate-500">
                        Compressed: {visitPhotoSizeKb} KB
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 2. Person met */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                2. Person Met *
              </label>
              <input
                type="text"
                required
                placeholder="Doctor / Chemist / Owner name"
                value={personMet}
                onChange={(e) => setPersonMet(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
              />
            </div>

            {/* 3. Firm or shop name */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                3. Firm or Shop Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Sharma Medical Hall"
                value={firmName}
                onChange={(e) => setFirmName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
              />
            </div>

            {/* 4. Place */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                4. Place *
              </label>
              {data?.dayLog?.working_areas && data.dayLog.working_areas.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {data.dayLog.working_areas.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setPlace(a)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                        place === a
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-700'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              )}
              <input
                type="text"
                required
                placeholder="Town / Village"
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
              />
            </div>

            {/* 5. Type (4 large buttons) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                5. Type *
              </label>
              <div className="grid grid-cols-2 gap-2">
                {VISIT_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setVisitType(t)}
                    className={`py-3 rounded-xl font-semibold text-sm border transition ${
                      visitType === t
                        ? 'bg-teal-700 border-teal-700 text-white shadow-xs'
                        : 'bg-white border-slate-300 text-slate-800'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* 6. Productive? */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                6. Productive?
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsProductive(false);
                    setOrderValue('');
                  }}
                  className={`py-3 rounded-xl font-semibold text-sm border ${
                    !isProductive
                      ? 'bg-slate-800 border-slate-800 text-white'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => setIsProductive(true)}
                  className={`py-3 rounded-xl font-semibold text-sm border ${
                    isProductive
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  Yes (Order Booked)
                </button>
              </div>
            </div>

            {/* 7. Order value in ₹ (shown only if Productive = Yes) */}
            {isProductive && (
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-600 uppercase">
                  7. Order Value in ₹ *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="any"
                  required
                  placeholder="Enter amount in ₹"
                  value={orderValue}
                  onChange={(e) => setOrderValue(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-400 bg-emerald-50/40 font-semibold"
                />
              </div>
            )}

            {/* 8. Notes */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                8. Notes (Optional)
              </label>
              <textarea
                rows={2}
                placeholder="Any remarks…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
              />
            </div>

            <button
              type="submit"
              disabled={submittingVisit || compressingPhoto}
              className="w-full py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold text-base flex items-center justify-center gap-2"
            >
              {submittingVisit && <Loader2 className="w-5 h-5 animate-spin" />}
              {editingVisitId ? 'Update Visit' : 'Save Visit'}
            </button>
          </form>
        </main>
      )}

      {/* PANEL: END DAY */}
      {panel === 'end-day' && (
        <main className="px-3.5 pt-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-bold text-slate-900">End Day Summary</h1>
              <button
                type="button"
                onClick={() => setPanel('today')}
                className="text-sm text-slate-500"
              >
                Back
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-50 rounded-xl p-3">
                <div className="text-2xl font-extrabold text-slate-900">{totals.tc}</div>
                <div className="text-xs text-slate-500">Total Calls (TC)</div>
              </div>
              <div className="bg-emerald-50 rounded-xl p-3">
                <div className="text-2xl font-extrabold text-emerald-700">{totals.pc}</div>
                <div className="text-xs text-emerald-700">Productive (PC)</div>
              </div>
              <div className="bg-teal-50 rounded-xl p-3">
                <div className="text-xl font-extrabold text-teal-800">
                  ₹{formatCurrencyINR(totals.pob)}
                </div>
                <div className="text-xs text-teal-700">POB ₹</div>
              </div>
            </div>

            {pendingVisits.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-sm space-y-2">
                <div className="font-bold">
                  {pendingVisits.length} visit{pendingVisits.length > 1 ? 's' : ''} pending sync!
                </div>
                <p className="text-xs">
                  You must sync all offline visits before closing the day.
                </p>
                <button
                  type="button"
                  onClick={() => runSync(false)}
                  disabled={!isOnline || syncing}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-semibold"
                >
                  {syncing ? 'Syncing…' : 'Sync Pending Visits'}
                </button>
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                Remarks (Optional)
              </label>
              <textarea
                rows={3}
                placeholder="Evening summary remarks…"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
              />
            </div>

            <button
              type="button"
              disabled={pendingVisits.length > 0}
              onClick={() => setConfirmEndOpen(true)}
              className="w-full py-3.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-bold text-base"
            >
              Close Day
            </button>
          </div>
        </main>
      )}

      {/* Confirmation Popup for End Day */}
      {confirmEndOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Close today&apos;s reporting?</h2>
            <p className="text-sm text-slate-600">
              After closing, you will not be able to add, edit, or delete visits for today.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmEndOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingEnd}
                onClick={handleCloseDay}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-semibold text-sm flex items-center justify-center gap-1"
              >
                {submittingEnd && <Loader2 className="w-4 h-4 animate-spin" />}
                Yes, Close Day
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live In-App Camera Modal (works on laptop webcams & mobile browsers) */}
      {cameraTarget !== null && (
        <CameraCaptureModal
          key={cameraTarget}
          open={true}
          title={cameraTarget === 'selfie' ? 'Take Selfie' : 'Take Visit Photo'}
          facingMode={cameraTarget === 'selfie' ? 'user' : 'environment'}
          onClose={() => setCameraTarget(null)}
          onCapture={(res) => {
            if (cameraTarget === 'selfie') {
              setSelfieBlob(res.blob);
              setSelfiePreview(res.previewDataUrl);
            } else if (cameraTarget === 'visit') {
              setVisitPhotoBlob(res.blob);
              setVisitPhotoPreview(res.previewDataUrl);
              setVisitPhotoSizeKb(res.sizeKb);
            }
          }}
          onFallbackFilePicker={() => {
            if (cameraTarget === 'selfie') selfieInputRef.current?.click();
            else if (cameraTarget === 'visit') visitPhotoInputRef.current?.click();
          }}
        />
      )}

      {/* Full Photo Popup */}
      {previewPhotoUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPhotoUrl(null)}
        >
          <div className="relative max-w-md w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewPhotoUrl(null)}
              className="absolute -top-10 right-0 text-white p-2"
              aria-label="Close photo"
            >
              <X className="w-6 h-6" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewPhotoUrl}
              alt="Visit photo"
              className="w-full max-h-[80vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
