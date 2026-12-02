import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AdmissionApi, type TableKey } from './api/admission-api';
import * as ops from './admission-ops';
import type { AdmApplicant, AdmissionDb, Stage } from './models';
import { emptyDb, seedDemoDb } from './seed';

@Injectable({ providedIn: 'root' })
export class AdmissionStore {
  private readonly api = inject(AdmissionApi);
  private readonly _db = signal<AdmissionDb>(emptyDb());
  private readonly _ready = signal(false);

  readonly db = this._db.asReadonly();
  readonly ready = this._ready.asReadonly();

  readonly settings = computed(() => this._db().settings);
  readonly applicants = computed(() => this._db().applicants.filter((a) => !a.cancelled));

  readonly stageMap = computed(() => {
    const db = this._db();
    return new Map<string, Stage>(db.applicants.map((a) => [a.application_no, ops.stageOf(db, a.application_no)]));
  });

  readonly isOpen = computed(() => {
    const s = this.settings();
    const now = Date.now();
    return now >= new Date(s.open_at).getTime() && now <= new Date(s.close_at).getTime();
  });

  constructor() {
    const sub = this.api.externalChanges().subscribe(() => void this.reload());
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  async init(): Promise<void> {
    const loaded = await this.api.load();
    if (loaded) {
      this._db.set(loaded);
    } else {
      const seeded = seedDemoDb();
      this._db.set(seeded);
      await this.api.save(seeded, Object.keys(seeded) as TableKey[]);
    }
    this._ready.set(true);
  }

  async reload(): Promise<void> {
    const loaded = await this.api.load();
    if (loaded) this._db.set(loaded);
  }

  async resetDemo(empty = false): Promise<void> {
    await this.api.clear();
    const db = empty ? emptyDb() : seedDemoDb();
    this._db.set(db);
    await this.api.save(db, Object.keys(db) as TableKey[]);
  }

  /** Applies a mutation to a copy of the database, then persists the touched tables. */
  async mutate<R>(tables: TableKey[], fn: (draft: AdmissionDb) => R): Promise<R> {
    const draft = structuredClone(this._db());
    const result = fn(draft);
    await this.api.save(draft, tables);
    this._db.set(draft);
    return result;
  }

  applicant(no: string): AdmApplicant | undefined {
    return this._db().applicants.find((a) => a.application_no === no);
  }

  findApplicant(query: string, birthDate?: string): AdmApplicant | undefined {
    const q = query.trim().toUpperCase();
    return this._db().applicants.find(
      (a) =>
        !a.cancelled &&
        (a.application_no === q || a.citizen_id === q) &&
        (!birthDate || a.birth_date === birthDate),
    );
  }

  now(): string {
    const d = new Date();
    const offset = d.getTimezoneOffset() * 60_000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 19);
  }
}
