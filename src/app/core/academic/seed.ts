import { ACADEMIC_OFFICER_ID, TEACHERS } from '../master-data';
import type { AdmissionDb, DeptCode, GradeLevel, MGradeLevel, StAcademicYear } from '../models';
import { currentTerm } from '../registry-ops';
import { mulberry32 } from '../seed-data';
import { uid } from '../utils';
import {
  ACADEMIC_VERSION,
  DEFAULT_GRADE_CONFIG,
  DEFAULT_SUBJECT_TYPES,
  HOLIDAYS,
  MIN_ATTENDANCE,
} from './master';
import type {
  AcCurriculum,
  AcLesson,
  AcRoom,
  AcSubject,
  AcademicDb,
  AttendanceStatus,
  MaterialType,
} from './models';
import * as ops from './ops';

/** The demo is frozen at this date so attendance and homework line up with the registry seed. */
export const DEMO_TODAY = '2026-09-30';

const CURRICULA: AcCurriculum[] = [
  { curriculum_id: 'CUR-K-2560', curriculum_code: 'CUR-K-2560', curriculum_name: 'หลักสูตรการศึกษาปฐมวัย พุทธศักราช 2560', education_level: 'KINDERGARTEN', start_year: 2561, end_year: null, status: 'ACTIVE' },
  { curriculum_id: 'CUR-P-2566', curriculum_code: 'CUR-P-2566', curriculum_name: 'หลักสูตรสถานศึกษา ระดับประถมศึกษา พ.ศ. 2566', education_level: 'PRIMARY', start_year: 2566, end_year: null, status: 'ACTIVE' },
  { curriculum_id: 'CUR-LS-2566', curriculum_code: 'CUR-LS-2566', curriculum_name: 'หลักสูตรสถานศึกษา ระดับมัธยมศึกษาตอนต้น พ.ศ. 2566', education_level: 'LOWER_SECONDARY', start_year: 2566, end_year: null, status: 'ACTIVE' },
  { curriculum_id: 'CUR-US-2566', curriculum_code: 'CUR-US-2566', curriculum_name: 'หลักสูตรสถานศึกษา ระดับมัธยมศึกษาตอนปลาย พ.ศ. 2566', education_level: 'UPPER_SECONDARY', start_year: 2566, end_year: null, status: 'ACTIVE' },
  { curriculum_id: 'CUR-US-2561', curriculum_code: 'CUR-US-2561', curriculum_name: 'หลักสูตรสถานศึกษา ระดับมัธยมศึกษาตอนปลาย พ.ศ. 2561 (ตามหลักสูตรแกนกลางฯ 2551)', education_level: 'UPPER_SECONDARY', start_year: 2561, end_year: 2565, status: 'INACTIVE' },
];

const CURRICULUM_OF: Record<Exclude<GradeLevel, 'KINDERGARTEN'>, string> = {
  PRIMARY: 'CUR-P-2566',
  LOWER_SECONDARY: 'CUR-LS-2566',
  UPPER_SECONDARY: 'CUR-US-2566',
};

interface CoreDef {
  letter: string;
  seq: number;
  dept: DeptCode;
  th: string;
  en: string;
  primaryHours: number;
  secondaryHours: number;
}

const CORE: CoreDef[] = [
  { letter: 'ท', seq: 1, dept: 'THAI', th: 'ภาษาไทย', en: 'Thai Language', primaryHours: 5, secondaryHours: 3 },
  { letter: 'ค', seq: 1, dept: 'MATH', th: 'คณิตศาสตร์', en: 'Mathematics', primaryHours: 5, secondaryHours: 3 },
  { letter: 'ว', seq: 1, dept: 'SCI', th: 'วิทยาศาสตร์และเทคโนโลยี', en: 'Science and Technology', primaryHours: 3, secondaryHours: 3 },
  { letter: 'ส', seq: 1, dept: 'SOC', th: 'สังคมศึกษา ศาสนาและวัฒนธรรม', en: 'Social Studies, Religion and Culture', primaryHours: 2, secondaryHours: 3 },
  { letter: 'ส', seq: 3, dept: 'SOC', th: 'ประวัติศาสตร์', en: 'History', primaryHours: 1, secondaryHours: 1 },
  { letter: 'พ', seq: 1, dept: 'PE', th: 'สุขศึกษาและพลศึกษา', en: 'Health and Physical Education', primaryHours: 2, secondaryHours: 2 },
  { letter: 'ศ', seq: 1, dept: 'ART', th: 'ศิลปะ', en: 'Arts', primaryHours: 2, secondaryHours: 2 },
  { letter: 'ง', seq: 1, dept: 'OCC', th: 'การงานอาชีพ', en: 'Occupations', primaryHours: 1, secondaryHours: 2 },
  { letter: 'อ', seq: 1, dept: 'FL', th: 'ภาษาอังกฤษ', en: 'English', primaryHours: 4, secondaryHours: 3 },
];

const STAGE_DIGIT: Record<GradeLevel, string> = { KINDERGARTEN: '0', PRIMARY: '1', LOWER_SECONDARY: '2', UPPER_SECONDARY: '3' };

function yearInStage(level: MGradeLevel): number {
  return level.stage === 'PRIMARY' ? level.seq - 3 : ((level.seq - 4) % 3) + 1;
}

/** Subjects of the active curricula: 9 core subjects + guidance for primary; secondary adds 2 electives per semester. */
export function defaultSubjects(levels: MGradeLevel[]): AcSubject[] {
  const out: AcSubject[] = [];
  const add = (s: Omit<AcSubject, 'subject_id' | 'status'>) => out.push({ ...s, subject_id: `SUB-${s.subject_code}`, status: 'ACTIVE' });
  for (const level of levels) {
    if (level.stage === 'KINDERGARTEN') continue;
    const sd = STAGE_DIGIT[level.stage];
    const yd = yearInStage(level);
    const curriculum_id = CURRICULUM_OF[level.stage];
    const base = { curriculum_id, level_code: level.level_code };
    if (level.stage === 'PRIMARY') {
      for (const c of CORE) {
        add({ ...base, subject_code: `${c.letter}1${yd}1${String(c.seq).padStart(2, '0')}`, subject_name: `${c.th} ${yd}`, subject_name_en: `${c.en} ${yd}`, subject_type: 'BASIC', dept: c.dept, credit: 0, hours_per_week: c.primaryHours, semester: 0 });
      }
      add({ ...base, subject_code: `ก1${yd}901`, subject_name: `กิจกรรมแนะแนว ${yd}`, subject_name_en: `Guidance ${yd}`, subject_type: 'ACTIVITY', dept: 'GUID', credit: 0, hours_per_week: 1, semester: 0 });
      continue;
    }
    for (const sem of [1, 2]) {
      const n = (yd - 1) * 2 + sem;
      for (const c of CORE) {
        add({ ...base, subject_code: `${c.letter}${sd}${yd}1${String(c.seq + sem - 1).padStart(2, '0')}`, subject_name: `${c.th} ${n}`, subject_name_en: `${c.en} ${n}`, subject_type: 'BASIC', dept: c.dept, credit: c.secondaryHours / 2, hours_per_week: c.secondaryHours, semester: sem });
      }
      add({ ...base, subject_code: `ว${sd}${yd}2${80 + sem}`, subject_name: `คอมพิวเตอร์เพิ่มเติม ${n}`, subject_name_en: `Additional Computer ${n}`, subject_type: 'ADDITIONAL', dept: 'SCI', credit: 1, hours_per_week: 2, semester: sem });
      add({ ...base, subject_code: `จ${sd}${yd}2${String(sem).padStart(2, '0')}`, subject_name: `ภาษาจีน ${n}`, subject_name_en: `Chinese ${n}`, subject_type: 'ADDITIONAL', dept: 'FL', credit: 1, hours_per_week: 2, semester: sem });
      add({ ...base, subject_code: `ก${sd}${yd}90${sem}`, subject_name: `กิจกรรมแนะแนว ${n}`, subject_name_en: `Guidance ${n}`, subject_type: 'ACTIVITY', dept: 'GUID', credit: 0, hours_per_week: 1, semester: sem });
    }
  }
  return out;
}

const BUILDING: Record<GradeLevel, [number, string]> = {
  KINDERGARTEN: [1, 'อาคารอนุบาล'],
  PRIMARY: [2, 'อาคาร 2 (ประถมศึกษา)'],
  LOWER_SECONDARY: [3, 'อาคาร 3 (มัธยมต้น)'],
  UPPER_SECONDARY: [4, 'อาคาร 4 (มัธยมปลาย)'],
};

/** A home room for every class group plus shared labs, art rooms and sports venues. */
export function defaultRooms(reg: AdmissionDb): AcRoom[] {
  const levels = new Map(reg.mGradeLevel.map((l) => [l.level_code, l]));
  const perFloor = new Map<string, number>();
  const rooms: AcRoom[] = [];
  for (const c of reg.classrooms) {
    const level = levels.get(c.level_code);
    if (!level) continue;
    const [bno, building] = BUILDING[level.stage];
    const y = level.stage === 'KINDERGARTEN' ? 1 : yearInStage(level);
    const floor = level.stage === 'PRIMARY' ? Math.ceil(y / 2) : y;
    const key = `${bno}-${floor}`;
    const idx = (perFloor.get(key) ?? 0) + 1;
    perFloor.set(key, idx);
    const code = `${bno}${floor}${String(idx).padStart(2, '0')}`;
    rooms.push({ room_id: `R-${code}`, room_code: code, room_name: `ห้อง ${code}`, building, floor, room_type: 'CLASSROOM', capacity: c.max_student, homeroom_classroom_id: c.classroom_id, status: 'ACTIVE' });
  }
  const special: [string, string, string, number, AcRoom['room_type'], number][] = [
    ['5101', 'ห้องปฏิบัติการวิทยาศาสตร์ 1', 'อาคาร 5 (อาคารปฏิบัติการ)', 1, 'LAB_SCI', 40],
    ['5102', 'ห้องปฏิบัติการวิทยาศาสตร์ 2', 'อาคาร 5 (อาคารปฏิบัติการ)', 1, 'LAB_SCI', 40],
    ['5103', 'ห้องปฏิบัติการวิทยาศาสตร์ 3', 'อาคาร 5 (อาคารปฏิบัติการ)', 1, 'LAB_SCI', 40],
    ['5104', 'ห้องปฏิบัติการวิทยาศาสตร์ 4', 'อาคาร 5 (อาคารปฏิบัติการ)', 1, 'LAB_SCI', 40],
    ['5201', 'ห้องคอมพิวเตอร์ 1', 'อาคาร 5 (อาคารปฏิบัติการ)', 2, 'LAB_COM', 40],
    ['5202', 'ห้องคอมพิวเตอร์ 2', 'อาคาร 5 (อาคารปฏิบัติการ)', 2, 'LAB_COM', 40],
    ['5301', 'ห้องศิลปะ', 'อาคาร 5 (อาคารปฏิบัติการ)', 3, 'ART', 40],
    ['5302', 'ห้องดนตรีสากล', 'อาคาร 5 (อาคารปฏิบัติการ)', 3, 'ART', 40],
    ['5303', 'ห้องนาฏศิลป์', 'อาคาร 5 (อาคารปฏิบัติการ)', 3, 'ART', 40],
    ['G01', 'โรงยิมเนเซียม', 'ศูนย์กีฬา', 1, 'GYM', 120],
    ['G02', 'สนามฟุตบอล', 'ศูนย์กีฬา', 1, 'GYM', 120],
    ['G03', 'สนามบาสเกตบอล', 'ศูนย์กีฬา', 1, 'GYM', 80],
    ['G04', 'ลานกิจกรรมอเนกประสงค์', 'ศูนย์กีฬา', 1, 'GYM', 120],
    ['M01', 'หอประชุมใหญ่', 'อาคารอเนกประสงค์', 1, 'MEETING', 400],
  ];
  for (const [code, name, building, floor, type, cap] of special) {
    rooms.push({ room_id: `R-${code}`, room_code: code, room_name: name, building, floor, room_type: type, capacity: cap, homeroom_classroom_id: null, status: 'ACTIVE' });
  }
  return rooms;
}

export function emptyAcademicDb(reg?: AdmissionDb): AcademicDb {
  return {
    meta: { version: ACADEMIC_VERSION, created_at: '', min_attendance: MIN_ATTENDANCE },
    curricula: CURRICULA.map((c) => ({ ...c })),
    subjectTypes: DEFAULT_SUBJECT_TYPES.map((t) => ({ ...t })),
    subjects: reg ? defaultSubjects(reg.mGradeLevel) : [],
    rooms: reg ? defaultRooms(reg) : [],
    sections: [],
    courseTeachers: [],
    courseStudents: [],
    schedules: [],
    lessons: [],
    materials: [],
    announcements: [],
    assignments: [],
    submissions: [],
    attendance: [],
    attendanceDetails: [],
    assessments: [],
    scores: [],
    gradeConfig: DEFAULT_GRADE_CONFIG.map((c) => ({ ...c })),
    grades: [],
  };
}

const TOPICS: Record<string, string[]> = {
  THAI: ['การอ่านออกเสียงร้อยแก้วและร้อยกรอง', 'การอ่านจับใจความสำคัญ', 'ชนิดของคำ', 'การเขียนย่อความ', 'วรรณคดีและวรรณกรรม', 'การแต่งกาพย์ยานี 11', 'การพูดนำเสนอ', 'การเขียนเรียงความ', 'สำนวน สุภาษิต คำพังเพย', 'การอ่านตีความ', 'ประโยคและการสร้างประโยค', 'การเขียนจดหมาย'],
  MATH: ['จำนวนและตัวเลข', 'การบวก ลบ คูณ หาร', 'เศษส่วนและทศนิยม', 'อัตราส่วนและร้อยละ', 'สมการเชิงเส้นตัวแปรเดียว', 'สมการสองตัวแปร', 'เรขาคณิตพื้นฐาน', 'การวัดความยาวและพื้นที่', 'สถิติเบื้องต้น', 'กราฟและความสัมพันธ์', 'เลขยกกำลัง', 'ความน่าจะเป็น'],
  SCI: ['กระบวนการทางวิทยาศาสตร์', 'เซลล์และการดำรงชีวิต', 'สารและสมบัติของสาร', 'การเปลี่ยนแปลงของสาร', 'แรงและการเคลื่อนที่', 'พลังงานความร้อน', 'ไฟฟ้าและวงจรไฟฟ้า', 'ระบบนิเวศ', 'โลกและการเปลี่ยนแปลง', 'ดาราศาสตร์และอวกาศ', 'การออกแบบเชิงวิศวกรรม', 'วิทยาการคำนวณ'],
  SOC: ['พระพุทธศาสนาและศาสนพิธี', 'หน้าที่พลเมือง', 'ระบอบประชาธิปไตย', 'เศรษฐศาสตร์ในชีวิตประจำวัน', 'ภูมิศาสตร์ประเทศไทย', 'แผนที่และเครื่องมือภูมิศาสตร์', 'วัฒนธรรมและประเพณีไทย', 'กฎหมายในชีวิตประจำวัน', 'ทรัพยากรธรรมชาติและสิ่งแวดล้อม', 'ความสัมพันธ์ระหว่างประเทศ', 'การบริหารจัดการเงิน', 'พลเมืองดิจิทัล'],
  HISTORY: ['เวลาและยุคสมัยทางประวัติศาสตร์', 'วิธีการทางประวัติศาสตร์', 'สมัยสุโขทัย', 'สมัยอยุธยา', 'สมัยธนบุรี', 'สมัยรัตนโกสินทร์', 'บุคคลสำคัญในประวัติศาสตร์ไทย', 'อารยธรรมโลก', 'ประวัติศาสตร์เอเชียตะวันออกเฉียงใต้', 'ภูมิปัญญาไทย'],
  PE: ['การเจริญเติบโตและพัฒนาการ', 'สุขภาพและโภชนาการ', 'กรีฑาประเภทลู่', 'กีฬาฟุตบอล', 'กีฬาวอลเลย์บอล', 'กีฬาบาสเกตบอล', 'การปฐมพยาบาลเบื้องต้น', 'สมรรถภาพทางกาย', 'ยาเสพติดและการป้องกัน', 'เพศศึกษาและทักษะชีวิต'],
  ART: ['ทัศนธาตุและองค์ประกอบศิลป์', 'การวาดภาพระบายสี', 'การปั้นและงานประติมากรรม', 'ดนตรีไทยเบื้องต้น', 'โน้ตดนตรีสากล', 'การขับร้องเพลง', 'นาฏศิลป์ไทย', 'ศิลปะการแสดง', 'การออกแบบกราฟิก', 'ศิลปะพื้นบ้าน'],
  OCC: ['งานบ้านและการดูแลตนเอง', 'งานเกษตร: การปลูกผัก', 'งานประดิษฐ์จากวัสดุธรรมชาติ', 'งานช่างพื้นฐาน', 'การทำอาหาร', 'การออกแบบและเทคโนโลยี', 'อาชีพในชุมชน', 'การจัดการผลผลิต', 'เทคโนโลยีสารสนเทศ', 'การเป็นผู้ประกอบการ'],
  FL: ['Greetings and Introductions', 'My Family', 'Daily Routines', 'Food and Drinks', 'Shopping', 'Hobbies and Free Time', 'Places in Town', 'Present Simple Tense', 'Past Simple Tense', 'Reading Comprehension', 'Writing a Short Paragraph', 'Speaking Presentation'],
  CHINESE: ['พินอินและวรรณยุกต์', 'การทักทาย 你好', 'ตัวเลขและการนับ', 'ครอบครัว 家庭', 'วันและเวลา', 'อาหารจีน', 'การซื้อของ', 'อักษรจีนพื้นฐาน'],
  COMPUTER: ['การใช้งานคอมพิวเตอร์อย่างปลอดภัย', 'การเขียนโปรแกรมด้วย Scratch', 'ตัวแปรและเงื่อนไข', 'การวนซ้ำ', 'การออกแบบเว็บไซต์เบื้องต้น', 'การใช้โปรแกรมตารางคำนวณ', 'การนำเสนอข้อมูล', 'โครงงานคอมพิวเตอร์'],
  GUID: ['รู้จักตนเอง', 'การปรับตัวในโรงเรียน', 'การจัดการเวลา', 'ทักษะการเรียน', 'การวางแผนการศึกษาต่อ', 'ความฉลาดทางอารมณ์', 'การป้องกันการกลั่นแกล้ง', 'อาชีพในฝัน'],
};

const METHODS = ['บรรยายและยกตัวอย่าง', 'กิจกรรมกลุ่มและอภิปราย', 'ฝึกปฏิบัติและทำแบบฝึกหัด', 'ทดลอง/ปฏิบัติการ', 'สืบค้นและนำเสนอ'];
const FEEDBACK = ['ดีมาก', 'ทำได้ดี', 'ควรตรวจทานคำตอบอีกครั้ง', 'เขียนอธิบายให้ละเอียดขึ้น', 'ครบถ้วน', ''];

function topicsFor(subject: AcSubject): string[] {
  if (subject.dept === 'GUID') return TOPICS['GUID'];
  if (subject.subject_name.startsWith('ประวัติศาสตร์')) return TOPICS['HISTORY'];
  if (subject.subject_code.startsWith('จ')) return TOPICS['CHINESE'];
  if (subject.dept === 'SCI' && subject.subject_type === 'ADDITIONAL') return TOPICS['COMPUTER'];
  return TOPICS[subject.dept];
}

function hashRand(text: string): () => number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return mulberry32(h >>> 0);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function weekday(date: string): number {
  const w = new Date(`${date}T00:00:00Z`).getUTCDay();
  return w === 0 ? 7 : w;
}

function addMinutes(time: string, minutes: number): string {
  const t = ops.toMinutes(time) + minutes;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface Profile {
  ability: number;
  absent: number;
  leave: number;
  late: number;
  suspendedFrom: string | null;
}

/** Builds a full semester of academic data for the registry's current term, as of DEMO_TODAY. */
export function seedAcademic(reg: AdmissionDb, today = DEMO_TODAY): AcademicDb {
  const db = emptyAcademicDb(reg);
  db.meta.created_at = `${today}T07:00:00`;
  const term = currentTerm(reg);
  if (!term) return db;
  const rand = mulberry32(25691);
  const termId = term.academic_year_id;

  ops.openSections(db, reg, termId, `${addDays(term.start_date, -14)}T09:00:00`);
  ops.autoAssignTeachers(db, reg, termId);
  addAssistants(db, reg, termId);
  ops.syncCourseStudents(db, reg, termId);
  ops.autoSchedule(db, reg, termId, undefined, rand);
  injectConflicts(db, termId);

  const profiles = studentProfiles(reg);
  const subjects = new Map(db.subjects.map((s) => [s.subject_id, s]));
  const main = new Map(db.courseTeachers.filter((t) => t.role === 'MAIN').map((t) => [t.section_id, t.teacher_id]));
  const entries = new Map<string, { day: number; start: string }[]>();
  for (const e of db.schedules) entries.set(e.section_id, [...(entries.get(e.section_id) ?? []), { day: e.day_of_week, start: e.start_time }]);
  for (const list of entries.values()) list.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const enrolled = new Map<string, { student_id: string; enrollment_date: string }[]>();
  for (const c of db.courseStudents) if (c.status === 'ENROLLED') enrolled.set(c.section_id, [...(enrolled.get(c.section_id) ?? []), c]);

  const firstMonday = addDays(term.start_date, (8 - weekday(term.start_date)) % 7);
  const MIDTERM_WEEK = 9;
  const FINAL_WEEK = 18;
  const LAST_WEEK = 19;
  const holidays = new Set(HOLIDAYS);
  const finalEntered = new Set<string>();

  for (const section of ops.termSections(db, termId)) {
    const subject = subjects.get(section.subject_id)!;
    const teacher = main.get(section.section_id) ?? '';
    const slots = entries.get(section.section_id) ?? [{ day: 1, start: '08:30' }];
    const students = enrolled.get(section.section_id) ?? [];
    const topics = topicsFor(subject);
    const isActivity = subject.subject_type === 'ACTIVITY';
    const lessons: (AcLesson & { start: string })[] = [];

    for (let w = 0, no = 0; w <= LAST_WEEK; w++) {
      if (w === MIDTERM_WEEK || w === FINAL_WEEK) continue;
      const weekStart = addDays(firstMonday, w * 7);
      const slot = slots.find((s) => !holidays.has(addDays(weekStart, s.day - 1)));
      if (!slot) continue;
      const date = addDays(weekStart, slot.day - 1);
      no++;
      const topic = w === LAST_WEEK ? 'ทบทวนบทเรียนและสรุปผลการเรียน' : `${topics[(no - 1) % topics.length]}${no > topics.length ? ' (ต่อ)' : ''}`;
      lessons.push({
        lesson_id: uid('LS'),
        section_id: section.section_id,
        lesson_no: no,
        lesson_date: date,
        topic,
        description: METHODS[Math.floor(rand() * METHODS.length)],
        duration: subject.hours_per_week * 60,
        status: date <= today ? 'TAUGHT' : 'PLANNED',
        start: slot.start,
      });
    }

    for (const { start, ...lesson } of lessons) {
      db.lessons.push(lesson);
      if (lesson.status !== 'TAUGHT') continue;
      if (rand() < 0.3) db.materials.push(material(lesson, section.section_code, teacher, rand));
      const isToday = lesson.lesson_date === today;
      if (isToday && rand() < 0.4) continue;
      const attId = uid('AT');
      db.attendance.push({ attendance_id: attId, section_id: section.section_id, lesson_id: lesson.lesson_id, attendance_date: lesson.lesson_date, teacher_id: teacher, status: isToday ? 'OPEN' : 'CLOSED' });
      for (const st of students) {
        if (st.enrollment_date > lesson.lesson_date) continue;
        const p = profiles.get(st.student_id)!;
        let status: AttendanceStatus = 'PRESENT';
        let remark = '';
        if (p.suspendedFrom && lesson.lesson_date >= p.suspendedFrom) {
          status = 'LEAVE';
          remark = 'พักการเรียน';
        } else {
          const r = rand();
          if (r < p.absent) status = 'ABSENT';
          else if (r < p.absent + p.leave) {
            status = 'LEAVE';
            remark = rand() < 0.7 ? 'ลาป่วย' : 'ลากิจ';
          } else if (r < p.absent + p.leave + p.late) status = 'LATE';
        }
        const check =
          status === 'PRESENT' ? addMinutes(start, -Math.floor(rand() * 9)) : status === 'LATE' ? addMinutes(start, 10 + Math.floor(rand() * 20)) : null;
        db.attendanceDetails.push({ detail_id: uid('AD'), attendance_id: attId, student_id: st.student_id, attendance_status: status, check_in_time: check, remark });
      }
    }

    if (isActivity) {
      db.assessments.push({ assessment_id: uid('AS'), section_id: section.section_id, assessment_type: 'PROJECT', title: 'ประเมินผลกิจกรรม', exam_date: term.end_date, max_score: 10, weight: 100, status: 'PLANNED' });
      continue;
    }

    // Homework at lessons 3, 7, 11, 15, 17 (+ an open one this week for some sections).
    const graded = rand() > 0.35;
    const homework = lessons.filter((l) => [3, 7, 11, 15, 17].includes(l.lesson_no) || (l.lesson_no === 18 && l.status === 'TAUGHT' && rand() < 0.5));
    homework.forEach((l, k) => {
      const due = addDays(l.lesson_date, 7);
      const closed = due < today;
      const aid = uid('AG');
      db.assignments.push({
        assignment_id: aid,
        section_id: section.section_id,
        lesson_id: l.lesson_id,
        title: `การบ้านครั้งที่ ${k + 1}: ${l.topic.replace(' (ต่อ)', '')}`,
        description: 'ทำแบบฝึกหัดท้ายบทเรียนและส่งเป็นไฟล์ PDF หรือรูปถ่าย',
        assigned_date: l.lesson_date,
        due_date: due,
        max_score: 10,
        status: closed ? 'CLOSED' : 'OPEN',
      });
      const pendingGrade = l.lesson_no === 17 && !graded;
      for (const st of students) {
        if (st.enrollment_date > l.lesson_date) continue;
        const p = profiles.get(st.student_id)!;
        const r = rand();
        if (!closed) {
          if (r < 0.4) {
            const at = `${addDays(l.lesson_date, 1 + Math.floor(rand() * 2))}T${String(17 + Math.floor(rand() * 4))}:${String(Math.floor(rand() * 60)).padStart(2, '0')}:00`;
            if (at.slice(0, 10) <= today) db.submissions.push({ submission_id: uid('SB'), assignment_id: aid, student_id: st.student_id, submitted_at: at, file_path: `/submissions/${aid}/${st.student_id}.pdf`, score: null, feedback: '', status: 'SUBMITTED' });
          }
          continue;
        }
        const onTime = 0.55 + p.ability * 0.4 - p.absent;
        if (r < onTime + 0.08) {
          const late = r >= onTime;
          const day = late ? addDays(due, 1 + Math.floor(rand() * 3)) : addDays(due, -Math.floor(rand() * 5));
          const at = `${day}T${String(8 + Math.floor(rand() * 13)).padStart(2, '0')}:${String(Math.floor(rand() * 60)).padStart(2, '0')}:00`;
          const score = pendingGrade ? null : clamp(Math.round(10 * (p.ability + (rand() - 0.5) * 0.3)) - (late ? 1 : 0), 0, 10);
          db.submissions.push({
            submission_id: uid('SB'),
            assignment_id: aid,
            student_id: st.student_id,
            submitted_at: at,
            file_path: `/submissions/${aid}/${st.student_id}.pdf`,
            score,
            feedback: score === null ? '' : late ? 'ส่งช้า กรุณาส่งงานให้ตรงเวลา' : FEEDBACK[Math.floor(rand() * FEEDBACK.length)],
            status: late ? 'LATE' : 'SUBMITTED',
          });
        } else {
          db.submissions.push({ submission_id: uid('SB'), assignment_id: aid, student_id: st.student_id, submitted_at: null, file_path: null, score: 0, feedback: '', status: 'MISSING' });
        }
      }
    });

    const deptIdx = ['THAI', 'MATH', 'SCI', 'SOC', 'PE', 'ART', 'OCC', 'FL'].indexOf(subject.dept);
    const quiz = lessons.find((l) => l.lesson_no === 6)?.lesson_date;
    const mid = addDays(addDays(firstMonday, MIDTERM_WEEK * 7), Math.max(0, deptIdx) % 5);
    const fin = addDays(addDays(firstMonday, FINAL_WEEK * 7), Math.max(0, deptIdx) % 5);
    ops.applyStandardAssessments(db, section.section_id, { QUIZ: quiz, MIDTERM: mid, FINAL: fin }, today);
    const assessments = db.assessments.filter((a) => a.section_id === section.section_id);
    const hasFinal = fin < today && rand() < 0.85;
    if (hasFinal) finalEntered.add(section.section_id);

    const hwMax = new Map(db.assignments.filter((a) => a.section_id === section.section_id && a.status === 'CLOSED').map((a) => [a.assignment_id, a.max_score]));
    const hwSum = new Map<string, { got: number; max: number }>();
    for (const sub of db.submissions) {
      const max = hwMax.get(sub.assignment_id);
      if (max === undefined || sub.score === null) continue;
      const s = hwSum.get(sub.student_id) ?? { got: 0, max: 0 };
      s.got += sub.score;
      s.max += max;
      hwSum.set(sub.student_id, s);
    }

    for (const a of assessments) {
      if (a.assessment_type === 'ATTENDANCE') continue;
      if (a.assessment_type !== 'ASSIGNMENT' && (a.status !== 'DONE' || (a.assessment_type === 'FINAL' && !hasFinal))) continue;
      const gradedAt = `${addDays(a.exam_date ?? today, a.exam_date ? 3 : -2)}T16:00:00`;
      for (const st of students) {
        const p = profiles.get(st.student_id)!;
        let score: number;
        if (a.assessment_type === 'ASSIGNMENT') {
          const s = hwSum.get(st.student_id);
          if (!s?.max) continue;
          score = ops.round((s.got / s.max) * a.max_score, 1);
        } else {
          const skill = clamp(p.ability + (hashRand(st.student_id + subject.subject_code)() - 0.5) * 0.25 + (rand() - 0.5) * 0.3 - p.absent, 0.05, 1);
          score = a.assessment_type === 'QUIZ' ? Math.round(skill * a.max_score * 2) / 2 : Math.round(skill * a.max_score);
        }
        db.scores.push({ score_id: uid('SS'), assessment_id: a.assessment_id, student_id: st.student_id, score, graded_by: teacher, graded_at: gradedAt, remark: '' });
      }
    }
  }

  const ctx = ops.gradeContext(db);
  for (const id of finalEntered) {
    if (rand() > 0.6) continue;
    ops.computeSectionGrades(db, id, ctx, `${addDays(today, -Math.floor(rand() * 3))}T15:00:00`);
    if (rand() < 0.4) ops.approveGrades(db, [id], 'รองผู้อำนวยการฝ่ายวิชาการ');
  }

  seedAnnouncements(db, term, rand);
  return db;
}

function studentProfiles(reg: AdmissionDb): Map<string, Profile> {
  const suspended = new Map(
    reg.statusHistory.filter((h) => h.status_code === 'SUSPEND' && !h.end_date).map((h) => [h.student_id, h.effective_date]),
  );
  const out = new Map<string, Profile>();
  for (const s of reg.students) {
    const r = hashRand(s.student_id);
    const ability = 0.46 + ((r() + r()) / 2) * 0.52;
    const kind = r();
    const base = kind < 0.02 ? { absent: 0.22, leave: 0.06, late: 0.06 } : kind < 0.09 ? { absent: 0.07, leave: 0.04, late: 0.1 } : { absent: 0.012, leave: 0.02, late: 0.035 };
    out.set(s.student_id, { ability, ...base, suspendedFrom: suspended.get(s.student_id) ?? null });
  }
  return out;
}

function material(lesson: AcLesson, sectionCode: string, teacher: string, rand: () => number): AcademicDb['materials'][number] {
  const r = rand();
  const type: MaterialType = r < 0.35 ? 'PDF' : r < 0.5 ? 'VIDEO' : r < 0.65 ? 'DOCUMENT' : r < 0.8 ? 'PPT' : r < 0.9 ? 'IMAGE' : 'LINK';
  const slug = `L${String(lesson.lesson_no).padStart(2, '0')}`;
  const spec: Record<MaterialType, [string, string, number]> = {
    PDF: [`ใบความรู้: ${lesson.topic}`, `/materials/${sectionCode}/${slug}-handout.pdf`, 250_000 + Math.floor(rand() * 2_000_000)],
    VIDEO: [`วิดีโอประกอบการสอน: ${lesson.topic}`, `/materials/${sectionCode}/${slug}-lesson.mp4`, 40_000_000 + Math.floor(rand() * 120_000_000)],
    DOCUMENT: [`แบบฝึกหัด: ${lesson.topic}`, `/materials/${sectionCode}/${slug}-exercise.docx`, 60_000 + Math.floor(rand() * 400_000)],
    PPT: [`สไลด์ประกอบการสอน: ${lesson.topic}`, `/materials/${sectionCode}/${slug}-slides.pptx`, 1_500_000 + Math.floor(rand() * 8_000_000)],
    IMAGE: [`ภาพประกอบ/แผนผัง: ${lesson.topic}`, `/materials/${sectionCode}/${slug}-diagram.png`, 300_000 + Math.floor(rand() * 2_500_000)],
    LINK: [`แหล่งเรียนรู้ออนไลน์: ${lesson.topic}`, 'https://www.dltv.ac.th', 0],
  };
  const [title, path, size] = spec[type];
  return { material_id: uid('MT'), lesson_id: lesson.lesson_id, material_type: type, title, file_path: path, file_size: size, uploaded_by: teacher, created_at: `${lesson.lesson_date}T07:30:00` };
}

/** Assistant teachers: a Thai English teacher in primary EP English, and a second science teacher for gifted rooms. */
function addAssistants(db: AcademicDb, reg: AdmissionDb, termId: string): void {
  const classrooms = new Map(reg.classrooms.map((c) => [c.classroom_id, c]));
  const subjects = new Map(db.subjects.map((s) => [s.subject_id, s]));
  const pick = (dept: DeptCode, n: number) => TEACHERS.filter((t) => t.dept === dept && !/^(Mr|Ms)\./.test(t.name))[n % 5];
  let i = 0;
  for (const s of ops.termSections(db, termId)) {
    const room = classrooms.get(s.classroom_id);
    const subject = subjects.get(s.subject_id);
    if (!room || !subject) continue;
    const epEnglish = room.program === 'EP' && subject.subject_code.startsWith('อ1');
    const giftedScience = room.program === 'GIFTED' && subject.dept === 'SCI' && subject.subject_type === 'BASIC';
    if (!epEnglish && !giftedScience) continue;
    const t = pick(subject.dept, i++);
    const mainId = ops.mainTeacherId(db, s.section_id);
    if (!t || t.id === mainId) continue;
    db.courseTeachers.push({ course_teacher_id: uid('CT'), section_id: s.section_id, teacher_id: t.id, role: 'ASSISTANT', teaching_hours: subject.hours_per_week, status: 'ACTIVE' });
  }
}

/** Leaves one teacher clash and one room clash in the timetable so the conflict checker has something to show. */
function injectConflicts(db: AcademicDb, termId: string): void {
  const entries = db.schedules;
  const tryMove = (type: 'TEACHER' | 'ROOM') => {
    for (const a of entries) {
      for (const b of entries) {
        if (a === b || a.day_of_week === b.day_of_week) continue;
        const sameKey = type === 'TEACHER' ? a.teacher_id === b.teacher_id : a.room_id !== b.room_id && roomType(db, a.room_id) === 'LAB_SCI' && roomType(db, b.room_id) === 'LAB_SCI';
        if (!sameKey) continue;
        const moved = { ...b, day_of_week: a.day_of_week, start_time: a.start_time, end_time: a.end_time, room_id: type === 'ROOM' ? a.room_id : b.room_id };
        const clashes = ops.entryConflicts(db, termId, moved);
        if (clashes.length === 1 && clashes[0].type === type) {
          Object.assign(b, moved);
          return;
        }
      }
    }
  };
  tryMove('TEACHER');
  tryMove('ROOM');
}

function roomType(db: AcademicDb, roomId: string): string | undefined {
  return db.rooms.find((r) => r.room_id === roomId)?.room_type;
}

function seedAnnouncements(db: AcademicDb, term: StAcademicYear, rand: () => number): void {
  const label = `${term.semester}/${term.academic_year}`;
  const global: [string, string, string, boolean][] = [
    [`กำหนดส่งผลการเรียน ภาคเรียนที่ ${label}`, 'ครูผู้สอนบันทึกคะแนนให้ครบและส่งผลการเรียนเข้าระบบภายในวันที่ 2 ตุลาคม 2569 เพื่อเสนออนุมัติผลการเรียน', '2026-09-26T09:00:00', true],
    [`ตารางสอบปลายภาค ภาคเรียนที่ ${label}`, 'สอบปลายภาควันที่ 21–25 กันยายน 2569 นักเรียนตรวจสอบห้องสอบได้ที่บอร์ดหน้าอาคาร', '2026-09-07T08:30:00', true],
    ['หยุดเรียนเนื่องในวันสำคัญ', 'วันที่ 28–30 กรกฎาคม 2569 หยุดเรียน (วันเฉลิมพระชนมพรรษา / อาสาฬหบูชา / เข้าพรรษา) ให้ครูจัดชั่วโมงสอนชดเชย', '2026-07-20T08:00:00', false],
    [`ตารางสอบกลางภาค ภาคเรียนที่ ${label}`, 'สอบกลางภาควันที่ 20–24 กรกฎาคม 2569 งดการเรียนการสอนตามปกติในสัปดาห์สอบ', '2026-07-06T08:30:00', false],
  ];
  for (const [title, content, posted_at, pinned] of global) {
    db.announcements.push({ announcement_id: uid('AN'), section_id: null, title, content, posted_by: ACADEMIC_OFFICER_ID, posted_at, pinned });
  }
  const templates: [string, string][] = [
    ['ติวก่อนสอบปลายภาค', 'นัดติวทบทวนเนื้อหาหลังเลิกเรียนวันพฤหัสบดี 15:30–16:30 น.'],
    ['เปลี่ยนห้องเรียนชั่วคราว', 'คาบเรียนสัปดาห์นี้ย้ายไปเรียนที่ห้องสมุด ชั้น 2'],
    ['นัดส่งงานกลุ่ม', 'ส่งรายงานกลุ่มและนำเสนอในคาบถัดไป กลุ่มละไม่เกิน 10 นาที'],
    ['เตรียมอุปกรณ์การเรียน', 'คาบถัดไปให้นักเรียนเตรียมอุปกรณ์สำหรับงานปฏิบัติมาด้วย'],
  ];
  const main = new Map(db.courseTeachers.filter((t) => t.role === 'MAIN').map((t) => [t.section_id, t.teacher_id]));
  for (const s of ops.termSections(db, term.academic_year_id)) {
    if (rand() > 0.06) continue;
    const [title, content] = templates[Math.floor(rand() * templates.length)];
    const day = 1 + Math.floor(rand() * 29);
    db.announcements.push({ announcement_id: uid('AN'), section_id: s.section_id, title, content, posted_by: main.get(s.section_id) ?? ACADEMIC_OFFICER_ID, posted_at: `2026-09-${String(day).padStart(2, '0')}T12:00:00`, pinned: false });
  }
}