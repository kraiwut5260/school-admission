import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, NEVER, Observable } from 'rxjs';
import { ADMISSION_API_BASE_URL } from '../api/http-admission-api';
import { AC_TABLE_NAMES, ACADEMIC_VERSION } from './master';
import type { AcademicDb, AcTableKey } from './models';

/**
 * Persistence boundary for the academic module. Provide `HttpAcademicApi` instead of
 * `IndexedDbAcademicApi` in `app.config.ts` to use a real backend.
 */
export abstract class AcademicApi {
  abstract load(): Promise<AcademicDb | null>;
  abstract save(db: AcademicDb, changed: AcTableKey[]): Promise<void>;
  abstract clear(): Promise<void>;
  abstract externalChanges(): Observable<void>;
}

const DB_NAME = 'school-academic';
const STORE = 'tables';
const CHANNEL = 'school-academic-db';

/** Browser demo storage. Attendance and score tables are too large for localStorage, so each table is an IndexedDB record. */
@Injectable()
export class IndexedDbAcademicApi extends AcademicApi {
  private dbPromise?: Promise<IDBDatabase>;
  private readonly channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);

  private open(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbPromise;
  }

  async load(): Promise<AcademicDb | null> {
    const idb = await this.open();
    const tx = idb.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())]);
    const db = Object.fromEntries(keys.map((k, i) => [k as string, values[i]])) as Partial<AcademicDb>;
    if (db.meta?.version !== ACADEMIC_VERSION) return null;
    for (const key of Object.keys(AC_TABLE_NAMES) as AcTableKey[]) {
      if (db[key] === undefined) return null;
    }
    return db as AcademicDb;
  }

  async save(db: AcademicDb, changed: AcTableKey[]): Promise<void> {
    const idb = await this.open();
    const tx = idb.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    for (const key of changed) store.put(db[key], key);
    await done(tx);
    this.channel?.postMessage('changed');
  }

  async clear(): Promise<void> {
    const idb = await this.open();
    const tx = idb.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    await done(tx);
  }

  externalChanges(): Observable<void> {
    const channel = this.channel;
    if (!channel) return NEVER;
    return new Observable<void>((sub) => {
      const handler = () => sub.next();
      channel.addEventListener('message', handler);
      return () => channel.removeEventListener('message', handler);
    });
  }
}

/**
 * REST implementation, one collection per table:
 *   GET {base}/{AC_TABLE}  -> rows      PUT {base}/{AC_TABLE}  <- rows (full replace)
 */
@Injectable()
export class HttpAcademicApi extends AcademicApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(ADMISSION_API_BASE_URL);

  async load(): Promise<AcademicDb | null> {
    const keys = Object.keys(AC_TABLE_NAMES) as AcTableKey[];
    const values = await Promise.all(keys.map((k) => firstValueFrom(this.http.get<unknown>(`${this.baseUrl}/${AC_TABLE_NAMES[k]}`))));
    return Object.fromEntries(keys.map((k, i) => [k, values[i]])) as unknown as AcademicDb;
  }

  async save(db: AcademicDb, changed: AcTableKey[]): Promise<void> {
    await Promise.all(changed.map((k) => firstValueFrom(this.http.put(`${this.baseUrl}/${AC_TABLE_NAMES[k]}`, db[k]))));
  }

  async clear(): Promise<void> {
    throw new Error('Resetting data is not supported against a live backend');
  }

  externalChanges(): Observable<void> {
    return NEVER;
  }
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
