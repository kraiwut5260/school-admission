import { DOCUMENT_LABEL, requiredDocumentTypes } from './master-data';
import type { AdmApplicant, AdmissionDb, EligibilityCheck } from './models';
import { ageAt, thaiDate } from './utils';

export function evaluateEligibility(applicant: AdmApplicant, db: AdmissionDb): EligibilityCheck[] {
  const s = db.settings;
  const no = applicant.application_no;
  const checks: EligibilityCheck[] = [];

  const rule = s.grade_rules[applicant.grade_level];
  const age = ageAt(applicant.birth_date, s.age_reference_date);
  checks.push({
    code: 'AGE',
    label: 'อายุไม่เกินเกณฑ์',
    passed: age.years >= rule.min_age && age.years <= rule.max_age,
    detail: `อายุ ${age.years} ปี ${age.months} เดือน (เกณฑ์ ${rule.min_age}-${rule.max_age} ปี ณ ${thaiDate(s.age_reference_date)})`,
  });

  const edu = db.educations.find((e) => e.application_no === no);
  const minGpa = s.program_rules[applicant.program]?.min_gpa ?? 0;
  if (applicant.grade_level === 'KINDERGARTEN' || minGpa <= 0) {
    checks.push({ code: 'GPA', label: 'GPA ผ่านเกณฑ์', passed: true, detail: 'ไม่กำหนดเกณฑ์ GPA' });
  } else {
    const gpa = edu?.gpa ?? null;
    checks.push({
      code: 'GPA',
      label: 'GPA ผ่านเกณฑ์',
      passed: gpa !== null && gpa >= minGpa,
      detail: `GPA ${gpa?.toFixed(2) ?? 'ไม่ระบุ'} (ขั้นต่ำ ${minGpa.toFixed(2)})`,
    });
  }

  const created = new Date(applicant.created_at).getTime();
  checks.push({
    code: 'WINDOW',
    label: 'สมัครภายในเวลาที่กำหนด',
    passed: created >= new Date(s.open_at).getTime() && created <= new Date(s.close_at).getTime(),
    detail: `สมัครเมื่อ ${thaiDate(applicant.created_at, true)} (เปิด ${thaiDate(s.open_at)} - ${thaiDate(s.close_at)})`,
  });

  const docs = db.documents.filter((d) => d.application_no === no && d.verified !== false);
  const missing = requiredDocumentTypes(applicant.grade_level).filter((t) => !docs.some((d) => d.document_type === t));
  checks.push({
    code: 'DOCUMENTS',
    label: 'เอกสารครบถ้วน',
    passed: missing.length === 0,
    detail: missing.length ? `ขาด/ไม่ผ่าน: ${missing.map((t) => DOCUMENT_LABEL[t]).join(', ')}` : 'ครบถ้วน',
  });

  const duplicates = db.applicants.filter(
    (a) =>
      a.application_no !== no &&
      !a.cancelled &&
      a.citizen_id === applicant.citizen_id &&
      a.academic_year === applicant.academic_year &&
      a.created_at < applicant.created_at,
  );
  checks.push({
    code: 'DUPLICATE',
    label: 'ไม่สมัครซ้ำ',
    passed: duplicates.length === 0,
    detail: duplicates.length ? `พบใบสมัครก่อนหน้า: ${duplicates.map((d) => d.application_no).join(', ')}` : 'ไม่พบการสมัครซ้ำ',
  });

  const paid = db.payments.some(
    (p) => p.application_no === no && p.purpose === 'APPLICATION_FEE' && p.status === 'PAID',
  );
  checks.push({
    code: 'PAYMENT',
    label: 'ชำระค่าสมัครแล้ว',
    passed: paid,
    detail: paid ? 'ชำระเรียบร้อย' : 'ยังไม่พบการชำระเงินที่ยืนยันแล้ว',
  });

  return checks;
}
