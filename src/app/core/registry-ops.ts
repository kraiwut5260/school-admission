import { EXIT_STATUSES } from './master-data';
import type {
  AdmissionDb,
  IssueDocType,
  StAcademicYear,
  StClassroom,
  StHealth,
  StParent,
  StStudent,
  StStudentAddress,
  StStudentClass,
  StudentStatusCode,
} from './models';
import { uid } from './utils';

export const STUDYING: StudentStatusCode[] = ['ACTIVE', 'SUSPEND', 'TRANSFER_IN'];

export function isStudying(code: StudentStatusCode): boolean {
  return STUDYING.includes(code);
}

export function toBe(date: string): number {
  return new Date(date).getFullYear() + 543;
}

/** Year-level rows (ST_STUDENT_CLASS) point at semester 1 of the academic year. */
export function yearRow(db: AdmissionDb, academicYear: string, semester = 1): StAcademicYear | undefined {
  return db.academicYears.find((y) => y.academic_year === academicYear && y.semester === semester);
}

export function currentTerm(db: AdmissionDb): StAcademicYear | undefined {
  return db.academicYears.find((y) => y.is_current) ?? db.academicYears.at(-1);
}

export function academicYears(db: AdmissionDb): string[] {
  return [...new Set(db.academicYears.map((y) => y.academic_year))].sort();
}

export function roomIndex(room: StClassroom): number {
  return Number(room.classroom_code.split('/')[1] ?? 1);
}

export function nextStudentId(db: AdmissionDb, beYear: string | number): string {
  const yy = String(beYear).slice(-2);
  const max = db.students
    .filter((s) => s.student_id.length === 7 && s.student_id.startsWith(yy))
    .reduce((m, s) => Math.max(m, Number(s.student_id.slice(2))), 0);
  return `${yy}${String(max + 1).padStart(5, '0')}`;
}

export function nextStudentCode(db: AdmissionDb): string {
  const max = db.students.reduce((m, s) => Math.max(m, Number(s.student_code) || 0), 10000);
  return String(max + 1);
}

export type StudentCore = Omit<
  StStudent,
  'student_id' | 'student_code' | 'current_status' | 'graduate_date' | 'created_at' | 'updated_at'
>;

export interface StudentInput {
  student: StudentCore;
  addresses: Omit<StStudentAddress, 'address_id' | 'student_id'>[];
  parents: Omit<StParent, 'parent_id' | 'student_id'>[];
  health: Omit<StHealth, 'health_id' | 'student_id'>;
}

export interface RegisterOptions {
  /** Academic year (พ.ศ.) the student starts in; also used as the student ID prefix. */
  entry_year: string;
  classroom_id: string | null;
  status: 'ACTIVE' | 'TRANSFER_IN';
  remark: string;
  approved_by: string;
  transfer?: { school_name: string; province: string; reason: string };
  documents?: { document_type: string; document_no?: string; file_name: string; upload_date?: string }[];
  student_id?: string;
}

export function registerStudent(db: AdmissionDb, input: StudentInput, opts: RegisterOptions, now: string): string {
  const studentId = opts.student_id ?? nextStudentId(db, opts.entry_year);
  const date = input.student.admission_date || now.slice(0, 10);
  db.students.push({
    ...input.student,
    admission_date: date,
    student_id: studentId,
    student_code: nextStudentCode(db),
    current_status: 'ACTIVE',
    graduate_date: null,
    created_at: now,
    updated_at: now,
  });
  writeChildren(db, studentId, input);
  const year = yearRow(db, opts.entry_year);
  if (opts.classroom_id && year) assignClass(db, studentId, year.academic_year_id, opts.classroom_id, date);
  db.statusHistory.push({
    status_history_id: uid('SH'),
    student_id: studentId,
    status_code: opts.status,
    effective_date: date,
    end_date: null,
    remark: opts.remark,
    approved_by: opts.approved_by,
  });
  if (opts.transfer) {
    db.transfers.push({ transfer_id: uid('TR'), student_id: studentId, transfer_type: 'IN', transfer_date: date, ...opts.transfer });
  }
  for (const d of opts.documents ?? []) addStudentDocument(db, studentId, d, now);
  return studentId;
}

export function updateStudent(db: AdmissionDb, studentId: string, input: StudentInput, now: string): void {
  const s = db.students.find((x) => x.student_id === studentId);
  if (!s) return;
  Object.assign(s, input.student, { updated_at: now });
  db.studentAddresses = db.studentAddresses.filter((a) => a.student_id !== studentId);
  db.studentParents = db.studentParents.filter((p) => p.student_id !== studentId);
  db.health = db.health.filter((h) => h.student_id !== studentId);
  writeChildren(db, studentId, input);
}

function writeChildren(db: AdmissionDb, studentId: string, input: StudentInput): void {
  for (const a of input.addresses) db.studentAddresses.push({ ...a, address_id: uid('AD'), student_id: studentId });
  const hasPrimary = input.parents.some((p) => p.is_primary_contact);
  input.parents.forEach((p, i) =>
    db.studentParents.push({
      ...p,
      is_primary_contact: hasPrimary ? p.is_primary_contact : i === 0,
      parent_id: uid('PA'),
      student_id: studentId,
    }),
  );
  db.health.push({ ...input.health, health_id: uid('HE'), student_id: studentId });
}

export function addStudentDocument(
  db: AdmissionDb,
  studentId: string,
  d: { document_type: string; document_no?: string; file_name: string; upload_date?: string },
  now: string,
): void {
  const id = uid('SD');
  db.studentDocuments.push({
    document_id: id,
    student_id: studentId,
    document_type: d.document_type,
    document_no: d.document_no ?? '',
    file_name: d.file_name,
    file_path: `/students/${studentId}/${id}-${d.file_name}`,
    upload_date: d.upload_date ?? now,
  });
}

export function activeClass(db: AdmissionDb, studentId: string, yearId: string): StStudentClass | undefined {
  return db.studentClasses.find((c) => c.student_id === studentId && c.academic_year_id === yearId && !c.leave_date);
}

/** Puts a student in a room for the year, closing any other open row in that year as MOVED. */
export function assignClass(db: AdmissionDb, studentId: string, yearId: string, classroomId: string, date: string): void {
  const current = activeClass(db, studentId, yearId);
  if (current?.classroom_id === classroomId) return;
  if (current) {
    current.status = 'MOVED';
    current.leave_date = date;
  }
  const inRoom = db.studentClasses.filter((c) => c.academic_year_id === yearId && c.classroom_id === classroomId && !c.leave_date);
  db.studentClasses.push({
    student_class_id: uid('SC'),
    student_id: studentId,
    academic_year_id: yearId,
    classroom_id: classroomId,
    student_no: inRoom.reduce((m, c) => Math.max(m, c.student_no), 0) + 1,
    enroll_date: date,
    leave_date: null,
    status: 'STUDYING',
  });
}

/** Renumbers a room the usual Thai way: boys first, then girls, each sorted by Thai name. */
export function renumberRoom(db: AdmissionDb, yearId: string, classroomId: string): void {
  const rows = db.studentClasses.filter((c) => c.academic_year_id === yearId && c.classroom_id === classroomId && !c.leave_date);
  const byId = new Map(db.students.map((s) => [s.student_id, s]));
  rows
    .sort((a, b) => {
      const sa = byId.get(a.student_id)!;
      const sb = byId.get(b.student_id)!;
      if (sa.gender !== sb.gender) return sa.gender === 'M' ? -1 : 1;
      return `${sa.first_name_th} ${sa.last_name_th}`.localeCompare(`${sb.first_name_th} ${sb.last_name_th}`, 'th');
    })
    .forEach((r, i) => (r.student_no = i + 1));
}

export interface StatusChange {
  status_code: StudentStatusCode;
  effective_date: string;
  remark: string;
  approved_by: string;
  transfer?: { school_name: string; province: string; reason: string };
}

export function changeStatus(db: AdmissionDb, studentId: string, change: StatusChange, now: string): void {
  const s = db.students.find((x) => x.student_id === studentId);
  if (!s) return;
  const date = change.effective_date;
  for (const h of db.statusHistory) {
    if (h.student_id === studentId && !h.end_date) h.end_date = date;
  }
  db.statusHistory.push({
    status_history_id: uid('SH'),
    student_id: studentId,
    status_code: change.status_code,
    effective_date: date,
    end_date: null,
    remark: change.remark,
    approved_by: change.approved_by,
  });
  s.current_status = change.status_code === 'TRANSFER_IN' ? 'ACTIVE' : change.status_code;
  s.updated_at = now;
  if (EXIT_STATUSES.includes(change.status_code)) {
    for (const c of db.studentClasses) {
      if (c.student_id === studentId && !c.leave_date) {
        c.leave_date = date;
        c.status = change.status_code === 'GRADUATED' ? 'GRADUATED' : 'LEFT';
      }
    }
  }
  if (change.status_code === 'TRANSFER_OUT' && change.transfer) {
    db.transfers.push({ transfer_id: uid('TR'), student_id: studentId, transfer_type: 'OUT', transfer_date: date, ...change.transfer });
  }
  if (change.status_code === 'GRADUATED') {
    s.graduate_date = date;
    recordGraduation(db, studentId, date);
  }
}

export function lastLevelCode(db: AdmissionDb, studentId: string): string {
  const rows = db.studentClasses.filter((c) => c.student_id === studentId);
  const yearOrder = new Map(db.academicYears.map((y) => [y.academic_year_id, y.academic_year]));
  rows.sort((a, b) => (yearOrder.get(a.academic_year_id) ?? '').localeCompare(yearOrder.get(b.academic_year_id) ?? ''));
  const room = db.classrooms.find((r) => r.classroom_id === rows.at(-1)?.classroom_id);
  return room?.level_code ?? '';
}

function recordGraduation(db: AdmissionDb, studentId: string, date: string): void {
  if (db.graduations.some((g) => g.student_id === studentId)) return;
  const year = String(toBe(date) - (new Date(date).getMonth() < 4 ? 1 : 0));
  const seq = db.graduations.filter((g) => g.graduation_year === year).length + 1;
  db.graduations.push({
    graduation_id: uid('GR'),
    student_id: studentId,
    graduation_year: year,
    graduation_date: date,
    level_code: lastLevelCode(db, studentId),
    certificate_no: `${String(seq).padStart(4, '0')}/${year}`,
    transcript_no: `ปพ.1-${year}-${String(seq).padStart(4, '0')}`,
  });
}

export type PromotionAction = 'PROMOTE' | 'REPEAT' | 'GRADUATE';

export interface PromotionRow {
  student_id: string;
  from_class_id: string;
  from_room_id: string;
  action: PromotionAction;
  to_room_id: string | null;
}

/**
 * Proposes next-year placement for every student still sitting in a room in `fromYear`:
 * move up one grade into the matching room (same program and room number), or graduate
 * at the last grade of a stage.
 */
export function buildPromotionPlan(db: AdmissionDb, fromYear: string, continueAfterStage: boolean): PromotionRow[] {
  const from = yearRow(db, fromYear);
  if (!from) return [];
  const levels = new Map(db.mGradeLevel.map((l) => [l.level_code, l]));
  const rooms = new Map(db.classrooms.map((r) => [r.classroom_id, r]));
  const students = new Map(db.students.map((s) => [s.student_id, s]));
  return db.studentClasses
    .filter((c) => c.academic_year_id === from.academic_year_id && !c.leave_date && c.status === 'STUDYING')
    .filter((c) => isStudying(students.get(c.student_id)?.current_status ?? 'LEAVE'))
    .map((c): PromotionRow => {
      const room = rooms.get(c.classroom_id)!;
      const level = levels.get(room.level_code);
      const suspended = students.get(c.student_id)?.current_status === 'SUSPEND';
      if (suspended) return { student_id: c.student_id, from_class_id: c.student_class_id, from_room_id: room.classroom_id, action: 'REPEAT', to_room_id: room.classroom_id };
      const graduate = !level?.next_level_code || (level.is_final && !continueAfterStage);
      if (graduate) return { student_id: c.student_id, from_class_id: c.student_class_id, from_room_id: room.classroom_id, action: 'GRADUATE', to_room_id: null };
      return {
        student_id: c.student_id,
        from_class_id: c.student_class_id,
        from_room_id: room.classroom_id,
        action: 'PROMOTE',
        to_room_id: targetRoom(db, room, level!.next_level_code!)?.classroom_id ?? null,
      };
    });
}

export function targetRoom(db: AdmissionDb, from: StClassroom, levelCode: string): StClassroom | undefined {
  const candidates = db.classrooms.filter((r) => r.level_code === levelCode);
  return (
    candidates.find((r) => r.program === from.program && roomIndex(r) === roomIndex(from)) ??
    candidates.find((r) => r.program === from.program) ??
    candidates.find((r) => roomIndex(r) === roomIndex(from)) ??
    candidates[0]
  );
}

export function executePromotion(
  db: AdmissionDb,
  toYear: string,
  plan: PromotionRow[],
  date: string,
  approvedBy: string,
  now: string,
): { promoted: number; repeated: number; graduated: number } {
  const to = yearRow(db, toYear);
  if (!to) throw new Error(`ไม่พบปีการศึกษา ${toYear}`);
  const result = { promoted: 0, repeated: 0, graduated: 0 };
  const touched = new Set<string>();
  for (const row of plan) {
    const from = db.studentClasses.find((c) => c.student_class_id === row.from_class_id);
    if (!from || from.leave_date) continue;
    if (row.action === 'GRADUATE') {
      changeStatus(
        db,
        row.student_id,
        { status_code: 'GRADUATED', effective_date: date, remark: 'สำเร็จการศึกษา (เลื่อนชั้นประจำปี)', approved_by: approvedBy },
        now,
      );
      result.graduated++;
      continue;
    }
    if (!row.to_room_id || activeClass(db, row.student_id, to.academic_year_id)) continue;
    from.leave_date = date;
    from.status = row.action === 'PROMOTE' ? 'PROMOTED' : 'REPEATED';
    db.studentClasses.push({
      student_class_id: uid('SC'),
      student_id: row.student_id,
      academic_year_id: to.academic_year_id,
      classroom_id: row.to_room_id,
      student_no: 0,
      enroll_date: to.start_date,
      leave_date: null,
      status: 'STUDYING',
    });
    touched.add(row.to_room_id);
    if (row.action === 'PROMOTE') result.promoted++;
    else result.repeated++;
  }
  touched.forEach((roomId) => renumberRoom(db, to.academic_year_id, roomId));
  return result;
}

export function setCurrentYear(db: AdmissionDb, academicYearId: string): void {
  for (const y of db.academicYears) y.is_current = y.academic_year_id === academicYearId;
}

export function addAcademicYear(db: AdmissionDb, academicYear: string): void {
  if (db.academicYears.some((y) => y.academic_year === academicYear)) return;
  const ce = Number(academicYear) - 543;
  db.academicYears.push(
    { academic_year_id: `AY-${academicYear}-1`, academic_year: academicYear, semester: 1, start_date: `${ce}-05-16`, end_date: `${ce}-10-10`, is_current: false },
    { academic_year_id: `AY-${academicYear}-2`, academic_year: academicYear, semester: 2, start_date: `${ce}-11-01`, end_date: `${ce + 1}-03-31`, is_current: false },
  );
  db.academicYears.sort((a, b) => (a.academic_year + a.semester).localeCompare(b.academic_year + b.semester));
}

export function issueDocument(
  db: AdmissionDb,
  studentId: string,
  docType: IssueDocType,
  purpose: string,
  issuedBy: string,
  now: string,
): string {
  const be = toBe(now);
  const seq = db.issuedDocuments.filter((d) => toBe(d.issued_date) === be).length + 1;
  const id = uid('IS');
  db.issuedDocuments.push({
    issue_id: id,
    student_id: studentId,
    doc_type: docType,
    doc_no: `${seq}/${be}`,
    issued_date: now,
    purpose,
    issued_by: issuedBy,
  });
  return id;
}

/** Splits "นายสมชาย ศรีสุข" into prefix / first / last name. */
export function splitThaiName(full: string): { prefix: string; first: string; last: string } {
  const prefixes = ['นางสาว', 'เด็กหญิง', 'เด็กชาย', 'นาง', 'นาย', 'ดร.'];
  const trimmed = full.trim();
  const prefix = prefixes.find((p) => trimmed.startsWith(p)) ?? '';
  const [first = '', ...rest] = trimmed.slice(prefix.length).trim().split(/\s+/);
  return { prefix, first, last: rest.join(' ') };
}
