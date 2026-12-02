import { evaluateEligibility } from './eligibility';
import {
  ADMISSION_TO_STUDENT_DOCUMENT,
  CONFIRM_LABEL,
  ENROLLMENT_DOCUMENTS,
  RESULT_LABEL,
  requiredDocumentTypes,
  SUBJECT_FULL_SCORE,
  SUBJECTS_BY_LEVEL,
} from './master-data';
import type {
  AdmApplicant,
  AdmDocument,
  AdmEducation,
  AdmissionDb,
  AdmParent,
  AdmResult,
  EligibilityStatus,
  GradeLevel,
  NotifyChannel,
  PaymentChannel,
  Stage,
  StClassroom,
  StHealth,
  SubjectCode,
} from './models';
import { codeByName, resolveAddressCodes } from './registry-masters';
import { addAcademicYear, registerStudent, splitThaiName } from './registry-ops';
import { uid } from './utils';

/* All functions here mutate the given draft database in place. */

export type ApplicantInput = Omit<
  AdmApplicant,
  | 'application_no'
  | 'academic_year'
  | 'eligibility_status'
  | 'eligibility_notes'
  | 'eligibility_checked_at'
  | 'cancelled'
  | 'created_at'
>;

export interface ApplicationInput {
  applicant: ApplicantInput;
  parents: Omit<AdmParent, 'parent_id' | 'application_no'>[];
  education: Omit<AdmEducation, 'application_no'>;
  documents: Omit<AdmDocument, 'document_id' | 'application_no' | 'verified' | 'uploaded_at'>[];
}

export function groupKeyOf(a: Pick<AdmApplicant, 'grade_level' | 'entry_grade' | 'program'>): string {
  return `${a.grade_level}|${a.entry_grade}|${a.program}`;
}

export function seatsFor(db: AdmissionDb, groupKey: string): { passed: number; reserve: number } {
  return db.settings.seats[groupKey] ?? { passed: 6, reserve: 3 };
}

export function nextApplicationNo(db: AdmissionDb): string {
  db.settings.application_seq += 1;
  const year = new Date(db.settings.open_at).getFullYear();
  return `ADM${year}${String(db.settings.application_seq).padStart(5, '0')}`;
}

export function createApplication(db: AdmissionDb, input: ApplicationInput, now: string): string {
  const no = nextApplicationNo(db);
  db.applicants.push({
    ...input.applicant,
    application_no: no,
    academic_year: db.settings.academic_year,
    eligibility_status: 'PENDING',
    eligibility_notes: [],
    eligibility_checked_at: null,
    cancelled: false,
    created_at: now,
  });
  for (const p of input.parents) {
    db.parents.push({ ...p, parent_id: uid('P'), application_no: no });
  }
  db.educations.push({ ...input.education, application_no: no });
  for (const d of input.documents) {
    db.documents.push({ ...d, document_id: uid('D'), application_no: no, verified: null, uploaded_at: now });
  }
  db.payments.push({
    payment_id: uid('PAY'),
    application_no: no,
    purpose: 'APPLICATION_FEE',
    amount: db.settings.application_fee[input.applicant.grade_level],
    channel: 'QR',
    ref_no: `${no}01`,
    paid_at: null,
    slip_file_name: null,
    status: 'PENDING',
  });
  return no;
}

export function addDocument(
  db: AdmissionDb,
  no: string,
  doc: Omit<AdmDocument, 'document_id' | 'application_no' | 'verified' | 'uploaded_at'>,
  now: string,
): void {
  if (doc.document_type !== 'EXTRA') {
    db.documents = db.documents.filter((d) => !(d.application_no === no && d.document_type === doc.document_type));
  }
  db.documents.push({ ...doc, document_id: uid('D'), application_no: no, verified: null, uploaded_at: now });
  if (doc.document_type === 'PHOTO' && doc.data_url) {
    const a = db.applicants.find((x) => x.application_no === no);
    if (a) a.photo_data_url = doc.data_url;
  }
}

export function removeDocument(db: AdmissionDb, documentId: string): void {
  db.documents = db.documents.filter((d) => d.document_id !== documentId);
}

export function verifyDocument(db: AdmissionDb, documentId: string, ok: boolean): void {
  const d = db.documents.find((x) => x.document_id === documentId);
  if (d) d.verified = ok;
}

export function submitPayment(
  db: AdmissionDb,
  no: string,
  purpose: 'APPLICATION_FEE' | 'TUITION_FEE',
  channel: PaymentChannel,
  slipFileName: string | null,
  now: string,
): void {
  const applicant = db.applicants.find((a) => a.application_no === no)!;
  let p = db.payments.find((x) => x.application_no === no && x.purpose === purpose);
  if (!p) {
    p = {
      payment_id: uid('PAY'),
      application_no: no,
      purpose,
      amount:
        purpose === 'APPLICATION_FEE'
          ? db.settings.application_fee[applicant.grade_level]
          : db.settings.tuition_fee[applicant.grade_level],
      channel,
      ref_no: `${no}${purpose === 'APPLICATION_FEE' ? '01' : '02'}`,
      paid_at: null,
      slip_file_name: null,
      status: 'PENDING',
    };
    db.payments.push(p);
  }
  p.channel = channel;
  p.slip_file_name = slipFileName;
  p.paid_at = now;
  // Card payments are settled by the gateway; other channels need a staff to verify the slip.
  p.status = channel === 'CREDIT_CARD' ? 'PAID' : 'WAITING_VERIFY';
  if (p.status === 'PAID' && purpose === 'TUITION_FEE') markTuitionPaid(db, no);
}

export function verifyPayment(db: AdmissionDb, paymentId: string, approve: boolean): void {
  const p = db.payments.find((x) => x.payment_id === paymentId);
  if (!p) return;
  p.status = approve ? 'PAID' : 'REJECTED';
  if (approve && p.purpose === 'TUITION_FEE') markTuitionPaid(db, p.application_no);
}

function markTuitionPaid(db: AdmissionDb, no: string): void {
  const c = db.confirms.find((x) => x.application_no === no);
  if (c) c.tuition_paid = true;
}

export function isApplicationFeePaid(db: AdmissionDb, no: string): boolean {
  return db.payments.some((p) => p.application_no === no && p.purpose === 'APPLICATION_FEE' && p.status === 'PAID');
}

export function runEligibility(db: AdmissionDb, nos: string[], now: string): number {
  let count = 0;
  for (const no of nos) {
    const a = db.applicants.find((x) => x.application_no === no);
    if (!a || a.cancelled) continue;
    const checks = evaluateEligibility(a, db);
    a.eligibility_notes = checks;
    a.eligibility_status = checks.every((c) => c.passed) ? 'PASSED' : 'FAILED';
    a.eligibility_checked_at = now;
    count++;
  }
  return count;
}

export function setEligibility(db: AdmissionDb, no: string, status: EligibilityStatus, now: string): void {
  const a = db.applicants.find((x) => x.application_no === no);
  if (!a) return;
  a.eligibility_status = status;
  a.eligibility_checked_at = now;
}

/** Assigns eligible applicants without a seat into the sessions of their grade level, in application order. */
export function autoAssignSeats(db: AdmissionDb, level: GradeLevel, fromDate?: string): number {
  const sessions = db.examSessions
    .filter((s) => s.grade_level === level && (!fromDate || s.exam_date >= fromDate))
    .sort((a, b) => a.exam_date.localeCompare(b.exam_date));
  const waiting = db.applicants
    .filter(
      (a) =>
        a.grade_level === level &&
        !a.cancelled &&
        a.eligibility_status === 'PASSED' &&
        !db.exams.some((e) => e.application_no === a.application_no),
    )
    .sort((a, b) => a.application_no.localeCompare(b.application_no));
  let assigned = 0;
  for (const session of sessions) {
    const taken = db.exams.filter((e) => e.session_id === session.session_id).length;
    let free = session.capacity - taken;
    let seat = taken;
    while (free > 0 && waiting.length) {
      const a = waiting.shift()!;
      seat++;
      db.exams.push({
        application_no: a.application_no,
        session_id: session.session_id,
        exam_date: session.exam_date,
        exam_time: session.exam_time,
        building: session.building,
        room: session.room,
        seat_no: `${session.room}-${String(seat).padStart(2, '0')}`,
      });
      for (const subject of SUBJECTS_BY_LEVEL[level]) {
        if (!db.scores.some((s) => s.application_no === a.application_no && s.subject === subject)) {
          db.scores.push({
            application_no: a.application_no,
            subject,
            full_score: SUBJECT_FULL_SCORE[subject],
            score: null,
          });
        }
      }
      free--;
      assigned++;
    }
  }
  return assigned;
}

export function setScore(db: AdmissionDb, no: string, subject: SubjectCode, score: number | null): void {
  const row = db.scores.find((s) => s.application_no === no && s.subject === subject);
  if (row) {
    row.score = score === null ? null : Math.max(0, Math.min(row.full_score, score));
  }
}

/** Ranks every examinee within its (level, entry grade, program) group and allocates seats. */
export function computeResults(db: AdmissionDb): number {
  const examinees = db.applicants.filter((a) => db.exams.some((e) => e.application_no === a.application_no));
  const groups = new Map<string, AdmApplicant[]>();
  for (const a of examinees) {
    const key = groupKeyOf(a);
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  const previous = new Map(db.results.map((r) => [r.application_no, r]));
  const results: AdmResult[] = [];
  for (const [key, members] of groups) {
    const seats = seatsFor(db, key);
    const scored = members.map((a) => {
      const rows = db.scores.filter((s) => s.application_no === a.application_no);
      const total = rows.reduce((sum, r) => sum + (r.score ?? 0), 0);
      const full = rows.reduce((sum, r) => sum + r.full_score, 0);
      const absent = rows.length === 0 || rows.every((r) => r.score === null);
      return { a, total, percent: full ? (total / full) * 100 : 0, absent };
    });
    scored.sort((x, y) => y.percent - x.percent || x.a.application_no.localeCompare(y.a.application_no));
    scored.forEach((s, i) => {
      const rank = i + 1;
      const result = s.absent
        ? 'FAILED'
        : rank <= seats.passed
          ? 'PASSED'
          : rank <= seats.passed + seats.reserve
            ? 'RESERVE'
            : 'FAILED';
      const prev = previous.get(s.a.application_no);
      results.push({
        application_no: s.a.application_no,
        total_score: s.total,
        percent: Math.round(s.percent * 100) / 100,
        rank_no: rank,
        result,
        announced: prev?.announced ?? false,
        announced_at: prev?.announced_at ?? null,
      });
    });
  }
  db.results = results;
  return results.length;
}

function notify(db: AdmissionDb, a: AdmApplicant, channels: NotifyChannel[], message: string, now: string): void {
  const guardian = db.parents.find((p) => p.application_no === a.application_no && p.parent_type === 'GUARDIAN');
  for (const channel of channels) {
    const destination =
      channel === 'SMS'
        ? guardian?.phone_no || a.phone_no
        : channel === 'EMAIL'
          ? guardian?.email || a.email
          : channel === 'LINE'
            ? a.line_id
            : 'เว็บไซต์';
    if (!destination) continue;
    db.notifications.push({
      id: uid('N'),
      application_no: a.application_no,
      channel,
      destination,
      message,
      sent_at: now,
    });
  }
}

export function announceResults(db: AdmissionDb, channels: NotifyChannel[], now: string): number {
  let count = 0;
  for (const r of db.results) {
    if (r.announced) continue;
    r.announced = true;
    r.announced_at = now;
    const a = db.applicants.find((x) => x.application_no === r.application_no)!;
    if (r.result === 'PASSED') ensureConfirmRow(db, r.application_no);
    notify(
      db,
      a,
      channels,
      `ผลการคัดเลือก ${a.application_no} ${a.first_name} ${a.last_name}: ${RESULT_LABEL[r.result]}${
        r.result === 'PASSED' ? ' กรุณายืนยันสิทธิ์ภายในกำหนด' : ''
      }`,
      now,
    );
    count++;
  }
  return count;
}

function ensureConfirmRow(db: AdmissionDb, no: string): void {
  if (db.confirms.some((c) => c.application_no === no)) return;
  db.confirms.push({ application_no: no, status: 'PENDING', confirmed_at: null, tuition_paid: false, remark: '' });
}

export function confirmSeat(db: AdmissionDb, no: string, now: string): void {
  const c = db.confirms.find((x) => x.application_no === no);
  if (!c || c.status !== 'PENDING') return;
  c.status = 'CONFIRMED';
  c.confirmed_at = now;
}

export function waiveSeat(db: AdmissionDb, no: string, remark: string, now: string): void {
  const c = db.confirms.find((x) => x.application_no === no);
  if (!c || c.status === 'WAIVED') return;
  c.status = 'WAIVED';
  c.confirmed_at = now;
  c.remark = remark;
}

export function expireUnconfirmed(db: AdmissionDb): number {
  let count = 0;
  for (const c of db.confirms) {
    if (c.status === 'PENDING') {
      c.status = 'EXPIRED';
      c.remark = 'ไม่ยืนยันสิทธิ์ภายในกำหนด';
      count++;
    }
  }
  return count;
}

/** Moves the best-ranked reserve of a group up to "passed" to fill a released seat. */
export function promoteReserve(db: AdmissionDb, groupKey: string, channels: NotifyChannel[], now: string): string | null {
  const reserve = db.results
    .filter((r) => r.result === 'RESERVE')
    .map((r) => ({ r, a: db.applicants.find((a) => a.application_no === r.application_no)! }))
    .filter((x) => groupKeyOf(x.a) === groupKey)
    .sort((x, y) => x.r.rank_no - y.r.rank_no)[0];
  if (!reserve) return null;
  reserve.r.result = 'PASSED';
  ensureConfirmRow(db, reserve.a.application_no);
  notify(
    db,
    reserve.a,
    channels,
    `แจ้งเลื่อนลำดับสำรอง ${reserve.a.application_no}: ${RESULT_LABEL.PASSED} กรุณายืนยันสิทธิ์ (${CONFIRM_LABEL.PENDING})`,
    now,
  );
  return reserve.a.application_no;
}

export interface EnrollInput {
  classroom_id: string;
  enrollment_documents: string[];
  health: Omit<StHealth, 'health_id' | 'student_id' | 'blood_group'>;
}

/** Rooms of the grade an applicant applied for, matching program first. */
export function enrollmentRooms(db: AdmissionDb, a: AdmApplicant): StClassroom[] {
  const level = db.mGradeLevel.find((l) => l.name_th === a.entry_grade);
  return db.classrooms
    .filter((c) => c.level_code === level?.level_code)
    .sort((x, y) => Number(y.program === a.program) - Number(x.program === a.program));
}

/** มอบตัว: turns an admitted applicant into an ST_STUDENT record placed in a room for the intake year. */
export function enrollStudent(db: AdmissionDb, no: string, input: EnrollInput, now: string): string {
  const a = db.applicants.find((x) => x.application_no === no)!;
  const existing = db.students.find((s) => s.application_no === no);
  if (existing) return existing.student_id;
  const entryYear = String(db.settings.academic_year);
  if (!db.academicYears.some((y) => y.academic_year === entryYear)) addAcademicYear(db, entryYear);
  const address = {
    house_no: a.address,
    village: '',
    moo: '',
    soi: '',
    road: '',
    ...resolveAddressCodes(db, a.province, a.district, a.subdistrict, a.zipcode),
    zipcode: a.zipcode,
  };
  const admParents = db.parents.filter((x) => x.application_no === no);
  const guardian = admParents.find((p) => p.parent_type === 'GUARDIAN');
  const parents = admParents
    .filter((p) => p.parent_type !== 'GUARDIAN' || !admParents.some((q) => q !== p && q.full_name === p.full_name))
    .map((p) => {
      const name = splitThaiName(p.full_name);
      return {
        relation_type: p.parent_type,
        prefix_name: name.prefix,
        first_name: name.first,
        last_name: name.last,
        occupation: p.occupation,
        workplace: p.company_name,
        income: p.income,
        phone_no: p.phone_no,
        email: p.email,
        is_primary_contact: guardian ? p.full_name === guardian.full_name : p.parent_type === 'FATHER',
      };
    });
  const documents = [
    ...db.documents
      .filter((d) => d.application_no === no && d.verified !== false)
      .map((d) => ({ document_type: ADMISSION_TO_STUDENT_DOCUMENT[d.document_type], file_name: d.file_name, upload_date: d.uploaded_at })),
    ...input.enrollment_documents.map((type) => ({
      document_type: type,
      file_name: `${ENROLLMENT_DOCUMENTS.find((d) => d.type === type)?.label ?? type}.pdf`,
    })),
  ];
  return registerStudent(
    db,
    {
      student: {
        application_no: no,
        citizen_id: a.citizen_id,
        prefix_code: codeByName(db.mPrefix, a.prefix_name),
        first_name_th: a.first_name,
        last_name_th: a.last_name,
        first_name_en: a.first_name_en,
        last_name_en: a.last_name_en,
        gender: a.gender,
        birth_date: a.birth_date,
        blood_group: a.blood_group,
        religion_code: codeByName(db.mReligion, a.religion),
        nationality_code: codeByName(db.mNationality, a.nationality),
        ethnicity_code: codeByName(db.mEthnicity, a.ethnicity),
        phone_no: a.phone_no,
        email: a.email,
        photo_path: a.photo_data_url,
        admission_date: now.slice(0, 10),
      },
      addresses: [
        { ...address, address_type: 'CURRENT' },
        { ...address, address_type: 'REGISTERED' },
      ],
      parents,
      health: { ...input.health, blood_group: a.blood_group },
    },
    {
      entry_year: entryYear,
      classroom_id: input.classroom_id,
      status: 'ACTIVE',
      remark: `มอบตัวนักเรียนใหม่ (ใบสมัคร ${no})`,
      approved_by: 'เจ้าหน้าที่รับมอบตัว',
      documents,
    },
    now,
  );
}

export function stageOf(db: AdmissionDb, no: string): Stage {
  if (db.students.some((s) => s.application_no === no)) return 'ENROLLED';
  const c = db.confirms.find((x) => x.application_no === no);
  if (c?.status === 'CONFIRMED') return 'CONFIRMED';
  if (c?.status === 'WAIVED' || c?.status === 'EXPIRED') return 'WAIVED';
  if (db.results.some((r) => r.application_no === no && r.announced)) return 'ANNOUNCED';
  if (db.scores.some((s) => s.application_no === no && s.score !== null)) return 'SCORED';
  if (db.exams.some((e) => e.application_no === no)) return 'EXAM_ASSIGNED';
  const a = db.applicants.find((x) => x.application_no === no);
  if (a?.eligibility_status === 'FAILED') return 'INELIGIBLE';
  if (a?.eligibility_status === 'PASSED') return 'ELIGIBLE';
  if (isApplicationFeePaid(db, no)) return 'PAID';
  if (a && documentsComplete(db, a)) return 'DOCUMENTS';
  return 'SUBMITTED';
}

export function documentsComplete(db: AdmissionDb, a: AdmApplicant): boolean {
  const docs = db.documents.filter((d) => d.application_no === a.application_no);
  return requiredDocumentTypes(a.grade_level).every((t) => docs.some((d) => d.document_type === t));
}