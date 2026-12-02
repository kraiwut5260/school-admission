import { DEMO_TODAY } from '../academic/seed';
import { TEACHERS } from '../master-data';
import type { AdmissionDb, GradeLevel } from '../models';
import { yearRow } from '../registry-ops';
import { mulberry32 } from '../seed-data';
import { ACC, BANKS, DEFAULT_ACCOUNTS, FINANCE_APPROVER, FINANCE_OFFICER, FINANCE_VERSION } from './master';
import type {
  FinanceDb,
  FnBudget,
  FnEmployee,
  FnFeeType,
  FnFiscalYear,
  FnScholarship,
  FnVendor,
  PaymentMethod,
} from './models';
import {
  cancelInvoice,
  createInvoices,
  docNo,
  generatePayroll,
  generateStudentFees,
  issueInvoices,
  newExpense,
  outstanding,
  payAp,
  payExpense,
  payPayroll,
  placements,
  type Placement,
  postJournal,
  receiveAr,
  receivePayment,
  advanceBudgetRequest,
  approveRefund,
  approveVoucher,
  newBudgetRequest,
  newVoucher,
  openPetty,
  payRefund,
  payVoucher,
  requestRefund,
  spendPetty,
  splitInstallments,
  submitSlip,
  writeNotice,
  recordApInvoice,
  recordArInvoice,
  recordOtherIncome,
  recalcPayroll,
  remitPayroll,
  round2,
  sendInvoices,
  summarizeTax,
  voidReceipt,
} from './ops';

const ALL: GradeLevel[] = ['KINDERGARTEN', 'PRIMARY', 'LOWER_SECONDARY', 'UPPER_SECONDARY'];

function fiscalYear(code: number, status: FnFiscalYear['status'], closedThrough: string | null = null): FnFiscalYear {
  const ce = code - 543;
  return {
    fiscal_year_id: `FY-${code}`,
    year_code: String(code),
    year_name: `ปีงบประมาณ ${code}`,
    start_date: `${ce - 1}-10-01`,
    end_date: `${ce}-09-30`,
    status,
    closed_through: closedThrough,
    closed_at: status === 'CLOSED' ? `${ce}-10-20T16:30:00` : null,
  };
}

const FEE = (fee: Omit<FnFeeType, 'status' | 'level_amounts' | 'program_surcharge' | 'optional' | 'late_fee_per_day'> & Partial<FnFeeType>): FnFeeType => ({
  level_amounts: {},
  program_surcharge: {},
  optional: false,
  late_fee_per_day: 0,
  status: 'ACTIVE',
  ...fee,
});

const DEFAULT_FEE_TYPES: FnFeeType[] = [
  FEE({
    fee_type_id: 'F-TUITION', fee_code: 'TUI', fee_name: 'ค่าเล่าเรียน', category: 'TUITION', amount: 28000, levels: ALL, frequency: 'TERM', account_code: '4101',
    level_amounts: { KINDERGARTEN: 24000, PRIMARY: 28000, LOWER_SECONDARY: 32000, UPPER_SECONDARY: 34000 },
    program_surcharge: { EP: 35000, GIFTED: 9000, SMP: 7000, SPECIAL: 5000 },
    late_fee_per_day: 10,
  }),
  FEE({ fee_type_id: 'F-BOOK', fee_code: 'BOOK', fee_name: 'ค่าหนังสือและอุปกรณ์การเรียน', category: 'BOOK', amount: 3200, levels: ALL, frequency: 'YEAR', account_code: '4102', level_amounts: { KINDERGARTEN: 2500, PRIMARY: 3200, LOWER_SECONDARY: 3800, UPPER_SECONDARY: 4200 } }),
  FEE({ fee_type_id: 'F-UNIFORM', fee_code: 'UNI', fee_name: 'ค่าชุดนักเรียนและชุดพลศึกษา', category: 'UNIFORM', amount: 2800, levels: ALL, frequency: 'ENTRY', account_code: '4103' }),
  FEE({ fee_type_id: 'F-ACTIVITY', fee_code: 'ACT', fee_name: 'ค่ากิจกรรมพัฒนาผู้เรียน', category: 'ACTIVITY', amount: 1500, levels: ALL, frequency: 'TERM', account_code: '4104' }),
  FEE({ fee_type_id: 'F-COMPUTER', fee_code: 'COM', fee_name: 'ค่าบำรุงห้องคอมพิวเตอร์และเทคโนโลยี', category: 'OTHER', amount: 800, levels: ['PRIMARY', 'LOWER_SECONDARY', 'UPPER_SECONDARY'], frequency: 'TERM', account_code: '4107' }),
  FEE({ fee_type_id: 'F-LUNCH', fee_code: 'LUN', fee_name: 'ค่าอาหารกลางวันและอาหารว่าง', category: 'LUNCH', amount: 4200, levels: ['KINDERGARTEN', 'PRIMARY'], frequency: 'TERM', account_code: '4106' }),
  FEE({ fee_type_id: 'F-BUS', fee_code: 'BUS', fee_name: 'ค่ารถรับส่งนักเรียน', category: 'TRANSPORT', amount: 7500, levels: ALL, frequency: 'TERM', account_code: '4105', optional: true }),
  FEE({ fee_type_id: 'F-INSURANCE', fee_code: 'INS', fee_name: 'ค่าประกันอุบัติเหตุนักเรียน', category: 'OTHER', amount: 450, levels: ALL, frequency: 'YEAR', account_code: '4107' }),
  FEE({ fee_type_id: 'F-EXAM', fee_code: 'EXM', fee_name: 'ค่าสอบวัดความรู้ภาษาอังกฤษภายนอก', category: 'OTHER', amount: 1200, levels: ['UPPER_SECONDARY'], frequency: 'YEAR', account_code: '4107', status: 'INACTIVE' }),
  FEE({ fee_type_id: 'F-DOC', fee_code: 'DOC', fee_name: 'ค่าออกเอกสาร', category: 'OTHER', amount: 50, levels: ALL, frequency: 'ONCE', account_code: '4107' }),
  FEE({ fee_type_id: 'F-CLUB', fee_code: 'CLB', fee_name: 'ค่ากิจกรรมชมรม', category: 'ACTIVITY', amount: 300, levels: ALL, frequency: 'MONTHLY', account_code: '4104', status: 'INACTIVE' }),
];

const SCHEME = (s: Omit<FnScholarship, 'status' | 'description' | 'fee_type_id'> & Partial<FnScholarship>): FnScholarship => ({ status: 'ACTIVE', description: '', fee_type_id: null, ...s });

const DEFAULT_SCHOLARSHIPS: FnScholarship[] = [
  SCHEME({ scholarship_id: 'SC-MERIT', scholarship_code: 'SC01', scholarship_name: 'ทุนเรียนดี', category: 'SCHOLARSHIP', discount_type: 'PERCENT', discount_value: 50, applies_to: 'TUITION', sponsor: 'มูลนิธิเพื่อการศึกษาของโรงเรียน', quota: 12, description: 'เกรดเฉลี่ยสะสม 3.50 ขึ้นไป และไม่มีผลการเรียน 0/ร/มส' }),
  SCHEME({ scholarship_id: 'SC-NEED', scholarship_code: 'SC02', scholarship_name: 'ทุนช่วยเหลือนักเรียนขาดแคลนทุนทรัพย์', category: 'SCHOLARSHIP', discount_type: 'AMOUNT', discount_value: 8000, applies_to: 'TUITION', sponsor: 'สมาคมผู้ปกครองและครู', quota: 15, description: 'รายได้ครอบครัวไม่เกิน 15,000 บาท/เดือน ผ่านการเยี่ยมบ้าน' }),
  SCHEME({ scholarship_id: 'SC-SPORT', scholarship_code: 'SC03', scholarship_name: 'ทุนนักกีฬา', category: 'SCHOLARSHIP', discount_type: 'PERCENT', discount_value: 30, applies_to: 'TUITION', sponsor: 'โรงเรียน', quota: 8, description: 'เป็นนักกีฬาตัวแทนโรงเรียนระดับจังหวัดขึ้นไป' }),
  SCHEME({ scholarship_id: 'SC-ALUMNI', scholarship_code: 'SC04', scholarship_name: 'ทุนศิษย์เก่าสัมพันธ์', category: 'SCHOLARSHIP', discount_type: 'AMOUNT', discount_value: 5000, applies_to: 'ALL', sponsor: 'สมาคมศิษย์เก่า', quota: 10 }),
  SCHEME({ scholarship_id: 'DC-SIBLING', scholarship_code: 'DC01', scholarship_name: 'ส่วนลดพี่น้อง (บุตรคนที่ 2 ขึ้นไป)', category: 'DISCOUNT', discount_type: 'PERCENT', discount_value: 10, applies_to: 'TUITION', sponsor: 'โรงเรียน', quota: null }),
  SCHEME({ scholarship_id: 'DC-STAFF', scholarship_code: 'DC02', scholarship_name: 'ส่วนลดบุตรครูและบุคลากร', category: 'DISCOUNT', discount_type: 'PERCENT', discount_value: 50, applies_to: 'TUITION', sponsor: 'โรงเรียน', quota: null }),
  SCHEME({ scholarship_id: 'DC-CONTINUE', scholarship_code: 'DC03', scholarship_name: 'ส่วนลดนักเรียนเดิมศึกษาต่อ ม.4', category: 'DISCOUNT', discount_type: 'AMOUNT', discount_value: 3000, applies_to: 'TUITION', sponsor: 'โรงเรียน', quota: null }),
  SCHEME({ scholarship_id: 'DC-EARLY', scholarship_code: 'DC04', scholarship_name: 'ส่วนลดชำระก่อนเปิดภาคเรียน', category: 'DISCOUNT', discount_type: 'AMOUNT', discount_value: 1000, applies_to: 'ALL', sponsor: 'โรงเรียน', quota: null, status: 'INACTIVE' }),
  SCHEME({ scholarship_id: 'SC-FULL', scholarship_code: 'SC05', scholarship_name: 'ทุนเรียนดี เต็มจำนวน', category: 'SCHOLARSHIP', discount_type: 'FULL', discount_value: 100, applies_to: 'TUITION', sponsor: 'มูลนิธิเพื่อการศึกษาของโรงเรียน', quota: 3, description: 'หักค่าเล่าเรียนทั้งจำนวน ต้องมีผู้มีอำนาจอนุมัติ' }),
  SCHEME({ scholarship_id: 'DC-LUNCH', scholarship_code: 'DC05', scholarship_name: 'ยกเว้นค่าอาหารกลางวัน', category: 'DISCOUNT', discount_type: 'FULL', discount_value: 100, applies_to: 'FEE', fee_type_id: 'F-LUNCH', sponsor: 'กองทุนอาหารกลางวัน', quota: null }),
];

const VENDOR = (n: number, name: string, category: string, contact: string): FnVendor => ({
  vendor_id: `V${String(n).padStart(3, '0')}`,
  vendor_code: `VD${String(n).padStart(3, '0')}`,
  vendor_name: name,
  tax_id: `0105${String(5400000000 + n * 7919137).slice(0, 9)}`,
  phone: `02-${String(210 + n * 37).padStart(3, '0')}-${String(1000 + n * 811).slice(0, 4)}`,
  contact,
  category,
  status: 'ACTIVE',
});

const DEFAULT_VENDORS: FnVendor[] = [
  VENDOR(1, 'บริษัท ไทยบุ๊คเซ็นเตอร์ จำกัด', 'หนังสือเรียน', 'คุณสมพร'),
  VENDOR(2, 'ร้านเครื่องแบบนักเรียนสยาม', 'ชุดนักเรียน', 'คุณวิไล'),
  VENDOR(3, 'บริษัท คลีนแอนด์แคร์ เซอร์วิส จำกัด', 'จ้างเหมาทำความสะอาด', 'คุณประยูร'),
  VENDOR(4, 'บริษัท การ์ดไทย ซีเคียวริตี้ จำกัด', 'จ้างเหมารักษาความปลอดภัย', 'คุณชาติชาย'),
  VENDOR(5, 'บริษัท ฟู้ดเฟรช ซัพพลาย จำกัด', 'วัตถุดิบอาหาร', 'คุณนงนุช'),
  VENDOR(6, 'ห้างหุ้นส่วนจำกัด เครื่องเขียนพานิช', 'วัสดุการศึกษา/สำนักงาน', 'คุณอำพล'),
  VENDOR(7, 'บริษัท ไอทีโซลูชั่น จำกัด', 'อุปกรณ์และบริการไอที', 'คุณธนกฤต'),
  VENDOR(8, 'ห้างหุ้นส่วนจำกัด ช่างดีการโยธา', 'ซ่อมบำรุงอาคาร', 'คุณบุญส่ง'),
  VENDOR(9, 'บริษัท สปอร์ตซัพพลาย จำกัด', 'อุปกรณ์กีฬา', 'คุณวรวุฒิ'),
  { ...VENDOR(10, 'บริษัท พรินท์ดี การพิมพ์ จำกัด', 'สิ่งพิมพ์', 'คุณสุดา'), status: 'INACTIVE' },
];

const STAFF: [string, string, string, number, number, boolean?][] = [
  ['นายสมบูรณ์ ศรีวิทยากร', 'ผู้อำนวยการโรงเรียน', 'D-ADMIN', 65000, 10000],
  ['นางวิภาวรรณ เรืองชัย', 'รองผู้อำนวยการฝ่ายวิชาการ', 'D-ACAD', 48000, 5000],
  ['นายประพันธ์ ทองเจริญ', 'รองผู้อำนวยการฝ่ายบริหาร', 'D-ADMIN', 46000, 5000],
  ['นางสาวพัชรี มั่นทรัพย์', 'หัวหน้างานการเงินและบัญชี', 'D-FIN', 32000, 2000],
  ['นางสาวกมลชนก ใจซื่อ', 'เจ้าหน้าที่การเงิน', 'D-FIN', 18500, 0],
  ['นายธีรวัฒน์ คงมั่น', 'เจ้าหน้าที่พัสดุ', 'D-FIN', 17000, 0],
  ['นางสาวอรทัย แสงจันทร์', 'เจ้าหน้าที่ทะเบียนและวัดผล', 'D-ACAD', 17500, 0],
  ['นางสุนีย์ พึ่งบุญ', 'เจ้าหน้าที่ธุรการ', 'D-ADMIN', 15500, 0],
  ['นายภานุวัฒน์ ศรีเมือง', 'นักวิชาการคอมพิวเตอร์', 'D-IT', 24000, 0],
  ['นางสาวนิภาพร ศรีสุข', 'พยาบาลวิชาชีพประจำโรงเรียน', 'D-STUDENT', 21000, 0],
  ['นางรัตนา ชื่นใจ', 'เจ้าหน้าที่บุคคล', 'D-HR', 18000, 0],
  ['นายสมหมาย ขับดี', 'พนักงานขับรถรับส่งนักเรียน', 'D-SERVICE', 13500, 0],
  ['นายบุญมี ทางสะดวก', 'พนักงานขับรถรับส่งนักเรียน', 'D-SERVICE', 13500, 0],
  ['นายเสน่ห์ ปลอดภัย', 'พนักงานขับรถรับส่งนักเรียน', 'D-SERVICE', 13500, 0],
  ['นางมะลิ หอมหวาน', 'แม่ครัว', 'D-SERVICE', 12000, 0],
  ['นางจำปี อิ่มเอม', 'แม่ครัว', 'D-SERVICE', 12000, 0],
  ['นายทองใบ ขยันยิ่ง', 'นักการภารโรง', 'D-BUILDING', 11500, 0],
  ['นายสมศักดิ์ เรียบร้อย', 'นักการภารโรง', 'D-BUILDING', 11500, 0],
  ['นายวีระ ประจำการ', 'เจ้าหน้าที่อาคารสถานที่', 'D-BUILDING', 14000, 0, false],
];

/** Staff whose monthly overtime varies (drivers and janitors). */
const OVERTIME_STAFF = new Set(['S012', 'S013', 'S014', 'S017', 'S018']);

function hashRand(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

function defaultEmployees(): FnEmployee[] {
  const heads = new Set<string>();
  const teachers = TEACHERS.map((t): FnEmployee => {
    const h = hashRand(t.id);
    const foreign = /^(Mr|Ms|Mrs)\./.test(t.name);
    const salary = foreign ? 42000 + Math.floor(h * 13) * 500 : 15000 + Math.floor(h * 15) * 1000;
    const head = !heads.has(t.dept) && !foreign;
    if (head) heads.add(t.dept);
    const title = foreign ? 'ครูชาวต่างชาติ' : salary >= 26000 ? 'ครูชำนาญการพิเศษ' : salary >= 21000 ? 'ครูชำนาญการ' : salary >= 17000 ? 'ครู' : 'ครูผู้ช่วย';
    return {
      personnel_id: t.id,
      name: t.name,
      position: head ? `${title} (หัวหน้ากลุ่มสาระ)` : title,
      department_id: 'D-ACAD',
      base_salary: salary,
      position_allowance: head ? 3000 : 0,
      bank_account: bankAccount(t.id),
      social_security: true,
      start_date: t.id === 'T064' ? '2026-05-16' : `${2012 + Math.floor(hashRand(`${t.id}-start`) * 13)}-05-01`,
      status: 'ACTIVE',
    };
  });
  const staff = STAFF.map(([name, position, dept, salary, allowance, active], i): FnEmployee => {
    const id = `S${String(i + 1).padStart(3, '0')}`;
    return {
      personnel_id: id,
      name,
      position,
      department_id: dept,
      base_salary: salary,
      position_allowance: allowance,
      bank_account: bankAccount(id),
      social_security: true,
      start_date: `${2008 + Math.floor(hashRand(`${id}-start`) * 16)}-0${1 + (i % 9)}-01`,
      status: active === false ? 'INACTIVE' : 'ACTIVE',
    };
  });
  return [...teachers, ...staff];
}

function bankAccount(id: string): string {
  const d = String(Math.floor(hashRand(`${id}-bank`) * 1e10)).padStart(10, '0');
  return `${d.slice(0, 3)}-${d.slice(3, 4)}-${d.slice(4, 9)}-${d.slice(9)}`;
}

/** Master data only: chart of accounts, fiscal years, fee structure, schemes, vendors and staff. */
export function emptyFinanceDb(): FinanceDb {
  return {
    meta: { version: FINANCE_VERSION, created_at: '', counters: {} },
    fiscalYears: [fiscalYear(2568, 'CLOSED', '2025-09'), fiscalYear(2569, 'OPEN'), fiscalYear(2570, 'PLANNED'), fiscalYear(2571, 'PLANNED')],
    feeTypes: structuredClone(DEFAULT_FEE_TYPES),
    studentFees: [],
    invoices: [],
    invoiceDetails: [],
    receipts: [],
    transactions: [],
    installments: [],
    slips: [],
    refunds: [],
    studentCredits: [],
    pettyFunds: [{ fund_id: 'PC-MAIN', fund_name: 'เงินสดย่อยฝ่ายการเงิน', limit_amount: 20_000, custodian: FINANCE_OFFICER, status: 'ACTIVE' }],
    pettyTxns: [],
    vouchers: [],
    budgetRequests: [],
    notices: [],
    auditLogs: [],
    scholarships: structuredClone(DEFAULT_SCHOLARSHIPS),
    studentScholarships: [],
    otherIncomes: [],
    expenses: [],
    vendors: structuredClone(DEFAULT_VENDORS),
    apInvoices: [],
    apPayments: [],
    arInvoices: [],
    arReceipts: [],
    budgets: [],
    budgetTransactions: [],
    accounts: structuredClone(DEFAULT_ACCOUNTS),
    journals: [],
    journalDetails: [],
    employees: defaultEmployees(),
    payrolls: [],
    taxTransactions: [],
  };
}

// ---------- demo transactions ----------

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function monthEnd(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function ymd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const minDate = (a: string, b: string) => (a < b ? a : b);

/** Months of fiscal year 2569 (Oct 2025 – Sep 2026). */
const FY_MONTHS: { y: number; m: number }[] = Array.from({ length: 12 }, (_, i) => ({ y: i < 3 ? 2025 : 2026, m: ((9 + i) % 12) + 1 }));

const BUDGETS_2569: [string, number, string][] = [
  ['D-ADMIN', 250_000, 'งบบริหารทั่วไป วัสดุสำนักงาน และค่าใช้จ่ายเบ็ดเตล็ด'],
  ['D-ACAD', 1_500_000, 'งบพัฒนาหลักสูตร สื่อการสอน หนังสือเรียน และวิทยากร'],
  ['D-STUDENT', 700_000, 'งบกิจกรรมพัฒนาผู้เรียน กีฬาสี ทัศนศึกษา และประกันอุบัติเหตุ'],
  ['D-BUILDING', 3_300_000, 'งบสาธารณูปโภค ซ่อมบำรุงอาคาร ทำความสะอาด และรักษาความปลอดภัย'],
  ['D-HR', 150_000, 'งบพัฒนาบุคลากรและสวัสดิการ'],
  ['D-FIN', 50_000, 'งบค่าธรรมเนียมธนาคารและงานพัสดุ'],
  ['D-IT', 500_000, 'งบเครือข่าย อินเทอร์เน็ต และบำรุงรักษาระบบ'],
  ['D-SERVICE', 1_400_000, 'งบวัตถุดิบอาหารกลางวันและน้ำมันรถรับส่ง'],
];

export function seedFinance(reg: AdmissionDb, today = DEMO_TODAY): FinanceDb {
  const db = emptyFinanceDb();
  const rand = mulberry32(25690930);
  const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
  const at = (date: string) => `${date}T${String(between(8, 16)).padStart(2, '0')}:${String(between(0, 59)).padStart(2, '0')}:00`;
  const by = FINANCE_OFFICER;
  const lastMonth = today.slice(0, 7);

  db.meta.created_at = at(today);

  for (const [department_id, budget_amount, description] of BUDGETS_2569) {
    const b = (fy: string, amount: number): FnBudget => ({ budget_id: `BG-${fy}-${department_id}`, fiscal_year_id: fy, department_id, project: '', category: '', budget_amount: amount, description });
    db.budgets.push(b('FY-2569', budget_amount), b('FY-2570', Math.round((budget_amount * 1.05) / 10000) * 10000));
  }

  // ยอดยกมาต้นปีงบประมาณ 2569
  postJournal(db, {
    date: '2025-10-01',
    description: 'ยอดยกมาต้นปีงบประมาณ 2569',
    source: 'OPENING',
    ref_no: 'FY-2569',
    lines: [
      { account: ACC.CASH, debit: 250_000 },
      { account: ACC.BANK, debit: 7_500_000 },
      { account: ACC.BANK_CURRENT, debit: 2_200_000 },
      { account: ACC.INVENTORY, debit: 150_000 },
      { account: ACC.LAND, debit: 25_000_000 },
      { account: ACC.BUILDING, debit: 60_000_000 },
      { account: ACC.EQUIPMENT, debit: 8_000_000 },
      { account: ACC.VEHICLE, debit: 3_500_000 },
      { account: ACC.ACC_DEPRECIATION, credit: 22_000_000 },
      { account: ACC.LOAN, credit: 10_000_000 },
      { account: ACC.CAPITAL, credit: 50_000_000 },
      { account: ACC.RETAINED, credit: 24_600_000 },
    ],
    by,
    now: '2025-10-01T08:30:00',
  });

  seedStudentBilling(db, reg, today, { rand, between, pick, at });

  // รายรับอื่น
  const incomes: { date: string; type: string; desc: string; payer: string; amount: number; method: PaymentMethod }[] = [];
  const subsidy: [string, number][] = [['2025-12-15', 1], ['2026-03-16', 2], ['2026-06-15', 3], ['2026-09-15', 4]];
  for (const [date, n] of subsidy) {
    incomes.push({ date, type: 'SUBSIDY', desc: `เงินอุดหนุนรายหัวและเงินอุดหนุนเงินเดือนครู งวดที่ ${n}`, payer: 'สำนักงานคณะกรรมการส่งเสริมการศึกษาเอกชน', amount: between(158, 172) * 10_000, method: 'TRANSFER' });
  }
  for (const { y, m } of FY_MONTHS) {
    incomes.push({ date: ymd(y, m, 5), type: 'RENT', desc: `ค่าเช่าพื้นที่ร้านค้าในโรงอาหาร เดือน ${m}/${y + 543}`, payer: 'ผู้ประกอบการร้านค้าโรงอาหาร (6 ร้าน)', amount: 18_000, method: m % 2 ? 'CASH' : 'TRANSFER' });
  }
  incomes.push(
    { date: '2025-11-20', type: 'DONATION', desc: 'เงินบริจาคงานทอดผ้าป่าเพื่อการศึกษา', payer: 'คณะผู้ปกครองและศิษย์เก่า', amount: 285_000, method: 'TRANSFER' },
    { date: '2026-01-16', type: 'DONATION', desc: 'เงินบริจาคเนื่องในวันครู', payer: 'สมาคมผู้ปกครองและครู', amount: 45_000, method: 'CASH' },
    { date: '2026-06-10', type: 'DONATION', desc: 'เงินบริจาคกองทุนอาหารกลางวัน', payer: 'บริษัท สยามฟู้ด จำกัด', amount: 60_000, method: 'TRANSFER' },
    { date: today, type: 'DONATION', desc: 'เงินบริจาคจากศิษย์เก่ารุ่นปีการศึกษา 2545', payer: 'ชมรมศิษย์เก่ารุ่น 2545', amount: 25_000, method: 'PROMPTPAY' },
    { date: '2025-12-20', type: 'EVENT', desc: 'รายได้จากงานกีฬาสีและงานรื่นเริงประจำปี', payer: 'ผู้ร่วมงาน', amount: 68_500, method: 'CASH' },
    { date: '2026-02-14', type: 'EVENT', desc: 'รายได้งานนิทรรศการวิชาการ Open House', payer: 'ผู้ร่วมงาน', amount: 42_300, method: 'CASH' },
    { date: '2026-08-18', type: 'EVENT', desc: 'รายได้งานสัปดาห์วิทยาศาสตร์', payer: 'ผู้ร่วมงาน', amount: 18_600, method: 'CASH' },
    { date: '2025-11-08', type: 'TRAINING', desc: 'ค่าลงทะเบียนอบรมครูภายนอก หลักสูตร Active Learning', payer: 'ครูจากโรงเรียนเครือข่าย (48 คน)', amount: 96_000, method: 'TRANSFER' },
    { date: '2026-03-28', type: 'TRAINING', desc: 'ค่าคอร์สติวสอบเข้า ม.1 และ ม.4 ช่วงปิดภาคเรียน', payer: 'ผู้ปกครอง', amount: 184_000, method: 'QR' },
    { date: '2026-04-25', type: 'TRAINING', desc: 'ค่ากิจกรรม English Summer Camp', payer: 'ผู้ปกครอง', amount: 152_000, method: 'PROMPTPAY' },
    { date: '2026-07-18', type: 'TRAINING', desc: 'ค่าลงทะเบียนอบรม Coding for Teachers', payer: 'ครูจากโรงเรียนเครือข่าย (27 คน)', amount: 54_000, method: 'TRANSFER' },
    { date: '2025-12-31', type: 'INTEREST', desc: 'ดอกเบี้ยเงินฝากออมทรัพย์ งวดครึ่งปีหลัง', payer: 'ธนาคารกรุงไทย', amount: 18_420, method: 'TRANSFER' },
    { date: '2026-06-30', type: 'INTEREST', desc: 'ดอกเบี้ยเงินฝากออมทรัพย์ งวดครึ่งปีแรก', payer: 'ธนาคารกรุงไทย', amount: 16_880, method: 'TRANSFER' },
    { date: '2026-05-20', type: 'OTHER', desc: 'ค่าออกเอกสารรับรองและใบแทนใบรับรองผลการเรียน', payer: 'นักเรียน/ศิษย์เก่า', amount: 6_400, method: 'CASH' },
  );
  for (const i of incomes.filter((x) => x.date <= today).sort((a, b) => a.date.localeCompare(b.date))) {
    recordOtherIncome(db, { income_date: i.date, income_type: i.type, description: i.desc, payer: i.payer, amount: i.amount, payment_method: i.method }, by, at(i.date));
  }

  // รายจ่าย
  const expense = (date: string, type: string, desc: string, amount: number, dept: string, payee: string, method: PaymentMethod, state: 'PAID' | 'APPROVED' | 'DRAFT' | 'CANCEL' = 'PAID') => {
    if (date > today) return;
    const e = newExpense(db, { expense_date: date, expense_type: type, description: desc, amount, department_id: dept, payee, payment_method: method });
    if (state === 'CANCEL') e.status = 'CANCEL';
    else if (state !== 'DRAFT') {
      e.status = 'APPROVED';
      e.approved_by = FINANCE_APPROVER;
    }
    if (state === 'PAID') payExpense(db, e.expense_id, date, by, at(date));
  };
  const TERM_MONTHS = new Set([11, 12, 1, 2, 5, 6, 7, 8, 9]);
  for (const { y, m } of FY_MONTHS) {
    const label = `เดือน ${m}/${y + 543}`;
    const current = `${y}-${String(m).padStart(2, '0')}` === lastMonth;
    const busy = TERM_MONTHS.has(m);
    expense(ymd(y, m, 20), 'ELECTRIC', `ค่าไฟฟ้า ${label}`, busy ? between(118_000, 145_000) : between(68_000, 85_000), 'D-BUILDING', 'การไฟฟ้านครหลวง', 'INTERNET_BANKING', current ? 'APPROVED' : 'PAID');
    expense(current ? today : ymd(y, m, 21), 'WATER', `ค่าน้ำประปา ${label}`, busy ? between(16_000, 21_000) : between(9_000, 12_000), 'D-BUILDING', 'การประปานครหลวง', 'INTERNET_BANKING');
    expense(ymd(y, m, 25), 'PHONE', `ค่าอินเทอร์เน็ตไฟเบอร์และโทรศัพท์ ${label}`, 12_840, 'D-IT', 'บริษัท ทรู คอร์ปอเรชั่น จำกัด (มหาชน)', 'TRANSFER');
    if (busy) expense(ymd(y, m, 27), 'FUEL', `ค่าน้ำมันรถรับส่งนักเรียน ${label}`, between(24_000, 32_000), 'D-SERVICE', 'สถานีบริการน้ำมัน ปตท. สาขาราชดำเนิน', 'CASH');
    expense(ymd(y, m, 28), 'OTHER', `ค่าธรรมเนียมธนาคารและค่าธรรมเนียม QR ${label}`, between(800, 1_600), 'D-FIN', 'ธนาคารกรุงไทย', 'TRANSFER');
    if (m % 3 === 1) expense(ymd(y, m, 12), 'OFFICE', `วัสดุสำนักงาน กระดาษ หมึกพิมพ์ ไตรมาส ${label}`, between(6_000, 12_000), 'D-ADMIN', 'ห้างหุ้นส่วนจำกัด เครื่องเขียนพานิช', 'CASH');
  }
  const oneOff: [string, string, string, number, string, string, PaymentMethod, ('PAID' | 'APPROVED' | 'DRAFT' | 'CANCEL')?][] = [
    ['2025-10-22', 'REPAIR', 'ซ่อมเครื่องปรับอากาศห้องเรียนอาคาร 1 (6 เครื่อง)', 38_500, 'D-BUILDING', 'ร้านแอร์เซอร์วิส', 'TRANSFER'],
    ['2025-11-14', 'SPEAKER', 'ค่าวิทยากรอบรมการวัดและประเมินผลตามสภาพจริง', 12_000, 'D-ACAD', 'ผศ.ดร.วรรณา ประเมินดี', 'TRANSFER'],
    ['2025-12-12', 'ACTIVITY', 'ค่าจัดงานกีฬาสีประจำปี', 85_000, 'D-STUDENT', 'คณะกรรมการจัดงานกีฬาสี', 'CASH'],
    ['2026-01-09', 'ACTIVITY', 'ค่ากิจกรรมวันเด็กแห่งชาติ', 22_000, 'D-STUDENT', 'คณะกรรมการจัดงาน', 'CASH'],
    ['2026-01-22', 'ACTIVITY', 'ค่ายลูกเสือ-เนตรนารี ม.1–ม.3', 65_000, 'D-STUDENT', 'ค่ายลูกเสือวชิราวุธ', 'TRANSFER'],
    ['2026-02-06', 'ACTIVITY', 'ทัศนศึกษาประจำปี (รถบัส 6 คัน)', 120_000, 'D-STUDENT', 'บริษัท ทัวร์สบาย จำกัด', 'TRANSFER'],
    ['2026-02-20', 'SPEAKER', 'ค่าวิทยากรอบรมพัฒนาครูด้านจิตวิทยาเชิงบวก', 15_000, 'D-HR', 'อาจารย์สุพัตรา ใจดี', 'TRANSFER'],
    ['2026-03-10', 'REPAIR', 'ซ่อมปั๊มน้ำและระบบประปาอาคาร 3', 18_600, 'D-BUILDING', 'ร้านช่างประปาบริการ', 'CASH'],
    ['2026-03-24', 'OTHER', 'ค่าตรวจสุขภาพประจำปีบุคลากร', 48_000, 'D-HR', 'โรงพยาบาลกรุงเทพคริสเตียน', 'TRANSFER'],
    ['2026-04-08', 'REPAIR', 'ทาสีรั้วและปรับปรุงสนามเด็กเล่นช่วงปิดภาค', 96_000, 'D-BUILDING', 'ห้างหุ้นส่วนจำกัด ช่างดีการโยธา', 'TRANSFER'],
    ['2026-05-08', 'EDU_SUPPLY', 'สื่อการสอนและวัสดุวิทยาศาสตร์ ภาคเรียนที่ 1', 42_000, 'D-ACAD', 'บริษัท ไซน์เอ็ดดูเคชั่น จำกัด', 'TRANSFER'],
    ['2026-06-05', 'OTHER', 'ค่าเบี้ยประกันอุบัติเหตุนักเรียน ปีการศึกษา 2569', 140_000, 'D-STUDENT', 'บริษัท ไทยประกันภัย จำกัด (มหาชน)', 'TRANSFER'],
    ['2026-06-11', 'ACTIVITY', 'ค่าจัดพิธีไหว้ครู', 18_000, 'D-STUDENT', 'คณะกรรมการจัดงาน', 'CASH'],
    ['2026-06-26', 'SPEAKER', 'ค่าวิทยากรโครงการป้องกันยาเสพติด', 5_000, 'D-STUDENT', 'สถานีตำรวจนครบาลชนะสงคราม', 'CASH'],
    ['2026-07-24', 'ACTIVITY', 'กิจกรรมวันภาษาไทยแห่งชาติ', 12_000, 'D-ACAD', 'กลุ่มสาระภาษาไทย', 'CASH'],
    ['2026-08-14', 'ACTIVITY', 'ค่าจัดงานสัปดาห์วิทยาศาสตร์', 25_000, 'D-ACAD', 'กลุ่มสาระวิทยาศาสตร์', 'CASH'],
    ['2026-08-21', 'REPAIR', 'ซ่อมหลังคารั่วโรงอาหาร', 27_500, 'D-BUILDING', 'ห้างหุ้นส่วนจำกัด ช่างดีการโยธา', 'TRANSFER'],
    ['2026-09-04', 'SPEAKER', 'ค่าวิทยากรแนะแนวการศึกษาต่อ ม.6', 8_000, 'D-ACAD', 'อาจารย์ธนวัฒน์ แนะแนว', 'TRANSFER'],
    [today, 'REPAIR', 'เปลี่ยนหลอดไฟ LED ห้องประชุมใหญ่', 7_850, 'D-BUILDING', 'ร้านไฟฟ้ารุ่งเรือง', 'CASH'],
    ['2026-09-24', 'EDU_SUPPLY', 'จัดซื้อวัสดุสอบปลายภาค (กระดาษคำตอบ/หมึก)', 16_400, 'D-ACAD', 'ห้างหุ้นส่วนจำกัด เครื่องเขียนพานิช', 'CASH', 'APPROVED'],
    ['2026-09-28', 'ACTIVITY', 'ค่าจัดงานเกษียณอายุราชการและมุทิตาจิต', 35_000, 'D-HR', 'คณะกรรมการจัดงาน', 'TRANSFER', 'DRAFT'],
    ['2026-09-29', 'REPAIR', 'ซ่อมระบบเสียงหอประชุม', 22_000, 'D-BUILDING', 'ร้านซาวด์เซอร์วิส', 'TRANSFER', 'DRAFT'],
    [today, 'SPEAKER', 'ค่าวิทยากรอบรมการใช้ AI ในการจัดการเรียนรู้', 10_000, 'D-HR', 'ดร.ปกรณ์ ดิจิทัล', 'TRANSFER', 'DRAFT'],
    ['2026-09-18', 'OFFICE', 'จัดซื้อเครื่องพิมพ์สำนักงาน (ซ้ำกับใบสั่งซื้อเดิม)', 9_500, 'D-ADMIN', 'บริษัท ไอทีโซลูชั่น จำกัด', 'TRANSFER', 'CANCEL'],
  ];
  for (const [date, type, desc, amount, dept, payee, method, state] of oneOff) expense(date, type, desc, amount, dept, payee, method, state);

  // เจ้าหนี้ (ซื้อเชื่อ)
  const lunchRevenue = (semesterId: string) => db.studentFees.filter((f) => f.semester_id === semesterId && f.fee_type_id === 'F-LUNCH').reduce((s, f) => s + f.amount, 0);
  const feeRevenue = (semesterId: string, feeId: string) => db.studentFees.filter((f) => f.semester_id === semesterId && f.fee_type_id === feeId).reduce((s, f) => s + f.amount, 0);
  const aps: { vendor: string; date: string; days: number; desc: string; type: string; dept: string; amount: number; pay: [string, number][] }[] = [];
  const vendorNo = (date: string) => `IV${date.slice(2, 4)}${date.slice(5, 7)}-${between(100, 999)}`;
  for (const { y, m } of FY_MONTHS) {
    const date = ymd(y, m, 26);
    const label = `เดือน ${m}/${y + 543}`;
    const current = `${y}-${String(m).padStart(2, '0')}` === lastMonth;
    const due = addDays(date, 30);
    const paid: [string, number][] = current ? [] : [[minDate(due, addDays(today, -2)), 1]];
    aps.push({ vendor: 'V003', date, days: 30, desc: `ค่าจ้างเหมาทำความสะอาดอาคาร ${label}`, type: 'SERVICE', dept: 'D-BUILDING', amount: 58_000, pay: paid });
    aps.push({ vendor: 'V004', date, days: 30, desc: `ค่าจ้างเหมารักษาความปลอดภัย ${label}`, type: 'SERVICE', dept: 'D-BUILDING', amount: 64_000, pay: paid });
    const semester = [11, 12, 1, 2, 3].includes(m) ? 'AY-2568-2' : [5, 6, 7, 8, 9].includes(m) ? 'AY-2569-1' : null;
    if (semester) {
      const amount = Math.round((lunchRevenue(semester) * (0.66 + rand() * 0.1)) / 5 / 10) * 10;
      const late = `${y}-${String(m).padStart(2, '0')}` === '2026-08';
      if (amount > 0) {
        aps.push({ vendor: 'V005', date: ymd(y, m, 25), days: 30, desc: `วัตถุดิบอาหารกลางวันและอาหารว่าง ${label}`, type: 'FOOD', dept: 'D-SERVICE', amount, pay: current ? [] : late ? [[addDays(today, -5), 0.5]] : [[addDays(ymd(y, m, 25), 28), 1]] });
      }
    }
  }
  const books = Math.round(feeRevenue('AY-2569-1', 'F-BOOK') * 0.74);
  const uniforms = Math.round(feeRevenue('AY-2569-1', 'F-UNIFORM') * 0.68);
  aps.push(
    { vendor: 'V007', date: '2025-11-05', days: 45, desc: 'จัดซื้อโปรเจกเตอร์ห้องเรียน 8 เครื่อง', type: 'EDU_SUPPLY', dept: 'D-ACAD', amount: 96_000, pay: [['2025-12-18', 1]] },
    { vendor: 'V009', date: '2025-12-01', days: 30, desc: 'อุปกรณ์กีฬาสีและถ้วยรางวัล', type: 'ACTIVITY', dept: 'D-STUDENT', amount: 42_000, pay: [['2025-12-26', 1]] },
    { vendor: 'V006', date: '2026-01-15', days: 30, desc: 'วัสดุการศึกษา ภาคเรียนที่ 2/2568', type: 'EDU_SUPPLY', dept: 'D-ACAD', amount: 28_600, pay: [['2026-02-13', 1]] },
    { vendor: 'V008', date: '2026-04-10', days: 30, desc: 'ซ่อมแซมหลังคาอาคาร 2 ช่วงปิดภาคเรียน', type: 'REPAIR', dept: 'D-BUILDING', amount: 238_000, pay: [['2026-05-15', 1]] },
    { vendor: 'V001', date: '2026-04-25', days: 60, desc: 'หนังสือเรียนและแบบฝึกหัด ปีการศึกษา 2569', type: 'BOOK_COST', dept: 'D-ACAD', amount: books || 150_000, pay: [['2026-06-10', 0.5], ['2026-07-10', 0.5]] },
    { vendor: 'V002', date: '2026-04-28', days: 30, desc: 'ชุดนักเรียนและชุดพลศึกษา นักเรียนใหม่ 2569', type: 'BOOK_COST', dept: 'D-ACAD', amount: uniforms || 60_000, pay: [['2026-05-29', 1]] },
    { vendor: 'V007', date: '2026-05-12', days: 30, desc: 'ค่าบำรุงรักษาระบบเครือข่ายและลิขสิทธิ์ซอฟต์แวร์รายปี', type: 'SERVICE', dept: 'D-IT', amount: 145_000, pay: [['2026-06-12', 1]] },
    { vendor: 'V006', date: '2026-05-14', days: 30, desc: 'วัสดุการศึกษา ภาคเรียนที่ 1/2569', type: 'EDU_SUPPLY', dept: 'D-ACAD', amount: 34_800, pay: [['2026-06-15', 1]] },
    { vendor: 'V006', date: '2026-08-05', days: 30, desc: 'วัสดุสำนักงานและแฟ้มเอกสารงานทะเบียน', type: 'OFFICE', dept: 'D-ADMIN', amount: 18_900, pay: [] },
    { vendor: 'V009', date: '2026-09-02', days: 30, desc: 'อุปกรณ์กีฬาสำหรับการแข่งขันกีฬาจังหวัด', type: 'ACTIVITY', dept: 'D-STUDENT', amount: 36_500, pay: [] },
    { vendor: 'V008', date: '2026-09-15', days: 30, desc: 'ปรับปรุงห้องน้ำนักเรียนอาคาร 1', type: 'REPAIR', dept: 'D-BUILDING', amount: 84_000, pay: [[today, 0.4]] },
  );
  for (const a of aps.filter((x) => x.date <= today).sort((x, y) => x.date.localeCompare(y.date))) {
    const row = recordApInvoice(db, { vendor_id: a.vendor, invoice_no: vendorNo(a.date), invoice_date: a.date, due_date: addDays(a.date, a.days), description: a.desc, expense_type: a.type, department_id: a.dept, total_amount: a.amount }, by, at(a.date));
    for (const [date, share] of a.pay) {
      if (date > today) continue;
      const amount = share >= 1 ? outstanding(row) : Math.min(outstanding(row), round2(row.total_amount * share));
      payAp(db, { ap_invoice_id: row.ap_invoice_id, amount, date, method: 'TRANSFER', ref_no: `TRF${date.replaceAll('-', '')}${between(1000, 9999)}` }, by, at(date));
    }
  }

  // ลูกหนี้อื่น
  const ars: { customer: string; desc: string; type: string; date: string; days: number; amount: number; pay: [string, number][] }[] = [
    { customer: 'บริษัท เอบีซี อินเตอร์เนชั่นแนล จำกัด', desc: 'ค่าเช่าหอประชุมจัดสัมมนาประจำปี', type: 'RENT', date: '2025-12-06', days: 30, amount: 45_000, pay: [['2026-01-08', 1]] },
    { customer: 'โรงเรียนบ้านหนองบัว', desc: 'ค่าจัดอบรมครูตามสัญญาความร่วมมือทางวิชาการ', type: 'TRAINING', date: '2026-02-20', days: 30, amount: 120_000, pay: [['2026-03-25', 1]] },
    { customer: 'ชมรมผู้สูงอายุชุมชนบางลำพู', desc: 'ค่าเช่าลานกิจกรรมจัดงานประจำปี', type: 'RENT', date: '2026-03-01', days: 15, amount: 8_000, pay: [['2026-03-12', 1]] },
    { customer: 'สมาคมกีฬาจังหวัด', desc: 'ค่าเช่าโรงยิมจัดการแข่งขันวอลเลย์บอล', type: 'RENT', date: '2026-06-14', days: 30, amount: 28_000, pay: [['2026-07-20', 0.5]] },
    { customer: 'บริษัท สยามเอ็ดดูเทค จำกัด', desc: 'ค่าเช่าอาคารเรียนเป็นสนามสอบวัดความรู้', type: 'RENT', date: '2026-08-23', days: 30, amount: 36_000, pay: [] },
    { customer: 'มหาวิทยาลัยราชภัฏพระนคร', desc: 'ค่าจัดอบรมนักศึกษาฝึกประสบการณ์วิชาชีพครู', type: 'TRAINING', date: '2026-09-12', days: 30, amount: 64_000, pay: [] },
  ];
  for (const a of ars) {
    const row = recordArInvoice(db, { customer_name: a.customer, description: a.desc, income_type: a.type, invoice_date: a.date, due_date: addDays(a.date, a.days), amount: a.amount }, by, at(a.date));
    for (const [date, share] of a.pay) receiveAr(db, { ar_invoice_id: row.ar_invoice_id, amount: round2(row.amount * share), date, method: 'TRANSFER' }, by, at(date));
  }

  // เงินเดือน ภาษี ประกันสังคม
  for (const { y, m } of FY_MONTHS) {
    const end = monthEnd(y, m);
    if (end.slice(0, 7) > lastMonth) break;
    generatePayroll(db, y, m);
    for (const p of db.payrolls) {
      if (p.pay_year !== y || p.pay_month !== m) continue;
      if (OVERTIME_STAFF.has(p.personnel_id)) p.overtime = between(150, 420) * 10;
      recalcPayroll(p, db.employees.find((e) => e.personnel_id === p.personnel_id));
      p.status = 'APPROVED';
    }
    if (end.slice(0, 7) === lastMonth) continue;
    payPayroll(db, y, m, end, by, `${end}T15:00:00`);
    const remitDate = ymd(m === 12 ? y + 1 : y, (m % 12) + 1, 7);
    if (remitDate <= today) remitPayroll(db, y, m, remitDate, by, `${remitDate}T10:00:00`);
  }

  // รายการปรับปรุง: ค่าเสื่อมราคา ชำระเงินกู้ ซื้อครุภัณฑ์
  for (const { y, m } of FY_MONTHS) {
    const end = monthEnd(y, m);
    if (end.slice(0, 7) >= lastMonth) break;
    postJournal(db, {
      date: end,
      description: `บันทึกค่าเสื่อมราคาอาคารและครุภัณฑ์ ประจำเดือน ${m}/${y + 543}`,
      source: 'MANUAL',
      lines: [
        { account: ACC.DEPRECIATION, debit: 220_000 },
        { account: ACC.ACC_DEPRECIATION, credit: 220_000 },
      ],
      by,
      now: `${end}T17:00:00`,
    });
  }
  for (const date of ['2025-12-26', '2026-03-27', '2026-06-26', '2026-09-25']) {
    if (date > today) continue;
    const interest = between(40, 46) * 1000;
    postJournal(db, {
      date,
      description: 'ผ่อนชำระเงินกู้ยืมระยะยาวและดอกเบี้ยรายไตรมาส',
      source: 'MANUAL',
      lines: [
        { account: ACC.LOAN, debit: 250_000, memo: 'เงินต้น' },
        { account: '5901', debit: interest, memo: 'ดอกเบี้ยจ่าย' },
        { account: ACC.BANK_CURRENT, credit: 250_000 + interest },
      ],
      by,
      now: at(date),
    });
  }
  postJournal(db, {
    date: '2026-04-18',
    description: 'ซื้อเครื่องปรับอากาศห้องเรียน 12 เครื่อง (บันทึกเป็นครุภัณฑ์)',
    source: 'MANUAL',
    lines: [
      { account: ACC.EQUIPMENT, debit: 420_000 },
      { account: ACC.BANK_CURRENT, credit: 420_000 },
    ],
    by,
    now: at('2026-04-18'),
  });
  depositCash(db, today, by);

  summarizeTax(db, 2568, at(today));
  summarizeTax(db, 2569, at(today));
  seedWorkflow(db, today, at);
  renumber(db);
  const fy = db.fiscalYears.find((f) => f.fiscal_year_id === 'FY-2569');
  if (fy) fy.closed_through = monthEnd(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1).slice(0, 7);
  return db;
}

interface Rng {
  rand: () => number;
  between: (a: number, b: number) => number;
  pick: <T>(items: readonly T[]) => T;
  at: (date: string) => string;
}

const METHOD_WEIGHTS: [PaymentMethod, number][] = [
  ['TRANSFER', 0.3],
  ['PROMPTPAY', 0.25],
  ['QR', 0.15],
  ['CASH', 0.15],
  ['INTERNET_BANKING', 0.1],
  ['CREDIT_CARD', 0.05],
];

/** Fee assignment, invoices and parent payments for semesters 2/2568 and 1/2569. */
function seedStudentBilling(db: FinanceDb, reg: AdmissionDb, today: string, { rand, between, pick, at }: Rng): void {
  const by = FINANCE_OFFICER;
  const term2 = yearRow(reg, '2568', 2);
  const term1 = yearRow(reg, '2569', 1);
  if (!term1) return;
  const current = placements(reg, '2569');
  if (!current.length) return;

  const previousLevel = new Map(reg.mGradeLevel.filter((l) => l.next_level_code).map((l) => [l.next_level_code!, l]));
  const returning: Placement[] = current.flatMap((p) => {
    const prev = previousLevel.get(p.level_code);
    return !p.isNew && prev ? [{ ...p, level_code: prev.level_code, stage: prev.stage, isNew: false }] : [];
  });
  const firstUpper = [...reg.mGradeLevel].filter((l) => l.stage === 'UPPER_SECONDARY').sort((a, b) => a.seq - b.seq)[0]?.level_code;

  const bus = new Set(current.filter((p) => hashRand(`${p.student_id}-bus`) < 0.24).map((p) => p.student_id));

  // ทุนการศึกษาและส่วนลด
  const shuffled = [...current].sort((a, b) => hashRand(`${a.student_id}-sc`) - hashRand(`${b.student_id}-sc`));
  const plan: [string, number, (p: Placement) => boolean][] = [
    ['SC-MERIT', 10, (p) => p.stage !== 'KINDERGARTEN'],
    ['SC-NEED', 12, () => true],
    ['SC-SPORT', 6, (p) => p.stage === 'LOWER_SECONDARY' || p.stage === 'UPPER_SECONDARY'],
    ['SC-ALUMNI', 5, () => true],
    ['DC-SIBLING', Math.round(current.length * 0.08), () => true],
    ['DC-STAFF', 6, () => true],
  ];
  const taken = new Set<string>();
  const returningIds = new Set(returning.map((p) => p.student_id));
  for (const [scholarshipId, count, eligible] of plan) {
    let n = 0;
    for (const p of shuffled) {
      if (n >= count) break;
      if (taken.has(p.student_id) || !eligible(p)) continue;
      taken.add(p.student_id);
      n++;
      const row = (year: string, approve: string) => ({
        student_scholarship_id: `SS-${year}-${p.student_id}`,
        student_id: p.student_id,
        scholarship_id: scholarshipId,
        academic_year: year,
        approve_date: approve,
        approved_by: 'คณะกรรมการพิจารณาทุนการศึกษา',
        status: 'ACTIVE' as const,
        remark: '',
      });
      db.studentScholarships.push(row('2569', '2026-04-10'));
      if (returningIds.has(p.student_id)) db.studentScholarships.push(row('2568', '2025-05-09'));
    }
  }
  for (const p of current) {
    if (p.isNew || p.level_code !== firstUpper || taken.has(p.student_id)) continue;
    db.studentScholarships.push({ student_scholarship_id: `SS-2569-${p.student_id}`, student_id: p.student_id, scholarship_id: 'DC-CONTINUE', academic_year: '2569', approve_date: '2026-03-20', approved_by: 'ฝ่ายการเงิน', status: 'ACTIVE', remark: 'ศึกษาต่อ ม.4 โรงเรียนเดิม' });
  }
  const revoked = db.studentScholarships.find((s) => s.scholarship_id === 'SC-NEED' && s.academic_year === '2568');
  if (revoked) {
    revoked.status = 'REVOKED';
    revoked.remark = 'ผู้ปกครองขอสละสิทธิ์ ฐานะทางบ้านดีขึ้น';
  }

  const payment = (invoiceId: string, amount: number, date: string) => {
    let r = rand();
    const method = METHOD_WEIGHTS.find(([, w]) => (r -= w) < 0)?.[0] ?? 'TRANSFER';
    const bank = method === 'CASH' ? '' : pick(BANKS);
    const ref =
      method === 'CASH' ? '' : method === 'CREDIT_CARD' ? `APPR${between(100000, 999999)}` : method === 'QR' || method === 'PROMPTPAY' ? `QR${date.replaceAll('-', '')}${between(100000, 999999)}` : `${date.replaceAll('-', '')}${between(100000, 999999)}`;
    return receivePayment(db, { invoice_id: invoiceId, amount, method, date, bank_name: bank, ref_no: ref, by }, at(date));
  };
  const cap = (date: string) => minDate(date, addDays(today, -1));

  const bill = (term: NonNullable<typeof term2>, people: Placement[] | undefined, invoiceDate: string, dueDate: string) => {
    generateStudentFees(db, reg, term, { subscribers: bus, people });
    createInvoices(db, term, { invoiceDate, dueDate, now: `${invoiceDate}T09:00:00` });
    const ids = db.invoices.filter((i) => i.semester_id === term.academic_year_id).map((i) => i.invoice_id);
    issueInvoices(db, ids, by, `${invoiceDate}T10:00:00`);
    const sentAt = `${addDays(invoiceDate, 1)}T09:30:00`;
    sendInvoices(db, ids.filter((id) => hashRand(id) < 0.6), 'LINE', sentAt);
    sendInvoices(db, ids.filter((id) => hashRand(id) >= 0.6), 'EMAIL', sentAt);
    return db.invoices.filter((i) => i.semester_id === term.academic_year_id);
  };

  if (term2 && returning.length) {
    const due = '2025-11-15';
    const invoices = bill(term2, returning, '2025-10-15', due);
    let cancelled = false;
    for (const inv of invoices) {
      const r = rand();
      if (r < 0.8) payment(inv.invoice_id, inv.total_amount, addDays('2025-10-17', between(0, 28)));
      else if (r < 0.9) payment(inv.invoice_id, inv.total_amount, cap(addDays(due, between(5, 75))));
      else if (r < 0.96) {
        const part = round2(inv.total_amount / 3);
        payment(inv.invoice_id, part, addDays(due, -3));
        payment(inv.invoice_id, part, addDays(due, 30));
        payment(inv.invoice_id, outstanding(inv), addDays(due, 60));
      } else if (r < 0.985) payment(inv.invoice_id, round2(inv.total_amount / 2), addDays(due, between(5, 20)));
      else if (!cancelled) {
        cancelInvoice(db, inv.invoice_id, 'นักเรียนย้ายสถานศึกษาก่อนเปิดภาคเรียนที่ 2', by, '2025-11-20T11:00:00');
        cancelled = true;
      }
    }
  }

  const due = '2026-05-31';
  const invoices = bill(term1, undefined, '2026-04-20', due);
  let voided = false;
  for (const inv of invoices) {
    const r = rand();
    if (r < 0.7) {
      const receipt = payment(inv.invoice_id, inv.total_amount, addDays('2026-04-22', between(0, 38)));
      if (!voided && receipt.payment_method === 'TRANSFER') {
        voided = true;
        voidReceipt(db, receipt.receipt_id, 'ยอดโอนไม่ตรงกับใบแจ้งหนี้ ออกใบเสร็จใหม่', by, `${receipt.payment_date}T16:00:00`);
        payment(inv.invoice_id, inv.total_amount - inv.paid_amount, receipt.payment_date);
      }
    } else if (r < 0.8) payment(inv.invoice_id, inv.total_amount, cap(addDays(due, between(5, 110))));
    else if (r < 0.88) {
      const part = round2(inv.total_amount / 3);
      payment(inv.invoice_id, part, addDays(due, -5));
      payment(inv.invoice_id, part, addDays(due, 31));
      payment(inv.invoice_id, outstanding(inv), addDays(due, 62));
    } else if (r < 0.94) payment(inv.invoice_id, round2(inv.total_amount * 0.4), addDays(due, between(-3, 20)));
    else if (r >= 0.975) payment(inv.invoice_id, inv.total_amount, today);
  }
}

/** Month-end: deposit cash on hand above a 50,000 baht float into the savings account. */
function depositCash(db: FinanceDb, today: string, by: string): void {
  const cashId = `AC-${ACC.CASH}`;
  for (const { y, m } of FY_MONTHS) {
    const end = monthEnd(y, m);
    if (end >= today) break;
    const ids = new Set(db.journals.filter((j) => j.journal_date <= end).map((j) => j.journal_id));
    let balance = 0;
    for (const d of db.journalDetails) if (d.account_id === cashId && ids.has(d.journal_id)) balance += d.debit_amount - d.credit_amount;
    const amount = Math.floor((balance - 50_000) / 1000) * 1000;
    if (amount <= 0) continue;
    postJournal(db, {
      date: end,
      description: `นำเงินสดฝากธนาคาร ประจำเดือน ${m}/${y + 543}`,
      source: 'MANUAL',
      lines: [
        { account: ACC.BANK, debit: amount },
        { account: ACC.CASH, credit: amount },
      ],
      by,
      now: `${end}T16:30:00`,
    });
  }
}

/** Sample rows for slips, refunds, installments, petty cash, vouchers and budget requests. */
function seedWorkflow(db: FinanceDb, today: string, at: (date: string) => string): void {
  const by = FINANCE_OFFICER;
  const open = db.invoices.find((i) => i.status === 'PENDING' && i.paid_amount === 0 && i.total_amount > 0);
  if (open) splitInstallments(db, open.invoice_id, 4, open.due_date, by, at('2026-09-08'));

  const slipInv = db.invoices.find((i) => i.invoice_id !== open?.invoice_id && (i.status === 'PENDING' || i.status === 'PARTIAL') && outstanding(i) > 500);
  if (slipInv) {
    submitSlip(db, {
      invoice_id: slipInv.invoice_id,
      student_id: slipInv.student_id,
      bank_name: 'ธนาคารกสิกรไทย',
      account_no: '012-3-45678-9',
      transfer_date: '2026-09-18',
      transfer_time: '09:41',
      amount: Math.min(5000, outstanding(slipInv)),
      ref_no: 'SLIP2569091801',
      slip_file: 'slip-kbank.jpg',
    });
  }

  const receipt = db.receipts.find((r) => r.status === 'ISSUED' && r.payment_date <= '2026-08-01' && r.applied_amount >= 2000);
  if (receipt) {
    const row = requestRefund(db, {
      receipt_id: receipt.receipt_id,
      amount: 500,
      reason: 'ชำระเกินจากส่วนลดที่อนุมัติภายหลัง',
      bank_account: '123-4-56789-0 ธนาคารกรุงไทย',
      close_debt: false,
      by,
      now: at('2026-09-20'),
    });
    approveRefund(db, row.refund_id, FINANCE_APPROVER, at('2026-09-21'));
    payRefund(db, row.refund_id, '2026-09-22', by, at('2026-09-22'));
  }

  const creditInv = db.invoices.find((i) => i.invoice_id !== slipInv?.invoice_id && (i.status === 'PENDING' || i.status === 'PARTIAL') && outstanding(i) >= 800);
  if (creditInv) {
    receivePayment(db, {
      invoice_id: creditInv.invoice_id,
      amount: round2(outstanding(creditInv) + 350),
      method: 'PROMPTPAY',
      date: '2026-09-23',
      bank_name: 'ธนาคารไทยพาณิชย์',
      ref_no: 'PP2569092301',
      by,
    }, at('2026-09-23'));
  }

  openPetty(db, 'PC-MAIN', 20_000, '2026-09-02', by, at('2026-09-02'));
  spendPetty(db, { fund_id: 'PC-MAIN', date: '2026-09-10', description: 'ซื้อปากกาและกระดาษสำนักงาน', amount: 480, expense_type: 'OFFICE', department_id: 'D-ADMIN', by, now: at('2026-09-10') });

  const voucher = newVoucher(db, {
    voucher_date: '2026-09-12',
    payee: 'ห้างหุ้นส่วนจำกัด เครื่องเขียนพานิช',
    description: 'ซื้อกระดาษ A4 100 รีม',
    department_id: 'D-ADMIN',
    expense_type: 'OFFICE',
    base_amount: 12_000,
    discount_amount: 0,
    vat_amount: 840,
    wht_amount: 360,
    payment_method: 'TRANSFER',
  });
  approveVoucher(db, voucher.voucher_id, FINANCE_APPROVER, at('2026-09-12'));
  payVoucher(db, voucher.voucher_id, '2026-09-12', by, at('2026-09-12'));

  const request = newBudgetRequest(db, {
    fiscal_year_id: 'FY-2569',
    department_id: 'D-IT',
    project: 'ห้องคอมพิวเตอร์',
    category: 'ครุภัณฑ์',
    description: 'จัดซื้อคอมพิวเตอร์ห้องปฏิบัติการ 10 เครื่อง',
    amount: 180_000,
    request_date: '2026-09-15',
    requested_by: 'งานเทคโนโลยีสารสนเทศ',
  });
  advanceBudgetRequest(db, request.request_id, 'NEXT', 'งานเทคโนโลยีสารสนเทศ', at('2026-09-15'));
  advanceBudgetRequest(db, request.request_id, 'NEXT', 'หัวหน้าฝ่าย', at('2026-09-16'));
  advanceBudgetRequest(db, request.request_id, 'NEXT', FINANCE_APPROVER, at('2026-09-17'));

  const late = db.invoices.find((i) => (i.status === 'PENDING' || i.status === 'PARTIAL') && i.due_date < today);
  if (late) writeNotice(db, { student_id: late.student_id, channel: 'LINE', topic: 'OVERDUE', message: `ค่าเทอม ${late.invoice_no} เกินกำหนดชำระแล้ว`, date: today });
}

/** Seeding posts documents grouped by type; renumber journals, receipts and expenses in date order. */
function renumber(db: FinanceDb): void {
  const reset = (prefix: string) => {
    for (const key of Object.keys(db.meta.counters)) if (key.startsWith(prefix) && /^\d{4}$/.test(key.slice(prefix.length))) delete db.meta.counters[key];
  };
  const order = new Map(db.journals.map((j, i) => [j.journal_id, i]));
  db.journals.sort((a, b) => a.journal_date.localeCompare(b.journal_date) || a.created_at.localeCompare(b.created_at) || order.get(a.journal_id)! - order.get(b.journal_id)!);
  reset('JV');
  const journalNo = new Map<string, string>();
  for (const j of db.journals) {
    const no = docNo(db, 'JV', j.journal_date);
    journalNo.set(j.journal_no, no);
    j.journal_no = no;
  }
  for (const j of db.journals) {
    if (j.source === 'REVERSAL') j.description = j.description.replace(/JV\d{4}-\d{5}/, (old) => journalNo.get(old) ?? old);
  }

  const refNo = new Map<string, string>();
  db.receipts.sort((a, b) => a.payment_date.localeCompare(b.payment_date));
  reset('RC');
  for (const r of db.receipts) {
    r.receipt_no = docNo(db, 'RC', r.payment_date);
    refNo.set(r.receipt_id, r.receipt_no);
  }
  db.expenses.sort((a, b) => a.expense_date.localeCompare(b.expense_date));
  reset('EX');
  for (const e of db.expenses) {
    e.expense_no = docNo(db, 'EX', e.expense_date, 4);
    refNo.set(e.expense_id, e.expense_no);
  }
  for (const j of db.journals) {
    const no = j.ref_id ? refNo.get(j.ref_id) : undefined;
    if (no) j.ref_no = no;
  }
}
