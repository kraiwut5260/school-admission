import type { Option } from '../master-data';
import type {
  AccountType,
  ApStatus,
  ExpenseStatus,
  FeeCategory,
  FeeFrequency,
  FiscalYearStatus,
  FnAccount,
  FnTableKey,
  InvoiceDisplayStatus,
  JournalSource,
  PaymentMethod,
  PayrollStatus,
} from './models';

export const FINANCE_VERSION = 3;

/** Recorded as created_by / approved_by for actions taken from the finance console. */
export const FINANCE_OFFICER = 'เจ้าหน้าที่การเงิน';
export const FINANCE_APPROVER = 'ผู้อำนวยการ';

export const ACCOUNT_TYPES: (Option<AccountType> & { normal: 'DEBIT' | 'CREDIT'; tone: string })[] = [
  { value: 'ASSET', label: 'สินทรัพย์', normal: 'DEBIT', tone: 'bg-sky-100 text-sky-800' },
  { value: 'LIABILITY', label: 'หนี้สิน', normal: 'CREDIT', tone: 'bg-amber-100 text-amber-800' },
  { value: 'EQUITY', label: 'ส่วนของเจ้าของ', normal: 'CREDIT', tone: 'bg-violet-100 text-violet-800' },
  { value: 'REVENUE', label: 'รายได้', normal: 'CREDIT', tone: 'bg-emerald-100 text-emerald-800' },
  { value: 'EXPENSE', label: 'ค่าใช้จ่าย', normal: 'DEBIT', tone: 'bg-red-100 text-red-800' },
];

export const NORMAL_SIDE = Object.fromEntries(ACCOUNT_TYPES.map((t) => [t.value, t.normal])) as Record<AccountType, 'DEBIT' | 'CREDIT'>;

/** Account codes the posting engine refers to. */
export const ACC = {
  CASH: '1101',
  PETTY: '1104',
  BANK: '1102',
  BANK_CURRENT: '1103',
  AR_STUDENT: '1201',
  AR_OTHER: '1202',
  VAT: '1402',
  INVENTORY: '1301',
  LAND: '1501',
  BUILDING: '1502',
  EQUIPMENT: '1503',
  VEHICLE: '1504',
  ACC_DEPRECIATION: '1509',
  AP: '2101',
  WHT_PAYABLE: '2102',
  SSO_PAYABLE: '2103',
  LOAN: '2301',
  CAPITAL: '3101',
  RETAINED: '3201',
  SALARY: '5101',
  OVERTIME: '5102',
  ALLOWANCE: '5103',
  SSO_EXPENSE: '5104',
  SCHOLARSHIP: '5401',
  DEPRECIATION: '5501',
} as const;

const A = (code: string, name: string, type: AccountType, is_cash = false): FnAccount => ({
  account_id: `AC-${code}`,
  account_code: code,
  account_name: name,
  account_type: type,
  is_cash,
  status: 'ACTIVE',
});

export const DEFAULT_ACCOUNTS: FnAccount[] = [
  A('1101', 'เงินสด', 'ASSET', true),
  A('1104', 'เงินสดย่อย', 'ASSET', true),
  A('1102', 'เงินฝากธนาคาร - ออมทรัพย์', 'ASSET', true),
  A('1103', 'เงินฝากธนาคาร - กระแสรายวัน', 'ASSET', true),
  A('1201', 'ลูกหนี้ค่าธรรมเนียมการศึกษา', 'ASSET'),
  A('1202', 'ลูกหนี้อื่น', 'ASSET'),
  A('1301', 'วัสดุคงคลัง', 'ASSET'),
  A('1401', 'ค่าใช้จ่ายจ่ายล่วงหน้า', 'ASSET'),
  A('1402', 'ภาษีซื้อ', 'ASSET'),
  A('1501', 'ที่ดิน', 'ASSET'),
  A('1502', 'อาคารและสิ่งปลูกสร้าง', 'ASSET'),
  A('1503', 'ครุภัณฑ์การศึกษา', 'ASSET'),
  A('1504', 'ยานพาหนะ', 'ASSET'),
  A('1509', 'ค่าเสื่อมราคาสะสม', 'ASSET'),
  A('2101', 'เจ้าหนี้การค้า', 'LIABILITY'),
  A('2102', 'ภาษีเงินได้หัก ณ ที่จ่ายค้างจ่าย', 'LIABILITY'),
  A('2103', 'เงินสมทบประกันสังคมค้างจ่าย', 'LIABILITY'),
  A('2104', 'ค่าใช้จ่ายค้างจ่าย', 'LIABILITY'),
  A('2201', 'รายได้รับล่วงหน้า', 'LIABILITY'),
  A('2301', 'เงินกู้ยืมระยะยาว', 'LIABILITY'),
  A('3101', 'ทุนสถานศึกษา', 'EQUITY'),
  A('3201', 'รายได้สูงกว่าค่าใช้จ่ายสะสม', 'EQUITY'),
  A('4101', 'รายได้ค่าเล่าเรียน', 'REVENUE'),
  A('4102', 'รายได้ค่าหนังสือและอุปกรณ์', 'REVENUE'),
  A('4103', 'รายได้ค่าชุดนักเรียน', 'REVENUE'),
  A('4104', 'รายได้ค่ากิจกรรม', 'REVENUE'),
  A('4105', 'รายได้ค่ารถรับส่ง', 'REVENUE'),
  A('4106', 'รายได้ค่าอาหารกลางวัน', 'REVENUE'),
  A('4107', 'รายได้ค่าธรรมเนียมอื่น', 'REVENUE'),
  A('4201', 'เงินอุดหนุนจากรัฐ', 'REVENUE'),
  A('4202', 'รายได้ค่าเช่าสถานที่', 'REVENUE'),
  A('4203', 'รายได้จากการบริจาค', 'REVENUE'),
  A('4204', 'รายได้จากการจัดกิจกรรม', 'REVENUE'),
  A('4205', 'รายได้จากการจัดอบรม', 'REVENUE'),
  A('4206', 'ดอกเบี้ยรับ', 'REVENUE'),
  A('4209', 'รายได้อื่น', 'REVENUE'),
  A('5101', 'เงินเดือน', 'EXPENSE'),
  A('5102', 'ค่าล่วงเวลา', 'EXPENSE'),
  A('5103', 'ค่าตอบแทนและเงินประจำตำแหน่ง', 'EXPENSE'),
  A('5104', 'เงินสมทบประกันสังคม', 'EXPENSE'),
  A('5201', 'ค่าไฟฟ้า', 'EXPENSE'),
  A('5202', 'ค่าน้ำประปา', 'EXPENSE'),
  A('5203', 'ค่าโทรศัพท์และอินเทอร์เน็ต', 'EXPENSE'),
  A('5301', 'ค่าซ่อมแซมและบำรุงรักษา', 'EXPENSE'),
  A('5302', 'ค่าจ้างวิทยากร', 'EXPENSE'),
  A('5303', 'ค่าวัสดุการศึกษา', 'EXPENSE'),
  A('5304', 'ค่าวัสดุสำนักงาน', 'EXPENSE'),
  A('5305', 'ค่าวัตถุดิบอาหารกลางวัน', 'EXPENSE'),
  A('5306', 'ค่าเชื้อเพลิงและบำรุงรักษายานพาหนะ', 'EXPENSE'),
  A('5307', 'ค่าจัดกิจกรรมนักเรียน', 'EXPENSE'),
  A('5308', 'ต้นทุนหนังสือและชุดนักเรียน', 'EXPENSE'),
  A('5309', 'ค่าจ้างเหมาบริการ', 'EXPENSE'),
  A('5401', 'ทุนการศึกษาและส่วนลด', 'EXPENSE'),
  A('5501', 'ค่าเสื่อมราคา', 'EXPENSE'),
  A('5901', 'ค่าใช้จ่ายอื่น', 'EXPENSE'),
];

export const FEE_CATEGORIES: (Option<FeeCategory> & { account: string; icon: string })[] = [
  { value: 'TUITION', label: 'ค่าเล่าเรียน', account: '4101', icon: 'lucideGraduationCap' },
  { value: 'BOOK', label: 'ค่าหนังสือ/อุปกรณ์', account: '4102', icon: 'lucideBookOpen' },
  { value: 'UNIFORM', label: 'ค่าชุดนักเรียน', account: '4103', icon: 'lucideUser' },
  { value: 'ACTIVITY', label: 'ค่ากิจกรรม', account: '4104', icon: 'lucideTrophy' },
  { value: 'TRANSPORT', label: 'ค่ารถรับส่ง', account: '4105', icon: 'lucideBus' },
  { value: 'LUNCH', label: 'ค่าอาหารกลางวัน', account: '4106', icon: 'lucideStore' },
  { value: 'OTHER', label: 'ค่าธรรมเนียมอื่น', account: '4107', icon: 'lucideReceipt' },
];

export const FEE_FREQUENCIES: Option<FeeFrequency>[] = [
  { value: 'ONCE', label: 'ครั้งเดียว / เฉพาะกิจ' },
  { value: 'MONTHLY', label: 'รายเดือน (เรียกเก็บทุกภาค)' },
  { value: 'TERM', label: 'รายเทอม' },
  { value: 'YEAR', label: 'รายปี (ภาคเรียนที่ 1)' },
  { value: 'ENTRY', label: 'แรกเข้าเท่านั้น' },
];

export const INVOICE_STATUSES: (Option<InvoiceDisplayStatus> & { tone: string })[] = [
  { value: 'DRAFT', label: 'ร่าง', tone: 'bg-slate-100 text-slate-700' },
  { value: 'PENDING', label: 'รอชำระ', tone: 'bg-amber-100 text-amber-800' },
  { value: 'PARTIAL', label: 'ชำระบางส่วน', tone: 'bg-sky-100 text-sky-800' },
  { value: 'PAID', label: 'ชำระแล้ว', tone: 'bg-emerald-100 text-emerald-800' },
  { value: 'OVERDUE', label: 'เกินกำหนด', tone: 'bg-red-100 text-red-800' },
  { value: 'CANCEL', label: 'ยกเลิก', tone: 'bg-red-100 text-red-700' },
  { value: 'REFUNDED', label: 'คืนเงินแล้ว', tone: 'bg-violet-100 text-violet-800' },
];

export const PAYMENT_METHODS: (Option<PaymentMethod> & { account: string; icon: string })[] = [
  { value: 'CASH', label: 'เงินสด', account: ACC.CASH, icon: 'lucideBanknote' },
  { value: 'TRANSFER', label: 'โอนเงิน', account: ACC.BANK, icon: 'lucideArrowRightLeft' },
  { value: 'QR', label: 'QR Payment', account: ACC.BANK, icon: 'lucideQrCode' },
  { value: 'PROMPTPAY', label: 'PromptPay', account: ACC.BANK, icon: 'lucideSmartphone' },
  { value: 'CREDIT_CARD', label: 'บัตรเครดิต', account: ACC.BANK, icon: 'lucideCreditCard' },
  { value: 'DEBIT_CARD', label: 'บัตรเดบิต', account: ACC.BANK, icon: 'lucideCreditCard' },
  { value: 'INTERNET_BANKING', label: 'Mobile Banking', account: ACC.BANK, icon: 'lucideSmartphone' },
  { value: 'GATEWAY', label: 'Payment Gateway', account: ACC.BANK, icon: 'lucideGlobe' },
  { value: 'COUNTER', label: 'Counter Service', account: ACC.BANK, icon: 'lucideStore' },
];

export const BANKS = ['ธนาคารกรุงไทย', 'ธนาคารกสิกรไทย', 'ธนาคารไทยพาณิชย์', 'ธนาคารกรุงเทพ', 'ธนาคารกรุงศรีอยุธยา', 'ธนาคารออมสิน', 'ธนาคารทหารไทยธนชาต'];

/** The school's own collection account, printed on invoices. */
export const SCHOOL_BANK = { bank: 'ธนาคารกรุงไทย', branch: 'สาขาถนนราชดำเนิน', account_no: '123-4-56789-0', promptpay: '0994000123456' };

export const INCOME_TYPES: (Option<string> & { account: string })[] = [
  { value: 'SUBSIDY', label: 'เงินอุดหนุนจากรัฐ', account: '4201' },
  { value: 'RENT', label: 'ค่าเช่าสถานที่', account: '4202' },
  { value: 'DONATION', label: 'เงินบริจาค', account: '4203' },
  { value: 'EVENT', label: 'รายได้กิจกรรม', account: '4204' },
  { value: 'TRAINING', label: 'รายได้อบรม', account: '4205' },
  { value: 'INTEREST', label: 'ดอกเบี้ยรับ', account: '4206' },
  { value: 'OTHER', label: 'รายได้อื่น', account: '4209' },
];

export const EXPENSE_TYPES: (Option<string> & { account: string })[] = [
  { value: 'ELECTRIC', label: 'ค่าไฟฟ้า', account: '5201' },
  { value: 'WATER', label: 'ค่าน้ำประปา', account: '5202' },
  { value: 'PHONE', label: 'ค่าโทรศัพท์/อินเทอร์เน็ต', account: '5203' },
  { value: 'REPAIR', label: 'ค่าซ่อมบำรุง', account: '5301' },
  { value: 'SPEAKER', label: 'ค่าจ้างวิทยากร', account: '5302' },
  { value: 'EDU_SUPPLY', label: 'ค่าวัสดุการศึกษา', account: '5303' },
  { value: 'OFFICE', label: 'ค่าวัสดุสำนักงาน', account: '5304' },
  { value: 'FOOD', label: 'ค่าวัตถุดิบอาหารกลางวัน', account: '5305' },
  { value: 'FUEL', label: 'ค่าน้ำมัน/บำรุงรักษารถ', account: '5306' },
  { value: 'ACTIVITY', label: 'ค่าจัดกิจกรรมนักเรียน', account: '5307' },
  { value: 'BOOK_COST', label: 'ต้นทุนหนังสือ/ชุดนักเรียน', account: '5308' },
  { value: 'SERVICE', label: 'ค่าจ้างเหมาบริการ', account: '5309' },
  { value: 'OTHER', label: 'ค่าใช้จ่ายอื่น', account: '5901' },
];

export const EXPENSE_STATUSES: (Option<ExpenseStatus> & { tone: string })[] = [
  { value: 'DRAFT', label: 'คำขอเบิก', tone: 'bg-slate-100 text-slate-700' },
  { value: 'HEAD', label: 'หัวหน้าอนุมัติแล้ว', tone: 'bg-sky-100 text-sky-800' },
  { value: 'FINANCE', label: 'การเงินตรวจแล้ว', tone: 'bg-violet-100 text-violet-800' },
  { value: 'APPROVED', label: 'ผู้บริหารอนุมัติ รอจ่าย', tone: 'bg-amber-100 text-amber-800' },
  { value: 'PAID', label: 'จ่ายแล้ว', tone: 'bg-emerald-100 text-emerald-800' },
  { value: 'CANCEL', label: 'ยกเลิก', tone: 'bg-red-100 text-red-700' },
];

export const AP_STATUSES: (Option<ApStatus> & { tone: string })[] = [
  { value: 'UNPAID', label: 'ค้างชำระ', tone: 'bg-amber-100 text-amber-800' },
  { value: 'PARTIAL', label: 'ชำระบางส่วน', tone: 'bg-sky-100 text-sky-800' },
  { value: 'PAID', label: 'ชำระแล้ว', tone: 'bg-emerald-100 text-emerald-800' },
  { value: 'CANCEL', label: 'ยกเลิก', tone: 'bg-red-100 text-red-700' },
];

export const FISCAL_STATUSES: (Option<FiscalYearStatus> & { tone: string })[] = [
  { value: 'PLANNED', label: 'ยังไม่เริ่ม', tone: 'bg-slate-100 text-slate-700' },
  { value: 'OPEN', label: 'เปิดใช้งาน', tone: 'bg-emerald-100 text-emerald-800' },
  { value: 'CLOSED', label: 'ปิดบัญชีแล้ว', tone: 'bg-red-100 text-red-700' },
];

export const PAYROLL_STATUSES: (Option<PayrollStatus> & { tone: string })[] = [
  { value: 'DRAFT', label: 'ร่าง', tone: 'bg-slate-100 text-slate-700' },
  { value: 'APPROVED', label: 'อนุมัติแล้ว', tone: 'bg-amber-100 text-amber-800' },
  { value: 'PAID', label: 'จ่ายแล้ว', tone: 'bg-emerald-100 text-emerald-800' },
];

export const JOURNAL_SOURCES: Option<JournalSource>[] = [
  { value: 'OPENING', label: 'ยอดยกมา' },
  { value: 'INVOICE', label: 'ใบแจ้งหนี้' },
  { value: 'RECEIPT', label: 'ใบเสร็จรับเงิน' },
  { value: 'OTHER_INCOME', label: 'รายรับอื่น' },
  { value: 'EXPENSE', label: 'รายจ่าย' },
  { value: 'AP_INVOICE', label: 'ตั้งหนี้เจ้าหนี้' },
  { value: 'AP_PAYMENT', label: 'จ่ายชำระเจ้าหนี้' },
  { value: 'AR_INVOICE', label: 'ตั้งหนี้ลูกหนี้อื่น' },
  { value: 'AR_RECEIPT', label: 'รับชำระลูกหนี้อื่น' },
  { value: 'PAYROLL', label: 'เงินเดือน' },
  { value: 'REMIT', label: 'นำส่งภาษี/ประกันสังคม' },
  { value: 'MANUAL', label: 'บันทึกทั่วไป' },
  { value: 'REVERSAL', label: 'กลับรายการ' },
  { value: 'CLOSING', label: 'ปิดบัญชีสิ้นปี' },
  { value: 'REFUND', label: 'คืนเงิน' },
  { value: 'PETTY', label: 'เงินสดย่อย' },
  { value: 'VOUCHER', label: 'ใบสำคัญจ่าย' },
];

/** Budget holders. Owned by the HR system (DEPARTMENT) once it exists. */
export const FIN_DEPARTMENTS: Option<string>[] = [
  { value: 'D-ADMIN', label: 'ฝ่ายบริหารทั่วไป' },
  { value: 'D-ACAD', label: 'ฝ่ายวิชาการ' },
  { value: 'D-STUDENT', label: 'ฝ่ายกิจการนักเรียน' },
  { value: 'D-BUILDING', label: 'ฝ่ายอาคารสถานที่' },
  { value: 'D-HR', label: 'ฝ่ายบุคคล' },
  { value: 'D-FIN', label: 'ฝ่ายการเงินและพัสดุ' },
  { value: 'D-IT', label: 'งานเทคโนโลยีสารสนเทศ' },
  { value: 'D-SERVICE', label: 'งานบริการ (อาหาร/รถรับส่ง)' },
];

export const THAI_MONTHS_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** Social security: 5% of wages capped at 15,000 baht (max 750/month), matched by the employer. */
export const SSO_RATE = 0.05;
export const SSO_WAGE_CAP = 15000;

/** Personal income tax brackets (upper bound of net income, rate). */
export const TAX_BRACKETS: [number, number][] = [
  [150_000, 0],
  [300_000, 0.05],
  [500_000, 0.1],
  [750_000, 0.15],
  [1_000_000, 0.2],
  [2_000_000, 0.25],
  [5_000_000, 0.3],
  [Infinity, 0.35],
];
export const PERSONAL_ALLOWANCE = 60_000;
export const EXPENSE_DEDUCTION_CAP = 100_000;

export const FINANCE_WORKFLOW = [
  { label: 'กำหนดค่าเทอม/ค่าธรรมเนียม', path: '/admin/finance/fee-types' },
  { label: 'สร้างใบแจ้งหนี้และแบ่งงวด', path: '/admin/finance/invoices' },
  { label: 'ส่งแจ้งผู้ปกครอง', path: '/admin/finance/notices' },
  { label: 'ตรวจสลิป', path: '/admin/finance/slips' },
  { label: 'รับชำระและออกใบเสร็จ', path: '/admin/finance/payments' },
  { label: 'คืนเงิน', path: '/admin/finance/refunds' },
  { label: 'ใบสำคัญจ่าย / เงินสดย่อย', path: '/admin/finance/vouchers' },
  { label: 'ขอใช้งบประมาณ', path: '/admin/finance/budget-requests' },
  { label: 'บันทึกบัญชีอัตโนมัติ', path: '/admin/finance/journals' },
  { label: 'ลูกหนี้และรายงาน', path: '/admin/finance/reports' },
];

export type FinanceRole = 'DEMO' | 'OFFICER' | 'ACCOUNTANT' | 'MANAGER' | 'DIRECTOR' | 'TEACHER';
export type FinancePerm = 'collect' | 'approve' | 'account' | 'budget' | 'view';

export const FINANCE_ROLES: { value: FinanceRole; label: string; hint: string }[] = [
  { value: 'DEMO', label: 'ผู้ดูแลระบบการเงิน', hint: 'ทำได้ทุกขั้นตอน ใช้สาธิตระบบ' },
  { value: 'OFFICER', label: 'เจ้าหน้าที่การเงิน', hint: 'รับเงิน ออกใบเสร็จ ตรวจสลิป' },
  { value: 'ACCOUNTANT', label: 'นักบัญชี', hint: 'สมุดรายวัน ใบสำคัญจ่าย เงินสดย่อย' },
  { value: 'MANAGER', label: 'หัวหน้าการเงิน', hint: 'ตรวจสอบและอนุมัติคืนเงิน/รายจ่าย' },
  { value: 'DIRECTOR', label: 'ผู้บริหาร', hint: 'อนุมัติงบประมาณและดูภาพรวม' },
  { value: 'TEACHER', label: 'ครู', hint: 'ดูได้อย่างเดียว แก้ไขข้อมูลการเงินไม่ได้' },
];

export const ROLE_PERMS: Record<FinanceRole, FinancePerm[]> = {
  DEMO: ['collect', 'approve', 'account', 'budget', 'view'],
  OFFICER: ['collect', 'view'],
  ACCOUNTANT: ['account', 'collect', 'view'],
  MANAGER: ['approve', 'collect', 'budget', 'view'],
  DIRECTOR: ['budget', 'approve', 'view'],
  TEACHER: ['view'],
};

/** Physical table names for the backend (FinanceDb key → table). */
export const FN_TABLE_NAMES: Record<FnTableKey, string> = {
  meta: 'FN_META',
  fiscalYears: 'FN_FISCAL_YEAR',
  feeTypes: 'FN_FEE_TYPE',
  studentFees: 'FN_STUDENT_FEE',
  invoices: 'FN_STUDENT_INVOICE',
  invoiceDetails: 'FN_STUDENT_INVOICE_DETAIL',
  receipts: 'FN_PAYMENT_RECEIPT',
  transactions: 'FN_PAYMENT_TRANSACTION',
  installments: 'FN_INVOICE_INSTALLMENT',
  slips: 'FN_PAYMENT_SLIP',
  refunds: 'FN_REFUND',
  studentCredits: 'FN_STUDENT_CREDIT',
  pettyFunds: 'FN_PETTY_FUND',
  pettyTxns: 'FN_PETTY_TXN',
  vouchers: 'FN_PAYMENT_VOUCHER',
  budgetRequests: 'FN_BUDGET_REQUEST',
  notices: 'FN_NOTICE',
  auditLogs: 'FN_AUDIT_LOG',
  scholarships: 'FN_SCHOLARSHIP',
  studentScholarships: 'FN_STUDENT_SCHOLARSHIP',
  otherIncomes: 'FN_OTHER_INCOME',
  expenses: 'FN_EXPENSE',
  vendors: 'FN_VENDOR',
  apInvoices: 'FN_AP_INVOICE',
  apPayments: 'FN_AP_PAYMENT',
  arInvoices: 'FN_AR_INVOICE',
  arReceipts: 'FN_AR_RECEIPT',
  budgets: 'FN_BUDGET',
  budgetTransactions: 'FN_BUDGET_TRANSACTION',
  accounts: 'FN_CHART_OF_ACCOUNT',
  journals: 'FN_JOURNAL_HEADER',
  journalDetails: 'FN_JOURNAL_DETAIL',
  employees: 'FN_EMPLOYEE',
  payrolls: 'FN_PAYROLL',
  taxTransactions: 'FN_TAX_TRANSACTION',
};
