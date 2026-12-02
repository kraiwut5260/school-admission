import type { Option } from '../master-data';
import type {
  AcGradeConfig,
  AcSubjectType,
  AssessmentType,
  AssignmentStatus,
  AttendanceStatus,
  GradeStatus,
  LessonStatus,
  MaterialType,
  RoomType,
  SectionStatus,
  SubmissionStatus,
} from './models';

export const ACADEMIC_VERSION = 2;

/** Maximum weekly teaching periods per teacher before the load is flagged. */
export const MAX_TEACHER_HOURS = 22;

/** Minimum attendance (%) to sit the final assessment; below this the grade is มส. */
export const MIN_ATTENDANCE = 80;

export const PERIODS = [
  { no: 1, start: '08:30', end: '09:30' },
  { no: 2, start: '09:30', end: '10:30' },
  { no: 3, start: '10:30', end: '11:30' },
  { no: 4, start: '12:30', end: '13:30' },
  { no: 5, start: '13:30', end: '14:30' },
  { no: 6, start: '14:30', end: '15:30' },
  { no: 7, start: '15:30', end: '16:30' },
];

export const DAYS = [
  { value: 1, label: 'จันทร์', short: 'จ.' },
  { value: 2, label: 'อังคาร', short: 'อ.' },
  { value: 3, label: 'พุธ', short: 'พ.' },
  { value: 4, label: 'พฤหัสบดี', short: 'พฤ.' },
  { value: 5, label: 'ศุกร์', short: 'ศ.' },
];

export function dayLabel(day: number): string {
  return DAYS.find((d) => d.value === day)?.label ?? '-';
}

export const DEFAULT_SUBJECT_TYPES: AcSubjectType[] = [
  { code: 'BASIC', name_th: 'รายวิชาพื้นฐาน (บังคับ)', is_required: true, counts_gpa: true },
  { code: 'ADDITIONAL', name_th: 'รายวิชาเพิ่มเติม (เลือก)', is_required: false, counts_gpa: true },
  { code: 'ACTIVITY', name_th: 'กิจกรรมพัฒนาผู้เรียน', is_required: true, counts_gpa: false },
];

export const ROOM_TYPES: Option<RoomType>[] = [
  { value: 'CLASSROOM', label: 'ห้องเรียนประจำ' },
  { value: 'LAB_SCI', label: 'ห้องปฏิบัติการวิทยาศาสตร์' },
  { value: 'LAB_COM', label: 'ห้องคอมพิวเตอร์' },
  { value: 'ART', label: 'ห้องศิลปะ/ดนตรี' },
  { value: 'GYM', label: 'สนาม/โรงยิม' },
  { value: 'MEETING', label: 'ห้องประชุม' },
];

export const SECTION_STATUS_LABEL: Record<SectionStatus, string> = { OPEN: 'เปิดสอน', CLOSED: 'ปิดรายวิชา', CANCELLED: 'ยกเลิก' };
export const LESSON_STATUS_LABEL: Record<LessonStatus, string> = { PLANNED: 'วางแผน', TAUGHT: 'สอนแล้ว', CANCELLED: 'งดสอน' };
export const ASSIGNMENT_STATUS_LABEL: Record<AssignmentStatus, string> = { OPEN: 'เปิดรับงาน', CLOSED: 'ปิดรับงาน' };
export const SUBMISSION_STATUS_LABEL: Record<SubmissionStatus, string> = { SUBMITTED: 'ส่งตรงเวลา', LATE: 'ส่งช้า', MISSING: 'ไม่ส่ง' };
export const GRADE_STATUS_LABEL: Record<GradeStatus, string> = { DRAFT: 'ร่าง (คำนวณแล้ว)', APPROVED: 'อนุมัติแล้ว', ANNOUNCED: 'ประกาศแล้ว' };

export const ATTENDANCE_STATUSES: { value: AttendanceStatus; label: string; short: string; tone: string }[] = [
  { value: 'PRESENT', label: 'มาเรียน', short: 'มา', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { value: 'LATE', label: 'สาย', short: 'สาย', tone: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: 'ABSENT', label: 'ขาด', short: 'ขาด', tone: 'bg-red-100 text-red-800 border-red-200' },
  { value: 'LEAVE', label: 'ลา', short: 'ลา', tone: 'bg-sky-100 text-sky-800 border-sky-200' },
];

export const ATTENDANCE_LABEL = Object.fromEntries(ATTENDANCE_STATUSES.map((s) => [s.value, s.label])) as Record<AttendanceStatus, string>;

export const MATERIAL_TYPES: Option<MaterialType>[] = [
  { value: 'PDF', label: 'PDF' },
  { value: 'VIDEO', label: 'วิดีโอ' },
  { value: 'DOCUMENT', label: 'เอกสาร' },
  { value: 'PPT', label: 'สไลด์ (PPT)' },
  { value: 'IMAGE', label: 'รูปภาพ' },
  { value: 'LINK', label: 'ลิงก์' },
];

export const MATERIAL_ICON: Record<MaterialType, string> = {
  PDF: 'lucideFileText',
  VIDEO: 'lucideVideo',
  DOCUMENT: 'lucideFile',
  PPT: 'lucidePresentation',
  IMAGE: 'lucideImage',
  LINK: 'lucideLink2',
};

/** Accepted upload extensions per file-based material type. */
export const MATERIAL_ACCEPT: Partial<Record<MaterialType, string>> = {
  PDF: '.pdf',
  DOCUMENT: '.doc,.docx,.xls,.xlsx,.txt',
  PPT: '.ppt,.pptx,.key',
  IMAGE: 'image/*',
};

export const ASSESSMENT_TYPES: Option<AssessmentType>[] = [
  { value: 'ATTENDANCE', label: 'การเข้าเรียน' },
  { value: 'ASSIGNMENT', label: 'งาน/การบ้าน' },
  { value: 'QUIZ', label: 'แบบทดสอบย่อย' },
  { value: 'PROJECT', label: 'โครงงาน/ชิ้นงาน' },
  { value: 'PRACTICAL', label: 'สอบปฏิบัติ' },
  { value: 'MIDTERM', label: 'สอบกลางภาค' },
  { value: 'FINAL', label: 'สอบปลายภาค' },
];

export const ASSESSMENT_LABEL = Object.fromEntries(ASSESSMENT_TYPES.map((t) => [t.value, t.label])) as Record<AssessmentType, string>;

/** Column order in gradebooks and assessment lists. */
export const ASSESSMENT_ORDER = Object.fromEntries(ASSESSMENT_TYPES.map((t, i) => [t.value, i])) as Record<AssessmentType, number>;

/** Attendance 10 · Assignment 20 · Quiz 10 · Midterm 30 · Final 30 = 100 */
export const STANDARD_ASSESSMENTS: { type: AssessmentType; title: string; max: number; weight: number }[] = [
  { type: 'ATTENDANCE', title: 'คะแนนการเข้าเรียน', max: 10, weight: 10 },
  { type: 'ASSIGNMENT', title: 'คะแนนงาน/การบ้าน', max: 20, weight: 20 },
  { type: 'QUIZ', title: 'แบบทดสอบย่อย', max: 10, weight: 10 },
  { type: 'MIDTERM', title: 'สอบกลางภาค', max: 30, weight: 30 },
  { type: 'FINAL', title: 'สอบปลายภาค', max: 30, weight: 30 },
];

export const STANDARD_ASSESSMENT_TEXT = STANDARD_ASSESSMENTS.map((s) => `${ASSESSMENT_LABEL[s.type]} ${s.weight}%`).join(' · ');

export const DEFAULT_GRADE_CONFIG: AcGradeConfig[] = [
  { grade_code: 'A', grade_point: 4, min_score: 80, max_score: 100, description: 'ดีเยี่ยม' },
  { grade_code: 'B+', grade_point: 3.5, min_score: 75, max_score: 79.99, description: 'ดีมาก' },
  { grade_code: 'B', grade_point: 3, min_score: 70, max_score: 74.99, description: 'ดี' },
  { grade_code: 'C+', grade_point: 2.5, min_score: 65, max_score: 69.99, description: 'ค่อนข้างดี' },
  { grade_code: 'C', grade_point: 2, min_score: 60, max_score: 64.99, description: 'น่าพอใจ' },
  { grade_code: 'D+', grade_point: 1.5, min_score: 55, max_score: 59.99, description: 'พอใช้' },
  { grade_code: 'D', grade_point: 1, min_score: 50, max_score: 54.99, description: 'ผ่านเกณฑ์ขั้นต่ำ' },
  { grade_code: 'F', grade_point: 0, min_score: 0, max_score: 49.99, description: 'ต่ำกว่าเกณฑ์' },
];

/** Special results outside the grade bands. */
export const SPECIAL_GRADES: Record<string, string> = {
  ร: 'รอการตัดสิน (คะแนนไม่ครบ)',
  มส: 'ไม่มีสิทธิ์สอบ (เวลาเรียนไม่ถึงเกณฑ์)',
  ผ: 'ผ่าน (กิจกรรม)',
  มผ: 'ไม่ผ่าน (กิจกรรม)',
};

/** Public holidays in the demo semester — lessons move to the next scheduled day. */
export const HOLIDAYS = ['2026-06-01', '2026-06-03', '2026-07-28', '2026-07-29', '2026-07-30', '2026-08-12'];

export const ACADEMIC_WORKFLOW = [
  { label: 'กำหนดปีการศึกษา', path: '/admin/academic/years' },
  { label: 'กำหนดภาคเรียน', path: '/admin/academic/semesters' },
  { label: 'กำหนดหลักสูตร', path: '/admin/academic/curricula' },
  { label: 'กำหนดรายวิชา', path: '/admin/academic/subjects' },
  { label: 'เปิดรายวิชา', path: '/admin/academic/sections' },
  { label: 'กำหนดห้องเรียน', path: '/admin/academic/rooms' },
  { label: 'กำหนดครูผู้สอน', path: '/admin/academic/teachers' },
  { label: 'กำหนดนักเรียน', path: '/admin/academic/enrollments' },
  { label: 'จัดตารางเรียน', path: '/admin/academic/schedule' },
  { label: 'เริ่มการเรียนการสอน', path: '/admin/academic/teaching' },
  { label: 'เช็กชื่อ', path: '/admin/academic/attendance' },
  { label: 'สร้างบทเรียน', path: '/admin/academic/teaching' },
  { label: 'อัปโหลดเอกสาร', path: '/admin/academic/teaching' },
  { label: 'มอบหมายงาน', path: '/admin/academic/assignments' },
  { label: 'นักเรียนส่งงาน', path: '/admin/academic/assignments' },
  { label: 'ครูตรวจงาน', path: '/admin/academic/assignments' },
  { label: 'จัดสอบ', path: '/admin/academic/assessments' },
  { label: 'บันทึกคะแนน', path: '/admin/academic/scores' },
  { label: 'คำนวณเกรด', path: '/admin/academic/grades' },
  { label: 'ประกาศผลการเรียน', path: '/admin/academic/grades' },
  { label: 'รายงานผล', path: '/admin/academic/reports' },
];

/** Physical table names for the backend (AcademicDb key → table). */
export const AC_TABLE_NAMES = {
  meta: 'AC_META',
  curricula: 'AC_CURRICULUM',
  subjectTypes: 'AC_SUBJECT_TYPE',
  subjects: 'AC_SUBJECT',
  rooms: 'AC_ROOM',
  sections: 'AC_COURSE_SECTION',
  courseTeachers: 'AC_COURSE_TEACHER',
  courseStudents: 'AC_COURSE_STUDENT',
  schedules: 'AC_CLASS_SCHEDULE',
  lessons: 'AC_LESSON',
  materials: 'AC_LEARNING_MATERIAL',
  announcements: 'AC_ANNOUNCEMENT',
  assignments: 'AC_ASSIGNMENT',
  submissions: 'AC_ASSIGNMENT_SUBMISSION',
  attendance: 'AC_ATTENDANCE',
  attendanceDetails: 'AC_ATTENDANCE_DETAIL',
  assessments: 'AC_EXAM',
  scores: 'AC_STUDENT_SCORE',
  gradeConfig: 'AC_GRADE_CONFIG',
  grades: 'AC_STUDENT_GRADE',
} as const;
