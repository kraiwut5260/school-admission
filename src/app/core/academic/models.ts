import type { DeptCode, GradeLevel } from '../models';

export type RecordStatus = 'ACTIVE' | 'INACTIVE';
export type SubjectTypeCode = 'BASIC' | 'ADDITIONAL' | 'ACTIVITY';
export type RoomType = 'CLASSROOM' | 'LAB_SCI' | 'LAB_COM' | 'ART' | 'GYM' | 'MEETING';
export type SectionStatus = 'OPEN' | 'CLOSED' | 'CANCELLED';
export type TeacherRole = 'MAIN' | 'ASSISTANT';
export type CourseStudentStatus = 'ENROLLED' | 'DROPPED';
export type LessonStatus = 'PLANNED' | 'TAUGHT' | 'CANCELLED';
export type MaterialType = 'PDF' | 'VIDEO' | 'DOCUMENT' | 'PPT' | 'IMAGE' | 'LINK';
export type AssignmentStatus = 'OPEN' | 'CLOSED';
export type SubmissionStatus = 'SUBMITTED' | 'LATE' | 'MISSING';
export type AttendanceSessionStatus = 'OPEN' | 'CLOSED';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE';
/** ATTENDANCE is never keyed in: its score is derived from the attendance rate. */
export type AssessmentType = 'ATTENDANCE' | 'ASSIGNMENT' | 'QUIZ' | 'MIDTERM' | 'FINAL' | 'PROJECT' | 'PRACTICAL';
export type AssessmentStatus = 'PLANNED' | 'DONE';
export type GradeStatus = 'DRAFT' | 'APPROVED' | 'ANNOUNCED';

/** AC_CURRICULUM */
export interface AcCurriculum {
  curriculum_id: string;
  curriculum_code: string;
  curriculum_name: string;
  education_level: GradeLevel;
  start_year: number;
  end_year: number | null;
  status: RecordStatus;
}

/** AC_SUBJECT_TYPE */
export interface AcSubjectType {
  code: SubjectTypeCode;
  name_th: string;
  /** บังคับ (true) / เลือก (false) */
  is_required: boolean;
  /** Activities are graded ผ่าน/ไม่ผ่าน and excluded from GPA. */
  counts_gpa: boolean;
}

/** AC_SUBJECT */
export interface AcSubject {
  subject_id: string;
  subject_code: string;
  subject_name: string;
  subject_name_en: string;
  subject_type: SubjectTypeCode;
  dept: DeptCode;
  /** 0 for primary subjects, which are weighted by hours instead of credits. */
  credit: number;
  hours_per_week: number;
  curriculum_id: string;
  level_code: string;
  /** 0 = taught in both semesters (primary, year-long). */
  semester: number;
  status: RecordStatus;
}

/** AC_ROOM — physical rooms (buildings, labs, gym) used by the timetable. */
export interface AcRoom {
  room_id: string;
  room_code: string;
  room_name: string;
  building: string;
  floor: number;
  room_type: RoomType;
  capacity: number;
  /** Home room of an ST_CLASSROOM group (ม.1/1 studies here by default). */
  homeroom_classroom_id: string | null;
  status: RecordStatus;
}

/** AC_COURSE_SECTION — a subject opened for one class group in one semester. */
export interface AcCourseSection {
  section_id: string;
  section_code: string;
  /** ST_ACADEMIC_YEAR.academic_year_id, e.g. AY-2569-1 */
  semester_id: string;
  academic_year: string;
  semester_no: number;
  subject_id: string;
  /** ST_CLASSROOM (class group such as ม.1/1) */
  classroom_id: string;
  level_code: string;
  /** Default AC_ROOM (the group's home room). */
  room_id: string;
  max_student: number;
  status: SectionStatus;
  created_at: string;
}

/** AC_COURSE_TEACHER */
export interface AcCourseTeacher {
  course_teacher_id: string;
  section_id: string;
  teacher_id: string;
  role: TeacherRole;
  teaching_hours: number;
  status: RecordStatus;
}

/** AC_COURSE_STUDENT */
export interface AcCourseStudent {
  course_student_id: string;
  section_id: string;
  student_id: string;
  enrollment_date: string;
  status: CourseStudentStatus;
}

/** AC_CLASS_SCHEDULE */
export interface AcClassSchedule {
  schedule_id: string;
  section_id: string;
  teacher_id: string;
  room_id: string;
  /** 1 = Monday … 5 = Friday */
  day_of_week: number;
  start_time: string;
  end_time: string;
  effective_date: string;
  status: RecordStatus;
}

/** AC_LESSON */
export interface AcLesson {
  lesson_id: string;
  section_id: string;
  lesson_no: number;
  lesson_date: string;
  topic: string;
  description: string;
  /** Minutes */
  duration: number;
  status: LessonStatus;
}

/** AC_LEARNING_MATERIAL */
export interface AcMaterial {
  material_id: string;
  lesson_id: string;
  material_type: MaterialType;
  title: string;
  file_path: string;
  file_size: number;
  uploaded_by: string;
  created_at: string;
}

/** AC_ANNOUNCEMENT */
export interface AcAnnouncement {
  announcement_id: string;
  /** null = school-wide */
  section_id: string | null;
  title: string;
  content: string;
  posted_by: string;
  posted_at: string;
  pinned: boolean;
}

/** AC_ASSIGNMENT */
export interface AcAssignment {
  assignment_id: string;
  section_id: string;
  lesson_id: string | null;
  title: string;
  description: string;
  assigned_date: string;
  due_date: string;
  max_score: number;
  status: AssignmentStatus;
}

/** AC_ASSIGNMENT_SUBMISSION */
export interface AcSubmission {
  submission_id: string;
  assignment_id: string;
  student_id: string;
  submitted_at: string | null;
  file_path: string | null;
  /** null = not graded yet */
  score: number | null;
  feedback: string;
  status: SubmissionStatus;
}

/** AC_ATTENDANCE — one roll call per lesson. */
export interface AcAttendance {
  attendance_id: string;
  section_id: string;
  lesson_id: string;
  attendance_date: string;
  teacher_id: string;
  status: AttendanceSessionStatus;
}

/** AC_ATTENDANCE_DETAIL */
export interface AcAttendanceDetail {
  detail_id: string;
  attendance_id: string;
  student_id: string;
  attendance_status: AttendanceStatus;
  check_in_time: string | null;
  remark: string;
}

/** AC_EXAM */
export interface AcAssessment {
  assessment_id: string;
  section_id: string;
  assessment_type: AssessmentType;
  title: string;
  exam_date: string | null;
  max_score: number;
  /** Percent of the final score; a section's weights add up to 100. */
  weight: number;
  status: AssessmentStatus;
}

/** AC_STUDENT_SCORE */
export interface AcStudentScore {
  score_id: string;
  assessment_id: string;
  student_id: string;
  score: number | null;
  graded_by: string;
  graded_at: string;
  remark: string;
}

/** AC_GRADE_CONFIG — editable grade bands (Master Grade Configuration). */
export interface AcGradeConfig {
  grade_code: string;
  grade_point: number;
  min_score: number;
  max_score: number;
  description: string;
}

/** AC_STUDENT_GRADE */
export interface AcGrade {
  grade_id: string;
  section_id: string;
  student_id: string;
  total_score: number | null;
  /** A…F, or ร (incomplete), มส (attendance below minimum), ผ/มผ (activities). */
  grade_code: string;
  grade_point: number | null;
  status: GradeStatus;
  calculated_at: string;
  approved_by: string | null;
  announced_at: string | null;
  remark: string;
}

export interface AcademicDb {
  meta: { version: number; created_at: string; min_attendance: number };
  curricula: AcCurriculum[];
  subjectTypes: AcSubjectType[];
  subjects: AcSubject[];
  rooms: AcRoom[];
  sections: AcCourseSection[];
  courseTeachers: AcCourseTeacher[];
  courseStudents: AcCourseStudent[];
  schedules: AcClassSchedule[];
  lessons: AcLesson[];
  materials: AcMaterial[];
  announcements: AcAnnouncement[];
  assignments: AcAssignment[];
  submissions: AcSubmission[];
  attendance: AcAttendance[];
  attendanceDetails: AcAttendanceDetail[];
  assessments: AcAssessment[];
  scores: AcStudentScore[];
  gradeConfig: AcGradeConfig[];
  grades: AcGrade[];
}

export type AcTableKey = keyof AcademicDb;
