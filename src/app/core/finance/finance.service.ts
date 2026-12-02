import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { DEMO_TODAY } from '../academic/seed';
import { labelOf } from '../master-data';
import type { GradeLevel } from '../models';
import { RegistryService } from '../registry.service';
import { EXPENSE_TYPES, FIN_DEPARTMENTS, FINANCE_ROLES, INCOME_TYPES, PAYMENT_METHODS, ROLE_PERMS, type FinancePerm, type FinanceRole } from './master';
import type { FinanceDb, FnInvoice, FnTableKey, InvoiceDisplayStatus, PaymentMethod } from './models';
import { daysBetween, FinanceError, fiscalYearOf, outstanding, sum } from './ops';
import { FinanceStore } from './store';

export interface StudentInfo {
  name: string;
  code: string;
  classCode: string;
  levelCode: string;
  stage: GradeLevel | undefined;
}

export interface InvoiceView extends FnInvoice {
  studentName: string;
  studentCode: string;
  classCode: string;
  levelCode: string;
  stage: GradeLevel | undefined;
  termText: string;
  balance: number;
  overdueDays: number;
  displayStatus: InvoiceDisplayStatus;
}

/** Derived, read-only views over the finance tables shared by the ระบบการเงินและบัญชี pages. */
@Injectable({ providedIn: 'root' })
export class FinanceService {
  readonly store = inject(FinanceStore);
  readonly reg = inject(RegistryService);
  readonly db = this.store.db;
  /** Same frozen demo date as the academic module. */
  readonly today = DEMO_TODAY;
  /** Role used to gate finance actions. Defaults to the demo role that can run every step. */
  readonly role = signal<FinanceRole>('DEMO');
  readonly roleLabel = computed(() => FINANCE_ROLES.find((r) => r.value === this.role())?.label ?? '');

  can(perm: FinancePerm): boolean {
    return ROLE_PERMS[this.role()].includes(perm);
  }

  readonly fiscalYears = computed(() => [...this.db().fiscalYears].sort((a, b) => b.start_date.localeCompare(a.start_date)));
  readonly currentFyId = computed(() => fiscalYearOf(this.db(), this.today)?.fiscal_year_id ?? this.fiscalYears()[0]?.fiscal_year_id ?? '');
  /** Fiscal year selected on the finance pages (shared across pages). */
  readonly fyId = linkedSignal(() => this.currentFyId());
  readonly fy = computed(() => this.db().fiscalYears.find((f) => f.fiscal_year_id === this.fyId()));
  /** Selected fiscal year, clipped to today for the running year. */
  readonly range = computed(() => {
    const fy = this.fy();
    if (!fy) return { from: this.today, to: this.today };
    return { from: fy.start_date, to: fy.end_date < this.today ? fy.end_date : this.today };
  });

  readonly terms = computed(() =>
    [...this.reg.db().academicYears].sort((a, b) => b.academic_year.localeCompare(a.academic_year) || b.semester - a.semester),
  );
  readonly currentTermId = computed(() => this.reg.term()?.academic_year_id ?? '');
  /** Semester selected on the tuition/invoice pages. */
  readonly termId = linkedSignal(() => this.currentTermId());
  readonly term = computed(() => this.reg.yearsById().get(this.termId()));

  readonly accountById = computed(() => new Map(this.db().accounts.map((a) => [a.account_id, a])));
  readonly accountByCode = computed(() => new Map(this.db().accounts.map((a) => [a.account_code, a])));
  readonly feeTypeById = computed(() => new Map(this.db().feeTypes.map((f) => [f.fee_type_id, f])));
  readonly scholarshipById = computed(() => new Map(this.db().scholarships.map((s) => [s.scholarship_id, s])));
  readonly vendorById = computed(() => new Map(this.db().vendors.map((v) => [v.vendor_id, v])));
  readonly employeeById = computed(() => new Map(this.db().employees.map((e) => [e.personnel_id, e])));

  readonly students = computed(() => {
    const placements = this.reg.latestPlacement();
    const map = new Map<string, StudentInfo>();
    for (const s of this.reg.db().students) {
      const p = placements.get(s.student_id);
      map.set(s.student_id, { name: this.reg.fullName(s), code: s.student_code, classCode: p?.room.classroom_code ?? '-', levelCode: p?.room.level_code ?? '', stage: p?.level?.stage });
    }
    return map;
  });

  readonly invoices = computed<InvoiceView[]>(() => {
    const students = this.students();
    const years = this.reg.yearsById();
    return this.db()
      .invoices.map((inv) => {
        const s = students.get(inv.student_id);
        const term = years.get(inv.semester_id);
        const balance = outstanding(inv);
        const open = inv.status === 'PENDING' || inv.status === 'PARTIAL';
        const overdueDays = open && balance > 0 ? Math.max(0, daysBetween(inv.due_date, this.today)) : 0;
        const displayStatus: InvoiceDisplayStatus = overdueDays > 0 ? 'OVERDUE' : inv.status;
        return {
          ...inv,
          studentName: s?.name ?? inv.student_id,
          studentCode: s?.code ?? '-',
          classCode: s?.classCode ?? '-',
          levelCode: s?.levelCode ?? '',
          stage: s?.stage,
          termText: term ? `${term.semester}/${term.academic_year}` : '-',
          balance,
          overdueDays,
          displayStatus,
        };
      })
      .sort((a, b) => b.invoice_date.localeCompare(a.invoice_date) || b.invoice_no.localeCompare(a.invoice_no));
  });

  readonly openInvoices = computed(() => this.invoices().filter((i) => (i.status === 'PENDING' || i.status === 'PARTIAL') && i.balance > 0));
  readonly studentReceivable = computed(() => sum(this.openInvoices(), (i) => i.balance));
  readonly otherReceivable = computed(() => sum(this.db().arInvoices.filter((a) => a.status === 'UNPAID' || a.status === 'PARTIAL'), (a) => a.amount - a.paid_amount));
  readonly payable = computed(() => sum(this.db().apInvoices.filter((a) => a.status === 'UNPAID' || a.status === 'PARTIAL'), (a) => a.total_amount - a.paid_amount));

  readonly budgetActual = computed(() => this.budgetSum('ACTUAL'));
  readonly budgetCommit = computed(() => this.budgetSum('COMMIT'));
  /** Actual spend, kept for pages that compare against the budget. */
  readonly budgetUsed = this.budgetActual;

  creditOf(studentId: string): number {
    return this.db().studentCredits.filter((c) => c.student_id === studentId).reduce((s, c) => s + c.amount - c.used_amount, 0);
  }

  private budgetSum(kind: 'ACTUAL' | 'COMMIT') {
    const map = new Map<string, number>();
    for (const t of this.db().budgetTransactions) if (t.kind === kind) map.set(t.budget_id, (map.get(t.budget_id) ?? 0) + t.amount_used);
    return map;
  }

  departmentName(id: string | null | undefined): string {
    return labelOf(FIN_DEPARTMENTS, id);
  }

  methodLabel(method: PaymentMethod | null | undefined): string {
    return labelOf(PAYMENT_METHODS, method);
  }

  incomeTypeLabel(type: string): string {
    return labelOf(INCOME_TYPES, type);
  }

  expenseTypeLabel(type: string): string {
    return labelOf(EXPENSE_TYPES, type);
  }

  accountLabel(idOrCode: string): string {
    const a = this.accountById().get(idOrCode) ?? this.accountByCode().get(idOrCode);
    return a ? `${a.account_code} ${a.account_name}` : idOrCode;
  }

  termText(semesterId: string): string {
    const t = this.reg.yearsById().get(semesterId);
    return t ? `${t.semester}/${t.academic_year}` : '-';
  }

  studentName(id: string): string {
    return this.students().get(id)?.name ?? id;
  }

  /** Current time on the frozen demo date. */
  now(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${this.today}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  /** Runs a mutation; rule violations are shown as a toast and yield `null` instead of throwing. */
  async run<R>(tables: FnTableKey[], fn: (db: FinanceDb) => R): Promise<{ value: R } | null> {
    try {
      return { value: await this.store.mutate(tables, fn) };
    } catch (e) {
      if (e instanceof FinanceError) {
        toast.error(e.message);
        return null;
      }
      throw e;
    }
  }
}
