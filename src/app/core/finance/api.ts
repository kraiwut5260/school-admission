import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, NEVER, Observable } from 'rxjs';
import { ADMISSION_API_BASE_URL } from '../api/http-admission-api';
import { FINANCE_VERSION, FN_TABLE_NAMES } from './master';
import type { FinanceDb, FnTableKey } from './models';

/**
 * Persistence boundary for the finance module. Provide `HttpFinanceApi` instead of
 * `IndexedDbFinanceApi` in `app.config.ts` to use a real backend.
 */
export abstract class FinanceApi {
  abstract load(): Promise<FinanceDb | null>;
  abstract save(db: FinanceDb, changed: FnTableKey[]): Promise<void>;
  abstract clear(): Promise<void>;
  abstract externalChanges(): Observable<void>;
}

const DB_NAME = 'school-finance';
const STORE = 'tables';
const CHANNEL = 'school-finance-db';

/** Browser demo storage: each table is one IndexedDB record. */
@Injectable()
export class IndexedDbFinanceApi extends FinanceApi {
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

  async load(): Promise<FinanceDb | null> {
    const idb = await this.open();
    const store = idb.transaction(STORE, 'readonly').objectStore(STORE);
    const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())]);
    const db = Object.fromEntries(keys.map((k, i) => [k as string, values[i]])) as Partial<FinanceDb>;
    if (db.meta?.version !== FINANCE_VERSION) return null;
    for (const key of Object.keys(FN_TABLE_NAMES) as FnTableKey[]) {
      if (db[key] === undefined) return null;
    }
    return db as FinanceDb;
  }

  async save(db: FinanceDb, changed: FnTableKey[]): Promise<void> {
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
 *   GET {base}/{FN_TABLE}  -> rows      PUT {base}/{FN_TABLE}  <- rows (full replace)
 */
@Injectable()
export class HttpFinanceApi extends FinanceApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(ADMISSION_API_BASE_URL);

  async load(): Promise<FinanceDb | null> {
    const keys = Object.keys(FN_TABLE_NAMES) as FnTableKey[];
    const values = await Promise.all(keys.map((k) => firstValueFrom(this.http.get<unknown>(`${this.baseUrl}/${FN_TABLE_NAMES[k]}`))));
    return Object.fromEntries(keys.map((k, i) => [k, values[i]])) as unknown as FinanceDb;
  }

  async save(db: FinanceDb, changed: FnTableKey[]): Promise<void> {
    await Promise.all(changed.map((k) => firstValueFrom(this.http.put(`${this.baseUrl}/${FN_TABLE_NAMES[k]}`, db[k]))));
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
