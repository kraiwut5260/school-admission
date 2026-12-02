import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AdmissionStore } from '../admission-store';
import { AcademicApi } from './api';
import type { AcademicDb, AcTableKey } from './models';
import { emptyAcademicDb, seedAcademic } from './seed';

@Injectable({ providedIn: 'root' })
export class AcademicStore {
  private readonly api = inject(AcademicApi);
  private readonly registry = inject(AdmissionStore);
  private readonly _db = signal<AcademicDb>(emptyAcademicDb());
  private readonly _ready = signal(false);

  readonly db = this._db.asReadonly();
  readonly ready = this._ready.asReadonly();

  constructor() {
    const sub = this.api.externalChanges().subscribe(() => void this.reload());
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  async init(): Promise<void> {
    const loaded = await this.api.load();
    if (loaded) {
      this._db.set(loaded);
    } else {
      await this.replace(seedAcademic(this.registry.db()));
    }
    this._ready.set(true);
  }

  async reload(): Promise<void> {
    const loaded = await this.api.load();
    if (loaded) this._db.set(loaded);
  }

  /** Re-seeds from the current registry data (call after the registry itself was reset). */
  async resetDemo(empty = false): Promise<void> {
    await this.api.clear();
    await this.replace(empty ? emptyAcademicDb(this.registry.db()) : seedAcademic(this.registry.db()));
  }

  /**
   * Applies a mutation to a copy of the listed tables, then persists them.
   * Only the tables named in `tables` may be modified inside `fn`.
   */
  async mutate<R>(tables: AcTableKey[], fn: (draft: AcademicDb) => R): Promise<R> {
    const current = this._db();
    const draft = { ...current } as AcademicDb;
    for (const t of tables) (draft as unknown as Record<string, unknown>)[t] = structuredClone(current[t]);
    const result = fn(draft);
    await this.api.save(draft, tables);
    this._db.set(draft);
    return result;
  }

  private async replace(db: AcademicDb): Promise<void> {
    this._db.set(db);
    await this.api.save(db, Object.keys(db) as AcTableKey[]);
  }
}
