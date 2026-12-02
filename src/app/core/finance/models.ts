import type { GradeLevel, ProgramCode } from '../models';

export type FiscalYearStatus = 'PLANNED' | 'OPEN' | 'CLOSED';
export type FeeCategory = 'TUITION' | 'BOOK' | 'UNIFORM' | 'ACTIVITY' | 'TRANSPORT' | 'LUNCH' | 'OTHER';
/** TERM = every semester, MONTHLY = billed each semester, YEAR = semester 1 only, ENTRY = first year, ONCE = ad hoc. */
export type FeeFrequency = 'TERM' | 'MONTHLY' | 'YEAR' | 'ENTRY' | 'ONCE';
export type InvoiceStatus = 'DRAFT' | 'PENDING' | 'PARTIAL' | 'PAID' | 'CANCEL' | 'REFUNDED';
/** Shown when a pending invoice is past its due date; not stored on the invoice. */
export type InvoiceDisplayStatus = InvoiceStatus | 'OVERDUE';
export type PaymentMethod = 'CASH' | 'TRANSFER' | 'QR' | 'PROMPTPAY' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'INTERNET_BANKING' | 'GATEWAY' | 'COUNTER';
export type ReceiptStatus = 'ISSUED' | 'VOID';
export type DiscountType = 'PERCENT' | 'AMOUNT' | 'FULL';
export type SchemeCategory = 'SCHOLARSHIP' | 'DISCOUNT';
export type ExpenseStatus = 'DRAFT' | 'HEAD' | 'FINANCE' | 'APPROVED' | 'PAID' | 'CANCEL';
export type ApStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'CANCEL';
export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
export type JournalSource =
  | 'OPENING'
  | 'INVOICE'
  | 'RECEIPT'
  | 'OTHER_INCOME'
  | 'EXPENSE'
  | 'AP_INVOICE'
  | 'AP_PAYMENT'
  | 'AR_INVOICE'
  | 'AR_RECEIPT'
  | 'PAYROLL'
  | 'REMIT'
  | 'MANUAL'
  | 'REVERSAL'
  | 'CLOSING'
  | 'REFUND'
  | 'PETTY'
  | 'VOUCHER';
export type PayrollStatus = 'DRAFT' | 'APPROVED' | 'PAID';

/** FN_FISCAL_YEAR — Thai fiscal year, 1 Oct – 30 Sep. */
export interface FnFiscalYear {
  fiscal_year_id: string;
  year_code: string;
  year_name: string;
  start_date: string;
  end_date: string;
  status: FiscalYearStatus;
  /** Last locked month (YYYY-MM); journals dated on or before it cannot be posted. */
  closed_through: string | null;
  closed_at: string | null;
}

/** FN_FEE_TYPE */
export interface FnFeeType {
  fee_type_id: string;
  fee_code: string;
  fee_name: string;
  category: FeeCategory;
  /** Default amount per charge. */
  amount: number;
  /** Amount per stage; overrides `amount`. A stage missing from `levels` is not charged. */
  level_amounts: Partial<Record<GradeLevel, number>>;
  /** Added on top for special programs (e.g. EP). */
  program_surcharge: Partial<Record<ProgramCode, number>>;
  levels: GradeLevel[];
  frequency: FeeFrequency;
  /** Optional fees (school bus) are only charged to subscribed students. */
  optional: boolean;
  account_code: string;
  /** Baht per day after the invoice due date. Zero means no late fee. */
  late_fee_per_day: number;
  status: 'ACTIVE' | 'INACTIVE';
}

/** FN_STUDENT_FEE — fees assigned to a student for a semester. */
export interface FnStudentFee {
  student_fee_id: string;
  student_id: string;
  academic_year: string;
  semester_id: string;
  fee_type_id: string;
  amount: number;
  invoice_id: string | null;
}

/** FN_STUDENT_INVOICE */
export interface FnInvoice {
  invoice_id: string;
  invoice_no: string;
  student_id: string;
  semester_id: string;
  invoice_date: string;
  due_date: string;
  subtotal: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  status: InvoiceStatus;
  sent_at: string | null;
  sent_channel: string | null;
  journal_id: string | null;
  remark: string;
  created_at: string;
}

/** FN_STUDENT_INVOICE_DETAIL — discount lines carry a negative amount and a scholarship_id. */
export interface FnInvoiceDetail {
  detail_id: string;
  invoice_id: string;
  fee_type_id: string | null;
  scholarship_id: string | null;
  description: string;
  qty: number;
  unit_price: number;
  amount: number;
}

/** FN_PAYMENT_RECEIPT */
export interface FnReceipt {
  receipt_id: string;
  receipt_no: string;
  invoice_id: string;
  student_id: string;
  payment_date: string;
  payment_method: PaymentMethod;
  receive_amount: number;
  status: ReceiptStatus;
  received_by: string;
  journal_id: string | null;
  void_reason: string;
  /** Portion applied to the invoice. The rest is student credit (overpayment). */
  applied_amount: number;
}

/** FN_PAYMENT_TRANSACTION — bank-side evidence for non-cash receipts. */
export interface FnPaymentTransaction {
  transaction_id: string;
  receipt_id: string;
  bank_name: string;
  ref_no: string;
  transaction_date: string;
  amount: number;
}

/** FN_SCHOLARSHIP — scholarships and discounts share this table (`category`). */
export interface FnScholarship {
  scholarship_id: string;
  scholarship_code: string;
  scholarship_name: string;
  category: SchemeCategory;
  discount_type: DiscountType;
  discount_value: number;
  /** TUITION = tuition only; ALL = every fee; FEE = one fee type (`fee_type_id`). */
  applies_to: 'TUITION' | 'ALL' | 'FEE';
  fee_type_id: string | null;
  sponsor: string;
  quota: number | null;
  description: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/** FN_STUDENT_SCHOLARSHIP */
export interface FnStudentScholarship {
  student_scholarship_id: string;
  student_id: string;
  scholarship_id: string;
  academic_year: string;
  approve_date: string;
  approved_by: string;
  status: 'ACTIVE' | 'REVOKED';
  remark: string;
}

/** FN_OTHER_INCOME */
export interface FnOtherIncome {
  income_id: string;
  income_no: string;
  income_date: string;
  income_type: string;
  description: string;
  payer: string;
  amount: number;
  payment_method: PaymentMethod;
  journal_id: string | null;
}

/** FN_EXPENSE — direct (non-credit) expenses. */
export interface FnExpense {
  expense_id: string;
  expense_no: string;
  expense_date: string;
  expense_type: string;
  description: string;
  amount: number;
  department_id: string;
  payee: string;
  payment_method: PaymentMethod;
  status: ExpenseStatus;
  approved_by: string | null;
  paid_date: string | null;
  journal_id: string | null;
}

/** FN_VENDOR */
export interface FnVendor {
  vendor_id: string;
  vendor_code: string;
  vendor_name: string;
  tax_id: string;
  phone: string;
  contact: string;
  category: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/** FN_AP_INVOICE — supplier bills on credit. */
export interface FnApInvoice {
  ap_invoice_id: string;
  vendor_id: string;
  invoice_no: string;
  invoice_date: string;
  due_date: string;
  description: string;
  expense_type: string;
  department_id: string;
  total_amount: number;
  paid_amount: number;
  status: ApStatus;
  journal_id: string | null;
}

/** FN_AP_PAYMENT */
export interface FnApPayment {
  ap_payment_id: string;
  ap_invoice_id: string;
  payment_date: string;
  amount: number;
  payment_method: PaymentMethod;
  ref_no: string;
  journal_id: string | null;
}

/** FN_AR_INVOICE — receivables from outside parties (hall rental, training contracts). */
export interface FnArInvoice {
  ar_invoice_id: string;
  invoice_no: string;
  customer_name: string;
  description: string;
  income_type: string;
  invoice_date: string;
  due_date: string;
  amount: number;
  paid_amount: number;
  status: ApStatus;
  journal_id: string | null;
}

/** FN_AR_RECEIPT */
export interface FnArReceipt {
  ar_receipt_id: string;
  ar_invoice_id: string;
  receipt_date: string;
  amount: number;
  payment_method: PaymentMethod;
  journal_id: string | null;
}

/** FN_BUDGET */
export interface FnBudget {
  budget_id: string;
  fiscal_year_id: string;
  department_id: string;
  /** Project under the department, when the budget is not department-wide. */
  project: string;
  category: string;
  budget_amount: number;
  description: string;
}

/** FN_BUDGET_TRANSACTION */
export interface FnBudgetTransaction {
  budget_trans_id: string;
  budget_id: string;
  transaction_date: string;
  amount_used: number;
  /** COMMIT reserves budget; ACTUAL is money spent. Available = budget − both. */
  kind: 'COMMIT' | 'ACTUAL';
  ref_type: 'EXPENSE' | 'AP_INVOICE' | 'MANUAL' | 'REQUEST' | 'VOUCHER' | 'PETTY';
  ref_id: string;
  description: string;
}

/** FN_CHART_OF_ACCOUNT */
export interface FnAccount {
  account_id: string;
  account_code: string;
  account_name: string;
  account_type: AccountType;
  /** Cash and bank accounts, used by the cash flow statement. */
  is_cash: boolean;
  status: 'ACTIVE' | 'INACTIVE';
}

/** FN_JOURNAL_HEADER */
export interface FnJournal {
  journal_id: string;
  journal_no: string;
  journal_date: string;
  description: string;
  source: JournalSource;
  ref_id: string | null;
  ref_no: string;
  fiscal_year_id: string;
  status: 'POSTED' | 'REVERSED';
  reversal_of: string | null;
  created_by: string;
  created_at: string;
}

/** FN_JOURNAL_DETAIL */
export interface FnJournalDetail {
  detail_id: string;
  journal_id: string;
  account_id: string;
  debit_amount: number;
  credit_amount: number;
  memo: string;
}

/** Payroll master for each staff member. Stands in for PERSONNEL until the HR system exists. */
export interface FnEmployee {
  personnel_id: string;
  name: string;
  position: string;
  department_id: string;
  base_salary: number;
  position_allowance: number;
  bank_account: string;
  social_security: boolean;
  start_date: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/** FN_PAYROLL — one row per staff member per month. */
export interface FnPayroll {
  payroll_id: string;
  personnel_id: string;
  pay_month: number;
  pay_year: number;
  salary: number;
  overtime: number;
  allowance: number;
  social_security: number;
  tax: number;
  other_deduction: number;
  net_pay: number;
  status: PayrollStatus;
  paid_date: string | null;
  journal_id: string | null;
}

/** FN_TAX_TRANSACTION — yearly withholding summary per staff member (ภ.ง.ด.1ก / 50 ทวิ). */
export interface FnTaxTransaction {
  tax_id: string;
  tax_year: number;
  personnel_id: string;
  taxable_income: number;
  social_security: number;
  tax_amount: number;
  months: number;
  updated_at: string;
}

/** FN_INVOICE_INSTALLMENT — one invoice split into due dates. */
export interface FnInstallment {
  installment_id: string;
  invoice_id: string;
  seq: number;
  due_date: string;
  amount: number;
  paid_amount: number;
}

/** FN_PAYMENT_SLIP — parent transfer waiting for staff verification. */
export interface FnSlip {
  slip_id: string;
  invoice_id: string;
  student_id: string;
  bank_name: string;
  account_no: string;
  transfer_date: string;
  transfer_time: string;
  amount: number;
  ref_no: string;
  slip_file: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  verify_by: string;
  verify_date: string | null;
  reject_reason: string;
  receipt_id: string | null;
}

/** FN_REFUND */
export interface FnRefund {
  refund_id: string;
  refund_no: string;
  receipt_id: string;
  student_id: string;
  amount: number;
  reason: string;
  bank_account: string;
  requested_by: string;
  approved_by: string | null;
  refund_date: string | null;
  status: 'REQUESTED' | 'APPROVED' | 'PAID' | 'REJECTED';
  /** When true, a full return also reverses the invoice and closes the debt. */
  close_debt: boolean;
  journal_id: string | null;
}

/** FN_STUDENT_CREDIT — overpayment kept to apply to a later invoice. */
export interface FnStudentCredit {
  credit_id: string;
  student_id: string;
  receipt_id: string;
  credit_date: string;
  amount: number;
  used_amount: number;
  journal_id: string | null;
}

/** FN_PETTY_FUND */
export interface FnPettyFund {
  fund_id: string;
  fund_name: string;
  limit_amount: number;
  custodian: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/** FN_PETTY_TXN */
export interface FnPettyTxn {
  txn_id: string;
  txn_no: string;
  fund_id: string;
  txn_date: string;
  kind: 'OPEN' | 'SPEND' | 'REPLENISH';
  description: string;
  amount: number;
  expense_type: string;
  department_id: string;
  journal_id: string | null;
}

/** FN_PAYMENT_VOUCHER — supplier payment with VAT and withholding tax. */
export interface FnVoucher {
  voucher_id: string;
  voucher_no: string;
  voucher_date: string;
  payee: string;
  description: string;
  department_id: string;
  expense_type: string;
  base_amount: number;
  discount_amount: number;
  vat_amount: number;
  wht_amount: number;
  net_amount: number;
  payment_method: PaymentMethod;
  status: 'DRAFT' | 'APPROVED' | 'PAID' | 'CANCEL';
  approved_by: string | null;
  paid_date: string | null;
  journal_id: string | null;
}

export type BudgetRequestStatus = 'DRAFT' | 'SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'COMPLETED';

/** FN_BUDGET_REQUEST */
export interface FnBudgetRequest {
  request_id: string;
  request_no: string;
  fiscal_year_id: string;
  department_id: string;
  project: string;
  category: string;
  description: string;
  amount: number;
  request_date: string;
  status: BudgetRequestStatus;
  requested_by: string;
  approved_by: string | null;
}

export type NoticeTopic = 'DUE_SOON' | 'DUE_TODAY' | 'OVERDUE' | 'PAID' | 'RECEIPT' | 'REFUND';

/** FN_NOTICE — message queued to a parent channel. */
export interface FnNotice {
  notice_id: string;
  notice_date: string;
  student_id: string;
  channel: 'LINE' | 'EMAIL' | 'SMS' | 'APP';
  topic: NoticeTopic;
  message: string;
}

/** FN_AUDIT_LOG */
export interface FnAuditLog {
  audit_id: string;
  at: string;
  actor: string;
  action: string;
  ref_no: string;
  before: string;
  after: string;
  ip: string;
}

export interface FinanceMeta {
  version: number;
  created_at: string;
  /** Running numbers per document prefix and fiscal year, e.g. `INV2569` → 1532. */
  counters: Record<string, number>;
}

export interface FinanceDb {
  meta: FinanceMeta;
  fiscalYears: FnFiscalYear[];
  feeTypes: FnFeeType[];
  studentFees: FnStudentFee[];
  invoices: FnInvoice[];
  invoiceDetails: FnInvoiceDetail[];
  receipts: FnReceipt[];
  transactions: FnPaymentTransaction[];
  installments: FnInstallment[];
  slips: FnSlip[];
  refunds: FnRefund[];
  studentCredits: FnStudentCredit[];
  pettyFunds: FnPettyFund[];
  pettyTxns: FnPettyTxn[];
  vouchers: FnVoucher[];
  budgetRequests: FnBudgetRequest[];
  notices: FnNotice[];
  auditLogs: FnAuditLog[];
  scholarships: FnScholarship[];
  studentScholarships: FnStudentScholarship[];
  otherIncomes: FnOtherIncome[];
  expenses: FnExpense[];
  vendors: FnVendor[];
  apInvoices: FnApInvoice[];
  apPayments: FnApPayment[];
  arInvoices: FnArInvoice[];
  arReceipts: FnArReceipt[];
  budgets: FnBudget[];
  budgetTransactions: FnBudgetTransaction[];
  accounts: FnAccount[];
  journals: FnJournal[];
  journalDetails: FnJournalDetail[];
  employees: FnEmployee[];
  payrolls: FnPayroll[];
  taxTransactions: FnTaxTransaction[];
}

export type FnTableKey = keyof FinanceDb;
