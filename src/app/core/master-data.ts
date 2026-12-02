import type {
  AddressType,
  ConfirmStatus,
  DeptCode,
  DocumentType,
  IssueDocType,
  StudentClassStatus,
  EligibilityStatus,
  GradeLevel,
  NotifyChannel,
  ParentType,
  PaymentChannel,
  PaymentStatus,
  ProgramCode,
  ResultStatus,
  RoundCode,
  Stage,
  StudentStatusCode,
  SubjectCode,
} from './models';

export interface Option<T extends string = string> {
  value: T;
  label: string;
}

export const GRADE_LEVELS: Option<GradeLevel>[] = [
  { value: 'KINDERGARTEN', label: 'อนุบาล' },
  { value: 'PRIMARY', label: 'ประถมศึกษา' },
  { value: 'LOWER_SECONDARY', label: 'มัธยมศึกษาตอนต้น' },
  { value: 'UPPER_SECONDARY', label: 'มัธยมศึกษาตอนปลาย' },
];

export const ENTRY_GRADES: Record<GradeLevel, string[]> = {
  KINDERGARTEN: ['อ.1', 'อ.2', 'อ.3'],
  PRIMARY: ['ป.1', 'ป.2', 'ป.3', 'ป.4', 'ป.5', 'ป.6'],
  LOWER_SECONDARY: ['ม.1', 'ม.2', 'ม.3'],
  UPPER_SECONDARY: ['ม.4', 'ม.5', 'ม.6'],
};

export const PROGRAMS: Option<ProgramCode>[] = [
  { value: 'REGULAR', label: 'ห้องเรียนปกติ' },
  { value: 'SPECIAL', label: 'ห้องเรียนพิเศษ' },
  { value: 'EP', label: 'English Program' },
  { value: 'SMP', label: 'Science-Math Program' },
  { value: 'GIFTED', label: 'Gifted Program' },
];

export const ROUNDS: Option<RoundCode>[] = [
  { value: 'REGULAR', label: 'รอบปกติ' },
  { value: 'QUOTA', label: 'รอบโควตา' },
  { value: 'TALENT', label: 'รอบความสามารถพิเศษ' },
  { value: 'EXAM', label: 'รอบสอบคัดเลือก' },
];

export const PAYMENT_CHANNELS: Option<PaymentChannel>[] = [
  { value: 'QR', label: 'QR Payment (PromptPay)' },
  { value: 'MOBILE_BANKING', label: 'Mobile Banking' },
  { value: 'COUNTER', label: 'Counter Service' },
  { value: 'CREDIT_CARD', label: 'Credit Card' },
];

export const SUBJECTS: Option<SubjectCode>[] = [
  { value: 'MATH', label: 'คณิตศาสตร์' },
  { value: 'SCIENCE', label: 'วิทยาศาสตร์' },
  { value: 'THAI', label: 'ภาษาไทย' },
  { value: 'ENGLISH', label: 'ภาษาอังกฤษ' },
  { value: 'INTERVIEW', label: 'สัมภาษณ์' },
];

export const SUBJECT_FULL_SCORE: Record<SubjectCode, number> = {
  MATH: 100,
  SCIENCE: 100,
  THAI: 100,
  ENGLISH: 100,
  INTERVIEW: 20,
};

export const SUBJECTS_BY_LEVEL: Record<GradeLevel, SubjectCode[]> = {
  KINDERGARTEN: ['INTERVIEW'],
  PRIMARY: ['MATH', 'THAI', 'ENGLISH', 'INTERVIEW'],
  LOWER_SECONDARY: ['MATH', 'SCIENCE', 'THAI', 'ENGLISH', 'INTERVIEW'],
  UPPER_SECONDARY: ['MATH', 'SCIENCE', 'THAI', 'ENGLISH', 'INTERVIEW'],
};

export interface DocumentSpec {
  type: DocumentType;
  label: string;
  required: boolean;
  note?: string;
}

export const APPLICATION_DOCUMENTS: DocumentSpec[] = [
  { type: 'PHOTO', label: 'รูปถ่ายนักเรียน', required: true },
  { type: 'ID_CARD', label: 'สำเนาบัตรประชาชน', required: true },
  { type: 'HOUSE_REGISTRATION', label: 'สำเนาทะเบียนบ้าน', required: true },
  { type: 'POR_POR_1', label: 'ใบ ปพ.1', required: true, note: 'ไม่บังคับสำหรับระดับอนุบาล' },
  { type: 'TRANSCRIPT', label: 'Transcript', required: true, note: 'ไม่บังคับสำหรับระดับอนุบาล' },
  { type: 'EDUCATION_CERT', label: 'ใบรับรองการศึกษา', required: false },
  { type: 'CONDUCT_CERT', label: 'ใบรับรองความประพฤติ', required: false },
  { type: 'NAME_CHANGE', label: 'หลักฐานเปลี่ยนชื่อ', required: false, note: 'กรณีมี' },
  { type: 'SCHOLARSHIP', label: 'เอกสารทุนการศึกษา', required: false, note: 'กรณีมี' },
];

export function requiredDocumentTypes(level: GradeLevel): DocumentType[] {
  return APPLICATION_DOCUMENTS.filter(
    (d) => d.required && !(level === 'KINDERGARTEN' && (d.type === 'POR_POR_1' || d.type === 'TRANSCRIPT')),
  ).map((d) => d.type);
}

export const DOCUMENT_LABEL: Record<DocumentType, string> = {
  ...(Object.fromEntries(APPLICATION_DOCUMENTS.map((d) => [d.type, d.label])) as Record<DocumentType, string>),
  EXTRA: 'เอกสารเพิ่มเติม',
};

export const ENROLLMENT_DOCUMENTS = [
  { type: 'CONTRACT', label: 'สัญญาการเป็นนักเรียน' },
  { type: 'PARENT_CONSENT', label: 'ใบยินยอมผู้ปกครอง' },
  { type: 'PROFILE', label: 'ประวัตินักเรียน' },
] as const;

export const PREFIXES = ['เด็กชาย', 'เด็กหญิง', 'นาย', 'นางสาว'];
export const RELIGIONS = ['พุทธ', 'อิสลาม', 'คริสต์', 'ฮินดู', 'ซิกข์', 'ไม่นับถือศาสนา', 'อื่น ๆ'];
export const BLOOD_GROUPS = ['A', 'B', 'AB', 'O', 'ไม่ทราบ'];
export const RELATIONSHIPS = ['บิดา', 'มารดา', 'ปู่', 'ย่า', 'ตา', 'ยาย', 'ลุง', 'ป้า', 'น้า', 'อา', 'พี่', 'อื่น ๆ'];

export const PARENT_TYPE_LABEL: Record<ParentType, string> = {
  FATHER: 'บิดา',
  MOTHER: 'มารดา',
  GUARDIAN: 'ผู้ปกครอง',
};

export const ELIGIBILITY_LABEL: Record<EligibilityStatus, string> = {
  PENDING: 'รอตรวจสอบ',
  PASSED: 'ผ่านคุณสมบัติ',
  FAILED: 'ไม่ผ่านคุณสมบัติ',
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  PENDING: 'รอชำระ',
  WAITING_VERIFY: 'รอตรวจสอบสลิป',
  PAID: 'ชำระแล้ว',
  REJECTED: 'สลิปไม่ถูกต้อง',
};

export const RESULT_LABEL: Record<ResultStatus, string> = {
  PASSED: 'ผ่านการคัดเลือก',
  RESERVE: 'สำรอง',
  FAILED: 'ไม่ผ่าน',
};

export const CONFIRM_LABEL: Record<ConfirmStatus, string> = {
  PENDING: 'รอยืนยันสิทธิ์',
  CONFIRMED: 'ยืนยันแล้ว',
  WAIVED: 'สละสิทธิ์',
  EXPIRED: 'หมดสิทธิ์',
};

export const NOTIFY_CHANNEL_LABEL: Record<NotifyChannel, string> = {
  WEB: 'เว็บไซต์',
  SMS: 'SMS',
  EMAIL: 'Email',
  LINE: 'LINE',
};

export const STUDENT_STATUS_LABEL: Record<StudentStatusCode, string> = {
  ACTIVE: 'กำลังศึกษา',
  SUSPEND: 'พักการเรียน',
  LEAVE: 'ลาออก',
  TRANSFER_OUT: 'ย้ายออก',
  TRANSFER_IN: 'ย้ายเข้า',
  DROPOUT: 'พ้นสภาพ',
  GRADUATED: 'สำเร็จการศึกษา',
};

/** Statuses an officer can set from the student record (TRANSFER_IN is set when registering a transfer student). */
export const CHANGEABLE_STATUSES: StudentStatusCode[] = ['ACTIVE', 'SUSPEND', 'LEAVE', 'TRANSFER_OUT', 'DROPOUT', 'GRADUATED'];
/** Statuses after which the student no longer sits in a classroom. */
export const EXIT_STATUSES: StudentStatusCode[] = ['LEAVE', 'TRANSFER_OUT', 'DROPOUT', 'GRADUATED'];

export const CLASS_STATUS_LABEL: Record<StudentClassStatus, string> = {
  STUDYING: 'กำลังเรียน',
  PROMOTED: 'เลื่อนชั้น',
  REPEATED: 'ซ้ำชั้น',
  MOVED: 'ย้ายห้อง',
  LEFT: 'ออกระหว่างปี',
  GRADUATED: 'จบการศึกษา',
};

export const ADDRESS_TYPE_LABEL: Record<AddressType, string> = {
  CURRENT: 'ที่อยู่ปัจจุบัน',
  REGISTERED: 'ที่อยู่ตามทะเบียนบ้าน',
};

export const STUDENT_DOCUMENT_TYPES = [
  { type: 'BIRTH_CERTIFICATE', label: 'สูติบัตร' },
  { type: 'ID_CARD', label: 'สำเนาบัตรประชาชน' },
  { type: 'HOUSE_REGISTRATION', label: 'สำเนาทะเบียนบ้าน' },
  { type: 'TRANSCRIPT', label: 'ระเบียนผลการเรียนจากโรงเรียนเดิม' },
  { type: 'STUDENT_PHOTO', label: 'รูปถ่ายนักเรียน' },
  { type: 'GRADUATION_CERTIFICATE', label: 'หลักฐานการจบการศึกษา' },
  { type: 'CONTRACT', label: 'สัญญาการเป็นนักเรียน' },
  { type: 'PARENT_CONSENT', label: 'ใบยินยอมผู้ปกครอง' },
  { type: 'PROFILE', label: 'ประวัตินักเรียน' },
  { type: 'TRANSFER_LETTER', label: 'หนังสือส่งตัว / ใบย้าย' },
  { type: 'OTHER', label: 'เอกสารอื่น ๆ' },
] as const;

export const STUDENT_DOCUMENT_LABEL: Record<string, string> = Object.fromEntries(
  STUDENT_DOCUMENT_TYPES.map((d) => [d.type, d.label]),
);

/** Maps admission document types to ST_STUDENT_DOCUMENT types when a student enrolls. */
export const ADMISSION_TO_STUDENT_DOCUMENT: Record<DocumentType, string> = {
  PHOTO: 'STUDENT_PHOTO',
  ID_CARD: 'ID_CARD',
  HOUSE_REGISTRATION: 'HOUSE_REGISTRATION',
  POR_POR_1: 'TRANSCRIPT',
  TRANSCRIPT: 'TRANSCRIPT',
  EDUCATION_CERT: 'GRADUATION_CERTIFICATE',
  CONDUCT_CERT: 'OTHER',
  NAME_CHANGE: 'OTHER',
  SCHOLARSHIP: 'OTHER',
  EXTRA: 'OTHER',
};

export interface IssueDocSpec {
  type: IssueDocType;
  label: string;
  description: string;
  /** Needs grade records from the assessment system (AC_STUDENT_GRADE). */
  needsGrades: boolean;
  /** Only for students who are currently enrolled. */
  studyingOnly: boolean;
}

export const ISSUE_DOCUMENTS: IssueDocSpec[] = [
  { type: 'STUDENT_CERT', label: 'ใบรับรองการเป็นนักเรียน', description: 'รับรองว่ากำลังศึกษาอยู่ในปีการศึกษาปัจจุบัน', needsGrades: false, studyingOnly: true },
  { type: 'STATUS_CERT', label: 'ใบรับรองสถานภาพนักเรียน', description: 'รับรองสถานภาพปัจจุบันของนักเรียน', needsGrades: false, studyingOnly: false },
  { type: 'EDUCATION_CERT', label: 'หนังสือรับรองการศึกษา', description: 'รับรองประวัติการศึกษาในโรงเรียน', needsGrades: false, studyingOnly: false },
  { type: 'TRANSCRIPT', label: 'Transcript (English)', description: 'ใบแสดงผลการเรียนภาษาอังกฤษ', needsGrades: true, studyingOnly: false },
  { type: 'POR_POR_1', label: 'ปพ.1 ระเบียนแสดงผลการเรียน', description: 'ระเบียนผลการเรียนตามหลักสูตรแกนกลาง', needsGrades: true, studyingOnly: false },
  { type: 'POR_POR_7', label: 'ปพ.7 ใบรับรองผลการศึกษา', description: 'รับรองผลการเรียนสะสมถึงปัจจุบัน', needsGrades: true, studyingOnly: false },
];

export const ISSUE_DOCUMENT_LABEL = Object.fromEntries(ISSUE_DOCUMENTS.map((d) => [d.type, d.label])) as Record<IssueDocType, string>;

export const ISSUE_PURPOSES = [
  'ใช้ประกอบการสมัครเข้าศึกษาต่อ',
  'ใช้ประกอบการขอทุนการศึกษา',
  'ใช้ประกอบการเบิกค่าเล่าเรียนบุตร',
  'ใช้ประกอบการย้ายสถานศึกษา',
  'ใช้ประกอบการขอวีซ่า / ทำหนังสือเดินทาง',
  'อื่น ๆ',
];

export const SCHOOL = {
  name_th: 'โรงเรียนตัวอย่างวิทยา',
  name_en: 'Tuayang Wittaya School',
  address_th: '99 หมู่ 1 ถนนพหลโยธิน แขวงลาดยาว เขตจตุจักร กรุงเทพมหานคร 10900',
  address_en: '99 Moo 1, Phahonyothin Road, Lat Yao, Chatuchak, Bangkok 10900, Thailand',
  phone: '02-000-0000',
  doc_prefix: 'ที่ ตว.',
  director_th: 'นายวิชัย ประเสริฐศักดิ์',
  director_en: 'Mr. Wichai Prasertsak',
  registrar_th: 'นางสาวกาญจนา ทองดี',
  registrar_en: 'Miss Kanjana Thongdee',
};

export const STAGE_LABEL: Record<Stage, string> = {
  SUBMITTED: 'ส่งใบสมัครแล้ว',
  DOCUMENTS: 'อัปโหลดเอกสารครบ',
  PAID: 'ชำระเงินแล้ว',
  ELIGIBLE: 'ผ่านคุณสมบัติ',
  INELIGIBLE: 'ไม่ผ่านคุณสมบัติ',
  EXAM_ASSIGNED: 'ออกบัตรสอบแล้ว',
  SCORED: 'บันทึกคะแนนแล้ว',
  ANNOUNCED: 'ประกาศผลแล้ว',
  CONFIRMED: 'ยืนยันสิทธิ์แล้ว',
  WAIVED: 'สละสิทธิ์/หมดสิทธิ์',
  ENROLLED: 'มอบตัวแล้ว',
};

export const WORKFLOW_STEPS = [
  'เปิดรับสมัคร',
  'กรอกใบสมัครออนไลน์',
  'อัปโหลดเอกสาร',
  'ชำระเงิน',
  'ตรวจสอบคุณสมบัติ',
  'ออกบัตรสอบ',
  'สอบคัดเลือก',
  'ประกาศผล',
  'ยืนยันสิทธิ์',
  'มอบตัว',
  'สร้างเลขประจำตัวนักเรียน',
];

export function labelOf<T extends string>(options: Option<T>[], value: T | null | undefined): string {
  return options.find((o) => o.value === value)?.label ?? value ?? '-';
}

export const DEPARTMENTS: Record<DeptCode, string> = {
  THAI: 'ภาษาไทย',
  MATH: 'คณิตศาสตร์',
  SCI: 'วิทยาศาสตร์และเทคโนโลยี',
  SOC: 'สังคมศึกษา ศาสนาและวัฒนธรรม',
  PE: 'สุขศึกษาและพลศึกษา',
  ART: 'ศิลปะ',
  OCC: 'การงานอาชีพ',
  FL: 'ภาษาต่างประเทศ',
  GUID: 'กิจกรรมพัฒนาผู้เรียน',
};

export interface Teacher {
  id: string;
  name: string;
  dept: DeptCode;
}

const CORE_TEACHERS: [string, DeptCode][] = [
  ['ครูสมศรี ใจดี', 'THAI'],
  ['ครูวิชัย แสงทอง', 'MATH'],
  ['ครูมาลี บุญมา', 'SCI'],
  ['ครูประเสริฐ ศรีสุข', 'SOC'],
  ['ครูอรุณี พรหมมา', 'THAI'],
  ['ครูสมชาย วงศ์ใหญ่', 'PE'],
  ['ครูกาญจนา ทองดี', 'SOC'],
  ['ครูธนพล มั่นคง', 'MATH'],
  ['Mr. John Smith', 'FL'],
  ['Ms. Emily Brown', 'FL'],
  ['ครูพิมพ์ใจ รักเรียน', 'ART'],
  ['ครูณัฐวุฒิ เก่งกล้า', 'SCI'],
  ['ครูสุภาพร แก้วมณี', 'OCC'],
  ['ครูอนุชา ศรีวงศ์', 'SOC'],
  ['ครูจิราพร สายทอง', 'FL'],
  ['ครูเกรียงไกร ใจกล้า', 'PE'],
];

const EXTRA_FIRST = [
  'อภิชาติ', 'สุนันทา', 'ปิยะ', 'วรรณา', 'ชัยวัฒน์', 'นงลักษณ์', 'กิตติศักดิ์', 'รัชนี', 'ศักดิ์ชัย', 'พรทิพย์', 'ธีระ', 'อัมพร',
  'สุรเชษฐ์', 'วิไลวรรณ', 'ประยุทธ', 'จันทร์เพ็ญ', 'สมพงษ์', 'ลัดดา', 'วีระพงษ์', 'ศิริพร', 'บุญชัย', 'ดวงใจ', 'ณรงค์', 'มณีรัตน์',
  'อำนาจ', 'เยาวลักษณ์', 'ไพโรจน์', 'สุดารัตน์', 'พงษ์ศักดิ์', 'กัลยา', 'เอกชัย', 'ปราณี', 'สุทธิพงษ์', 'อรวรรณ', 'ธวัชชัย', 'นภาพร',
  'ชาตรี', 'ปัทมา', 'วิโรจน์', 'สายสุนีย์', 'พิชิต', 'รุ่งนภา', 'อนันต์', 'ศศิธร', 'ยุทธนา', 'กนกวรรณ', 'สมเกียรติ', 'ทิพวรรณ',
];
const EXTRA_LAST = [
  'รัตนพันธ์', 'ศรีสวัสดิ์', 'พึ่งทอง', 'ชูช่วย', 'บุญเรือง', 'แก้วประเสริฐ', 'สุวรรณรัตน์', 'มีสุข', 'ทองมา', 'จันทร์หอม', 'ภักดี', 'อินทร์ประเสริฐ',
  'นาคสวัสดิ์', 'พุ่มพวง', 'สิทธิชัย', 'เรืองศรี', 'วงศ์สวัสดิ์', 'ทองคำ', 'ปานทอง', 'ศรีอ่อน', 'ธนากร', 'คำแก้ว', 'บุญประเสริฐ', 'ใจเย็น',
  'ประสงค์ดี', 'ชัยประเสริฐ', 'มหาวงศ์', 'สมบูรณ์', 'นิลสุวรรณ', 'พรหมสุข', 'ศรีจันทร์', 'ทองสุข', 'เพชรรัตน์', 'สายบุญ', 'พูลสวัสดิ์', 'วิเศษศรี',
  'รักษาศรี', 'กาญจนวงศ์', 'บุญยืน', 'ศรีสมบัติ', 'อุ่นใจ', 'ชาญชัย', 'เจริญสุข', 'ทองประเสริฐ', 'พิทักษ์', 'อ่อนศรี', 'ศรีทอง', 'ชื่นชม',
];
const EXTRA_DEPTS: [DeptCode, number][] = [['THAI', 7], ['MATH', 7], ['SCI', 8], ['SOC', 6], ['PE', 3], ['ART', 4], ['OCC', 4], ['FL', 9]];
const FOREIGN_TEACHERS = ['Mr. David Wilson', 'Ms. Sarah Johnson', 'Ms. Li Mei'];

/** Teacher directory owned by the HR system; ST_CLASSROOM.homeroom_teacher_id and AC_COURSE_TEACHER.teacher_id refer to `id`. */
export const TEACHERS: Teacher[] = (() => {
  const rows: [string, DeptCode][] = [...CORE_TEACHERS];
  let i = 0;
  let foreign = 0;
  for (const [dept, count] of EXTRA_DEPTS) {
    for (let n = 0; n < count; n++, i++) {
      const name = dept === 'FL' && foreign < FOREIGN_TEACHERS.length ? FOREIGN_TEACHERS[foreign++] : `ครู${EXTRA_FIRST[i]} ${EXTRA_LAST[i]}`;
      rows.push([name, dept]);
    }
  }
  return rows.map(([name, dept], idx) => ({ id: `T${String(idx + 1).padStart(3, '0')}`, name, dept }));
})();

export function teacherName(id: string | null | undefined): string {
  if (id === ACADEMIC_OFFICER_ID) return 'เจ้าหน้าที่ฝ่ายวิชาการ';
  return TEACHERS.find((t) => t.id === id)?.name ?? '-';
}

/** Recorded as graded_by / posted_by when an officer edits academic data from the admin console. */
export const ACADEMIC_OFFICER_ID = 'ADMIN';
