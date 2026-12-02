import type { AdmissionDb, GradeLevel, StStudent } from './models';
import { isStudying } from './registry-ops';

export const LINKED_SYSTEMS = [
  { system: 'รับสมัครนักเรียน', table: 'ADM_APPLICANT', key: 'application_no' },
  { system: 'ทะเบียนนักเรียน', table: 'ST_STUDENT', key: 'student_id' },
  { system: 'ค่าเทอม', table: 'FN_STUDENT_INVOICE', key: 'student_id' },
  { system: 'การชำระเงิน', table: 'FN_PAYMENT', key: 'student_id' },
  { system: 'วิชาเรียน', table: 'AC_ENROLLMENT', key: 'student_id' },
  { system: 'ตารางเรียน', table: 'AC_TIMETABLE', key: 'classroom_id' },
  { system: 'ผลการเรียน', table: 'AC_STUDENT_GRADE', key: 'student_id' },
  { system: 'เช็คชื่อ', table: 'AT_ATTENDANCE', key: 'student_id' },
  { system: 'ห้องสมุด', table: 'LB_MEMBER', key: 'student_id' },
  { system: 'รถรับส่ง', table: 'TR_STUDENT_ROUTE', key: 'student_id' },
  { system: 'หอพัก', table: 'DM_STUDENT_DORM', key: 'student_id' },
];

function seeded(text: string): () => number {
  let seed = 0;
  for (const ch of text) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SubjectDef {
  letter: string;
  seq: number;
  th: string;
  en: string;
  hours: number;
  credit: number;
}

const SUBJECTS: SubjectDef[] = [
  { letter: 'ท', seq: 1, th: 'ภาษาไทย', en: 'Thai Language', hours: 200, credit: 1.5 },
  { letter: 'ค', seq: 1, th: 'คณิตศาสตร์', en: 'Mathematics', hours: 200, credit: 1.5 },
  { letter: 'ว', seq: 1, th: 'วิทยาศาสตร์และเทคโนโลยี', en: 'Science and Technology', hours: 120, credit: 1.5 },
  { letter: 'ส', seq: 1, th: 'สังคมศึกษา ศาสนาและวัฒนธรรม', en: 'Social Studies, Religion and Culture', hours: 80, credit: 1.5 },
  { letter: 'ส', seq: 3, th: 'ประวัติศาสตร์', en: 'History', hours: 40, credit: 0.5 },
  { letter: 'พ', seq: 1, th: 'สุขศึกษาและพลศึกษา', en: 'Health and Physical Education', hours: 80, credit: 1.0 },
  { letter: 'ศ', seq: 1, th: 'ศิลปะ', en: 'Arts', hours: 80, credit: 1.0 },
  { letter: 'ง', seq: 1, th: 'การงานอาชีพ', en: 'Occupations', hours: 40, credit: 1.0 },
  { letter: 'อ', seq: 1, th: 'ภาษาอังกฤษ', en: 'English', hours: 160, credit: 1.5 },
];

const STAGE_DIGIT: Record<GradeLevel, string> = { KINDERGARTEN: '0', PRIMARY: '1', LOWER_SECONDARY: '2', UPPER_SECONDARY: '3' };

export interface GradeRecord {
  academic_year: string;
  /** 0 = whole year (primary school records one grade per year). */
  semester: number;
  level_code: string;
  level_name: string;
  subject_code: string;
  subject_th: string;
  subject_en: string;
  /** Credits (secondary) or hours per year (primary). */
  weight: number;
  unit: 'หน่วยกิต' | 'ชั่วโมง';
  grade: number;
}

/**
 * Mock of the assessment system (AC_STUDENT_GRADE). Grades are generated deterministically per student
 * for each finished term they sat in a classroom, so documents stay stable between reloads.
 */
export function gradeRecords(db: AdmissionDb, studentId: string, today: string): GradeRecord[] {
  const rand = seeded(studentId);
  const ability = 1.6 + rand() * 2.3;
  const levels = new Map(db.mGradeLevel.map((l) => [l.level_code, l]));
  const out: GradeRecord[] = [];
  const rows = db.studentClasses
    .filter((c) => c.student_id === studentId && c.status !== 'MOVED')
    .map((c) => ({ c, year: db.academicYears.find((y) => y.academic_year_id === c.academic_year_id) }))
    .filter((x) => x.year)
    .sort((a, b) => a.year!.academic_year.localeCompare(b.year!.academic_year));
  for (const { c, year } of rows) {
    const room = db.classrooms.find((r) => r.classroom_id === c.classroom_id);
    const level = room ? levels.get(room.level_code) : undefined;
    if (!level || level.stage === 'KINDERGARTEN') continue;
    const terms = db.academicYears.filter((y) => y.academic_year === year!.academic_year);
    const leftAt = c.leave_date && c.status === 'LEFT' ? c.leave_date : null;
    const yearDigit = String(((level.seq - 4) % 3) + 1);
    const isPrimary = level.stage === 'PRIMARY';
    const semesters = isPrimary ? [0] : [1, 2];
    for (const sem of semesters) {
      const term = terms.find((t) => t.semester === (sem === 0 ? 2 : sem));
      if (!term || term.end_date >= today || (leftAt && leftAt < term.end_date)) continue;
      for (const s of SUBJECTS) {
        const primaryYear = String(level.seq - 3);
        const seq = isPrimary ? s.seq : s.seq + (sem - 1);
        const code = `${s.letter}${STAGE_DIGIT[level.stage]}${isPrimary ? primaryYear : yearDigit}1${String(seq).padStart(2, '0')}`;
        const raw = ability + (rand() - 0.5) * 1.6;
        const grade = Math.max(1, Math.min(4, Math.round(raw * 2) / 2));
        out.push({
          academic_year: year!.academic_year,
          semester: sem,
          level_code: level.level_code,
          level_name: level.name_th,
          subject_code: code,
          subject_th: s.th,
          subject_en: s.en,
          weight: isPrimary ? s.hours : s.credit,
          unit: isPrimary ? 'ชั่วโมง' : 'หน่วยกิต',
          grade,
        });
      }
    }
  }
  return out;
}

export function gpa(records: GradeRecord[]): number | null {
  const total = records.reduce((s, r) => s + r.weight, 0);
  if (!total) return null;
  return Math.floor((records.reduce((s, r) => s + r.grade * r.weight, 0) / total) * 100) / 100;
}

export interface LinkedSummary {
  invoice: { term: string; amount: number; paid: boolean } | null;
  attendance: { percent: number; absent: number; late: number } | null;
  library: { member_no: string; borrowed: number; overdue: number } | null;
  transport: { route: string; stop: string } | null;
  dorm: { building: string; room: string } | null;
}

export function linkedSummary(db: AdmissionDb, s: StStudent, stage: GradeLevel | undefined, termLabel: string): LinkedSummary {
  if (!isStudying(s.current_status)) return { invoice: null, attendance: null, library: null, transport: null, dorm: null };
  const rand = seeded(`${s.student_id}-linked`);
  const fee = stage ? db.settings.tuition_fee[stage] / 2 : 0;
  return {
    invoice: stage ? { term: termLabel, amount: fee, paid: rand() < 0.8 } : null,
    attendance: { percent: Math.round((88 + rand() * 12) * 10) / 10, absent: Math.floor(rand() * 6), late: Math.floor(rand() * 8) },
    library: { member_no: `LB${s.student_code}`, borrowed: Math.floor(rand() * 4), overdue: rand() < 0.15 ? 1 : 0 },
    transport: rand() < 0.3 ? { route: `สาย ${1 + Math.floor(rand() * 6)}`, stop: ['ตลาดเช้า', 'หน้าวัด', 'สี่แยกไฟแดง', 'หมู่บ้านสุขใจ'][Math.floor(rand() * 4)] } : null,
    dorm: stage === 'UPPER_SECONDARY' && rand() < 0.15 ? { building: 'หอพักนักเรียน 1', room: `${1 + Math.floor(rand() * 3)}0${1 + Math.floor(rand() * 9)}` } : null,
  };
}
