import type {
  AdmissionDb,
  MCode,
  MDistrict,
  MGradeLevel,
  MPrefix,
  MProvince,
  MStudentStatus,
  MSubdistrict,
} from './models';
import { STUDENT_STATUS_LABEL } from './master-data';
import { DISTRICTS, PROVINCES } from './thai-address';

/** Province codes per the Department of Provincial Administration (DOPA). */
const PROVINCE_CODES: Record<string, string> = {
  กรุงเทพมหานคร: '10', สมุทรปราการ: '11', นนทบุรี: '12', ปทุมธานี: '13', พระนครศรีอยุธยา: '14', อ่างทอง: '15',
  ลพบุรี: '16', สิงห์บุรี: '17', ชัยนาท: '18', สระบุรี: '19', ชลบุรี: '20', ระยอง: '21', จันทบุรี: '22', ตราด: '23',
  ฉะเชิงเทรา: '24', ปราจีนบุรี: '25', นครนายก: '26', สระแก้ว: '27', นครราชสีมา: '30', บุรีรัมย์: '31', สุรินทร์: '32',
  ศรีสะเกษ: '33', อุบลราชธานี: '34', ยโสธร: '35', ชัยภูมิ: '36', อำนาจเจริญ: '37', บึงกาฬ: '38', หนองบัวลำภู: '39',
  ขอนแก่น: '40', อุดรธานี: '41', เลย: '42', หนองคาย: '43', มหาสารคาม: '44', ร้อยเอ็ด: '45', กาฬสินธุ์: '46',
  สกลนคร: '47', นครพนม: '48', มุกดาหาร: '49', เชียงใหม่: '50', ลำพูน: '51', ลำปาง: '52', อุตรดิตถ์: '53', แพร่: '54',
  น่าน: '55', พะเยา: '56', เชียงราย: '57', แม่ฮ่องสอน: '58', นครสวรรค์: '60', อุทัยธานี: '61', กำแพงเพชร: '62',
  ตาก: '63', สุโขทัย: '64', พิษณุโลก: '65', พิจิตร: '66', เพชรบูรณ์: '67', ราชบุรี: '70', กาญจนบุรี: '71',
  สุพรรณบุรี: '72', นครปฐม: '73', สมุทรสาคร: '74', สมุทรสงคราม: '75', เพชรบุรี: '76', ประจวบคีรีขันธ์: '77',
  นครศรีธรรมราช: '80', กระบี่: '81', พังงา: '82', ภูเก็ต: '83', สุราษฎร์ธานี: '84', ระนอง: '85', ชุมพร: '86',
  สงขลา: '90', สตูล: '91', ตรัง: '92', พัทลุง: '93', ปัตตานี: '94', ยะลา: '95', นราธิวาส: '96',
};

export function defaultPrefixes(): MPrefix[] {
  return [
    { code: '001', name_th: 'เด็กชาย', name_en: 'Master', gender: 'M' },
    { code: '002', name_th: 'เด็กหญิง', name_en: 'Miss', gender: 'F' },
    { code: '003', name_th: 'นาย', name_en: 'Mr.', gender: 'M' },
    { code: '004', name_th: 'นางสาว', name_en: 'Miss', gender: 'F' },
    { code: '005', name_th: 'นาง', name_en: 'Mrs.', gender: 'F' },
  ];
}

export function defaultReligions(): MCode[] {
  return [
    ['01', 'พุทธ', 'Buddhism'],
    ['02', 'อิสลาม', 'Islam'],
    ['03', 'คริสต์', 'Christianity'],
    ['04', 'ฮินดู', 'Hinduism'],
    ['05', 'ซิกข์', 'Sikhism'],
    ['06', 'ไม่นับถือศาสนา', 'None'],
    ['99', 'อื่น ๆ', 'Other'],
  ].map(([code, name_th, name_en]) => ({ code, name_th, name_en }));
}

export function defaultNationalities(): MCode[] {
  return [
    ['099', 'ไทย', 'Thai'],
    ['044', 'จีน', 'Chinese'],
    ['048', 'เมียนมา', 'Myanmar'],
    ['056', 'ลาว', 'Lao'],
    ['057', 'กัมพูชา', 'Cambodian'],
    ['070', 'ญี่ปุ่น', 'Japanese'],
    ['999', 'อื่น ๆ', 'Other'],
  ].map(([code, name_th, name_en]) => ({ code, name_th, name_en }));
}

export function defaultEthnicities(): MCode[] {
  return defaultNationalities().map((n) => ({ ...n }));
}

export function defaultGradeLevels(): MGradeLevel[] {
  const rows: [string, string, string, string, MGradeLevel['stage']][] = [
    ['K1', 'อ.1', 'อนุบาลปีที่ 1', 'Kindergarten 1', 'KINDERGARTEN'],
    ['K2', 'อ.2', 'อนุบาลปีที่ 2', 'Kindergarten 2', 'KINDERGARTEN'],
    ['K3', 'อ.3', 'อนุบาลปีที่ 3', 'Kindergarten 3', 'KINDERGARTEN'],
    ['P1', 'ป.1', 'ประถมศึกษาปีที่ 1', 'Grade 1', 'PRIMARY'],
    ['P2', 'ป.2', 'ประถมศึกษาปีที่ 2', 'Grade 2', 'PRIMARY'],
    ['P3', 'ป.3', 'ประถมศึกษาปีที่ 3', 'Grade 3', 'PRIMARY'],
    ['P4', 'ป.4', 'ประถมศึกษาปีที่ 4', 'Grade 4', 'PRIMARY'],
    ['P5', 'ป.5', 'ประถมศึกษาปีที่ 5', 'Grade 5', 'PRIMARY'],
    ['P6', 'ป.6', 'ประถมศึกษาปีที่ 6', 'Grade 6', 'PRIMARY'],
    ['M1', 'ม.1', 'มัธยมศึกษาปีที่ 1', 'Grade 7', 'LOWER_SECONDARY'],
    ['M2', 'ม.2', 'มัธยมศึกษาปีที่ 2', 'Grade 8', 'LOWER_SECONDARY'],
    ['M3', 'ม.3', 'มัธยมศึกษาปีที่ 3', 'Grade 9', 'LOWER_SECONDARY'],
    ['M4', 'ม.4', 'มัธยมศึกษาปีที่ 4', 'Grade 10', 'UPPER_SECONDARY'],
    ['M5', 'ม.5', 'มัธยมศึกษาปีที่ 5', 'Grade 11', 'UPPER_SECONDARY'],
    ['M6', 'ม.6', 'มัธยมศึกษาปีที่ 6', 'Grade 12', 'UPPER_SECONDARY'],
  ];
  return rows.map(([level_code, name_th, full_name_th, name_en, stage], i) => ({
    level_code,
    name_th,
    full_name_th,
    name_en,
    stage,
    seq: i + 1,
    next_level_code: rows[i + 1]?.[0] ?? null,
    is_final: ['P6', 'M3', 'M6'].includes(level_code),
  }));
}

export function defaultStudentStatuses(): MStudentStatus[] {
  return (Object.keys(STUDENT_STATUS_LABEL) as MStudentStatus['status_code'][]).map((status_code) => ({
    status_code,
    name_th: STUDENT_STATUS_LABEL[status_code],
    is_studying: ['ACTIVE', 'SUSPEND', 'TRANSFER_IN'].includes(status_code),
  }));
}

export function defaultProvinces(): MProvince[] {
  return PROVINCES.map((name_th) => ({ province_code: PROVINCE_CODES[name_th] ?? '00', name_th })).sort((a, b) =>
    a.province_code.localeCompare(b.province_code),
  );
}

/**
 * District and subdistrict rows built from the bundled address subset.
 * Codes follow the DOPA layout (PPDD / PPDDSS) but are assigned sequentially, so replace
 * them with the official dataset before connecting to other government systems.
 */
export function defaultAddressMasters(): { districts: MDistrict[]; subdistricts: MSubdistrict[] } {
  const districts: MDistrict[] = [];
  const subdistricts: MSubdistrict[] = [];
  for (const [province, dmap] of Object.entries(DISTRICTS)) {
    const pc = PROVINCE_CODES[province];
    Object.entries(dmap).forEach(([district, subs], di) => {
      const dc = `${pc}${String(di + 1).padStart(2, '0')}`;
      districts.push({ district_code: dc, province_code: pc, name_th: district });
      subs.forEach((s, si) =>
        subdistricts.push({
          subdistrict_code: `${dc}${String(si + 1).padStart(2, '0')}`,
          district_code: dc,
          name_th: s.name,
          zipcode: s.zipcode,
        }),
      );
    });
  }
  return { districts, subdistricts };
}

export function defaultMasters(): Pick<
  AdmissionDb,
  'mPrefix' | 'mReligion' | 'mNationality' | 'mEthnicity' | 'mProvince' | 'mDistrict' | 'mSubdistrict' | 'mGradeLevel' | 'mStudentStatus'
> {
  const { districts, subdistricts } = defaultAddressMasters();
  return {
    mPrefix: defaultPrefixes(),
    mReligion: defaultReligions(),
    mNationality: defaultNationalities(),
    mEthnicity: defaultEthnicities(),
    mProvince: defaultProvinces(),
    mDistrict: districts,
    mSubdistrict: subdistricts,
    mGradeLevel: defaultGradeLevels(),
    mStudentStatus: defaultStudentStatuses(),
  };
}

/** Finds the code of a master row by its Thai name, or '' when not found. */
export function codeByName(rows: MCode[] | MPrefix[], name: string): string {
  return rows.find((r) => r.name_th === name)?.code ?? '';
}

/**
 * Resolves address names (as captured by the admission form) to master codes, registering
 * districts/subdistricts that are not in the master tables yet.
 */
export function resolveAddressCodes(
  db: AdmissionDb,
  province: string,
  district: string,
  subdistrict: string,
  zipcode: string,
): { province_code: string; district_code: string; subdistrict_code: string } {
  const p = db.mProvince.find((x) => x.name_th === province);
  if (!p) return { province_code: '', district_code: '', subdistrict_code: '' };
  let d = db.mDistrict.find((x) => x.province_code === p.province_code && x.name_th === district);
  if (!d && district) {
    const seq = db.mDistrict.filter((x) => x.province_code === p.province_code).length + 1;
    d = { district_code: `${p.province_code}${String(seq).padStart(2, '0')}`, province_code: p.province_code, name_th: district };
    db.mDistrict.push(d);
  }
  if (!d) return { province_code: p.province_code, district_code: '', subdistrict_code: '' };
  let s = db.mSubdistrict.find((x) => x.district_code === d.district_code && x.name_th === subdistrict);
  if (!s && subdistrict) {
    const seq = db.mSubdistrict.filter((x) => x.district_code === d.district_code).length + 1;
    s = { subdistrict_code: `${d.district_code}${String(seq).padStart(2, '0')}`, district_code: d.district_code, name_th: subdistrict, zipcode };
    db.mSubdistrict.push(s);
  }
  return { province_code: p.province_code, district_code: d.district_code, subdistrict_code: s?.subdistrict_code ?? '' };
}
