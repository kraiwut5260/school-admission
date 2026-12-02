import { TEACHERS } from '../master-data';
import type { AdmissionDb, GradeLevel, StAcademicYear } from '../models';
import { isStudying, yearRow } from '../registry-ops';
import { uid } from '../utils';
import { MAX_TEACHER_HOURS, PERIODS, STANDARD_ASSESSMENTS } from './master';
import type {
  AcAssessment,
  AcClassSchedule,
  AcCourseSection,
  AcGradeConfig,
  AcStudentScore,
  AcSubject,
  AcademicDb,
  AttendanceStatus,
  RoomType,
} from './models';

// ---------- time & term helpers ----------

export function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function overlaps(a: { start_time: string; end_time: string }, b: { start_time: string; end_time: string }): boolean {
  return toMinutes(a.start_time) < toMinutes(b.end_time) && toMinutes(b.start_time) < toMinutes(a.end_time);
}

/** Standard periods an entry covers (entries with custom times may cover more than one). */
export function periodsOf(entry: { start_time: string; end_time: string }): number[] {
  return PERIODS.filter((p) => overlaps(entry, { start_time: p.start, end_time: p.end })).map((p) => p.no);
}

export function termRow(reg: AdmissionDb, termId: string): StAcademicYear | undefined {
  return reg.academicYears.find((y) => y.academic_year_id === termId);
}

/** ST_STUDENT_CLASS rows are linked to semester 1 of the academic year. */
export function classYearId(reg: AdmissionDb, term: StAcademicYear): string | undefined {
  return yearRow(reg, term.academic_year, 1)?.academic_year_id;
}

export function termLabel(term: StAcademicYear | undefined): string {
  return term ? `${term.semester}/${term.academic_year}` : '-';
}

export function termSections(db: AcademicDb, termId: string): AcCourseSection[] {
  return db.sections.filter((s) => s.semester_id === termId);
}

export function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

// ---------- sections ----------

export function sectionCode(subjectCode: string, term: StAcademicYear, levelCode: string, roomNo: string): string {
  return `${subjectCode}-${term.academic_year}-${term.semester}-${levelCode}-${roomNo}`;
}

export function homeRoomId(db: AcademicDb, classroomId: string): string {
  return db.rooms.find((r) => r.homeroom_classroom_id === classroomId)?.room_id ?? '';
}

/** Opens every active subject of the class group's level for the semester; existing sections are kept. */
export function openSections(db: AcademicDb, reg: AdmissionDb, termId: string, now: string, classroomIds?: string[]): number {
  const term = termRow(reg, termId);
  if (!term) return 0;
  const active = new Set(db.curricula.filter((c) => c.status === 'ACTIVE').map((c) => c.curriculum_id));
  const levels = new Map(reg.mGradeLevel.map((l) => [l.level_code, l]));
  const existing = new Set(termSections(db, termId).map((s) => `${s.subject_id}|${s.classroom_id}`));
  let created = 0;
  for (const room of reg.classrooms) {
    if (classroomIds && !classroomIds.includes(room.classroom_id)) continue;
    const level = levels.get(room.level_code);
    if (!level || level.stage === 'KINDERGARTEN') continue;
    for (const subject of db.subjects) {
      if (subject.level_code !== room.level_code || subject.status !== 'ACTIVE' || !active.has(subject.curriculum_id)) continue;
      if (subject.semester !== 0 && subject.semester !== term.semester) continue;
      if (existing.has(`${subject.subject_id}|${room.classroom_id}`)) continue;
      db.sections.push({
        section_id: uid('CS'),
        section_code: sectionCode(subject.subject_code, term, room.level_code, room.room_no),
        semester_id: termId,
        academic_year: term.academic_year,
        semester_no: term.semester,
        subject_id: subject.subject_id,
        classroom_id: room.classroom_id,
        level_code: room.level_code,
        room_id: homeRoomId(db, room.classroom_id),
        max_student: room.max_student,
        status: 'OPEN',
        created_at: now,
      });
      created++;
    }
  }
  return created;
}

// ---------- teachers ----------

export function mainTeacherId(db: AcademicDb, sectionId: string): string | undefined {
  return db.courseTeachers.find((t) => t.section_id === sectionId && t.role === 'MAIN' && t.status === 'ACTIVE')?.teacher_id;
}

/** Weekly teaching hours (MAIN role) per teacher in a semester. */
export function teacherLoad(db: AcademicDb, termId: string): Map<string, number> {
  const ids = new Set(termSections(db, termId).filter((s) => s.status !== 'CANCELLED').map((s) => s.section_id));
  const load = new Map<string, number>();
  for (const t of db.courseTeachers) {
    if (t.role !== 'MAIN' || t.status !== 'ACTIVE' || !ids.has(t.section_id)) continue;
    load.set(t.teacher_id, (load.get(t.teacher_id) ?? 0) + t.teaching_hours);
  }
  return load;
}

function isForeign(name: string): boolean {
  return /^(Mr|Ms|Mrs)\./.test(name);
}

/**
 * Assigns a MAIN teacher to every section without one: homeroom teachers take guidance, EP rooms get
 * native English teachers, and the rest go to the least-loaded teacher of the subject's department,
 * preferring one who already teaches the same subject code.
 */
export function autoAssignTeachers(db: AcademicDb, reg: AdmissionDb, termId: string): number {
  const subjects = new Map(db.subjects.map((s) => [s.subject_id, s]));
  const classrooms = new Map(reg.classrooms.map((c) => [c.classroom_id, c]));
  const sections = termSections(db, termId).filter((s) => s.status !== 'CANCELLED');
  const load = teacherLoad(db, termId);
  const bySubject = new Map<string, Set<string>>();
  for (const s of sections) {
    const t = mainTeacherId(db, s.section_id);
    const code = subjects.get(s.subject_id)?.subject_code;
    if (t && code) bySubject.set(code, (bySubject.get(code) ?? new Set()).add(t));
  }
  let assigned = 0;
  const ordered = [...sections].sort((a, b) => a.section_code.localeCompare(b.section_code));
  for (const s of ordered) {
    if (mainTeacherId(db, s.section_id)) continue;
    const subject = subjects.get(s.subject_id);
    const room = classrooms.get(s.classroom_id);
    if (!subject || !room) continue;
    let teacherId: string | undefined;
    if (subject.dept === 'GUID') {
      teacherId = room.homeroom_teacher_id;
    } else {
      const wantsNative = subject.subject_code.startsWith('อ') && room.program === 'EP';
      const wantsChinese = subject.subject_code.startsWith('จ');
      const candidates = TEACHERS.filter((t) => t.dept === subject.dept);
      let best: { id: string; score: number } | undefined;
      for (const t of candidates) {
        const current = load.get(t.id) ?? 0;
        const over = current + subject.hours_per_week > MAX_TEACHER_HOURS;
        let score = current + (over ? 100 : 0);
        if (bySubject.get(subject.subject_code)?.has(t.id)) score -= 4;
        if (wantsNative && isForeign(t.name) && t.name !== 'Ms. Li Mei') score -= 8;
        if (wantsChinese && t.name === 'Ms. Li Mei') score -= 30;
        if (!wantsChinese && t.name === 'Ms. Li Mei') score += 30;
        if (!best || score < best.score) best = { id: t.id, score };
      }
      teacherId = best?.id;
    }
    if (!teacherId) continue;
    db.courseTeachers.push({
      course_teacher_id: uid('CT'),
      section_id: s.section_id,
      teacher_id: teacherId,
      role: 'MAIN',
      teaching_hours: subject.hours_per_week,
      status: 'ACTIVE',
    });
    load.set(teacherId, (load.get(teacherId) ?? 0) + subject.hours_per_week);
    bySubject.set(subject.subject_code, (bySubject.get(subject.subject_code) ?? new Set()).add(teacherId));
    assigned++;
  }
  return assigned;
}

// ---------- students ----------

/** Students seated in the class group for the semester's academic year. */
export function classRoster(reg: AdmissionDb, term: StAcademicYear, classroomId: string): { student_id: string; enroll_date: string }[] {
  const yearId = classYearId(reg, term);
  const status = new Map(reg.students.map((s) => [s.student_id, s.current_status]));
  return reg.studentClasses
    .filter((c) => c.academic_year_id === yearId && c.classroom_id === classroomId && !c.leave_date)
    .filter((c) => {
      const st = status.get(c.student_id);
      return st !== undefined && isStudying(st);
    })
    .map((c) => ({ student_id: c.student_id, enroll_date: c.enroll_date }));
}

/**
 * Enrolls each class group's roster into its sections and drops students who left the school
 * or no longer sit in any class this year. Students added manually from other groups are kept.
 */
export function syncCourseStudents(
  db: AcademicDb,
  reg: AdmissionDb,
  termId: string,
  sectionIds?: string[],
): { added: number; dropped: number } {
  const term = termRow(reg, termId);
  if (!term) return { added: 0, dropped: 0 };
  const yearId = classYearId(reg, term);
  const seated = new Set(reg.studentClasses.filter((c) => c.academic_year_id === yearId && !c.leave_date).map((c) => c.student_id));
  const status = new Map(reg.students.map((s) => [s.student_id, s.current_status]));
  const rosters = new Map<string, { student_id: string; enroll_date: string }[]>();
  let added = 0;
  let dropped = 0;
  for (const s of termSections(db, termId)) {
    if (s.status === 'CANCELLED' || (sectionIds && !sectionIds.includes(s.section_id))) continue;
    const roster = rosters.get(s.classroom_id) ?? classRoster(reg, term, s.classroom_id);
    rosters.set(s.classroom_id, roster);
    const rows = db.courseStudents.filter((c) => c.section_id === s.section_id);
    for (const r of roster) {
      const row = rows.find((x) => x.student_id === r.student_id);
      const date = r.enroll_date > term.start_date ? r.enroll_date : term.start_date;
      if (!row) {
        db.courseStudents.push({ course_student_id: uid('CE'), section_id: s.section_id, student_id: r.student_id, enrollment_date: date, status: 'ENROLLED' });
        added++;
      } else if (row.status === 'DROPPED') {
        row.status = 'ENROLLED';
        added++;
      }
    }
    for (const row of rows) {
      if (row.status !== 'ENROLLED') continue;
      const st = status.get(row.student_id);
      if (!st || !isStudying(st) || !seated.has(row.student_id)) {
        row.status = 'DROPPED';
        dropped++;
      }
    }
  }
  return { added, dropped };
}

export function enrolledIds(db: AcademicDb, sectionId: string, onDate?: string): string[] {
  return db.courseStudents
    .filter((c) => c.section_id === sectionId && c.status === 'ENROLLED' && (!onDate || c.enrollment_date <= onDate))
    .map((c) => c.student_id);
}

// ---------- timetable ----------

export function requiredRoomType(subject: AcSubject, stage: GradeLevel | undefined): RoomType {
  if (subject.dept === 'PE') return 'GYM';
  if (stage === 'PRIMARY') return 'CLASSROOM';
  if (subject.dept === 'SCI') return subject.subject_type === 'ADDITIONAL' ? 'LAB_COM' : 'LAB_SCI';
  if (subject.dept === 'ART') return 'ART';
  return 'CLASSROOM';
}

type Busy = Map<string, Set<string>>;

function mark(busy: Busy, key: string, slot: string): void {
  if (!key) return;
  const set = busy.get(key) ?? new Set<string>();
  set.add(slot);
  busy.set(key, set);
}

function isBusy(busy: Busy, key: string, slot: string): boolean {
  return !!key && !!busy.get(key)?.has(slot);
}

interface Occupancy {
  cls: Busy;
  teacher: Busy;
  room: Busy;
  subjectDay: Busy;
  dayLoad: Map<string, number>;
}

function occupancy(db: AcademicDb, termId: string, ignoreId?: string): Occupancy {
  const sections = new Map(termSections(db, termId).map((s) => [s.section_id, s]));
  const occ: Occupancy = { cls: new Map(), teacher: new Map(), room: new Map(), subjectDay: new Map(), dayLoad: new Map() };
  for (const e of db.schedules) {
    const s = sections.get(e.section_id);
    if (!s || e.status !== 'ACTIVE' || e.schedule_id === ignoreId) continue;
    for (const p of periodsOf(e)) {
      const slot = `${e.day_of_week}:${p}`;
      mark(occ.cls, s.classroom_id, slot);
      mark(occ.teacher, e.teacher_id, slot);
      mark(occ.room, e.room_id, slot);
    }
    mark(occ.subjectDay, s.section_id, String(e.day_of_week));
    const k = `${s.classroom_id}:${e.day_of_week}`;
    occ.dayLoad.set(k, (occ.dayLoad.get(k) ?? 0) + 1);
  }
  return occ;
}

export interface SlotChoice {
  day: number;
  period: number;
  room_id: string;
}

function bestSlot(
  db: AcademicDb,
  occ: Occupancy,
  section: AcCourseSection,
  teacherId: string,
  roomType: RoomType,
  homeRoom: string,
  rand: () => number,
): SlotChoice | null {
  const rooms = roomType === 'CLASSROOM' ? [homeRoom || section.room_id] : db.rooms.filter((r) => r.room_type === roomType && r.status === 'ACTIVE').map((r) => r.room_id);
  let best: (SlotChoice & { score: number }) | null = null;
  for (let day = 1; day <= 5; day++) {
    const sameDay = occ.subjectDay.get(section.section_id)?.has(String(day)) ? 10 : 0;
    const dayLoad = occ.dayLoad.get(`${section.classroom_id}:${day}`) ?? 0;
    for (const p of PERIODS) {
      const slot = `${day}:${p.no}`;
      if (isBusy(occ.cls, section.classroom_id, slot) || isBusy(occ.teacher, teacherId, slot)) continue;
      const room = rooms.find((r) => !isBusy(occ.room, r, slot));
      if (!room) continue;
      const score = sameDay + dayLoad + (p.no === 7 ? 2 : 0) + rand() * 0.8;
      if (!best || score < best.score) best = { day, period: p.no, room_id: room, score };
    }
  }
  return best;
}

/** Greedily places the remaining weekly periods of each section without teacher, room or class clashes. */
export function autoSchedule(
  db: AcademicDb,
  reg: AdmissionDb,
  termId: string,
  sectionIds?: string[],
  rand: () => number = Math.random,
): { placed: number; failed: number; noTeacher: number } {
  const term = termRow(reg, termId);
  if (!term) return { placed: 0, failed: 0, noTeacher: 0 };
  const subjects = new Map(db.subjects.map((s) => [s.subject_id, s]));
  const levels = new Map(reg.mGradeLevel.map((l) => [l.level_code, l]));
  const occ = occupancy(db, termId);
  const counts = new Map<string, number>();
  for (const e of db.schedules) if (e.status === 'ACTIVE') counts.set(e.section_id, (counts.get(e.section_id) ?? 0) + 1);
  const units: { section: AcCourseSection; subject: AcSubject; type: RoomType; teacher: string }[] = [];
  let noTeacher = 0;
  for (const s of termSections(db, termId)) {
    if (s.status !== 'OPEN' || (sectionIds && !sectionIds.includes(s.section_id))) continue;
    const subject = subjects.get(s.subject_id);
    if (!subject) continue;
    const need = subject.hours_per_week - (counts.get(s.section_id) ?? 0);
    if (need <= 0) continue;
    const teacher = mainTeacherId(db, s.section_id);
    if (!teacher) {
      noTeacher += need;
      continue;
    }
    const type = requiredRoomType(subject, levels.get(s.level_code)?.stage);
    for (let i = 0; i < need; i++) units.push({ section: s, subject, type, teacher });
  }
  const priority = (u: (typeof units)[number]) => (u.type === 'CLASSROOM' ? 0 : 100) + u.subject.hours_per_week;
  units.sort((a, b) => priority(b) - priority(a) || rand() - 0.5);
  let placed = 0;
  let failed = 0;
  for (const u of units) {
    const choice = bestSlot(db, occ, u.section, u.teacher, u.type, homeRoomId(db, u.section.classroom_id), rand);
    if (!choice) {
      failed++;
      continue;
    }
    const period = PERIODS.find((p) => p.no === choice.period)!;
    db.schedules.push({
      schedule_id: uid('SC'),
      section_id: u.section.section_id,
      teacher_id: u.teacher,
      room_id: choice.room_id,
      day_of_week: choice.day,
      start_time: period.start,
      end_time: period.end,
      effective_date: term.start_date,
      status: 'ACTIVE',
    });
    const slot = `${choice.day}:${choice.period}`;
    mark(occ.cls, u.section.classroom_id, slot);
    mark(occ.teacher, u.teacher, slot);
    mark(occ.room, choice.room_id, slot);
    mark(occ.subjectDay, u.section.section_id, String(choice.day));
    const k = `${u.section.classroom_id}:${choice.day}`;
    occ.dayLoad.set(k, (occ.dayLoad.get(k) ?? 0) + 1);
    placed++;
  }
  return { placed, failed, noTeacher };
}

export type ConflictType = 'TEACHER' | 'ROOM' | 'CLASS';

export interface ScheduleConflict {
  type: ConflictType;
  key: string;
  day: number;
  a: AcClassSchedule;
  b: AcClassSchedule;
}

/** Pairs of overlapping entries that share a teacher, a room, or a class group. */
export function findConflicts(db: AcademicDb, termId: string): ScheduleConflict[] {
  const sections = new Map(termSections(db, termId).map((s) => [s.section_id, s]));
  const byDay = new Map<number, AcClassSchedule[]>();
  for (const e of db.schedules) {
    if (e.status !== 'ACTIVE' || !sections.has(e.section_id)) continue;
    byDay.set(e.day_of_week, [...(byDay.get(e.day_of_week) ?? []), e]);
  }
  const out: ScheduleConflict[] = [];
  for (const [day, entries] of byDay) {
    entries.sort((x, y) => x.start_time.localeCompare(y.start_time));
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j];
        if (toMinutes(b.start_time) >= toMinutes(a.end_time)) break;
        if (a.teacher_id && a.teacher_id === b.teacher_id) out.push({ type: 'TEACHER', key: a.teacher_id, day, a, b });
        if (a.room_id === b.room_id) out.push({ type: 'ROOM', key: a.room_id, day, a, b });
        const ca = sections.get(a.section_id)!.classroom_id;
        if (ca === sections.get(b.section_id)!.classroom_id) out.push({ type: 'CLASS', key: ca, day, a, b });
      }
    }
  }
  return out;
}

/** Conflicts a new or edited entry would cause; empty when it can be saved. */
export function entryConflicts(db: AcademicDb, termId: string, entry: Omit<AcClassSchedule, 'schedule_id'> & { schedule_id?: string }): ScheduleConflict[] {
  const sections = new Map(termSections(db, termId).map((s) => [s.section_id, s]));
  const cls = sections.get(entry.section_id)?.classroom_id;
  const probe = { ...entry, schedule_id: entry.schedule_id ?? 'NEW' } as AcClassSchedule;
  const out: ScheduleConflict[] = [];
  for (const e of db.schedules) {
    if (e.status !== 'ACTIVE' || e.schedule_id === entry.schedule_id || e.day_of_week !== entry.day_of_week || !sections.has(e.section_id)) continue;
    if (!overlaps(e, entry)) continue;
    if (entry.teacher_id && e.teacher_id === entry.teacher_id) out.push({ type: 'TEACHER', key: e.teacher_id, day: e.day_of_week, a: probe, b: e });
    if (e.room_id === entry.room_id) out.push({ type: 'ROOM', key: e.room_id, day: e.day_of_week, a: probe, b: e });
    if (cls && sections.get(e.section_id)!.classroom_id === cls) out.push({ type: 'CLASS', key: cls, day: e.day_of_week, a: probe, b: e });
  }
  return out;
}

/** Moves an entry to the best free period for its class, teacher and room type. */
export function relocateEntry(db: AcademicDb, reg: AdmissionDb, termId: string, scheduleId: string): SlotChoice | null {
  const entry = db.schedules.find((e) => e.schedule_id === scheduleId);
  const section = db.sections.find((s) => s.section_id === entry?.section_id);
  const subject = db.subjects.find((s) => s.subject_id === section?.subject_id);
  if (!entry || !section || !subject) return null;
  const stage = reg.mGradeLevel.find((l) => l.level_code === section.level_code)?.stage;
  const occ = occupancy(db, termId, scheduleId);
  const choice = bestSlot(db, occ, section, entry.teacher_id, requiredRoomType(subject, stage), homeRoomId(db, section.classroom_id), () => 0);
  if (!choice) return null;
  const period = PERIODS.find((p) => p.no === choice.period)!;
  Object.assign(entry, { day_of_week: choice.day, start_time: period.start, end_time: period.end, room_id: choice.room_id });
  return choice;
}

// ---------- attendance ----------

export interface AttendanceTally {
  present: number;
  late: number;
  absent: number;
  leave: number;
  total: number;
  /** (มา + สาย) / ทั้งหมด × 100 */
  rate: number;
}

export function tally(statuses: AttendanceStatus[]): AttendanceTally {
  const t = { present: 0, late: 0, absent: 0, leave: 0, total: statuses.length, rate: 100 };
  for (const s of statuses) {
    if (s === 'PRESENT') t.present++;
    else if (s === 'LATE') t.late++;
    else if (s === 'ABSENT') t.absent++;
    else t.leave++;
  }
  t.rate = t.total ? round(((t.present + t.late) / t.total) * 100, 1) : 100;
  return t;
}

/** Creates the roll call for a lesson with everyone marked present. */
export function startAttendance(db: AcademicDb, sectionId: string, lessonId: string, date: string, teacherId: string, checkIn: string): string {
  const existing = db.attendance.find((a) => a.lesson_id === lessonId);
  if (existing) return existing.attendance_id;
  const id = uid('AT');
  db.attendance.push({ attendance_id: id, section_id: sectionId, lesson_id: lessonId, attendance_date: date, teacher_id: teacherId, status: 'OPEN' });
  for (const sid of enrolledIds(db, sectionId, date)) {
    db.attendanceDetails.push({ detail_id: uid('AD'), attendance_id: id, student_id: sid, attendance_status: 'PRESENT', check_in_time: checkIn, remark: '' });
  }
  return id;
}

/** Per section → per student attendance counts, built in one pass over the detail table. */
export function attendanceIndex(db: AcademicDb): Map<string, Map<string, AttendanceStatus[]>> {
  const sectionOf = new Map(db.attendance.map((a) => [a.attendance_id, a.section_id]));
  const out = new Map<string, Map<string, AttendanceStatus[]>>();
  for (const d of db.attendanceDetails) {
    const sec = sectionOf.get(d.attendance_id);
    if (!sec) continue;
    const m = out.get(sec) ?? new Map<string, AttendanceStatus[]>();
    const list = m.get(d.student_id) ?? [];
    list.push(d.attendance_status);
    m.set(d.student_id, list);
    out.set(sec, m);
  }
  return out;
}

// ---------- assignments ----------

export function submissionStatusFor(submittedAt: string, dueDate: string): 'SUBMITTED' | 'LATE' {
  return submittedAt.slice(0, 10) > dueDate ? 'LATE' : 'SUBMITTED';
}

/** Closes an assignment and records MISSING for enrolled students who did not submit. */
export function closeAssignment(db: AcademicDb, assignmentId: string): number {
  const a = db.assignments.find((x) => x.assignment_id === assignmentId);
  if (!a) return 0;
  a.status = 'CLOSED';
  const submitted = new Set(db.submissions.filter((s) => s.assignment_id === assignmentId).map((s) => s.student_id));
  let missing = 0;
  for (const sid of enrolledIds(db, a.section_id, a.due_date)) {
    if (submitted.has(sid)) continue;
    db.submissions.push({ submission_id: uid('SB'), assignment_id: assignmentId, student_id: sid, submitted_at: null, file_path: null, score: 0, feedback: '', status: 'MISSING' });
    missing++;
  }
  return missing;
}

// ---------- assessments & scores ----------

export function applyStandardAssessments(db: AcademicDb, sectionId: string, dates: Partial<Record<'QUIZ' | 'MIDTERM' | 'FINAL', string>>, today: string): number {
  if (db.assessments.some((a) => a.section_id === sectionId)) return 0;
  for (const s of STANDARD_ASSESSMENTS) {
    const date = dates[s.type as 'QUIZ' | 'MIDTERM' | 'FINAL'] ?? null;
    db.assessments.push({
      assessment_id: uid('AS'),
      section_id: sectionId,
      assessment_type: s.type,
      title: s.title,
      exam_date: date,
      max_score: s.max,
      weight: s.weight,
      status: date && date < today ? 'DONE' : 'PLANNED',
    });
  }
  return STANDARD_ASSESSMENTS.length;
}

export function setScore(db: AcademicDb, assessmentId: string, studentId: string, score: number | null, by: string, now: string): void {
  const row = db.scores.find((s) => s.assessment_id === assessmentId && s.student_id === studentId);
  if (row) {
    Object.assign(row, { score, graded_by: by, graded_at: now });
  } else if (score !== null) {
    db.scores.push({ score_id: uid('SS'), assessment_id: assessmentId, student_id: studentId, score, graded_by: by, graded_at: now, remark: '' });
  }
}

/** Converts graded homework of the section into the ASSIGNMENT assessment score (MISSING counts as 0). */
export function pullAssignmentScores(db: AcademicDb, sectionId: string, by: string, now: string): number {
  const target = db.assessments.find((a) => a.section_id === sectionId && a.assessment_type === 'ASSIGNMENT');
  if (!target) return 0;
  const assignments = db.assignments.filter((a) => a.section_id === sectionId && a.status === 'CLOSED');
  if (!assignments.length) return 0;
  const maxById = new Map(assignments.map((a) => [a.assignment_id, a.max_score]));
  const sums = new Map<string, { got: number; max: number }>();
  for (const sub of db.submissions) {
    const max = maxById.get(sub.assignment_id);
    if (max === undefined || sub.score === null) continue;
    const s = sums.get(sub.student_id) ?? { got: 0, max: 0 };
    s.got += sub.score;
    s.max += max;
    sums.set(sub.student_id, s);
  }
  const existing = new Map(db.scores.filter((s) => s.assessment_id === target.assessment_id).map((s) => [s.student_id, s]));
  let n = 0;
  for (const sid of enrolledIds(db, sectionId)) {
    const s = sums.get(sid);
    if (!s || !s.max) continue;
    const score = round((s.got / s.max) * target.max_score, 1);
    const row = existing.get(sid);
    if (row) Object.assign(row, { score, graded_by: by, graded_at: now });
    else db.scores.push({ score_id: uid('SS'), assessment_id: target.assessment_id, student_id: sid, score, graded_by: by, graded_at: now, remark: '' });
    n++;
  }
  return n;
}

/** Score of an ATTENDANCE assessment: the attendance rate scaled to its max score. */
export function attendanceScore(max: number, rate: number): number {
  return round((rate / 100) * max, 1);
}

export function weightTotal(assessments: AcAssessment[]): number {
  return round(assessments.reduce((s, a) => s + a.weight, 0), 2);
}

/** Weighted total out of 100; `complete` is false when any assessment has no score yet. */
export function weightedTotal(
  assessments: AcAssessment[],
  scoreOf: (assessment: AcAssessment) => number | null | undefined,
): { total: number; complete: boolean } {
  let total = 0;
  let complete = true;
  for (const a of assessments) {
    const v = scoreOf(a);
    if (v === null || v === undefined) {
      complete = false;
      continue;
    }
    total += a.max_score ? (v / a.max_score) * a.weight : 0;
  }
  return { total: round(total, 2), complete };
}

export function mapGrade(config: AcGradeConfig[], total: number): AcGradeConfig | undefined {
  const t = Math.floor(total * 100) / 100;
  return config.find((c) => t >= c.min_score && t <= c.max_score) ?? [...config].sort((a, b) => a.min_score - b.min_score)[0];
}

/** Checks the grade bands cover 0–100 without gaps or overlaps. Returns an error message or null. */
export function validateGradeConfig(config: AcGradeConfig[]): string | null {
  const sorted = [...config].sort((a, b) => a.min_score - b.min_score);
  if (!sorted.length) return 'ต้องมีเกณฑ์อย่างน้อย 1 ระดับ';
  if (sorted[0].min_score !== 0) return 'ช่วงคะแนนต้องเริ่มที่ 0';
  if (sorted.at(-1)!.max_score < 100) return 'ช่วงคะแนนต้องครอบคลุมถึง 100';
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    if (c.min_score > c.max_score) return `ระดับ ${c.grade_code}: คะแนนต่ำสุดมากกว่าคะแนนสูงสุด`;
    const next = sorted[i + 1];
    if (next && round(next.min_score - c.max_score, 2) > 0.01) return `มีช่องว่างระหว่าง ${c.grade_code} และ ${next.grade_code}`;
    if (next && next.min_score <= c.max_score) return `ช่วงคะแนน ${c.grade_code} และ ${next.grade_code} ซ้อนกัน`;
  }
  if (new Set(config.map((c) => c.grade_code)).size !== config.length) return 'รหัสเกรดซ้ำกัน';
  return null;
}

export interface GradeContext {
  scores: Map<string, AcStudentScore>;
  attendance: Map<string, Map<string, AttendanceStatus[]>>;
}

export function gradeContext(db: AcademicDb): GradeContext {
  return {
    scores: new Map(db.scores.map((s) => [`${s.assessment_id}|${s.student_id}`, s])),
    attendance: attendanceIndex(db),
  };
}

/**
 * Calculates grades for every enrolled student of a section. มส when attendance is below the minimum,
 * ร when a score is missing, ผ/มผ for activities; announced grades are left untouched.
 */
export function computeSectionGrades(db: AcademicDb, sectionId: string, ctx: GradeContext, now: string): { count: number; error?: string } {
  const section = db.sections.find((s) => s.section_id === sectionId);
  const subject = db.subjects.find((s) => s.subject_id === section?.subject_id);
  if (!section || !subject) return { count: 0, error: 'ไม่พบรายวิชา' };
  const assessments = db.assessments.filter((a) => a.section_id === sectionId);
  if (!assessments.length) return { count: 0, error: 'ยังไม่ได้กำหนดการสอบ/ประเมิน' };
  if (weightTotal(assessments) !== 100) return { count: 0, error: `น้ำหนักคะแนนรวม ${weightTotal(assessments)}% (ต้องเท่ากับ 100%)` };
  const countsGpa = db.subjectTypes.find((t) => t.code === subject.subject_type)?.counts_gpa ?? true;
  const att = ctx.attendance.get(sectionId);
  const current = new Map(db.grades.filter((g) => g.section_id === sectionId).map((g) => [g.student_id, g]));
  let count = 0;
  for (const sid of enrolledIds(db, sectionId)) {
    const existing = current.get(sid);
    if (existing?.status === 'ANNOUNCED') continue;
    const rate = tally(att?.get(sid) ?? []).rate;
    const { total, complete } = weightedTotal(assessments, (a) =>
      a.assessment_type === 'ATTENDANCE' ? attendanceScore(a.max_score, rate) : ctx.scores.get(`${a.assessment_id}|${sid}`)?.score,
    );
    let code: string;
    let point: number | null = null;
    let remark = '';
    if (rate < db.meta.min_attendance) {
      code = 'มส';
      point = countsGpa ? 0 : null;
      remark = `เวลาเรียน ${rate}%`;
    } else if (!complete) {
      code = 'ร';
      remark = 'คะแนนไม่ครบ';
    } else if (!countsGpa) {
      code = total >= 50 ? 'ผ' : 'มผ';
    } else {
      const band = mapGrade(db.gradeConfig, total);
      code = band?.grade_code ?? '-';
      point = band?.grade_point ?? null;
    }
    const values = { total_score: total, grade_code: code, grade_point: point, status: 'DRAFT' as const, calculated_at: now, approved_by: null, announced_at: null, remark };
    if (existing) Object.assign(existing, values);
    else db.grades.push({ grade_id: uid('GR'), section_id: sectionId, student_id: sid, ...values });
    count++;
  }
  return { count };
}

export function approveGrades(db: AcademicDb, sectionIds: string[], by: string): number {
  let n = 0;
  for (const g of db.grades) {
    if (sectionIds.includes(g.section_id) && g.status === 'DRAFT') {
      g.status = 'APPROVED';
      g.approved_by = by;
      n++;
    }
  }
  return n;
}

export function announceGrades(db: AcademicDb, sectionIds: string[], now: string): number {
  let n = 0;
  for (const g of db.grades) {
    if (sectionIds.includes(g.section_id) && g.status === 'APPROVED') {
      g.status = 'ANNOUNCED';
      g.announced_at = now;
      n++;
    }
  }
  return n;
}

/** GPA weighted by credits (secondary) or weekly hours (primary); activities and ร are excluded. */
export function gpaOf(rows: { grade_point: number | null; weight: number }[]): number | null {
  const counted = rows.filter((r) => r.grade_point !== null);
  const w = counted.reduce((s, r) => s + r.weight, 0);
  if (!w) return null;
  return Math.floor((counted.reduce((s, r) => s + r.grade_point! * r.weight, 0) / w) * 100) / 100;
}

export function subjectWeight(subject: AcSubject): number {
  return subject.credit || subject.hours_per_week;
}
