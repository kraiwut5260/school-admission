import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AdmissionStore } from '../admission-store';
import { FinanceApi } from './api';
import { FINANCE_VERSION } from './master';
import type { FinanceDb, FnTableKey } from './models';
import { emptyFinanceDb, seedFinance } from './seed';

@Injectable({ providedIn: 'root' })
export class FinanceStore {
  private readonly api = inject(FinanceApi);
  private readonly registry = inject(AdmissionStore);
  private readonly _db = signal<FinanceDb>(emptyFinanceDb());
  private readonly _ready = signal(false);

  readonly db = this._db.asReadonly();
  readonly ready = this._ready.asReadonly();

  constructor() {
    const sub = this.api.externalChanges().subscribe(() => void this.reload());
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  async init(): Promise<void> {
    const loaded = await this.api.load();
    if (loaded && loaded.meta.version === FINANCE_VERSION) this._db.set(loaded);
    else await this.replace(seedFinance(this.registry.db()));
    this._ready.set(true);
  }

  async reload(): Promise<void> {
    const loaded = await this.api.load();
    if (loaded) this._db.set(loaded);
  }

  /** Re-seeds from the current registry data (call after the registry itself was reset). */
  async resetDemo(empty = false): Promise<void> {
    await this.api.clear();
    await this.replace(empty ? emptyFinanceDb() : seedFinance(this.registry.db()));
  }

  /**
   * Applies a mutation to a copy of the listed tables, then persists them. Only the tables named in
   * `tables` may be modified inside `fn`; if `fn` throws, nothing is saved.
   */
  async mutate<R>(tables: FnTableKey[], fn: (draft: FinanceDb) => R): Promise<R> {
    const current = this._db();
    const draft = { ...current } as FinanceDb;
    for (const t of new Set(tables)) (draft as unknown as Record<string, unknown>)[t] = structuredClone(current[t]);
    const result = fn(draft);
    await this.api.save(draft, [...new Set(tables)]);
    this._db.set(draft);
    return result;
  }

  private async replace(db: FinanceDb): Promise<void> {
    this._db.set(db);
    await this.api.save(db, Object.keys(db) as FnTableKey[]);
  }
}
