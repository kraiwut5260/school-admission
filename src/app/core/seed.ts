import * as ops from './admission-ops';
import { requiredDocumentTypes, SUBJECTS_BY_LEVEL, TEACHERS } from './master-data';
import type {
  AdmissionDb,
  AdmissionSettings,
  DocumentType,
  ExamSession,
  GradeLevel,
  MGradeLevel,
  PaymentChannel,
  ProgramCode,
  StAcademicYear,
  StClassroom,
} from './models';
import { defaultGradeLevels, defaultMasters } from './registry-masters';
import { seedRegistry } from './registry-seed';
import { BOYS, citizenId, COMPANIES, FATHERS, GIRLS, MOTHERS, mulberry32, OCCUPATIONS, SCHOOLS, SURNAMES } from './seed-data';
import { DISTRICTS, PROVINCES } from './thai-address';

export function defaultSettings(): AdmissionSettings {
  return {
    academic_year: 2570,
    open_at: '2026-08-01T00:00:00',
    close_at: '2026-11-30T23:59:59',
    confirm_deadline: '2026-12-15T23:59:59',
    age_reference_date: '2027-05-16',
    application_fee: { KINDERGARTEN: 200, PRIMARY: 200, LOWER_SECONDARY: 300, UPPER_SECONDARY: 300 },
    tuition_fee: { KINDERGARTEN: 15000, PRIMARY: 18000, LOWER_SECONDARY: 22000, UPPER_SECONDARY: 25000 },
    grade_rules: {
      KINDERGARTEN: { min_age: 3, max_age: 6 },
      PRIMARY: { min_age: 6, max_age: 13 },
      LOWER_SECONDARY: { min_age: 11, max_age: 16 },
      UPPER_SECONDARY: { min_age: 14, max_age: 19 },
    },
    program_rules: {
      REGULAR: { min_gpa: 0 },
      SPECIAL: { min_gpa: 2.75 },
      EP: { min_gpa: 3.0 },
      SMP: { min_gpa: 3.25 },
      GIFTED: { min_gpa: 3.5 },
    },
    seats: {},
    application_seq: 0,
  };
}

const STAGE_PROGRAMS: Record<GradeLevel, ProgramCode[]> = {
  KINDERGARTEN: ['REGULAR', 'SPECIAL'],
  PRIMARY: ['REGULAR', 'SPECIAL', 'EP'],
  LOWER_SECONDARY: ['REGULAR', 'SPECIAL', 'EP', 'SMP', 'GIFTED'],
  UPPER_SECONDARY: ['REGULAR', 'SPECIAL', 'EP', 'SMP', 'GIFTED'],
};

export function defaultClassrooms(levels: MGradeLevel[] = defaultGradeLevels()): StClassroom[] {
  const rooms: StClassroom[] = [];
  let t = 0;
  for (const level of levels) {
    STAGE_PROGRAMS[level.stage].forEach((program, i) => {
      const code = `${level.name_th}/${i + 1}`;
      rooms.push({
        classroom_id: `C-${level.level_code}-${i + 1}`,
        classroom_code: code,
        classroom_name: `ห้อง ${code}`,
        level_code: level.level_code,
        room_no: String(i + 1),
        max_student: level.stage === 'KINDERGARTEN' ? 25 : 40,
        homeroom_teacher_id: TEACHERS[t++ % TEACHERS.length].id,
        program,
      });
    });
  }
  return rooms;
}

function defaultAcademicYears(from = 2564, to = 2570, current = 'AY-2569-1'): StAcademicYear[] {
  const rows: StAcademicYear[] = [];
  for (let be = from; be <= to; be++) {
    const ce = be - 543;
    rows.push(
      { academic_year_id: `AY-${be}-1`, academic_year: String(be), semester: 1, start_date: `${ce}-05-16`, end_date: `${ce}-10-10`, is_current: false },
      { academic_year_id: `AY-${be}-2`, academic_year: String(be), semester: 2, start_date: `${ce}-11-01`, end_date: `${ce + 1}-03-31`, is_current: false },
    );
  }
  rows.forEach((r) => (r.is_current = r.academic_year_id === current));
  return rows;
}

function defaultExamSessions(): ExamSession[] {
  const rows: [GradeLevel, string, string, string][] = [
    ['KINDERGARTEN', '2026-09-19', 'อาคาร 1', '101'],
    ['PRIMARY', '2026-09-19', 'อาคาร 2', '201'],
    ['PRIMARY', '2026-09-19', 'อาคาร 2', '202'],
    ['LOWER_SECONDARY', '2026-09-19', 'อาคาร 3', '301'],
    ['LOWER_SECONDARY', '2026-09-19', 'อาคาร 3', '302'],
    ['UPPER_SECONDARY', '2026-09-19', 'อาคาร 4', '401'],
    ['UPPER_SECONDARY', '2026-09-19', 'อาคาร 4', '402'],
    ['KINDERGARTEN', '2026-12-05', 'อาคาร 1', '102'],
    ['PRIMARY', '2026-12-05', 'อาคาร 2', '203'],
    ['LOWER_SECONDARY', '2026-12-05', 'อาคาร 3', '303'],
    ['UPPER_SECONDARY', '2026-12-05', 'อาคาร 4', '403'],
  ];
  return rows.map(([grade_level, exam_date, building, room]) => ({
    session_id: `S-${exam_date}-${room}`,
    grade_level,
    exam_date,
    exam_time: grade_level === 'KINDERGARTEN' ? '09:00-11:00' : '08:30-15:30',
    building,
    room,
    capacity: 20,
  }));
}

export function emptyDb(): AdmissionDb {
  return {
    settings: defaultSettings(),
    applicants: [],
    parents: [],
    educations: [],
    documents: [],
    payments: [],
    examSessions: defaultExamSessions(),
    exams: [],
    scores: [],
    results: [],
    confirms: [],
    notifications: [],
    students: [],
    studentAddresses: [],
    studentParents: [],
    health: [],
    studentDocuments: [],
    academicYears: defaultAcademicYears(),
    classrooms: defaultClassrooms(),
    studentClasses: [],
    statusHistory: [],
    transfers: [],
    graduations: [],
    issuedDocuments: [],
    ...defaultMasters(),
  };
}

type Cohort = 'submitted' | 'docs' | 'waiting' | 'paid' | 'ineligible' | 'exam' | 'scored';

const GROUPS: [GradeLevel, string, ProgramCode, number][] = [
  ['KINDERGARTEN', 'อ.1', 'REGULAR', 2],
  ['PRIMARY', 'ป.1', 'REGULAR', 3],
  ['PRIMARY', 'ป.1', 'EP', 2],
  ['LOWER_SECONDARY', 'ม.1', 'REGULAR', 3],
  ['LOWER_SECONDARY', 'ม.1', 'SMP', 2],
  ['LOWER_SECONDARY', 'ม.1', 'EP', 1],
  ['UPPER_SECONDARY', 'ม.4', 'SMP', 3],
  ['UPPER_SECONDARY', 'ม.4', 'GIFTED', 1],
  ['UPPER_SECONDARY', 'ม.4', 'REGULAR', 2],
];

const ENTRY_AGE: Record<string, number> = { 'อ.1': 3, 'ป.1': 6, 'ม.1': 12, 'ม.4': 15 };
const PREVIOUS_GRADE: Record<string, string> = { 'อ.1': '-', 'ป.1': 'อ.3', 'ม.1': 'ป.6', 'ม.4': 'ม.3' };

function iso(d: Date): string {
  return d.toISOString().slice(0, 19);
}

export function seedDemoDb(count = 150): AdmissionDb {
  const db = emptyDb();
  seedRegistry(db);
  const rand = mulberry32(2570);
  const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
  const weighted = <T>(items: [T, number][]): T => {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let r = rand() * total;
    for (const [item, w] of items) {
      if ((r -= w) <= 0) return item;
    }
    return items[items.length - 1][0];
  };
  const cohorts: [Cohort, number][] = [
    ['submitted', 8], ['docs', 7], ['waiting', 5], ['paid', 8], ['ineligible', 5], ['exam', 15], ['scored', 52],
  ];
  const withDataProvinces = Object.keys(DISTRICTS);
  const created: { no: string; cohort: Cohort; ability: number }[] = [];

  const plans = Array.from({ length: count }, () => {
    const cohort = weighted(cohorts);
    let group = weighted(GROUPS.map((g) => [g, g[3]] as [typeof g, number]));
    if (cohort === 'ineligible' && group[2] === 'REGULAR') group = GROUPS[4];
    const start = new Date('2026-08-01T08:00:00').getTime();
    const end = new Date(
      cohort === 'scored' ? '2026-09-10T20:00:00' : cohort === 'exam' ? '2026-09-20T20:00:00' : '2026-09-29T20:00:00',
    ).getTime();
    return { cohort, group, createdAt: new Date(start + rand() * (end - start)) };
  });
  plans.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  for (const plan of plans) {
    const [level, entry, program] = plan.group;
    const gender = rand() < 0.5 ? 'M' : 'F';
    const [first, firstEn] = pick(gender === 'M' ? BOYS : GIRLS);
    const [last, lastEn] = pick(SURNAMES);
    const adult = level === 'UPPER_SECONDARY';
    const prefix = gender === 'M' ? (adult ? 'นาย' : 'เด็กชาย') : adult ? 'นางสาว' : 'เด็กหญิง';
    const ref = new Date(db.settings.age_reference_date);
    const birth = new Date(ref);
    birth.setFullYear(ref.getFullYear() - ENTRY_AGE[entry]);
    birth.setDate(birth.getDate() - Math.floor(rand() * 360) - 1);
    const province = rand() < 0.85 ? pick(withDataProvinces) : pick(PROVINCES);
    const districts = DISTRICTS[province];
    const district = districts ? pick(Object.keys(districts)) : `เมือง${province}`;
    const sub = districts ? pick(districts[district]) : { name: 'ในเมือง', zipcode: '10000' };
    const minGpa = db.settings.program_rules[program].min_gpa;
    const gpa =
      level === 'KINDERGARTEN'
        ? null
        : plan.cohort === 'ineligible'
          ? Math.round((1.5 + rand() * (minGpa - 1.6)) * 100) / 100
          : Math.round((Math.max(minGpa, 2.2) + 0.05 + rand() * (4 - Math.max(minGpa, 2.2) - 0.05)) * 100) / 100;
    const fatherName = `${pick(FATHERS)} ${last}`;
    const motherName = `${pick(MOTHERS)} ${last}`;
    const phone = `08${Math.floor(10000000 + rand() * 89999999)}`;
    const guardianIsFather = rand() < 0.5;
    const docTypes: DocumentType[] =
      plan.cohort === 'submitted'
        ? ['PHOTO', 'ID_CARD']
        : [...requiredDocumentTypes(level), ...(rand() < 0.3 ? (['CONDUCT_CERT'] as DocumentType[]) : [])];

    const no = ops.createApplication(
      db,
      {
        applicant: {
          citizen_id: citizenId(rand),
          prefix_name: prefix,
          first_name: first,
          last_name: last,
          first_name_en: firstEn,
          last_name_en: lastEn,
          gender,
          birth_date: birth.toISOString().slice(0, 10),
          religion: rand() < 0.9 ? 'พุทธ' : pick(['อิสลาม', 'คริสต์']),
          nationality: 'ไทย',
          ethnicity: 'ไทย',
          blood_group: pick(['A', 'B', 'AB', 'O']),
          address: `${Math.floor(1 + rand() * 300)}/${Math.floor(1 + rand() * 99)} หมู่ ${Math.floor(1 + rand() * 12)}`,
          province,
          district,
          subdistrict: sub.name,
          zipcode: sub.zipcode,
          phone_no: phone,
          email: `${firstEn.toLowerCase()}.${lastEn.toLowerCase().slice(0, 3)}@example.com`,
          line_id: rand() < 0.7 ? `${firstEn.toLowerCase()}${Math.floor(rand() * 100)}` : '',
          photo_data_url: null,
          grade_level: level,
          entry_grade: entry,
          program,
          round: weighted([['REGULAR', 5], ['QUOTA', 2], ['TALENT', 1], ['EXAM', 3]]),
        },
        parents: [
          {
            parent_type: 'FATHER',
            relationship: 'บิดา',
            full_name: `นาย${fatherName}`,
            occupation: pick(OCCUPATIONS),
            company_name: pick(COMPANIES),
            address: '',
            phone_no: `08${Math.floor(10000000 + rand() * 89999999)}`,
            email: '',
            income: Math.round((15000 + rand() * 85000) / 1000) * 1000,
          },
          {
            parent_type: 'MOTHER',
            relationship: 'มารดา',
            full_name: `นาง${motherName}`,
            occupation: pick(OCCUPATIONS),
            company_name: pick(COMPANIES),
            address: '',
            phone_no: `08${Math.floor(10000000 + rand() * 89999999)}`,
            email: '',
            income: Math.round((12000 + rand() * 70000) / 1000) * 1000,
          },
          {
            parent_type: 'GUARDIAN',
            relationship: guardianIsFather ? 'บิดา' : 'มารดา',
            full_name: guardianIsFather ? `นาย${fatherName}` : `นาง${motherName}`,
            occupation: '',
            company_name: '',
            address: `${province} ${sub.zipcode}`,
            phone_no: phone,
            email: `parent.${lastEn.toLowerCase()}@example.com`,
            income: null,
          },
        ],
        education: {
          school_name: level === 'KINDERGARTEN' ? '-' : pick(SCHOOLS),
          province: pick(withDataProvinces),
          previous_grade: PREVIOUS_GRADE[entry],
          gpa,
          graduate_year: level === 'KINDERGARTEN' ? null : 2569,
          previous_student_id: level === 'KINDERGARTEN' ? '' : String(Math.floor(10000 + rand() * 89999)),
        },
        documents: docTypes.map((t) => ({
          document_type: t,
          file_name: `${t.toLowerCase()}.${t === 'PHOTO' ? 'jpg' : 'pdf'}`,
          file_size: Math.floor(80_000 + rand() * 900_000),
          mime_type: t === 'PHOTO' ? 'image/jpeg' : 'application/pdf',
          data_url: null,
        })),
      },
      iso(plan.createdAt),
    );
    created.push({ no, cohort: plan.cohort, ability: 0.35 + rand() * 0.6 });

    if (['submitted', 'docs'].includes(plan.cohort)) continue;
    const payAt = new Date(plan.createdAt.getTime() + (1 + rand() * 48) * 3600_000);
    const channel = weighted<PaymentChannel>([['QR', 5], ['MOBILE_BANKING', 3], ['COUNTER', 1], ['CREDIT_CARD', 1]]);
    ops.submitPayment(db, no, 'APPLICATION_FEE', channel, channel === 'CREDIT_CARD' ? null : 'slip.jpg', iso(payAt));
    if (plan.cohort === 'waiting') continue;
    const payment = db.payments.find((p) => p.application_no === no && p.purpose === 'APPLICATION_FEE')!;
    ops.verifyPayment(db, payment.payment_id, true);
    for (const d of db.documents.filter((x) => x.application_no === no)) d.verified = true;
    if (plan.cohort === 'paid') continue;
    ops.runEligibility(db, [no], iso(new Date(payAt.getTime() + 86_400_000)));
  }

  const levels: GradeLevel[] = ['KINDERGARTEN', 'PRIMARY', 'LOWER_SECONDARY', 'UPPER_SECONDARY'];
  const scoredNos = new Set(created.filter((c) => c.cohort === 'scored').map((c) => c.no));
  // Seat the scored cohort first so they land in the first exam round.
  const held = db.applicants.filter((a) => !scoredNos.has(a.application_no) && a.eligibility_status === 'PASSED');
  held.forEach((a) => (a.eligibility_status = 'PENDING'));
  levels.forEach((l) => ops.autoAssignSeats(db, l));
  held.forEach((a) => (a.eligibility_status = 'PASSED'));
  levels.forEach((l) => ops.autoAssignSeats(db, l));

  for (const c of created.filter((x) => x.cohort === 'scored')) {
    const a = db.applicants.find((x) => x.application_no === c.no)!;
    if (a.eligibility_status !== 'PASSED') continue;
    for (const subject of SUBJECTS_BY_LEVEL[a.grade_level]) {
      const row = db.scores.find((s) => s.application_no === c.no && s.subject === subject)!;
      const noise = (rand() - 0.5) * 0.3;
      ops.setScore(db, c.no, subject, Math.round(row.full_score * Math.min(1, Math.max(0.1, c.ability + noise))));
    }
  }
  ops.computeResults(db);
  ops.announceResults(db, ['WEB', 'SMS', 'EMAIL'], '2026-09-25T10:00:00');

  for (const conf of db.confirms) {
    const r = rand();
    if (r < 0.6) {
      ops.confirmSeat(db, conf.application_no, '2026-09-26T09:30:00');
      if (rand() < 0.8) {
        ops.submitPayment(db, conf.application_no, 'TUITION_FEE', 'CREDIT_CARD', null, '2026-09-26T10:00:00');
        if (rand() < 0.6) {
          const a = db.applicants.find((x) => x.application_no === conf.application_no)!;
          const room = ops.enrollmentRooms(db, a)[0];
          ops.enrollStudent(
            db,
            a.application_no,
            {
              classroom_id: room.classroom_id,
              enrollment_documents: ['CONTRACT', 'PARENT_CONSENT', 'PROFILE'],
              health: {
                weight: null,
                height: null,
                congenital_disease: '',
                allergy_food: '',
                allergy_drug: '',
                emergency_contact: db.parents.find((p) => p.application_no === a.application_no && p.parent_type === 'GUARDIAN')?.full_name ?? '',
                emergency_phone: a.phone_no,
              },
            },
            '2026-09-28T09:00:00',
          );
        }
      }
    } else if (r < 0.75) {
      ops.waiveSeat(db, conf.application_no, 'ได้รับการคัดเลือกจากสถานศึกษาอื่น', '2026-09-27T14:00:00');
    }
  }
  return db;
}
