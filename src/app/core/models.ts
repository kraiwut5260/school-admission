export type Gender = 'M' | 'F';
export type GradeLevel = 'KINDERGARTEN' | 'PRIMARY' | 'LOWER_SECONDARY' | 'UPPER_SECONDARY';
export type ProgramCode = 'REGULAR' | 'SPECIAL' | 'EP' | 'SMP' | 'GIFTED';
export type RoundCode = 'REGULAR' | 'QUOTA' | 'TALENT' | 'EXAM';
export type EligibilityStatus = 'PENDING' | 'PASSED' | 'FAILED';
export type PaymentChannel = 'QR' | 'MOBILE_BANKING' | 'COUNTER' | 'CREDIT_CARD';
export type PaymentStatus = 'PENDING' | 'WAITING_VERIFY' | 'PAID' | 'REJECTED';
export type ResultStatus = 'PASSED' | 'RESERVE' | 'FAILED';
export type ConfirmStatus = 'PENDING' | 'CONFIRMED' | 'WAIVED' | 'EXPIRED';
export type ParentType = 'FATHER' | 'MOTHER' | 'GUARDIAN';
export type SubjectCode = 'MATH' | 'SCIENCE' | 'THAI' | 'ENGLISH' | 'INTERVIEW';
export type NotifyChannel = 'WEB' | 'SMS' | 'EMAIL' | 'LINE';
export type DocumentType =
  | 'PHOTO'
  | 'ID_CARD'
  | 'HOUSE_REGISTRATION'
  | 'POR_POR_1'
  | 'TRANSCRIPT'
  | 'EDUCATION_CERT'
  | 'CONDUCT_CERT'
  | 'NAME_CHANGE'
  | 'SCHOLARSHIP'
  | 'EXTRA';
export type StudentStatusCode =
  | 'ACTIVE'
  | 'SUSPEND'
  | 'LEAVE'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'DROPOUT'
  | 'GRADUATED';
export type StudentClassStatus = 'STUDYING' | 'PROMOTED' | 'REPEATED' | 'MOVED' | 'LEFT' | 'GRADUATED';
export type AddressType = 'CURRENT' | 'REGISTERED';
export type IssueDocType = 'STUDENT_CERT' | 'STATUS_CERT' | 'EDUCATION_CERT' | 'TRANSCRIPT' | 'POR_POR_1' | 'POR_POR_7';
/** กลุ่มสาระการเรียนรู้ (GUID = กิจกรรมแนะแนว, taught by homeroom teachers). */
export type DeptCode = 'THAI' | 'MATH' | 'SCI' | 'SOC' | 'PE' | 'ART' | 'OCC' | 'FL' | 'GUID';

/** ADM_APPLICANT */
export interface AdmApplicant {
  application_no: string;
  academic_year: number;
  citizen_id: string;
  prefix_name: string;
  first_name: string;
  last_name: string;
  first_name_en: string;
  last_name_en: string;
  gender: Gender;
  birth_date: string;
  religion: string;
  nationality: string;
  ethnicity: string;
  blood_group: string;
  address: string;
  province: string;
  district: string;
  subdistrict: string;
  zipcode: string;
  phone_no: string;
  email: string;
  line_id: string;
  photo_data_url: string | null;
  grade_level: GradeLevel;
  entry_grade: string;
  program: ProgramCode;
  round: RoundCode;
  eligibility_status: EligibilityStatus;
  eligibility_notes: EligibilityCheck[];
  eligibility_checked_at: string | null;
  cancelled: boolean;
  created_at: string;
}

export interface EligibilityCheck {
  code: 'AGE' | 'GPA' | 'WINDOW' | 'DOCUMENTS' | 'DUPLICATE' | 'PAYMENT';
  label: string;
  passed: boolean;
  detail: string;
}

/** ADM_PARENT */
export interface AdmParent {
  parent_id: string;
  application_no: string;
  parent_type: ParentType;
  relationship: string;
  full_name: string;
  occupation: string;
  company_name: string;
  address: string;
  phone_no: string;
  email: string;
  income: number | null;
}

/** ADM_EDUCATION */
export interface AdmEducation {
  application_no: string;
  school_name: string;
  province: string;
  previous_grade: string;
  gpa: number | null;
  graduate_year: number | null;
  previous_student_id: string;
}

/** ADM_DOCUMENT */
export interface AdmDocument {
  document_id: string;
  application_no: string;
  document_type: DocumentType;
  file_name: string;
  file_size: number;
  mime_type: string;
  data_url: string | null;
  verified: boolean | null;
  uploaded_at: string;
}

/** ADM_PAYMENT */
export interface AdmPayment {
  payment_id: string;
  application_no: string;
  purpose: 'APPLICATION_FEE' | 'TUITION_FEE';
  amount: number;
  channel: PaymentChannel;
  ref_no: string;
  paid_at: string | null;
  slip_file_name: string | null;
  status: PaymentStatus;
}

/** Exam session (room) definition used to generate ADM_EXAM rows. */
export interface ExamSession {
  session_id: string;
  grade_level: GradeLevel;
  exam_date: string;
  exam_time: string;
  building: string;
  room: string;
  capacity: number;
}

/** ADM_EXAM */
export interface AdmExam {
  application_no: string;
  session_id: string;
  exam_date: string;
  exam_time: string;
  building: string;
  room: string;
  seat_no: string;
}

/** ADM_SCORE */
export interface AdmScore {
  application_no: string;
  subject: SubjectCode;
  full_score: number;
  score: number | null;
}

/** ADM_RESULT */
export interface AdmResult {
  application_no: string;
  total_score: number;
  percent: number;
  rank_no: number;
  result: ResultStatus;
  announced: boolean;
  announced_at: string | null;
}

/** ADM_CONFIRM */
export interface AdmConfirm {
  application_no: string;
  status: ConfirmStatus;
  confirmed_at: string | null;
  tuition_paid: boolean;
  remark: string;
}

export interface NotificationLog {
  id: string;
  application_no: string;
  channel: NotifyChannel;
  destination: string;
  message: string;
  sent_at: string;
}

/** ST_STUDENT */
export interface StStudent {
  student_id: string;
  /** Source ADM_APPLICANT row; null for students registered directly (e.g. transfer-in). */
  application_no: string | null;
  citizen_id: string;
  student_code: string;
  prefix_code: string;
  first_name_th: string;
  last_name_th: string;
  first_name_en: string;
  last_name_en: string;
  gender: Gender;
  birth_date: string;
  blood_group: string;
  religion_code: string;
  nationality_code: string;
  ethnicity_code: string;
  phone_no: string;
  email: string;
  photo_path: string | null;
  admission_date: string;
  graduate_date: string | null;
  current_status: StudentStatusCode;
  created_at: string;
  updated_at: string;
}

/** ST_STUDENT_ADDRESS */
export interface StStudentAddress {
  address_id: string;
  student_id: string;
  address_type: AddressType;
  house_no: string;
  village: string;
  moo: string;
  soi: string;
  road: string;
  province_code: string;
  district_code: string;
  subdistrict_code: string;
  zipcode: string;
}

/** ST_PARENT */
export interface StParent {
  parent_id: string;
  student_id: string;
  relation_type: ParentType;
  prefix_name: string;
  first_name: string;
  last_name: string;
  occupation: string;
  workplace: string;
  income: number | null;
  phone_no: string;
  email: string;
  is_primary_contact: boolean;
}

/** ST_HEALTH */
export interface StHealth {
  health_id: string;
  student_id: string;
  weight: number | null;
  height: number | null;
  blood_group: string;
  allergy_food: string;
  allergy_drug: string;
  congenital_disease: string;
  emergency_contact: string;
  emergency_phone: string;
}

/** ST_STUDENT_DOCUMENT */
export interface StStudentDocument {
  document_id: string;
  student_id: string;
  document_type: string;
  document_no: string;
  file_name: string;
  file_path: string;
  upload_date: string;
}

/** ST_ACADEMIC_YEAR */
export interface StAcademicYear {
  academic_year_id: string;
  academic_year: string;
  semester: number;
  start_date: string;
  end_date: string;
  is_current: boolean;
}

/** ST_CLASSROOM */
export interface StClassroom {
  classroom_id: string;
  classroom_code: string;
  classroom_name: string;
  level_code: string;
  room_no: string;
  max_student: number;
  homeroom_teacher_id: string;
  program: ProgramCode;
}

/** ST_STUDENT_CLASS — one row per student per academic year (linked to semester 1 of that year). */
export interface StStudentClass {
  student_class_id: string;
  student_id: string;
  academic_year_id: string;
  classroom_id: string;
  student_no: number;
  enroll_date: string;
  leave_date: string | null;
  status: StudentClassStatus;
}

/** ST_STUDENT_STATUS_HISTORY */
export interface StStudentStatusHistory {
  status_history_id: string;
  student_id: string;
  status_code: StudentStatusCode;
  effective_date: string;
  end_date: string | null;
  remark: string;
  approved_by: string;
}

/** ST_TRANSFER_HISTORY */
export interface StTransferHistory {
  transfer_id: string;
  student_id: string;
  transfer_type: 'IN' | 'OUT';
  school_name: string;
  province: string;
  transfer_date: string;
  reason: string;
}

/** ST_GRADUATION */
export interface StGraduation {
  graduation_id: string;
  student_id: string;
  graduation_year: string;
  graduation_date: string;
  level_code: string;
  certificate_no: string;
  transcript_no: string;
}

/** Log of registry documents issued to students (certificates, transcripts, ปพ.1, ปพ.7). */
export interface StIssuedDocument {
  issue_id: string;
  student_id: string;
  doc_type: IssueDocType;
  doc_no: string;
  issued_date: string;
  purpose: string;
  issued_by: string;
}

/** M_PREFIX */
export interface MPrefix {
  code: string;
  name_th: string;
  name_en: string;
  gender: Gender | null;
}

/** M_RELIGION, M_NATIONALITY, M_ETHNICITY */
export interface MCode {
  code: string;
  name_th: string;
  name_en: string;
}

/** M_PROVINCE */
export interface MProvince {
  province_code: string;
  name_th: string;
}

/** M_DISTRICT */
export interface MDistrict {
  district_code: string;
  province_code: string;
  name_th: string;
}

/** M_SUBDISTRICT */
export interface MSubdistrict {
  subdistrict_code: string;
  district_code: string;
  name_th: string;
  zipcode: string;
}

/** M_GRADE_LEVEL */
export interface MGradeLevel {
  level_code: string;
  name_th: string;
  full_name_th: string;
  name_en: string;
  stage: GradeLevel;
  seq: number;
  next_level_code: string | null;
  /** Last grade of a stage (ป.6, ม.3, ม.6): students finish the stage here. */
  is_final: boolean;
}

/** M_STUDENT_STATUS */
export interface MStudentStatus {
  status_code: StudentStatusCode;
  name_th: string;
  is_studying: boolean;
}

export interface GradeRule {
  min_age: number;
  max_age: number;
}

export interface ProgramRule {
  min_gpa: number;
}

export interface AdmissionSettings {
  academic_year: number;
  open_at: string;
  close_at: string;
  confirm_deadline: string;
  age_reference_date: string;
  application_fee: Record<GradeLevel, number>;
  tuition_fee: Record<GradeLevel, number>;
  grade_rules: Record<GradeLevel, GradeRule>;
  program_rules: Record<ProgramCode, ProgramRule>;
  seats: Record<string, { passed: number; reserve: number }>;
  application_seq: number;
}

export interface AdmissionDb {
  settings: AdmissionSettings;
  applicants: AdmApplicant[];
  parents: AdmParent[];
  educations: AdmEducation[];
  documents: AdmDocument[];
  payments: AdmPayment[];
  examSessions: ExamSession[];
  exams: AdmExam[];
  scores: AdmScore[];
  results: AdmResult[];
  confirms: AdmConfirm[];
  notifications: NotificationLog[];
  students: StStudent[];
  studentAddresses: StStudentAddress[];
  studentParents: StParent[];
  health: StHealth[];
  studentDocuments: StStudentDocument[];
  academicYears: StAcademicYear[];
  classrooms: StClassroom[];
  studentClasses: StStudentClass[];
  statusHistory: StStudentStatusHistory[];
  transfers: StTransferHistory[];
  graduations: StGraduation[];
  issuedDocuments: StIssuedDocument[];
  mPrefix: MPrefix[];
  mReligion: MCode[];
  mNationality: MCode[];
  mEthnicity: MCode[];
  mProvince: MProvince[];
  mDistrict: MDistrict[];
  mSubdistrict: MSubdistrict[];
  mGradeLevel: MGradeLevel[];
  mStudentStatus: MStudentStatus[];
}

export type Stage =
  | 'SUBMITTED'
  | 'DOCUMENTS'
  | 'PAID'
  | 'ELIGIBLE'
  | 'INELIGIBLE'
  | 'EXAM_ASSIGNED'
  | 'SCORED'
  | 'ANNOUNCED'
  | 'CONFIRMED'
  | 'WAIVED'
  | 'ENROLLED';
