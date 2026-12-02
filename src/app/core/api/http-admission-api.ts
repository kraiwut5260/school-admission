import { HttpClient } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { firstValueFrom, NEVER, type Observable } from 'rxjs';
import type { AdmissionDb } from '../models';
import { AdmissionApi, TABLE_NAMES, type TableKey } from './admission-api';

export const ADMISSION_API_BASE_URL = new InjectionToken<string>('ADMISSION_API_BASE_URL', {
  factory: () => '/api',
});

/**
 * REST implementation. Expects the backend to expose, per table:
 *   GET  {base}/{TABLE_NAME}   -> rows (settings returns a single object)
 *   PUT  {base}/{TABLE_NAME}   <- rows (full replace of the collection)
 */
@Injectable()
export class HttpAdmissionApi extends AdmissionApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(ADMISSION_API_BASE_URL);

  async load(): Promise<AdmissionDb | null> {
    const keys = Object.keys(TABLE_NAMES) as TableKey[];
    const values = await Promise.all(
      keys.map((k) => firstValueFrom(this.http.get<unknown>(`${this.baseUrl}/${TABLE_NAMES[k]}`))),
    );
    return Object.fromEntries(keys.map((k, i) => [k, values[i]])) as unknown as AdmissionDb;
  }

  async save(db: AdmissionDb, changed: TableKey[]): Promise<void> {
    await Promise.all(
      changed.map((k) => firstValueFrom(this.http.put(`${this.baseUrl}/${TABLE_NAMES[k]}`, db[k]))),
    );
  }

  async clear(): Promise<void> {
    throw new Error('Resetting data is not supported against a live backend');
  }

  externalChanges(): Observable<void> {
    return NEVER;
  }
}
