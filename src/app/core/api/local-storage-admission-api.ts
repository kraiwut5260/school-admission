import { Injectable } from '@angular/core';
import { filter, fromEvent, map, type Observable } from 'rxjs';
import type { AdmissionDb } from '../models';
import { AdmissionApi, type TableKey } from './admission-api';

const STORAGE_KEY = 'school-admission-db-v2';
const LEGACY_KEYS = ['school-admission-db-v1'];

@Injectable()
export class LocalStorageAdmissionApi extends AdmissionApi {
  async load(): Promise<AdmissionDb | null> {
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AdmissionDb) : null;
  }

  async save(db: AdmissionDb, _changed: TableKey[]): Promise<void> {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      throw new Error('พื้นที่จัดเก็บในเบราว์เซอร์เต็ม กรุณาลบไฟล์แนบบางส่วนหรือรีเซ็ตข้อมูลตัวอย่าง');
    }
  }

  async clear(): Promise<void> {
    localStorage.removeItem(STORAGE_KEY);
  }

  externalChanges(): Observable<void> {
    return fromEvent<StorageEvent>(window, 'storage').pipe(
      filter((e) => e.key === STORAGE_KEY),
      map(() => undefined),
    );
  }
}
