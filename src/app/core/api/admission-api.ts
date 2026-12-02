import type { Observable } from 'rxjs';
import type { AdmissionDb } from '../models';

export type TableKey = keyof AdmissionDb;

/** Maps store collections to the physical table names used by the backend. */
export const TABLE_NAMES: Record<TableKey, string> = {
  settings: 'ADM_SETTINGS',
  applicants: 'ADM_APPLICANT',
  parents: 'ADM_PARENT',
  educations: 'ADM_EDUCATION',
  documents: 'ADM_DOCUMENT',
  payments: 'ADM_PAYMENT',
  examSessions: 'ADM_EXAM_SESSION',
  exams: 'ADM_EXAM',
  scores: 'ADM_SCORE',
  results: 'ADM_RESULT',
  confirms: 'ADM_CONFIRM',
  notifications: 'ADM_NOTIFICATION',
  students: 'ST_STUDENT',
  studentAddresses: 'ST_STUDENT_ADDRESS',
  studentParents: 'ST_PARENT',
  health: 'ST_HEALTH',
  studentDocuments: 'ST_STUDENT_DOCUMENT',
  academicYears: 'ST_ACADEMIC_YEAR',
  classrooms: 'ST_CLASSROOM',
  studentClasses: 'ST_STUDENT_CLASS',
  statusHistory: 'ST_STUDENT_STATUS_HISTORY',
  transfers: 'ST_TRANSFER_HISTORY',
  graduations: 'ST_GRADUATION',
  issuedDocuments: 'ST_ISSUED_DOCUMENT',
  mPrefix: 'M_PREFIX',
  mReligion: 'M_RELIGION',
  mNationality: 'M_NATIONALITY',
  mEthnicity: 'M_ETHNICITY',
  mProvince: 'M_PROVINCE',
  mDistrict: 'M_DISTRICT',
  mSubdistrict: 'M_SUBDISTRICT',
  mGradeLevel: 'M_GRADE_LEVEL',
  mStudentStatus: 'M_STUDENT_STATUS',
};

/** Tables owned by the student registry module (ST_* and M_*). */
export const REGISTRY_TABLES: TableKey[] = [
  'students',
  'studentAddresses',
  'studentParents',
  'health',
  'studentDocuments',
  'academicYears',
  'classrooms',
  'studentClasses',
  'statusHistory',
  'transfers',
  'graduations',
  'issuedDocuments',
];

export const MASTER_TABLES: TableKey[] = [
  'mPrefix',
  'mReligion',
  'mNationality',
  'mEthnicity',
  'mProvince',
  'mDistrict',
  'mSubdistrict',
  'mGradeLevel',
  'mStudentStatus',
];

/**
 * Persistence boundary for the admission module. Swap the provider in `app.config.ts`
 * from `LocalStorageAdmissionApi` to `HttpAdmissionApi` to use a real backend.
 */
export abstract class AdmissionApi {
  abstract load(): Promise<AdmissionDb | null>;
  abstract save(db: AdmissionDb, changed: TableKey[]): Promise<void>;
  abstract clear(): Promise<void>;
  /** Emits when data was changed outside this tab (another tab, or a server push). */
  abstract externalChanges(): Observable<void>;
}
