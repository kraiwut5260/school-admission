import type { AdmissionDb, GradeLevel, ProgramCode, StAcademicYear } from '../models';
import { isStudying, yearRow } from '../registry-ops';
import { uid } from '../utils';
import {
  ACC,
  EXPENSE_DEDUCTION_CAP,
  EXPENSE_TYPES,
  FEE_CATEGORIES,
  INCOME_TYPES,
  NORMAL_SIDE,
  PAYMENT_METHODS,
  PERSONAL_ALLOWANCE,
  SSO_RATE,
  SSO_WAGE_CAP,
  TAX_BRACKETS,
  THAI_MONTHS_SHORT,
} from './master';
import type {
  AccountType,
  FinanceDb,
  FnAccount,
  FnApInvoice,
  FnArInvoice,
  FnEmployee,
  FnExpense,
  FnFeeType,
  FnFiscalYear,
  FnInvoice,
  FnInvoiceDetail,
  FnJournal,
  FnNotice,
  FnOtherIncome,
  FnPayroll,
  FnReceipt,
  FnRefund,
  FnSlip,
  FnTableKey,
  FnVoucher,
  JournalSource,
  NoticeTopic,
  PaymentMethod,
} from './models';

/** A rule violation the user can fix (locked period, unbalanced entry, overpayment…). */
export class FinanceError extends Error {}

/** Tables touched by every automatic posting; add them to `mutate()` alongside the document tables. */
export const POSTING: FnTableKey[] = ['journals', 'journalDetails', 'meta', 'fiscalYears'];

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sum<T>(items: T[], pick: (item: T) => number): number {
  return round2(items.reduce((s, x) => s + pick(x), 0));
}

export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${THAI_MONTHS_SHORT[m - 1]} ${y + 543}`;
}

export function methodAccount(method: PaymentMethod): string {
  return PAYMENT_METHODS.find((m) => m.value === method)?.account ?? ACC.BANK;
}

export function incomeAccount(type: string): string {
  return INCOME_TYPES.find((t) => t.value === type)?.account ?? '4209';
}

export function expenseAccount(type: string): string {
  return EXPENSE_TYPES.find((t) => t.value === type)?.account ?? '5901';
}

export function feeAccount(fee: FnFeeType | undefined): string {
  return fee?.account_code || FEE_CATEGORIES.find((c) => c.value === fee?.category)?.account || '4107';
}

// ---------- fiscal years, numbering & posting ----------

export function fiscalYearOf(db: FinanceDb, date: string): FnFiscalYear | undefined {
  const d = date.slice(0, 10);
  return db.fiscalYears.find((f) => f.start_date <= d && d <= f.end_date);
}

/** Fiscal year code (พ.ศ.) for a date; the fiscal year starting in October belongs to the following year. */
export function fiscalCodeOf(date: string): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  return String(y + 543 + (m >= 10 ? 1 : 0));
}

/** Next running document number, e.g. `INV2569-00042`. */
export function docNo(db: FinanceDb, prefix: string, date: string, width = 5): string {
  const key = `${prefix}${fiscalCodeOf(date)}`;
  const n = (db.meta.counters[key] ?? 0) + 1;
  db.meta.counters[key] = n;
  return `${key}-${String(n).padStart(width, '0')}`;
}

/** Throws when the date falls in a closed fiscal year or a locked month. PLANNED years open on first use. */
export function assertOpen(db: FinanceDb, date: string): FnFiscalYear {
  const fy = fiscalYearOf(db, date);
  if (!fy) throw new FinanceError(`ยังไม่มีปีงบประมาณที่ครอบคลุมวันที่ ${date.slice(0, 10)}`);
  if (fy.status === 'CLOSED') throw new FinanceError(`${fy.year_name} ปิดบัญชีแล้ว ไม่สามารถบันทึกรายการได้`);
  if (fy.closed_through && date.slice(0, 7) <= fy.closed_through) {
    throw new FinanceError(`งวดบัญชี ${monthLabel(date.slice(0, 7))} ปิดแล้ว ไม่สามารถบันทึกรายการย้อนหลังได้`);
  }
  if (fy.status === 'PLANNED') fy.status = 'OPEN';
  return fy;
}

export interface PostLine {
  account: string;
  debit?: number;
  credit?: number;
  memo?: string;
}

export interface PostInput {
  date: string;
  description: string;
  source: JournalSource;
  ref_id?: string | null;
  ref_no?: string;
  lines: PostLine[];
  by: string;
  now: string;
}

export function postJournal(db: FinanceDb, input: PostInput): FnJournal {
  const date = input.date.slice(0, 10);
  const fy = input.source === 'CLOSING' ? fiscalYearOf(db, date) : assertOpen(db, date);
  if (!fy) throw new FinanceError(`ยังไม่มีปีงบประมาณที่ครอบคลุมวันที่ ${date}`);
  const lines = input.lines
    .map((l) => ({ ...l, debit: round2(l.debit ?? 0), credit: round2(l.credit ?? 0) }))
    .filter((l) => l.debit !== 0 || l.credit !== 0);
  const dr = sum(lines, (l) => l.debit);
  const cr = sum(lines, (l) => l.credit);
  if (!lines.length || dr === 0) throw new FinanceError('รายการบัญชีต้องมีจำนวนเงินมากกว่า 0');
  if (Math.abs(dr - cr) > 0.005) throw new FinanceError(`ยอดเดบิต (${dr.toLocaleString()}) ไม่เท่ากับเครดิต (${cr.toLocaleString()})`);
  const journal: FnJournal = {
    journal_id: uid('JN'),
    journal_no: docNo(db, 'JV', date),
    journal_date: date,
    description: input.description,
    source: input.source,
    ref_id: input.ref_id ?? null,
    ref_no: input.ref_no ?? '',
    fiscal_year_id: fy.fiscal_year_id,
    status: 'POSTED',
    reversal_of: null,
    created_by: input.by,
    created_at: input.now,
  };
  db.journals.push(journal);
  for (const l of lines) {
    const account = db.accounts.find((a) => a.account_code === l.account);
    if (!account) throw new FinanceError(`ไม่พบรหัสบัญชี ${l.account}`);
    db.journalDetails.push({ detail_id: uid('JD'), journal_id: journal.journal_id, account_id: account.account_id, debit_amount: l.debit, credit_amount: l.credit, memo: l.memo ?? '' });
  }
  return journal;
}

/** Posts the mirror entry of a journal and marks the original as reversed. */
export function reverseJournal(db: FinanceDb, journalId: string | null, date: string, reason: string, by: string, now: string): FnJournal | null {
  if (!journalId) return null;
  const original = db.journals.find((j) => j.journal_id === journalId);
  if (!original || original.status === 'REVERSED') return null;
  const codes = new Map(db.accounts.map((a) => [a.account_id, a.account_code]));
  const lines = db.journalDetails
    .filter((d) => d.journal_id === journalId)
    .map((d) => ({ account: codes.get(d.account_id)!, debit: d.credit_amount, credit: d.debit_amount, memo: d.memo }));
  const reversal = postJournal(db, {
    date,
    description: `กลับรายการ ${original.journal_no}: ${reason}`,
    source: 'REVERSAL',
    ref_id: original.ref_id,
    ref_no: original.ref_no,
    lines,
    by,
    now,
  });
  reversal.reversal_of = original.journal_id;
  original.status = 'REVERSED';
  return reversal;
}

// ---------- balances & statements ----------

export interface Totals {
  debit: number;
  credit: number;
}

export interface TotalsFilter {
  from?: string;
  to?: string;
  exclude?: JournalSource[];
  /** Journals for which this returns true are counted regardless of `from`. */
  alwaysInclude?: (j: FnJournal) => boolean;
}

/** Debit/credit totals per account_id over the journals matching the filter. */
export function accountTotals(db: FinanceDb, filter: TotalsFilter = {}): Map<string, Totals> {
  const ids = new Set<string>();
  for (const j of db.journals) {
    if (filter.exclude?.includes(j.source)) continue;
    if (filter.to && j.journal_date > filter.to) continue;
    if (filter.from && j.journal_date < filter.from && !filter.alwaysInclude?.(j)) continue;
    ids.add(j.journal_id);
  }
  const out = new Map<string, Totals>();
  for (const d of db.journalDetails) {
    if (!ids.has(d.journal_id)) continue;
    const t = out.get(d.account_id) ?? { debit: 0, credit: 0 };
    t.debit += d.debit_amount;
    t.credit += d.credit_amount;
    out.set(d.account_id, t);
  }
  for (const t of out.values()) {
    t.debit = round2(t.debit);
    t.credit = round2(t.credit);
  }
  return out;
}

/** Balance on the account's normal side (debit for assets/expenses, credit otherwise). */
export function normalBalance(type: AccountType, t: Totals | undefined): number {
  if (!t) return 0;
  return round2(NORMAL_SIDE[type] === 'DEBIT' ? t.debit - t.credit : t.credit - t.debit);
}

export interface StatementLine {
  account: FnAccount;
  amount: number;
}

export function incomeStatement(db: FinanceDb, from: string, to: string) {
  const totals = accountTotals(db, { from, to, exclude: ['CLOSING', 'OPENING'] });
  const pick = (type: AccountType): StatementLine[] =>
    db.accounts
      .filter((a) => a.account_type === type)
      .map((account) => ({ account, amount: normalBalance(type, totals.get(account.account_id)) }))
      .filter((l) => l.amount !== 0);
  const revenue = pick('REVENUE');
  const expense = pick('EXPENSE');
  const totalRevenue = sum(revenue, (l) => l.amount);
  const totalExpense = sum(expense, (l) => l.amount);
  return { revenue, expense, totalRevenue, totalExpense, net: round2(totalRevenue - totalExpense) };
}

export function balanceSheet(db: FinanceDb, asOf: string) {
  const totals = accountTotals(db, { to: asOf });
  const pick = (type: AccountType): StatementLine[] =>
    db.accounts
      .filter((a) => a.account_type === type)
      .map((account) => ({ account, amount: normalBalance(type, totals.get(account.account_id)) }))
      .filter((l) => l.amount !== 0);
  const assets = pick('ASSET');
  const liabilities = pick('LIABILITY');
  const equity = pick('EQUITY');
  const surplus = round2(sum(pick('REVENUE'), (l) => l.amount) - sum(pick('EXPENSE'), (l) => l.amount));
  const totalAssets = sum(assets, (l) => l.amount);
  const totalLiabilities = sum(liabilities, (l) => l.amount);
  const totalEquity = round2(sum(equity, (l) => l.amount) + surplus);
  return { assets, liabilities, equity, surplus, totalAssets, totalLiabilities, totalEquity, balanced: Math.abs(totalAssets - totalLiabilities - totalEquity) < 0.01 };
}

export interface TrialRow {
  account: FnAccount;
  debit: number;
  credit: number;
  balanceDebit: number;
  balanceCredit: number;
}

export function trialBalance(db: FinanceDb, asOf: string, afterClosing: boolean): TrialRow[] {
  const totals = accountTotals(db, { to: asOf, exclude: afterClosing ? [] : ['CLOSING'] });
  return db.accounts
    .map((account) => {
      const t = totals.get(account.account_id) ?? { debit: 0, credit: 0 };
      const diff = round2(t.debit - t.credit);
      return { account, debit: t.debit, credit: t.credit, balanceDebit: diff > 0 ? diff : 0, balanceCredit: diff < 0 ? -diff : 0 };
    })
    .filter((r) => r.debit !== 0 || r.credit !== 0);
}

type CashSection = 'OPERATING' | 'INVESTING' | 'FINANCING';

const CASH_CATEGORIES: { key: string; label: string; section: CashSection; match: (code: string) => boolean }[] = [
  { key: 'TUITION', label: 'รับชำระค่าธรรมเนียมการศึกษา', section: 'OPERATING', match: (c) => c === ACC.AR_STUDENT || c.startsWith('41') },
  { key: 'OTHER_IN', label: 'รับรายได้อื่นและลูกหนี้อื่น', section: 'OPERATING', match: (c) => c === ACC.AR_OTHER || c.startsWith('42') },
  { key: 'PAYROLL', label: 'จ่ายเงินเดือน ภาษี และประกันสังคม', section: 'OPERATING', match: (c) => c.startsWith('51') || c === ACC.WHT_PAYABLE || c === ACC.SSO_PAYABLE },
  { key: 'UTILITY', label: 'จ่ายค่าสาธารณูปโภค', section: 'OPERATING', match: (c) => c.startsWith('52') },
  { key: 'OPEX', label: 'จ่ายเจ้าหนี้และค่าใช้จ่ายดำเนินงาน', section: 'OPERATING', match: (c) => c.startsWith('2') && !c.startsWith('23') || c.startsWith('13') || c.startsWith('14') || c.startsWith('5') },
  { key: 'ASSET', label: 'ซื้อ/ขายสินทรัพย์ถาวร', section: 'INVESTING', match: (c) => c.startsWith('15') },
  { key: 'LOAN', label: 'เงินกู้ยืมและทุน', section: 'FINANCING', match: (c) => c.startsWith('23') || c.startsWith('3') },
];

export const CASH_SECTION_LABEL: Record<CashSection, string> = {
  OPERATING: 'กระแสเงินสดจากกิจกรรมดำเนินงาน',
  INVESTING: 'กระแสเงินสดจากกิจกรรมลงทุน',
  FINANCING: 'กระแสเงินสดจากกิจกรรมจัดหาเงิน',
};

/** Direct-method cash flow: every journal that moves cash is classified by its largest non-cash line. */
export function cashFlow(db: FinanceDb, from: string, to: string) {
  const accounts = new Map(db.accounts.map((a) => [a.account_id, a]));
  const byJournal = new Map<string, { cash: number; other: { code: string; amount: number }[] }>();
  const inPeriod = new Set(db.journals.filter((j) => j.source !== 'OPENING' && j.journal_date >= from && j.journal_date <= to).map((j) => j.journal_id));
  const openingIds = new Set(db.journals.filter((j) => j.journal_date <= to && (j.journal_date < from || j.source === 'OPENING')).map((j) => j.journal_id));
  let opening = 0;
  for (const d of db.journalDetails) {
    const a = accounts.get(d.account_id);
    if (!a) continue;
    if (openingIds.has(d.journal_id)) {
      if (a.is_cash) opening += d.debit_amount - d.credit_amount;
      continue;
    }
    if (!inPeriod.has(d.journal_id)) continue;
    const row = byJournal.get(d.journal_id) ?? { cash: 0, other: [] };
    if (a.is_cash) row.cash += d.debit_amount - d.credit_amount;
    else row.other.push({ code: a.account_code, amount: d.debit_amount + d.credit_amount });
    byJournal.set(d.journal_id, row);
  }
  const amounts = new Map<string, number>();
  for (const row of byJournal.values()) {
    if (Math.abs(row.cash) < 0.005 || !row.other.length) continue;
    const main = row.other.reduce((a, b) => (b.amount > a.amount ? b : a));
    const cat = CASH_CATEGORIES.find((c) => c.match(main.code)) ?? CASH_CATEGORIES[4];
    amounts.set(cat.key, (amounts.get(cat.key) ?? 0) + row.cash);
  }
  const sections = (['OPERATING', 'INVESTING', 'FINANCING'] as CashSection[]).map((section) => {
    const items = CASH_CATEGORIES.filter((c) => c.section === section).map((c) => ({ label: c.label, amount: round2(amounts.get(c.key) ?? 0) }));
    return { section, label: CASH_SECTION_LABEL[section], items, total: sum(items, (i) => i.amount) };
  });
  const net = sum(sections, (s) => s.total);
  return { opening: round2(opening), sections, net, closing: round2(opening + net) };
}

/** Revenue and expense per calendar month (YYYY-MM) inside the range. */
export function monthlyResult(db: FinanceDb, from: string, to: string): { month: string; revenue: number; expense: number }[] {
  const types = new Map(db.accounts.map((a) => [a.account_id, a.account_type]));
  const months = new Map<string, { revenue: number; expense: number }>();
  for (let d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCMonth(d.getUTCMonth() + 1)) {
    months.set(d.toISOString().slice(0, 7), { revenue: 0, expense: 0 });
  }
  const journalMonth = new Map<string, string>();
  for (const j of db.journals) {
    if (j.source === 'CLOSING' || j.source === 'OPENING' || j.journal_date < from || j.journal_date > to) continue;
    journalMonth.set(j.journal_id, j.journal_date.slice(0, 7));
  }
  for (const d of db.journalDetails) {
    const month = journalMonth.get(d.journal_id);
    const row = month ? months.get(month) : undefined;
    if (!row) continue;
    const type = types.get(d.account_id);
    if (type === 'REVENUE') row.revenue += d.credit_amount - d.debit_amount;
    else if (type === 'EXPENSE') row.expense += d.debit_amount - d.credit_amount;
  }
  return [...months].map(([month, v]) => ({ month, revenue: round2(v.revenue), expense: round2(v.expense) }));
}

// ---------- period & year-end closing ----------

export function closePeriod(db: FinanceDb, fiscalYearId: string, month: string): void {
  const fy = db.fiscalYears.find((f) => f.fiscal_year_id === fiscalYearId);
  if (!fy || fy.status === 'CLOSED') throw new FinanceError('ปีงบประมาณนี้ปิดบัญชีแล้ว');
  if (month < fy.start_date.slice(0, 7) || month > fy.end_date.slice(0, 7)) throw new FinanceError('เดือนที่เลือกไม่อยู่ในปีงบประมาณ');
  fy.closed_through = month;
  if (fy.status === 'PLANNED') fy.status = 'OPEN';
}

/** Transfers revenue and expense balances of the year to retained surplus, then locks the year. */
export function closeFiscalYear(db: FinanceDb, fiscalYearId: string, by: string, now: string): number {
  const fy = db.fiscalYears.find((f) => f.fiscal_year_id === fiscalYearId);
  if (!fy || fy.status === 'CLOSED') throw new FinanceError('ปีงบประมาณนี้ปิดบัญชีแล้ว');
  const pl = incomeStatement(db, fy.start_date, fy.end_date);
  const lines: PostLine[] = [
    ...pl.revenue.map((l) => ({ account: l.account.account_code, debit: l.amount > 0 ? l.amount : 0, credit: l.amount < 0 ? -l.amount : 0 })),
    ...pl.expense.map((l) => ({ account: l.account.account_code, credit: l.amount > 0 ? l.amount : 0, debit: l.amount < 0 ? -l.amount : 0 })),
    { account: ACC.RETAINED, credit: pl.net > 0 ? pl.net : 0, debit: pl.net < 0 ? -pl.net : 0 },
  ];
  if (pl.revenue.length || pl.expense.length) {
    postJournal(db, { date: fy.end_date, description: `ปิดบัญชีรายได้และค่าใช้จ่าย ${fy.year_name}`, source: 'CLOSING', ref_id: fy.fiscal_year_id, ref_no: fy.year_code, lines, by, now });
  }
  fy.status = 'CLOSED';
  fy.closed_through = fy.end_date.slice(0, 7);
  fy.closed_at = now;
  const next = db.fiscalYears.find((f) => f.start_date > fy.end_date && f.status === 'PLANNED');
  if (next) next.status = 'OPEN';
  return pl.net;
}

// ---------- student fees & invoices ----------

export interface Placement {
  student_id: string;
  classroom_id: string;
  level_code: string;
  stage: GradeLevel;
  program: ProgramCode;
  isNew: boolean;
}

/** Students studying in a classroom in the given academic year (from ST_STUDENT_CLASS). */
export function placements(reg: AdmissionDb, academicYear: string): Placement[] {
  const first = yearRow(reg, academicYear, 1);
  if (!first) return [];
  const rooms = new Map(reg.classrooms.map((c) => [c.classroom_id, c]));
  const levels = new Map(reg.mGradeLevel.map((l) => [l.level_code, l]));
  const students = new Map(reg.students.map((s) => [s.student_id, s]));
  const newSince = new Date(`${first.start_date}T00:00:00Z`);
  newSince.setUTCDate(newSince.getUTCDate() - 180);
  const cutoff = newSince.toISOString().slice(0, 10);
  const out: Placement[] = [];
  for (const c of reg.studentClasses) {
    if (c.academic_year_id !== first.academic_year_id || c.status === 'MOVED' || c.status === 'LEFT') continue;
    const s = students.get(c.student_id);
    const room = rooms.get(c.classroom_id);
    const level = room ? levels.get(room.level_code) : undefined;
    if (!s || !room || !level || !isStudying(s.current_status)) continue;
    out.push({ student_id: s.student_id, classroom_id: room.classroom_id, level_code: level.level_code, stage: level.stage, program: room.program, isNew: s.admission_date >= cutoff });
  }
  return out;
}

export function feeAmount(fee: FnFeeType, stage: GradeLevel, program: ProgramCode): number {
  if (!fee.levels.includes(stage)) return 0;
  return round2((fee.level_amounts[stage] ?? fee.amount) + (fee.program_surcharge[program] ?? 0));
}

/**
 * Assigns the fee structure to every studying student for a semester (or to `people` when given).
 * Optional fees (bus) are carried over from earlier semesters, or taken from `subscribers`.
 */
export function generateStudentFees(db: FinanceDb, reg: AdmissionDb, term: StAcademicYear, opts: { subscribers?: Set<string>; people?: Placement[] } = {}): number {
  const { subscribers } = opts;
  const existing = new Set(db.studentFees.filter((f) => f.semester_id === term.academic_year_id).map((f) => `${f.student_id}|${f.fee_type_id}`));
  const subscribed = new Set(db.studentFees.map((f) => `${f.student_id}|${f.fee_type_id}`));
  let added = 0;
  for (const p of opts.people ?? placements(reg, term.academic_year)) {
    for (const fee of db.feeTypes) {
      if (fee.status !== 'ACTIVE') continue;
      if (fee.frequency === 'ONCE') continue;
      if (fee.frequency !== 'TERM' && fee.frequency !== 'MONTHLY' && term.semester !== 1) continue;
      if (fee.frequency === 'ENTRY' && !p.isNew) continue;
      const key = `${p.student_id}|${fee.fee_type_id}`;
      if (existing.has(key)) continue;
      if (fee.optional && !(subscribers ? subscribers.has(p.student_id) : subscribed.has(key))) continue;
      const amount = feeAmount(fee, p.stage, p.program);
      if (!amount) continue;
      db.studentFees.push({ student_fee_id: uid('SF'), student_id: p.student_id, academic_year: term.academic_year, semester_id: term.academic_year_id, fee_type_id: fee.fee_type_id, amount, invoice_id: null });
      added++;
    }
  }
  return added;
}

/** Discount lines from the student's active scholarships/discounts for the academic year. */
export function discountLines(db: FinanceDb, studentId: string, academicYear: string, lines: { fee_type_id: string | null; amount: number }[]): { scholarship_id: string; description: string; amount: number }[] {
  const tuitionIds = new Set(db.feeTypes.filter((f) => f.category === 'TUITION').map((f) => f.fee_type_id));
  const subtotal = sum(lines, (l) => l.amount);
  const tuition = sum(lines.filter((l) => l.fee_type_id && tuitionIds.has(l.fee_type_id)), (l) => l.amount);
  const out: { scholarship_id: string; description: string; amount: number }[] = [];
  let remaining = subtotal;
  for (const ss of db.studentScholarships) {
    if (ss.student_id !== studentId || ss.academic_year !== academicYear || ss.status !== 'ACTIVE') continue;
    const sc = db.scholarships.find((s) => s.scholarship_id === ss.scholarship_id);
    if (!sc || sc.status !== 'ACTIVE') continue;
    const base = sc.applies_to === 'FEE' ? sum(lines.filter((l) => l.fee_type_id === sc.fee_type_id), (l) => l.amount) : sc.applies_to === 'TUITION' ? tuition : subtotal;
    const value = sc.discount_type === 'FULL' ? base : sc.discount_type === 'PERCENT' ? round2((base * sc.discount_value) / 100) : Math.min(sc.discount_value, base);
    const amount = Math.min(value, remaining);
    if (amount <= 0) continue;
    remaining = round2(remaining - amount);
    const tag = sc.discount_type === 'PERCENT' ? ` ${sc.discount_value}%` : sc.discount_type === 'FULL' ? ' (เต็มจำนวน)' : '';
    out.push({ scholarship_id: sc.scholarship_id, description: `${sc.scholarship_name}${tag}`, amount });
  }
  return out;
}

/** Groups un-invoiced student fees of a semester into one DRAFT invoice per student. */
export function createInvoices(db: FinanceDb, term: StAcademicYear, opts: { studentIds?: Set<string>; invoiceDate: string; dueDate: string; now: string }): number {
  const fees = new Map(db.feeTypes.map((f) => [f.fee_type_id, f]));
  const byStudent = new Map<string, typeof db.studentFees>();
  for (const f of db.studentFees) {
    if (f.semester_id !== term.academic_year_id || f.invoice_id || (opts.studentIds && !opts.studentIds.has(f.student_id))) continue;
    byStudent.set(f.student_id, [...(byStudent.get(f.student_id) ?? []), f]);
  }
  let n = 0;
  for (const [studentId, list] of byStudent) {
    const invoiceId = uid('IV');
    const details: FnInvoiceDetail[] = list.map((f) => ({
      detail_id: uid('ID'),
      invoice_id: invoiceId,
      fee_type_id: f.fee_type_id,
      scholarship_id: null,
      description: `${fees.get(f.fee_type_id)?.fee_name ?? 'ค่าธรรมเนียม'} ภาคเรียนที่ ${term.semester}/${term.academic_year}`,
      qty: 1,
      unit_price: f.amount,
      amount: f.amount,
    }));
    const discounts = discountLines(db, studentId, term.academic_year, details);
    for (const d of discounts) {
      details.push({ detail_id: uid('ID'), invoice_id: invoiceId, fee_type_id: null, scholarship_id: d.scholarship_id, description: d.description, qty: 1, unit_price: -d.amount, amount: -d.amount });
    }
    const subtotal = sum(list, (f) => f.amount);
    const discount = sum(discounts, (d) => d.amount);
    db.invoices.push({
      invoice_id: invoiceId,
      invoice_no: docNo(db, 'INV', opts.invoiceDate),
      student_id: studentId,
      semester_id: term.academic_year_id,
      invoice_date: opts.invoiceDate,
      due_date: opts.dueDate,
      subtotal,
      discount,
      total_amount: round2(subtotal - discount),
      paid_amount: 0,
      status: 'DRAFT',
      sent_at: null,
      sent_channel: null,
      journal_id: null,
      remark: '',
      created_at: opts.now,
    });
    db.invoiceDetails.push(...details);
    for (const f of list) f.invoice_id = invoiceId;
    n++;
  }
  return n;
}

/** DRAFT → PENDING and posts Dr ลูกหนี้ / Dr ทุนการศึกษา / Cr รายได้ตามประเภทค่าธรรมเนียม. */
export function issueInvoices(db: FinanceDb, ids: string[], by: string, now: string): number {
  const fees = new Map(db.feeTypes.map((f) => [f.fee_type_id, f]));
  const wanted = new Set(ids);
  const detailsByInvoice = new Map<string, FnInvoiceDetail[]>();
  for (const d of db.invoiceDetails) if (wanted.has(d.invoice_id)) detailsByInvoice.set(d.invoice_id, [...(detailsByInvoice.get(d.invoice_id) ?? []), d]);
  let n = 0;
  for (const inv of db.invoices) {
    if (!wanted.has(inv.invoice_id) || inv.status !== 'DRAFT') continue;
    const revenue = new Map<string, number>();
    for (const d of detailsByInvoice.get(inv.invoice_id) ?? []) {
      if (d.amount <= 0) continue;
      const acc = feeAccount(fees.get(d.fee_type_id ?? ''));
      revenue.set(acc, (revenue.get(acc) ?? 0) + d.amount);
    }
    const journal = postJournal(db, {
      date: inv.invoice_date,
      description: `ตั้งลูกหนี้ค่าธรรมเนียมการศึกษา ${inv.invoice_no}`,
      source: 'INVOICE',
      ref_id: inv.invoice_id,
      ref_no: inv.invoice_no,
      lines: [
        { account: ACC.AR_STUDENT, debit: inv.total_amount },
        { account: ACC.SCHOLARSHIP, debit: inv.discount },
        ...[...revenue].map(([account, amount]) => ({ account, credit: amount })),
      ],
      by,
      now,
    });
    inv.journal_id = journal.journal_id;
    inv.status = 'PENDING';
    n++;
  }
  return n;
}

export function sendInvoices(db: FinanceDb, ids: string[], channel: string, now: string): number {
  const wanted = new Set(ids);
  let n = 0;
  for (const inv of db.invoices) {
    if (!wanted.has(inv.invoice_id) || (inv.status !== 'PENDING' && inv.status !== 'PARTIAL')) continue;
    inv.sent_at = now;
    inv.sent_channel = channel;
    const topic: NoticeTopic = daysBetween(inv.due_date, now.slice(0, 10)) > 0 ? 'OVERDUE' : daysBetween(inv.due_date, now.slice(0, 10)) === 0 ? 'DUE_TODAY' : 'DUE_SOON';
    writeNotice(db, { student_id: inv.student_id, channel: noticeChannel(channel), topic, message: `ใบแจ้งหนี้ ${inv.invoice_no} ยอด ${outstanding(inv).toLocaleString()} บาท ครบกำหนด ${inv.due_date}`, date: now.slice(0, 10) });
    n++;
  }
  return n;
}

export function outstanding(inv: { total_amount: number; paid_amount: number }): number {
  return round2(inv.total_amount - inv.paid_amount);
}

function refreshInvoice(inv: FnInvoice): void {
  if (inv.status === 'CANCEL' || inv.status === 'DRAFT' || inv.status === 'REFUNDED') return;
  inv.status = inv.paid_amount >= inv.total_amount - 0.005 ? 'PAID' : inv.paid_amount > 0 ? 'PARTIAL' : 'PENDING';
}

export function cancelInvoice(db: FinanceDb, invoiceId: string, reason: string, by: string, now: string): void {
  const inv = db.invoices.find((i) => i.invoice_id === invoiceId);
  if (!inv || inv.status === 'CANCEL') return;
  if (inv.paid_amount > 0) throw new FinanceError('ใบแจ้งหนี้มีการรับชำระแล้ว ต้องยกเลิกใบเสร็จก่อน');
  reverseJournal(db, inv.journal_id, now.slice(0, 10), `ยกเลิกใบแจ้งหนี้ ${inv.invoice_no}`, by, now);
  inv.status = 'CANCEL';
  inv.remark = reason;
  for (const f of db.studentFees) if (f.invoice_id === invoiceId) f.invoice_id = null;
}

export interface PaymentInput {
  invoice_id: string;
  amount: number;
  method: PaymentMethod;
  date: string;
  bank_name: string;
  ref_no: string;
  by: string;
}

/** Issues a receipt. Money above the balance is kept as student credit (Dr ธนาคาร Cr รายได้รับล่วงหน้า). */
export function receivePayment(db: FinanceDb, input: PaymentInput, now: string): FnReceipt {
  const inv = db.invoices.find((i) => i.invoice_id === input.invoice_id);
  if (!inv || (inv.status !== 'PENDING' && inv.status !== 'PARTIAL')) throw new FinanceError('ใบแจ้งหนี้นี้ไม่อยู่ในสถานะรอชำระ');
  const amount = round2(input.amount);
  const due = outstanding(inv);
  if (!(amount > 0)) throw new FinanceError('จำนวนเงินต้องมากกว่า 0');
  const applied = round2(Math.min(amount, due));
  const extra = round2(amount - applied);
  if (!(applied > 0)) throw new FinanceError('ใบแจ้งหนี้นี้ไม่มียอดค้างชำระ');
  const receiptNo = docNo(db, 'RC', input.date);
  const receiptId = uid('RC');
  const journal = postJournal(db, {
    date: input.date,
    description: `รับชำระค่าธรรมเนียมการศึกษา ${inv.invoice_no}`,
    source: 'RECEIPT',
    ref_id: receiptId,
    ref_no: receiptNo,
    lines: [
      { account: methodAccount(input.method), debit: amount },
      { account: ACC.AR_STUDENT, credit: applied },
      { account: '2201', credit: extra, memo: 'รับเกิน เก็บเป็นเครดิต' },
    ],
    by: input.by,
    now,
  });
  const receipt: FnReceipt = {
    receipt_id: receiptId,
    receipt_no: receiptNo,
    invoice_id: inv.invoice_id,
    student_id: inv.student_id,
    payment_date: input.date,
    payment_method: input.method,
    receive_amount: amount,
    applied_amount: applied,
    status: 'ISSUED',
    received_by: input.by,
    journal_id: journal.journal_id,
    void_reason: '',
  };
  db.receipts.push(receipt);
  if (input.method !== 'CASH') {
    db.transactions.push({ transaction_id: uid('TX'), receipt_id: receiptId, bank_name: input.bank_name, ref_no: input.ref_no, transaction_date: input.date, amount });
  }
  if (extra > 0) {
    db.studentCredits.push({ credit_id: uid('CR'), student_id: inv.student_id, receipt_id: receiptId, credit_date: input.date.slice(0, 10), amount: extra, used_amount: 0, journal_id: journal.journal_id });
  }
  inv.paid_amount = round2(inv.paid_amount + applied);
  applyInstallments(db, inv.invoice_id, applied, 1);
  refreshInvoice(inv);
  writeNotice(db, { student_id: inv.student_id, channel: 'APP', topic: 'PAID', message: `รับชำระ ${receiptNo} จำนวน ${amount.toLocaleString()} บาท`, date: input.date.slice(0, 10) });
  writeNotice(db, { student_id: inv.student_id, channel: 'APP', topic: 'RECEIPT', message: `ออกใบเสร็จ ${receiptNo} แล้ว`, date: input.date.slice(0, 10) });
  writeAudit(db, { actor: input.by, action: 'รับชำระเงิน', ref_no: receiptNo, before: `คงค้าง ${due}`, after: extra > 0 ? `ตัดหนี้ ${applied} เครดิต ${extra}` : `ตัดหนี้ ${applied}`, at: now });
  return receipt;
}

export function voidReceipt(db: FinanceDb, receiptId: string, reason: string, by: string, now: string): void {
  const r = db.receipts.find((x) => x.receipt_id === receiptId);
  if (!r || r.status === 'VOID') return;
  const credit = db.studentCredits.find((c) => c.receipt_id === r.receipt_id && c.amount > 0);
  if (credit && credit.used_amount > 0) throw new FinanceError('เครดิตจากใบเสร็จนี้ถูกนำไปตัดยอดแล้ว ยกเลิกใบเสร็จไม่ได้');
  if (db.refunds.some((f) => f.receipt_id === r.receipt_id && f.status !== 'REJECTED')) throw new FinanceError('ใบเสร็จนี้มีคำขอคืนเงินอยู่ ยกเลิกใบเสร็จไม่ได้');
  reverseJournal(db, r.journal_id, now.slice(0, 10), `ยกเลิกใบเสร็จ ${r.receipt_no}`, by, now);
  r.status = 'VOID';
  r.void_reason = reason;
  if (credit) credit.amount = 0;
  const inv = db.invoices.find((i) => i.invoice_id === r.invoice_id);
  if (inv && inv.status !== 'REFUNDED') {
    inv.paid_amount = round2(Math.max(0, inv.paid_amount - r.applied_amount));
    applyInstallments(db, inv.invoice_id, r.applied_amount, -1);
    refreshInvoice(inv);
  }
  writeAudit(db, { actor: by, action: 'ยกเลิกใบเสร็จ', ref_no: r.receipt_no, before: 'ISSUED', after: reason, at: now });
}

// ---------- other income, expenses, payables, receivables, budgets ----------

export function recordOtherIncome(db: FinanceDb, input: Omit<FnOtherIncome, 'income_id' | 'income_no' | 'journal_id'>, by: string, now: string): FnOtherIncome {
  if (!(input.amount > 0)) throw new FinanceError('จำนวนเงินต้องมากกว่า 0');
  const row: FnOtherIncome = { ...input, amount: round2(input.amount), income_id: uid('OI'), income_no: docNo(db, 'OI', input.income_date, 4), journal_id: null };
  const journal = postJournal(db, {
    date: row.income_date,
    description: `${INCOME_TYPES.find((t) => t.value === row.income_type)?.label ?? 'รายรับอื่น'}: ${row.description}`,
    source: 'OTHER_INCOME',
    ref_id: row.income_id,
    ref_no: row.income_no,
    lines: [
      { account: methodAccount(row.payment_method), debit: row.amount },
      { account: incomeAccount(row.income_type), credit: row.amount },
    ],
    by,
    now,
  });
  row.journal_id = journal.journal_id;
  db.otherIncomes.push(row);
  return row;
}

export function budgetFor(db: FinanceDb, date: string, departmentId: string) {
  const fy = fiscalYearOf(db, date);
  return fy ? db.budgets.find((b) => b.fiscal_year_id === fy.fiscal_year_id && b.department_id === departmentId) : undefined;
}

function useBudget(db: FinanceDb, date: string, departmentId: string, amount: number, refType: 'EXPENSE' | 'AP_INVOICE' | 'VOUCHER' | 'PETTY', refId: string, description: string): void {
  const budget = budgetFor(db, date, departmentId);
  if (!budget) return;
  db.budgetTransactions.push({ budget_trans_id: uid('BT'), budget_id: budget.budget_id, transaction_date: date.slice(0, 10), amount_used: round2(amount), kind: 'ACTUAL', ref_type: refType, ref_id: refId, description });
}

export function payExpense(db: FinanceDb, expenseId: string, date: string, by: string, now: string): void {
  const e = db.expenses.find((x) => x.expense_id === expenseId);
  if (!e) return;
  if (e.status !== 'APPROVED') throw new FinanceError('ต้องอนุมัติรายจ่ายก่อนจ่ายเงิน');
  const journal = postJournal(db, {
    date,
    description: `${EXPENSE_TYPES.find((t) => t.value === e.expense_type)?.label ?? 'รายจ่าย'}: ${e.description}`,
    source: 'EXPENSE',
    ref_id: e.expense_id,
    ref_no: e.expense_no,
    lines: [
      { account: expenseAccount(e.expense_type), debit: e.amount },
      { account: methodAccount(e.payment_method), credit: e.amount },
    ],
    by,
    now,
  });
  e.status = 'PAID';
  e.paid_date = date.slice(0, 10);
  e.journal_id = journal.journal_id;
  useBudget(db, date, e.department_id, e.amount, 'EXPENSE', e.expense_id, e.description);
}

export function newExpense(db: FinanceDb, input: Omit<FnExpense, 'expense_id' | 'expense_no' | 'status' | 'approved_by' | 'paid_date' | 'journal_id'>): FnExpense {
  if (!(input.amount > 0)) throw new FinanceError('จำนวนเงินต้องมากกว่า 0');
  const row: FnExpense = { ...input, amount: round2(input.amount), expense_id: uid('EX'), expense_no: docNo(db, 'EX', input.expense_date, 4), status: 'DRAFT', approved_by: null, paid_date: null, journal_id: null };
  db.expenses.push(row);
  return row;
}

export function recordApInvoice(db: FinanceDb, input: Omit<FnApInvoice, 'ap_invoice_id' | 'paid_amount' | 'status' | 'journal_id'>, by: string, now: string): FnApInvoice {
  if (!(input.total_amount > 0)) throw new FinanceError('จำนวนเงินต้องมากกว่า 0');
  const vendor = db.vendors.find((v) => v.vendor_id === input.vendor_id);
  const row: FnApInvoice = { ...input, total_amount: round2(input.total_amount), ap_invoice_id: uid('AP'), paid_amount: 0, status: 'UNPAID', journal_id: null };
  const journal = postJournal(db, {
    date: row.invoice_date,
    description: `ตั้งหนี้ ${vendor?.vendor_name ?? ''} ${row.invoice_no}: ${row.description}`,
    source: 'AP_INVOICE',
    ref_id: row.ap_invoice_id,
    ref_no: row.invoice_no,
    lines: [
      { account: expenseAccount(row.expense_type), debit: row.total_amount },
      { account: ACC.AP, credit: row.total_amount },
    ],
    by,
    now,
  });
  row.journal_id = journal.journal_id;
  db.apInvoices.push(row);
  useBudget(db, row.invoice_date, row.department_id, row.total_amount, 'AP_INVOICE', row.ap_invoice_id, row.description);
  return row;
}

export function payAp(db: FinanceDb, input: { ap_invoice_id: string; amount: number; date: string; method: PaymentMethod; ref_no: string }, by: string, now: string): void {
  const ap = db.apInvoices.find((a) => a.ap_invoice_id === input.ap_invoice_id);
  if (!ap || ap.status === 'PAID' || ap.status === 'CANCEL') throw new FinanceError('เจ้าหนี้รายการนี้ไม่มียอดค้างชำระ');
  const amount = round2(input.amount);
  if (!(amount > 0) || amount > outstanding(ap) + 0.005) throw new FinanceError(`จำนวนเงินต้องอยู่ระหว่าง 0–${outstanding(ap).toLocaleString()} บาท`);
  const vendor = db.vendors.find((v) => v.vendor_id === ap.vendor_id);
  const paymentId = uid('PY');
  const journal = postJournal(db, {
    date: input.date,
    description: `จ่ายชำระ ${vendor?.vendor_name ?? 'เจ้าหนี้'} ${ap.invoice_no}`,
    source: 'AP_PAYMENT',
    ref_id: paymentId,
    ref_no: ap.invoice_no,
    lines: [
      { account: ACC.AP, debit: amount },
      { account: methodAccount(input.method), credit: amount },
    ],
    by,
    now,
  });
  db.apPayments.push({ ap_payment_id: paymentId, ap_invoice_id: ap.ap_invoice_id, payment_date: input.date.slice(0, 10), amount, payment_method: input.method, ref_no: input.ref_no, journal_id: journal.journal_id });
  ap.paid_amount = round2(ap.paid_amount + amount);
  ap.status = ap.paid_amount >= ap.total_amount - 0.005 ? 'PAID' : 'PARTIAL';
}

export function recordArInvoice(db: FinanceDb, input: Omit<FnArInvoice, 'ar_invoice_id' | 'invoice_no' | 'paid_amount' | 'status' | 'journal_id'>, by: string, now: string): FnArInvoice {
  if (!(input.amount > 0)) throw new FinanceError('จำนวนเงินต้องมากกว่า 0');
  const row: FnArInvoice = { ...input, amount: round2(input.amount), ar_invoice_id: uid('AR'), invoice_no: docNo(db, 'AR', input.invoice_date, 4), paid_amount: 0, status: 'UNPAID', journal_id: null };
  const journal = postJournal(db, {
    date: row.invoice_date,
    description: `ตั้งลูกหนี้ ${row.customer_name}: ${row.description}`,
    source: 'AR_INVOICE',
    ref_id: row.ar_invoice_id,
    ref_no: row.invoice_no,
    lines: [
      { account: ACC.AR_OTHER, debit: row.amount },
      { account: incomeAccount(row.income_type), credit: row.amount },
    ],
    by,
    now,
  });
  row.journal_id = journal.journal_id;
  db.arInvoices.push(row);
  return row;
}

export function receiveAr(db: FinanceDb, input: { ar_invoice_id: string; amount: number; date: string; method: PaymentMethod }, by: string, now: string): void {
  const ar = db.arInvoices.find((a) => a.ar_invoice_id === input.ar_invoice_id);
  if (!ar || ar.status === 'PAID' || ar.status === 'CANCEL') throw new FinanceError('ลูกหนี้รายการนี้ไม่มียอดค้างชำระ');
  const amount = round2(input.amount);
  const due = round2(ar.amount - ar.paid_amount);
  if (!(amount > 0) || amount > due + 0.005) throw new FinanceError(`จำนวนเงินต้องอยู่ระหว่าง 0–${due.toLocaleString()} บาท`);
  const id = uid('RR');
  const journal = postJournal(db, {
    date: input.date,
    description: `รับชำระจาก ${ar.customer_name} ${ar.invoice_no}`,
    source: 'AR_RECEIPT',
    ref_id: id,
    ref_no: ar.invoice_no,
    lines: [
      { account: methodAccount(input.method), debit: amount },
      { account: ACC.AR_OTHER, credit: amount },
    ],
    by,
    now,
  });
  db.arReceipts.push({ ar_receipt_id: id, ar_invoice_id: ar.ar_invoice_id, receipt_date: input.date.slice(0, 10), amount, payment_method: input.method, journal_id: journal.journal_id });
  ar.paid_amount = round2(ar.paid_amount + amount);
  ar.status = ar.paid_amount >= ar.amount - 0.005 ? 'PAID' : 'PARTIAL';
}

export type AgingBucket = 'CURRENT' | 'D30' | 'D60' | 'D90' | 'OVER90';

export const AGING_LABEL: Record<AgingBucket, string> = {
  CURRENT: 'ยังไม่ถึงกำหนด',
  D30: 'เกิน 1–30 วัน',
  D60: 'เกิน 31–60 วัน',
  D90: 'เกิน 61–90 วัน',
  OVER90: 'เกิน 90 วัน',
};

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

export function agingBucket(dueDate: string, today: string): AgingBucket {
  const late = daysBetween(dueDate, today);
  if (late <= 0) return 'CURRENT';
  if (late <= 30) return 'D30';
  if (late <= 60) return 'D60';
  if (late <= 90) return 'D90';
  return 'OVER90';
}

// ---------- payroll & tax ----------

export function socialSecurity(emp: FnEmployee | undefined, wage: number): number {
  return emp?.social_security ? round2(Math.min(wage, SSO_WAGE_CAP) * SSO_RATE) : 0;
}

export function annualTax(netIncome: number): number {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of TAX_BRACKETS) {
    if (netIncome <= lower) break;
    tax += (Math.min(netIncome, upper) - lower) * rate;
    lower = upper;
  }
  return round2(tax);
}

/** Monthly withholding from annualised income: 50% expense deduction (max 100k), 60k personal allowance, social security. */
export function monthlyWithholding(grossMonthly: number, ssoMonthly: number): number {
  const annual = grossMonthly * 12;
  const net = annual - Math.min(annual * 0.5, EXPENSE_DEDUCTION_CAP) - PERSONAL_ALLOWANCE - ssoMonthly * 12;
  return round2(annualTax(Math.max(0, net)) / 12);
}

export function recalcPayroll(p: FnPayroll, emp: FnEmployee | undefined): void {
  const gross = round2(p.salary + p.overtime + p.allowance);
  p.social_security = socialSecurity(emp, p.salary + p.overtime);
  p.tax = monthlyWithholding(gross, p.social_security);
  p.net_pay = round2(gross - p.social_security - p.tax - p.other_deduction);
}

export function payrollKey(year: number, month: number): string {
  return `PR-${year}-${String(month).padStart(2, '0')}`;
}

export function generatePayroll(db: FinanceDb, year: number, month: number): number {
  const existing = new Set(db.payrolls.filter((p) => p.pay_year === year && p.pay_month === month).map((p) => p.personnel_id));
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  let n = 0;
  for (const emp of db.employees) {
    if (emp.status !== 'ACTIVE' || existing.has(emp.personnel_id) || emp.start_date > monthEnd) continue;
    const row: FnPayroll = {
      payroll_id: uid('PR'),
      personnel_id: emp.personnel_id,
      pay_month: month,
      pay_year: year,
      salary: emp.base_salary,
      overtime: 0,
      allowance: emp.position_allowance,
      social_security: 0,
      tax: 0,
      other_deduction: 0,
      net_pay: 0,
      status: 'DRAFT',
      paid_date: null,
      journal_id: null,
    };
    recalcPayroll(row, emp);
    db.payrolls.push(row);
    n++;
  }
  return n;
}

/** Pays approved salaries: Dr เงินเดือน/ค่าล่วงเวลา/ค่าตอบแทน/เงินสมทบ Cr ภาษีค้างจ่าย/ประกันสังคมค้างจ่าย/ธนาคาร. */
export function payPayroll(db: FinanceDb, year: number, month: number, date: string, by: string, now: string): number {
  const rows = db.payrolls.filter((p) => p.pay_year === year && p.pay_month === month && p.status === 'APPROVED');
  if (!rows.length) throw new FinanceError('ไม่มีรายการเงินเดือนที่อนุมัติแล้วรอจ่าย');
  const s = (pick: (p: FnPayroll) => number) => sum(rows, pick);
  const journal = postJournal(db, {
    date,
    description: `จ่ายเงินเดือนประจำเดือน ${monthLabel(`${year}-${String(month).padStart(2, '0')}`)} (${rows.length} คน)`,
    source: 'PAYROLL',
    ref_id: payrollKey(year, month),
    ref_no: payrollKey(year, month),
    lines: [
      { account: ACC.SALARY, debit: s((p) => p.salary) },
      { account: ACC.OVERTIME, debit: s((p) => p.overtime) },
      { account: ACC.ALLOWANCE, debit: s((p) => p.allowance) },
      { account: ACC.SSO_EXPENSE, debit: s((p) => p.social_security) },
      { account: ACC.WHT_PAYABLE, credit: s((p) => p.tax) },
      { account: ACC.SSO_PAYABLE, credit: s((p) => p.social_security * 2) },
      { account: '2104', credit: s((p) => p.other_deduction) },
      { account: ACC.BANK, credit: s((p) => p.net_pay) },
    ],
    by,
    now,
  });
  for (const p of rows) {
    p.status = 'PAID';
    p.paid_date = date.slice(0, 10);
    p.journal_id = journal.journal_id;
  }
  return rows.length;
}

export function remittance(db: FinanceDb, year: number, month: number) {
  const key = payrollKey(year, month);
  const rows = db.payrolls.filter((p) => p.pay_year === year && p.pay_month === month && p.status === 'PAID');
  const journal = db.journals.find((j) => j.source === 'REMIT' && j.ref_id === key && j.status === 'POSTED');
  return { key, tax: sum(rows, (p) => p.tax), sso: sum(rows, (p) => p.social_security * 2), people: rows.length, journal };
}

/** Remits withheld tax (ภ.ง.ด.1) and social security for a paid month. */
export function remitPayroll(db: FinanceDb, year: number, month: number, date: string, by: string, now: string): void {
  const r = remittance(db, year, month);
  if (!r.people) throw new FinanceError('เดือนนี้ยังไม่ได้จ่ายเงินเดือน');
  if (r.journal) throw new FinanceError('นำส่งภาษีและประกันสังคมของเดือนนี้แล้ว');
  postJournal(db, {
    date,
    description: `นำส่งภาษีหัก ณ ที่จ่าย (ภ.ง.ด.1) และเงินสมทบประกันสังคม ${monthLabel(`${year}-${String(month).padStart(2, '0')}`)}`,
    source: 'REMIT',
    ref_id: r.key,
    ref_no: r.key,
    lines: [
      { account: ACC.WHT_PAYABLE, debit: r.tax },
      { account: ACC.SSO_PAYABLE, debit: r.sso },
      { account: ACC.BANK, credit: round2(r.tax + r.sso) },
    ],
    by,
    now,
  });
}

/** Rebuilds FN_TAX_TRANSACTION for a tax year (พ.ศ.) from paid payroll. */
export function summarizeTax(db: FinanceDb, taxYear: number, now: string): number {
  const ce = taxYear - 543;
  const byPerson = new Map<string, FnPayroll[]>();
  for (const p of db.payrolls) if (p.pay_year === ce && p.status === 'PAID') byPerson.set(p.personnel_id, [...(byPerson.get(p.personnel_id) ?? []), p]);
  db.taxTransactions = db.taxTransactions.filter((t) => t.tax_year !== taxYear);
  for (const [personnelId, rows] of byPerson) {
    db.taxTransactions.push({
      tax_id: uid('TX'),
      tax_year: taxYear,
      personnel_id: personnelId,
      taxable_income: sum(rows, (p) => p.salary + p.overtime + p.allowance),
      social_security: sum(rows, (p) => p.social_security),
      tax_amount: sum(rows, (p) => p.tax),
      months: rows.length,
      updated_at: now,
    });
  }
  return byPerson.size;
}

const AUDIT_IP = '10.8.0.21';

export function writeAudit(db: FinanceDb, input: { actor: string; action: string; ref_no: string; before: string; after: string; at: string }): void {
  db.auditLogs.push({ audit_id: uid('AU'), at: input.at, actor: input.actor, action: input.action, ref_no: input.ref_no, before: input.before, after: input.after, ip: AUDIT_IP });
}

function noticeChannel(channel: string): FnNotice['channel'] {
  if (channel === 'EMAIL' || channel === 'SMS' || channel === 'APP') return channel;
  return 'LINE';
}

export function writeNotice(db: FinanceDb, input: { student_id: string; channel: FnNotice['channel']; topic: NoticeTopic; message: string; date: string }): void {
  db.notices.push({ notice_id: uid('NT'), notice_date: input.date, student_id: input.student_id, channel: input.channel, topic: input.topic, message: input.message });
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Applies (sign 1) or reverses (sign -1) a payment across installments in due-date order. */
function applyInstallments(db: FinanceDb, invoiceId: string, amount: number, sign: 1 | -1): void {
  const rows = db.installments.filter((i) => i.invoice_id === invoiceId).sort((a, b) => a.seq - b.seq);
  const list = sign > 0 ? rows : [...rows].reverse();
  let left = round2(amount);
  for (const row of list) {
    if (left <= 0) break;
    const room = sign > 0 ? round2(row.amount - row.paid_amount) : row.paid_amount;
    const take = Math.min(room, left);
    if (take <= 0) continue;
    row.paid_amount = round2(row.paid_amount + sign * take);
    left = round2(left - take);
  }
}

/** Splits an unpaid invoice into equal installments. The last installment absorbs the remainder. */
export function splitInstallments(db: FinanceDb, invoiceId: string, count: number, firstDue: string, by: string, now: string): number {
  const inv = db.invoices.find((i) => i.invoice_id === invoiceId);
  if (!inv || inv.status === 'CANCEL' || inv.status === 'PAID' || inv.status === 'REFUNDED') throw new FinanceError('แบ่งงวดได้เฉพาะใบที่ยังชำระไม่ครบ');
  if (inv.paid_amount > 0) throw new FinanceError('มีการรับชำระแล้ว แบ่งงวดไม่ได้');
  const n = Math.min(6, Math.max(2, Math.round(count)));
  db.installments = db.installments.filter((i) => i.invoice_id !== invoiceId);
  const each = round2(Math.floor((inv.total_amount / n) * 100) / 100);
  let left = inv.total_amount;
  for (let i = 0; i < n; i++) {
    const amount = i === n - 1 ? round2(left) : each;
    left = round2(left - amount);
    db.installments.push({ installment_id: uid('IS'), invoice_id: invoiceId, seq: i + 1, due_date: shiftDate(firstDue, i * 30), amount, paid_amount: 0 });
  }
  writeAudit(db, { actor: by, action: 'แบ่งงวดใบแจ้งหนี้', ref_no: inv.invoice_no, before: 'งวดเดียว', after: `${n} งวด`, at: now });
  return n;
}

/** Adds a late-fee line and, once the invoice is issued, posts Dr ลูกหนี้ Cr รายได้ค่าธรรมเนียมอื่น. */
export function chargeLateFee(db: FinanceDb, invoiceId: string, days: number, by: string, now: string): number {
  const inv = db.invoices.find((i) => i.invoice_id === invoiceId);
  if (!inv || (inv.status !== 'PENDING' && inv.status !== 'PARTIAL')) throw new FinanceError('คิดค่าปรับได้เฉพาะใบที่รอชำระ');
  const feeIds = new Set(db.invoiceDetails.filter((d) => d.invoice_id === invoiceId && d.fee_type_id).map((d) => d.fee_type_id!));
  const rate = Math.max(0, ...db.feeTypes.filter((f) => feeIds.has(f.fee_type_id)).map((f) => f.late_fee_per_day));
  const amount = round2(Math.max(0, days) * rate);
  if (!(amount > 0)) throw new FinanceError('ค่าธรรมเนียมในใบนี้ไม่ได้กำหนดค่าปรับ');
  db.invoiceDetails.push({ detail_id: uid('ID'), invoice_id: invoiceId, fee_type_id: null, scholarship_id: null, description: `ค่าปรับชำระล่าช้า ${days} วัน`, qty: days, unit_price: rate, amount });
  inv.subtotal = round2(inv.subtotal + amount);
  inv.total_amount = round2(inv.total_amount + amount);
  if (inv.journal_id) {
    postJournal(db, { date: now.slice(0, 10), description: `ค่าปรับใบแจ้งหนี้ ${inv.invoice_no}`, source: 'INVOICE', ref_id: inv.invoice_id, ref_no: inv.invoice_no, lines: [{ account: ACC.AR_STUDENT, debit: amount }, { account: '4107', credit: amount }], by, now });
  }
  refreshInvoice(inv);
  writeAudit(db, { actor: by, action: 'คิดค่าปรับ', ref_no: inv.invoice_no, before: '-', after: `${amount} บาท`, at: now });
  return amount;
}

export function applyCredit(db: FinanceDb, invoiceId: string, creditId: string, amount: number, date: string, by: string, now: string): number {
  const inv = db.invoices.find((i) => i.invoice_id === invoiceId);
  const credit = db.studentCredits.find((c) => c.credit_id === creditId);
  if (!inv || (inv.status !== 'PENDING' && inv.status !== 'PARTIAL')) throw new FinanceError('ใบแจ้งหนี้นี้ไม่อยู่ในสถานะรอชำระ');
  if (!credit || credit.student_id !== inv.student_id) throw new FinanceError('ไม่พบเครดิตของนักเรียนคนนี้');
  const room = round2(credit.amount - credit.used_amount);
  const take = round2(Math.min(amount, room, outstanding(inv)));
  if (!(take > 0)) throw new FinanceError('ไม่มีเครดิตคงเหลือ หรือใบแจ้งหนี้ไม่มียอดค้าง');
  const journal = postJournal(db, {
    date,
    description: `นำเครดิตตัดใบแจ้งหนี้ ${inv.invoice_no}`,
    source: 'RECEIPT',
    ref_id: credit.credit_id,
    ref_no: inv.invoice_no,
    lines: [
      { account: '2201', debit: take },
      { account: ACC.AR_STUDENT, credit: take },
    ],
    by,
    now,
  });
  credit.used_amount = round2(credit.used_amount + take);
  credit.journal_id = journal.journal_id;
  inv.paid_amount = round2(inv.paid_amount + take);
  applyInstallments(db, inv.invoice_id, take, 1);
  refreshInvoice(inv);
  writeAudit(db, { actor: by, action: 'ใช้เครดิตตัดหนี้', ref_no: inv.invoice_no, before: `เครดิต ${room}`, after: `ตัด ${take}`, at: now });
  return take;
}

export function submitSlip(db: FinanceDb, input: Omit<FnSlip, 'slip_id' | 'status' | 'verify_by' | 'verify_date' | 'reject_reason' | 'receipt_id'>): FnSlip {
  const inv = db.invoices.find((i) => i.invoice_id === input.invoice_id);
  if (!inv || (inv.status !== 'PENDING' && inv.status !== 'PARTIAL')) throw new FinanceError('ใบแจ้งหนี้นี้ไม่อยู่ในสถานะรอชำระ');
  if (!(input.amount > 0)) throw new FinanceError('จำนวนเงินต้องมากกว่า 0');
  const row: FnSlip = { ...input, amount: round2(input.amount), slip_id: uid('SL'), status: 'PENDING', verify_by: '', verify_date: null, reject_reason: '', receipt_id: null };
  db.slips.push(row);
  writeAudit(db, { actor: 'ผู้ปกครอง', action: 'อัปโหลดสลิป', ref_no: input.ref_no, before: '-', after: `${row.amount} บาท`, at: `${input.transfer_date}T${input.transfer_time || '00:00'}:00` });
  return row;
}

export function reviewSlip(db: FinanceDb, slipId: string, approve: boolean, reason: string, by: string, now: string): string {
  const slip = db.slips.find((s) => s.slip_id === slipId);
  if (!slip || slip.status !== 'PENDING') throw new FinanceError('สลิปนี้ไม่ได้อยู่ระหว่างรอตรวจ');
  slip.verify_by = by;
  slip.verify_date = now.slice(0, 10);
  if (!approve) {
    slip.status = 'REJECTED';
    slip.reject_reason = reason.trim() || 'ตรวจสอบไม่ผ่าน';
    writeAudit(db, { actor: by, action: 'ปฏิเสธสลิป', ref_no: slip.ref_no, before: 'PENDING', after: slip.reject_reason, at: now });
    return '';
  }
  const receipt = receivePayment(db, { invoice_id: slip.invoice_id, amount: slip.amount, method: 'TRANSFER', date: slip.transfer_date, bank_name: slip.bank_name, ref_no: slip.ref_no, by }, now);
  slip.status = 'APPROVED';
  slip.receipt_id = receipt.receipt_id;
  writeAudit(db, { actor: by, action: 'อนุมัติสลิป', ref_no: slip.ref_no, before: 'PENDING', after: receipt.receipt_no, at: now });
  return receipt.receipt_no;
}

function refundable(db: FinanceDb, receipt: FnReceipt): number {
  const used = sum(db.refunds.filter((f) => f.receipt_id === receipt.receipt_id && f.status !== 'REJECTED'), (f) => f.amount);
  return round2(receipt.applied_amount - used);
}

export function requestRefund(db: FinanceDb, input: { receipt_id: string; amount: number; reason: string; bank_account: string; close_debt: boolean; by: string; now: string }): FnRefund {
  const receipt = db.receipts.find((r) => r.receipt_id === input.receipt_id);
  if (!receipt || receipt.status !== 'ISSUED') throw new FinanceError('ไม่พบใบเสร็จที่ยังใช้ได้');
  const amount = round2(input.amount);
  const room = refundable(db, receipt);
  if (!(amount > 0) || amount > room + 0.005) throw new FinanceError(`คืนได้ไม่เกิน ${room.toLocaleString()} บาท (ส่วนที่ตัดหนี้แล้ว ไม่รวมเครดิต)`);
  const row: FnRefund = {
    refund_id: uid('RF'),
    refund_no: docNo(db, 'RF', input.now.slice(0, 10), 4),
    receipt_id: receipt.receipt_id,
    student_id: receipt.student_id,
    amount,
    reason: input.reason.trim(),
    bank_account: input.bank_account.trim(),
    requested_by: input.by,
    approved_by: null,
    refund_date: null,
    status: 'REQUESTED',
    close_debt: input.close_debt,
    journal_id: null,
  };
  db.refunds.push(row);
  writeAudit(db, { actor: input.by, action: 'ขอคืนเงิน', ref_no: row.refund_no, before: receipt.receipt_no, after: `${amount} บาท`, at: input.now });
  return row;
}

export function approveRefund(db: FinanceDb, refundId: string, by: string, now: string): void {
  const row = db.refunds.find((f) => f.refund_id === refundId);
  if (!row || row.status !== 'REQUESTED') throw new FinanceError('คำขอคืนเงินนี้ไม่อยู่ระหว่างรออนุมัติ');
  row.status = 'APPROVED';
  row.approved_by = by;
  writeAudit(db, { actor: by, action: 'อนุมัติคืนเงิน', ref_no: row.refund_no, before: 'REQUESTED', after: 'APPROVED', at: now });
}

export function rejectRefund(db: FinanceDb, refundId: string, by: string, now: string): void {
  const row = db.refunds.find((f) => f.refund_id === refundId);
  if (!row || (row.status !== 'REQUESTED' && row.status !== 'APPROVED')) throw new FinanceError('ยกเลิกคำขอคืนเงินนี้ไม่ได้');
  const prev = row.status;
  row.status = 'REJECTED';
  row.approved_by = by;
  writeAudit(db, { actor: by, action: 'ปฏิเสธคืนเงิน', ref_no: row.refund_no, before: prev, after: 'REJECTED', at: now });
}

/** Returns the money and restores the receivable. Close-debt also reverses the invoice. */
export function payRefund(db: FinanceDb, refundId: string, date: string, by: string, now: string): void {
  const row = db.refunds.find((f) => f.refund_id === refundId);
  if (!row || row.status !== 'APPROVED') throw new FinanceError('ต้องอนุมัติคำขอคืนก่อนจ่ายเงิน');
  const receipt = db.receipts.find((r) => r.receipt_id === row.receipt_id);
  const inv = receipt ? db.invoices.find((i) => i.invoice_id === receipt.invoice_id) : undefined;
  if (!receipt || !inv || inv.status === 'REFUNDED' || inv.status === 'CANCEL') throw new FinanceError('ไม่พบใบแจ้งหนี้สำหรับคืนเงิน');
  const journal = postJournal(db, {
    date,
    description: `คืนเงิน ${row.refund_no} อ้างใบเสร็จ ${receipt.receipt_no}`,
    source: 'REFUND',
    ref_id: row.refund_id,
    ref_no: row.refund_no,
    lines: [
      { account: ACC.AR_STUDENT, debit: row.amount },
      { account: methodAccount(receipt.payment_method), credit: row.amount },
    ],
    by,
    now,
  });
  row.status = 'PAID';
  row.refund_date = date.slice(0, 10);
  row.journal_id = journal.journal_id;
  inv.paid_amount = round2(Math.max(0, inv.paid_amount - row.amount));
  applyInstallments(db, inv.invoice_id, row.amount, -1);
  if (row.close_debt && inv.paid_amount <= 0.005) {
    reverseJournal(db, inv.journal_id, date.slice(0, 10), `ปิดหนี้พร้อมคืนเงิน ${inv.invoice_no}`, by, now);
    inv.status = 'REFUNDED';
    inv.paid_amount = 0;
    inv.remark = row.reason;
  } else refreshInvoice(inv);
  writeNotice(db, { student_id: row.student_id, channel: 'APP', topic: 'REFUND', message: `คืนเงิน ${row.refund_no} จำนวน ${row.amount.toLocaleString()} บาท แล้ว`, date: date.slice(0, 10) });
  writeAudit(db, { actor: by, action: 'จ่ายคืนเงิน', ref_no: row.refund_no, before: 'APPROVED', after: inv.status, at: now });
}

export function pettyBalance(db: FinanceDb, fundId: string): number {
  return sum(db.pettyTxns.filter((t) => t.fund_id === fundId), (t) => (t.kind === 'SPEND' ? -t.amount : t.amount));
}

export function openPetty(db: FinanceDb, fundId: string, amount: number, date: string, by: string, now: string): void {
  const fund = db.pettyFunds.find((f) => f.fund_id === fundId && f.status === 'ACTIVE');
  if (!fund) throw new FinanceError('ไม่พบวงเงินสดย่อย');
  if (db.pettyTxns.some((t) => t.fund_id === fundId && t.kind === 'OPEN')) throw new FinanceError('เปิดวงเงินนี้แล้ว');
  const cash = round2(amount);
  if (!(cash > 0) || cash > fund.limit_amount) throw new FinanceError(`วงเงินสูงสุด ${fund.limit_amount.toLocaleString()} บาท`);
  const txnId = uid('PC');
  const no = docNo(db, 'PC', date, 4);
  const journal = postJournal(db, { date, description: `เปิดวงเงินสดย่อย ${fund.fund_name}`, source: 'PETTY', ref_id: txnId, ref_no: no, lines: [{ account: ACC.PETTY, debit: cash }, { account: ACC.BANK, credit: cash }], by, now });
  db.pettyTxns.push({ txn_id: txnId, txn_no: no, fund_id: fundId, txn_date: date, kind: 'OPEN', description: 'เปิดวงเงิน', amount: cash, expense_type: '', department_id: '', journal_id: journal.journal_id });
  writeAudit(db, { actor: by, action: 'เปิดเงินสดย่อย', ref_no: no, before: '0', after: `${cash}`, at: now });
}

export function spendPetty(db: FinanceDb, input: { fund_id: string; date: string; description: string; amount: number; expense_type: string; department_id: string; by: string; now: string }): void {
  const fund = db.pettyFunds.find((f) => f.fund_id === input.fund_id && f.status === 'ACTIVE');
  if (!fund) throw new FinanceError('ไม่พบวงเงินสดย่อย');
  const amount = round2(input.amount);
  const left = pettyBalance(db, fund.fund_id);
  if (!(amount > 0) || amount > left + 0.005) throw new FinanceError(`เงินสดย่อยคงเหลือ ${left.toLocaleString()} บาท`);
  const txnId = uid('PC');
  const no = docNo(db, 'PC', input.date, 4);
  const journal = postJournal(db, {
    date: input.date,
    description: `เงินสดย่อย: ${input.description}`,
    source: 'PETTY',
    ref_id: txnId,
    ref_no: no,
    lines: [
      { account: expenseAccount(input.expense_type), debit: amount },
      { account: ACC.PETTY, credit: amount },
    ],
    by: input.by,
    now: input.now,
  });
  db.pettyTxns.push({ txn_id: txnId, txn_no: no, fund_id: fund.fund_id, txn_date: input.date, kind: 'SPEND', description: input.description.trim(), amount, expense_type: input.expense_type, department_id: input.department_id, journal_id: journal.journal_id });
  useBudget(db, input.date, input.department_id, amount, 'PETTY', txnId, input.description);
  writeAudit(db, { actor: input.by, action: 'เบิกเงินสดย่อย', ref_no: no, before: `${left}`, after: `${round2(left - amount)}`, at: input.now });
}

export function replenishPetty(db: FinanceDb, fundId: string, amount: number, date: string, by: string, now: string): void {
  const fund = db.pettyFunds.find((f) => f.fund_id === fundId && f.status === 'ACTIVE');
  if (!fund) throw new FinanceError('ไม่พบวงเงินสดย่อย');
  const cash = round2(amount);
  const left = pettyBalance(db, fundId);
  if (!(cash > 0) || left + cash > fund.limit_amount + 0.005) throw new FinanceError(`เติมได้ไม่เกินวงเงิน ${fund.limit_amount.toLocaleString()} บาท (คงเหลือ ${left.toLocaleString()})`);
  const txnId = uid('PC');
  const no = docNo(db, 'PC', date, 4);
  const journal = postJournal(db, { date, description: `เติมเงินสดย่อย ${fund.fund_name}`, source: 'PETTY', ref_id: txnId, ref_no: no, lines: [{ account: ACC.PETTY, debit: cash }, { account: ACC.BANK, credit: cash }], by, now });
  db.pettyTxns.push({ txn_id: txnId, txn_no: no, fund_id: fundId, txn_date: date, kind: 'REPLENISH', description: 'เติมวงเงิน', amount: cash, expense_type: '', department_id: '', journal_id: journal.journal_id });
  writeAudit(db, { actor: by, action: 'เติมเงินสดย่อย', ref_no: no, before: `${left}`, after: `${round2(left + cash)}`, at: now });
}

export function voucherNet(base: number, discount: number, vat: number, wht: number): number {
  return round2(base - discount + vat - wht);
}

export function newVoucher(db: FinanceDb, input: Omit<FnVoucher, 'voucher_id' | 'voucher_no' | 'net_amount' | 'status' | 'approved_by' | 'paid_date' | 'journal_id'>): FnVoucher {
  const net = voucherNet(input.base_amount, input.discount_amount, input.vat_amount, input.wht_amount);
  if (!(input.base_amount > 0) || net <= 0) throw new FinanceError('ยอดจ่ายสุทธิต้องมากกว่า 0');
  const row: FnVoucher = {
    ...input,
    base_amount: round2(input.base_amount),
    discount_amount: round2(input.discount_amount),
    vat_amount: round2(input.vat_amount),
    wht_amount: round2(input.wht_amount),
    net_amount: net,
    voucher_id: uid('PV'),
    voucher_no: docNo(db, 'PV', input.voucher_date, 4),
    status: 'DRAFT',
    approved_by: null,
    paid_date: null,
    journal_id: null,
  };
  db.vouchers.push(row);
  return row;
}

export function approveVoucher(db: FinanceDb, voucherId: string, by: string, now: string): void {
  const row = db.vouchers.find((v) => v.voucher_id === voucherId);
  if (!row || row.status !== 'DRAFT') throw new FinanceError('อนุมัติได้เฉพาะใบสำคัญจ่ายที่เป็นร่าง');
  row.status = 'APPROVED';
  row.approved_by = by;
  writeAudit(db, { actor: by, action: 'อนุมัติใบสำคัญจ่าย', ref_no: row.voucher_no, before: 'DRAFT', after: 'APPROVED', at: now });
}

export function payVoucher(db: FinanceDb, voucherId: string, date: string, by: string, now: string): void {
  const v = db.vouchers.find((x) => x.voucher_id === voucherId);
  if (!v || v.status !== 'APPROVED') throw new FinanceError('ต้องอนุมัติใบสำคัญจ่ายก่อนจ่ายเงิน');
  const cost = round2(v.base_amount - v.discount_amount);
  const journal = postJournal(db, {
    date,
    description: `ใบสำคัญจ่าย ${v.voucher_no}: ${v.description}`,
    source: 'VOUCHER',
    ref_id: v.voucher_id,
    ref_no: v.voucher_no,
    lines: [
      { account: expenseAccount(v.expense_type), debit: cost },
      { account: ACC.VAT, debit: v.vat_amount },
      { account: ACC.WHT_PAYABLE, credit: v.wht_amount },
      { account: methodAccount(v.payment_method), credit: v.net_amount },
    ],
    by,
    now,
  });
  v.status = 'PAID';
  v.paid_date = date.slice(0, 10);
  v.journal_id = journal.journal_id;
  useBudget(db, date, v.department_id, cost, 'VOUCHER', v.voucher_id, v.description);
  writeAudit(db, { actor: by, action: 'จ่ายใบสำคัญจ่าย', ref_no: v.voucher_no, before: 'APPROVED', after: `${v.net_amount}`, at: now });
}

export function cancelVoucher(db: FinanceDb, voucherId: string, by: string, now: string): void {
  const row = db.vouchers.find((v) => v.voucher_id === voucherId);
  if (!row || row.status === 'PAID' || row.status === 'CANCEL') throw new FinanceError('ยกเลิกใบสำคัญจ่ายที่จ่ายแล้วไม่ได้');
  const prev = row.status;
  row.status = 'CANCEL';
  writeAudit(db, { actor: by, action: 'ยกเลิกใบสำคัญจ่าย', ref_no: row.voucher_no, before: prev, after: 'CANCEL', at: now });
}

const EXPENSE_NEXT: Partial<Record<FnExpenseStatus, FnExpenseStatus>> = { DRAFT: 'HEAD', HEAD: 'FINANCE', FINANCE: 'APPROVED' };

type FnExpenseStatus = import('./models').ExpenseStatus;

export function advanceExpense(db: FinanceDb, expenseId: string, by: string, now: string): void {
  const row = db.expenses.find((e) => e.expense_id === expenseId);
  const next = row ? EXPENSE_NEXT[row.status] : undefined;
  if (!row || !next) throw new FinanceError('เลื่อนขั้นรายจ่ายนี้ไม่ได้');
  const prev = row.status;
  row.status = next;
  if (next === 'APPROVED') row.approved_by = by;
  writeAudit(db, { actor: by, action: 'อนุมัติรายจ่าย', ref_no: row.expense_no, before: prev, after: next, at: now });
}

function releaseRequest(db: FinanceDb, requestId: string): void {
  db.budgetTransactions = db.budgetTransactions.filter((t) => !(t.ref_type === 'REQUEST' && t.ref_id === requestId));
}

export function newBudgetRequest(db: FinanceDb, input: Omit<import('./models').FnBudgetRequest, 'request_id' | 'request_no' | 'status' | 'approved_by'>): import('./models').FnBudgetRequest {
  if (!(input.amount > 0)) throw new FinanceError('วงเงินที่ขอต้องมากกว่า 0');
  const row: import('./models').FnBudgetRequest = { ...input, amount: round2(input.amount), request_id: uid('BR'), request_no: docNo(db, 'BR', input.request_date, 4), status: 'DRAFT', approved_by: null };
  db.budgetRequests.push(row);
  return row;
}

/** DRAFT → SUBMITTED → PENDING → APPROVED (จองงบ) → COMPLETED (ปล่อยจอง). */
export function advanceBudgetRequest(db: FinanceDb, requestId: string, action: 'NEXT' | 'REJECT' | 'CANCEL', by: string, now: string): void {
  const row = db.budgetRequests.find((r) => r.request_id === requestId);
  if (!row) throw new FinanceError('ไม่พบคำขอใช้งบ');
  const prev = row.status;
  if (action === 'CANCEL') {
    if (row.status === 'COMPLETED' || row.status === 'REJECTED' || row.status === 'CANCELLED') throw new FinanceError('ยกเลิกคำขอนี้ไม่ได้');
    releaseRequest(db, row.request_id);
    row.status = 'CANCELLED';
  } else if (action === 'REJECT') {
    if (row.status !== 'SUBMITTED' && row.status !== 'PENDING') throw new FinanceError('ปฏิเสธได้ระหว่างรออนุมัติ');
    row.status = 'REJECTED';
    row.approved_by = by;
  } else if (row.status === 'DRAFT') row.status = 'SUBMITTED';
  else if (row.status === 'SUBMITTED') row.status = 'PENDING';
  else if (row.status === 'PENDING') {
    const budget = db.budgets.find((b) => b.fiscal_year_id === row.fiscal_year_id && b.department_id === row.department_id);
    if (!budget) throw new FinanceError('ฝ่ายนี้ยังไม่มีงบประมาณในปีที่ขอ');
    row.status = 'APPROVED';
    row.approved_by = by;
    db.budgetTransactions.push({ budget_trans_id: uid('BT'), budget_id: budget.budget_id, transaction_date: now.slice(0, 10), amount_used: row.amount, kind: 'COMMIT', ref_type: 'REQUEST', ref_id: row.request_id, description: row.description });
  } else if (row.status === 'APPROVED') {
    releaseRequest(db, row.request_id);
    row.status = 'COMPLETED';
  } else throw new FinanceError('เลื่อนขั้นคำขอนี้ไม่ได้');
  writeAudit(db, { actor: by, action: 'คำขอใช้งบประมาณ', ref_no: row.request_no, before: prev, after: row.status, at: now });
}
