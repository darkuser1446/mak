import { openDB, type IDBPDatabase } from 'idb';
import type { PendingOfflineVisit } from '../types';

const DB_NAME = 'mr-daily-tracking-offline';
const DB_VERSION = 1;
const STORE_PENDING = 'pending_visits';
const STORE_CACHE = 'today_cache';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_PENDING)) {
          db.createObjectStore(STORE_PENDING, { keyPath: 'client_id' });
        }
        if (!db.objectStoreNames.contains(STORE_CACHE)) {
          db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function enqueueOfflineVisit(visit: PendingOfflineVisit): Promise<void> {
  const db = await getDb();
  await db.put(STORE_PENDING, visit);
}

export async function listPendingOfflineVisits(mrId?: string): Promise<PendingOfflineVisit[]> {
  const db = await getDb();
  const all = (await db.getAll(STORE_PENDING)) as PendingOfflineVisit[];
  const filtered = mrId ? all.filter((v) => v.mr_id === mrId) : all;
  return filtered.sort((a, b) => a.client_time.localeCompare(b.client_time));
}

export async function removePendingOfflineVisit(clientId: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_PENDING, clientId);
}

export async function saveTodaySnapshot(mrId: string, snapshot: unknown): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_CACHE, {
      key: `today_${mrId}`,
      snapshot,
      savedAt: Date.now(),
    });
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadTodaySnapshot<T>(mrId: string): Promise<T | null> {
  try {
    const db = await getDb();
    const record = await db.get(STORE_CACHE, `today_${mrId}`);
    return (record?.snapshot as T) ?? null;
  } catch {
    return null;
  }
}

export async function syncPendingOfflineVisits(mrId?: string): Promise<{
  synced: number;
  failed: number;
  errors: string[];
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0, errors: ['Device is offline.'] };
  }

  const pending = await listPendingOfflineVisits(mrId);
  let synced = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const item of pending) {
    try {
      const formData = new FormData();
      formData.append('client_id', item.client_id);
      formData.append('log_date', item.log_date);
      formData.append('person_met', item.person_met);
      formData.append('firm_name', item.firm_name);
      formData.append('place', item.place);
      formData.append('visit_type', item.visit_type);
      formData.append('is_productive', String(item.is_productive));
      formData.append('order_value', String(item.order_value));
      if (item.notes) formData.append('notes', item.notes);
      formData.append('client_time', item.client_time);
      if (item.lat !== null) formData.append('lat', String(item.lat));
      if (item.lng !== null) formData.append('lng', String(item.lng));
      if (item.accuracy_m !== null) formData.append('accuracy_m', String(item.accuracy_m));
      formData.append('location_captured', String(item.location_captured));
      if (item.photo_blob) {
        formData.append('photo', item.photo_blob, `${item.client_id}.jpg`);
      }

      const res = await fetch('/api/mr/visits', {
        method: 'POST',
        body: formData,
      });

      if (res.ok) {
        await removePendingOfflineVisit(item.client_id);
        synced += 1;
      } else {
        const data = await res.json().catch(() => ({}));
        failed += 1;
        errors.push(data.error || `HTTP ${res.status}`);
      }
    } catch (err) {
      failed += 1;
      errors.push(err instanceof Error ? err.message : 'Network error');
    }
  }

  return { synced, failed, errors };
}
