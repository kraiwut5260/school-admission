import type { AdmissionDb, Gender, IssueDocType, StClassroom, StudentStatusCode } from './models';
import { codeByName, resolveAddressCodes } from './registry-masters';
import * as reg from './registry-ops';
import { BOYS, citizenId, COMPANIES, FATHERS, GIRLS, MOTHERS, mulberry32, OCCUPATIONS, SCHOOLS, SURNAMES } from './seed-data';
import { DISTRICTS } from './thai-address';
import { uid } from './utils';

const OFFICER = 'นางสาวกาญจนา ทองดี (นายทะเบียน)';
const FIRST_YEAR = 2564;
const CURRENT_YEAR = 2569;

/**
 * Seeds the student body already at the school before the 2570 intake: students currently
 * sitting in 2569 rooms with class history back to their entry year, last year's graduates,
 * and a handful of suspensions, transfers, withdrawals and issued documents.
 */
export function seedRegistry(db: AdmissionDb): void {
  const rand = mulberry32(2569);
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
  const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  const levels = new Map(db.mGradeLevel.map((l) => [l.level_code, l]));
  const bySeq = new Map(db.mGradeLevel.map((l) => [l.seq, l]));
  const stageEntrySeq = { KINDERGARTEN: 1, PRIMARY: 4, LOWER_SECONDARY: 10, UPPER_SECONDARY: 13 } as const;
  const provinces = Object.keys(DISTRICTS);
  const ce = (be: number) => be - 543;

  const roomFor = (levelSeq: number, like: StClassroom): StClassroom | undefined =>
    reg.targetRoom(db, like, bySeq.get(levelSeq)!.level_code);

  const makeStudent = (current: StClassroom, currentYear: number, opts: { transferIn?: boolean }) => {
    const level = levels.get(current.level_code)!;
    const gender: Gender = rand() < 0.5 ? 'M' : 'F';
    const [first, firstEn] = pick(gender === 'M' ? BOYS : GIRLS);
    const [last, lastEn] = pick(SURNAMES);
    const age = level.seq + 2 + (CURRENT_YEAR - currentYear);
    const prefix = gender === 'M' ? (age >= 15 ? 'นาย' : 'เด็กชาย') : age >= 15 ? 'นางสาว' : 'เด็กหญิง';
    const birth = new Date(`${ce(currentYear) - level.seq - 2}-05-16`);
    birth.setDate(birth.getDate() - int(1, 360));

    const entrySeq = opts.transferIn
      ? int(Math.min(level.seq, stageEntrySeq[level.stage] + 1), level.seq)
      : stageEntrySeq[level.stage];
    const entryYear = Math.max(FIRST_YEAR, currentYear - (level.seq - entrySeq));
    const admissionDate = opts.transferIn && entryYear === currentYear
      ? `${ce(entryYear)}-0${int(6, 9)}-${String(int(1, 28)).padStart(2, '0')}`
      : `${ce(entryYear)}-05-${String(int(8, 15)).padStart(2, '0')}`;

    const province = rand() < 0.8 ? 'กรุงเทพมหานคร' : pick(provinces);
    const district = pick(Object.keys(DISTRICTS[province]));
    const sub = pick(DISTRICTS[province][district]);
    const codes = resolveAddressCodes(db, province, district, sub.name, sub.zipcode);
    const address = {
      address_type: 'CURRENT' as const,
      house_no: `${int(1, 300)}/${int(1, 99)}`,
      village: rand() < 0.4 ? pick(['หมู่บ้านสุขใจ', 'หมู่บ้านพฤกษา', 'บ้านสวนธน', 'หมู่บ้านเสนา']) : '',
      moo: String(int(1, 12)),
      soi: rand() < 0.6 ? `${pick(['พหลโยธิน', 'ลาดพร้าว', 'รามอินทรา', 'วิภาวดี'])} ${int(1, 99)}` : '',
      road: pick(['พหลโยธิน', 'ลาดพร้าว', 'รามอินทรา', 'วิภาวดีรังสิต', '']),
      ...codes,
      zipcode: sub.zipcode,
    };
    const registered =
      rand() < 0.7
        ? { ...address, address_type: 'REGISTERED' as const }
        : (() => {
            const p2 = pick(provinces);
            const d2 = pick(Object.keys(DISTRICTS[p2]));
            const s2 = pick(DISTRICTS[p2][d2]);
            return {
              ...address,
              address_type: 'REGISTERED' as const,
              house_no: `${int(1, 200)}`,
              village: '',
              soi: '',
              road: '',
              ...resolveAddressCodes(db, p2, d2, s2.name, s2.zipcode),
              zipcode: s2.zipcode,
            };
          })();

    const phone = () => `08${int(10000000, 99999999)}`;
    const fatherFirst = pick(FATHERS);
    const motherFirst = pick(MOTHERS);
    const primaryFather = rand() < 0.45;
    const blood = pick(['A', 'B', 'AB', 'O', 'O']);
    const height = Math.round(95 + (age - 3) * 6.2 + (rand() - 0.5) * 12);
    const weight = Math.round(14 + (age - 3) * 3.6 + (rand() - 0.5) * 10);

    const status = opts.transferIn ? 'TRANSFER_IN' : 'ACTIVE';
    const studentId = reg.registerStudent(
      db,
      {
        student: {
          application_no: null,
          citizen_id: citizenId(rand),
          prefix_code: codeByName(db.mPrefix, prefix),
          first_name_th: first,
          last_name_th: last,
          first_name_en: firstEn,
          last_name_en: lastEn,
          gender,
          birth_date: birth.toISOString().slice(0, 10),
          blood_group: blood,
          religion_code: rand() < 0.9 ? '01' : pick(['02', '03']),
          nationality_code: rand() < 0.97 ? '099' : pick(['044', '070']),
          ethnicity_code: rand() < 0.95 ? '099' : '044',
          phone_no: age >= 12 ? phone() : '',
          email: age >= 12 ? `${firstEn.toLowerCase()}.${lastEn.toLowerCase().slice(0, 3)}@student.tuayang.ac.th` : '',
          photo_path: null,
          admission_date: admissionDate,
        },
        addresses: [address, registered],
        parents: [
          {
            relation_type: 'FATHER',
            prefix_name: 'นาย',
            first_name: fatherFirst,
            last_name: last,
            occupation: pick(OCCUPATIONS),
            workplace: pick(COMPANIES),
            income: Math.round((15000 + rand() * 85000) / 1000) * 1000,
            phone_no: phone(),
            email: '',
            is_primary_contact: primaryFather,
          },
          {
            relation_type: 'MOTHER',
            prefix_name: 'นาง',
            first_name: motherFirst,
            last_name: last,
            occupation: pick(OCCUPATIONS),
            workplace: pick(COMPANIES),
            income: Math.round((12000 + rand() * 70000) / 1000) * 1000,
            phone_no: phone(),
            email: `parent.${lastEn.toLowerCase()}@example.com`,
            is_primary_contact: !primaryFather,
          },
        ],
        health: {
          weight,
          height,
          blood_group: blood,
          allergy_food: rand() < 0.12 ? pick(['อาหารทะเล', 'ถั่วลิสง', 'นมวัว', 'ไข่']) : '',
          allergy_drug: rand() < 0.06 ? pick(['เพนิซิลลิน', 'แอสไพริน', 'ซัลฟา']) : '',
          congenital_disease: rand() < 0.08 ? pick(['หอบหืด', 'ภูมิแพ้', 'ธาลัสซีเมีย', 'ลมชัก']) : '',
          emergency_contact: `${primaryFather ? 'นาย' + fatherFirst : 'นาง' + motherFirst} ${last}`,
          emergency_phone: phone(),
        },
      },
      {
        entry_year: String(entryYear),
        classroom_id: null,
        status,
        remark: opts.transferIn ? 'รับย้ายเข้าระหว่างปี' : 'มอบตัวเป็นนักเรียนใหม่',
        approved_by: OFFICER,
        transfer: opts.transferIn
          ? { school_name: pick(SCHOOLS), province: pick(provinces), reason: pick(['ผู้ปกครองย้ายที่ทำงาน', 'ย้ายที่อยู่อาศัย', 'ต้องการเรียนหลักสูตรเฉพาะ']) }
          : undefined,
        documents: [
          { document_type: 'BIRTH_CERTIFICATE', document_no: `${int(1000, 9999)}/${entryYear - 7}`, file_name: 'birth-certificate.pdf', upload_date: `${admissionDate}T09:00:00` },
          { document_type: 'HOUSE_REGISTRATION', file_name: 'house-registration.pdf', upload_date: `${admissionDate}T09:00:00` },
          { document_type: 'STUDENT_PHOTO', file_name: 'photo.jpg', upload_date: `${admissionDate}T09:00:00` },
          ...(opts.transferIn
            ? [
                { document_type: 'TRANSFER_LETTER', document_no: `${int(100, 999)}/${entryYear}`, file_name: 'transfer-letter.pdf', upload_date: `${admissionDate}T09:30:00` },
                { document_type: 'TRANSCRIPT', file_name: 'transcript.pdf', upload_date: `${admissionDate}T09:30:00` },
              ]
            : []),
        ],
      },
      `${admissionDate}T09:00:00`,
    );

    for (let y = entryYear; y <= currentYear; y++) {
      const seq = level.seq - (currentYear - y);
      const room = y === currentYear ? current : roomFor(seq, current);
      const year = reg.yearRow(db, String(y));
      if (!room || !year) continue;
      db.studentClasses.push({
        student_class_id: uid('SC'),
        student_id: studentId,
        academic_year_id: year.academic_year_id,
        classroom_id: room.classroom_id,
        student_no: 0,
        enroll_date: y === entryYear ? admissionDate : year.start_date,
        leave_date: y < currentYear ? `${ce(y) + 1}-03-31` : null,
        status: y < currentYear ? 'PROMOTED' : 'STUDYING',
      });
    }
    return studentId;
  };

  const current: string[] = [];
  for (const room of db.classrooms) {
    const n = int(5, 7);
    for (let i = 0; i < n; i++) current.push(makeStudent(room, CURRENT_YEAR, { transferIn: rand() < 0.07 }));
  }

  // Last year's ม.6 cohort graduated at the end of 2568.
  for (const room of db.classrooms.filter((r) => r.level_code === 'M6')) {
    const n = int(4, 6);
    for (let i = 0; i < n; i++) {
      const id = makeStudent(room, CURRENT_YEAR - 1, {});
      reg.changeStatus(
        db,
        id,
        { status_code: 'GRADUATED', effective_date: `${ce(CURRENT_YEAR)}-03-31`, remark: 'สำเร็จการศึกษาตามหลักสูตร', approved_by: OFFICER },
        `${ce(CURRENT_YEAR)}-03-31T10:00:00`,
      );
    }
  }

  const changes: [StudentStatusCode, number, string, string][] = [
    ['SUSPEND', 4, 'พักการเรียนเนื่องจากเจ็บป่วย ต้องรักษาตัวต่อเนื่อง', '2026-07-01'],
    ['TRANSFER_OUT', 4, 'ผู้ปกครองย้ายที่ทำงาน', '2026-06-20'],
    ['LEAVE', 2, 'ผู้ปกครองขอลาออกเพื่อศึกษาต่อต่างประเทศ', '2026-08-15'],
    ['DROPOUT', 1, 'ขาดเรียนติดต่อกันเกิน 30 วันโดยไม่มีเหตุอันควร', '2026-09-01'],
  ];
  const pool = current.filter((id) => db.students.find((s) => s.student_id === id)?.current_status === 'ACTIVE');
  for (const [code, count, remark, date] of changes) {
    for (let i = 0; i < count; i++) {
      const id = pool.splice(Math.floor(rand() * pool.length), 1)[0];
      reg.changeStatus(
        db,
        id,
        {
          status_code: code,
          effective_date: date,
          remark,
          approved_by: OFFICER,
          transfer: code === 'TRANSFER_OUT' ? { school_name: pick(SCHOOLS), province: pick(provinces), reason: remark } : undefined,
        },
        `${date}T10:00:00`,
      );
    }
  }

  for (const year of db.academicYears.filter((y) => y.semester === 1)) {
    const roomIds = new Set(db.studentClasses.filter((c) => c.academic_year_id === year.academic_year_id).map((c) => c.classroom_id));
    for (const roomId of roomIds) renumberAll(db, year.academic_year_id, roomId);
  }

  const issues: [IssueDocType, string][] = [
    ['STUDENT_CERT', 'ใช้ประกอบการเบิกค่าเล่าเรียนบุตร'],
    ['STUDENT_CERT', 'ใช้ประกอบการขอทุนการศึกษา'],
    ['STATUS_CERT', 'ใช้ประกอบการย้ายสถานศึกษา'],
    ['POR_POR_7', 'ใช้ประกอบการสมัครเข้าศึกษาต่อ'],
    ['TRANSCRIPT', 'ใช้ประกอบการขอวีซ่า / ทำหนังสือเดินทาง'],
    ['EDUCATION_CERT', 'ใช้ประกอบการสมัครเข้าศึกษาต่อ'],
  ];
  const active = current.filter((id) => db.students.find((s) => s.student_id === id)?.current_status === 'ACTIVE');
  const graduates = db.graduations.map((g) => g.student_id);
  issues.forEach(([type, purpose], i) => {
    const id = type === 'EDUCATION_CERT' || type === 'TRANSCRIPT' ? pick(graduates) : pick(active);
    reg.issueDocument(db, id, type, purpose, OFFICER, `2026-09-${String(10 + i * 3).padStart(2, '0')}T10:30:00`);
  });
}

/** Numbers every row of a room in a year (open and closed), boys first then by Thai name. */
function renumberAll(db: AdmissionDb, yearId: string, classroomId: string): void {
  const byId = new Map(db.students.map((s) => [s.student_id, s]));
  db.studentClasses
    .filter((c) => c.academic_year_id === yearId && c.classroom_id === classroomId)
    .sort((a, b) => {
      const sa = byId.get(a.student_id)!;
      const sb = byId.get(b.student_id)!;
      if (sa.gender !== sb.gender) return sa.gender === 'M' ? -1 : 1;
      return `${sa.first_name_th} ${sa.last_name_th}`.localeCompare(`${sb.first_name_th} ${sb.last_name_th}`, 'th');
    })
    .forEach((r, i) => (r.student_no = i + 1));
}
