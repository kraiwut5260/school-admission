import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { FINANCE_OFFICER, INVOICE_STATUSES } from '../../../core/finance/master';
import type { FnStudentFee } from '../../../core/finance/models';
import { createInvoices, generateStudentFees, issueInvoices, POSTING, sum } from '../../../core/finance/ops';
import { labelOf } from '../../../core/master-data';
import { uid } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, FnTermSelectComponent, MoneyCardComponent, toneOf } from './shared';

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

@Component({
  selector: 'app-student-fees-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatCardComponent, MoneyCardComponent, FnTermSelectComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ค่าเล่าเรียน (STUDENT_FEE)" description="กำหนดค่าธรรมเนียมให้นักเรียนแต่ละคนตามระดับชั้นและโครงการ แล้วรวมเป็นใบแจ้งหนี้รายภาคเรียน (หักทุน/ส่วนลดอัตโนมัติ)">
      <app-fn-term-select />
      <button hlmBtn variant="outline" size="sm" (click)="generate()"><ng-icon name="lucideListTree" /> กำหนดค่าธรรมเนียมตามโครงสร้าง</button>
      <button hlmBtn size="sm" [disabled]="!pendingStudents()" (click)="invoiceOpen.set(true)"><ng-icon name="lucideFilePlus" /> สร้างใบแจ้งหนี้ ({{ pendingStudents() }})</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="นักเรียนที่กำหนดค่าธรรมเนียม" [value]="rows().length" icon="lucideUsers" [hint]="'จากนักเรียนในภาคเรียน ' + fs.termText(fs.termId())" />
      <app-money-card label="ยอดค่าธรรมเนียมรวม" [value]="totalAmount()" icon="lucideCoins" iconClass="bg-emerald-100 text-emerald-700" [hint]="fees().length + ' รายการ'" />
      <app-stat-card label="ออกใบแจ้งหนี้แล้ว (คน)" [value]="rows().length - pendingStudents()" icon="lucideReceiptText" iconClass="bg-sky-100 text-sky-700" />
      <app-stat-card label="รอสร้างใบแจ้งหนี้ (คน)" [value]="pendingStudents()" icon="lucideFilePlus" iconClass="bg-amber-100 text-amber-700" />
    </div>

    <div class="mb-6 grid gap-4 xl:grid-cols-3">
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>สรุปตามประเภทค่าธรรมเนียม</h3></div>
        <div hlmCardContent class="space-y-2 text-sm">
          @for (s of byType(); track s.id) {
            <div class="flex items-center justify-between gap-2">
              <span class="truncate">{{ s.name }} <span class="text-muted-foreground text-xs">({{ s.count }} คน)</span></span>
              <span class="tabular-nums">{{ s.amount | baht }}</span>
            </div>
          } @empty {
            <p class="text-muted-foreground">ยังไม่ได้กำหนดค่าธรรมเนียมในภาคเรียนนี้ กด "กำหนดค่าธรรมเนียมตามโครงสร้าง"</p>
          }
        </div>
      </section>
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader class="flex flex-row flex-wrap items-center justify-between gap-2">
          <h3 hlmCardTitle>ค่าธรรมเนียมรายนักเรียน</h3>
          <div class="flex flex-wrap gap-2">
            <hlm-native-select size="sm" [ngModel]="room()" (ngModelChange)="room.set($event)">
              <option hlmNativeSelectOption value="">ทุกห้อง</option>
              @for (c of rooms(); track c) {
                <option hlmNativeSelectOption [value]="c">{{ c }}</option>
              }
            </hlm-native-select>
            <input hlmInput class="h-8 w-48" placeholder="ค้นหาชื่อ / รหัส" [ngModel]="q()" (ngModelChange)="q.set($event)" />
          </div>
        </div>
        <div hlmCardContent>
          <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>นักเรียน</th>
                  <th hlmTh>ห้อง</th>
                  <th hlmTh>รายการค่าธรรมเนียม</th>
                  <th hlmTh class="text-right">รวม</th>
                  <th hlmTh>ใบแจ้งหนี้</th>
                  <th hlmTh></th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (r of filtered(); track r.student_id) {
                  <tr hlmTr>
                    <td hlmTd>
                      <p>{{ r.name }}</p>
                      <p class="text-muted-foreground font-mono text-xs">{{ r.code }}</p>
                    </td>
                    <td hlmTd>{{ r.classCode }}</td>
                    <td hlmTd class="max-w-md">
                      <div class="flex flex-wrap gap-1">
                        @for (f of r.fees; track f.student_fee_id) {
                          <span hlmBadge variant="outline" class="font-normal">
                            {{ feeName(f.fee_type_id) }} {{ f.amount | baht }}
                            @if (!f.invoice_id) {
                              <button type="button" class="text-muted-foreground hover:text-red-600" title="ลบรายการ" (click)="removeFee(f)"><ng-icon name="lucideX" /></button>
                            }
                          </span>
                        }
                      </div>
                    </td>
                    <td hlmTd class="text-right tabular-nums">{{ r.total | baht }}</td>
                    <td hlmTd>
                      @if (r.invoice; as inv) {
                        <a class="font-mono text-xs underline" routerLink="/admin/finance/invoices" [queryParams]="{ invoice: inv.invoice_id }">{{ inv.invoice_no }}</a>
                        <span hlmBadge variant="outline" class="ml-1" [class]="tone(inv.status)">{{ statusLabel(inv.status) }}</span>
                      } @else {
                        <span class="text-muted-foreground text-xs">ยังไม่ออก</span>
                      }
                    </td>
                    <td hlmTd class="text-right">
                      @if (busFee() && !r.invoice) {
                        <button hlmBtn variant="ghost" size="sm" (click)="toggleBus(r.student_id, r.hasBus)">
                          <ng-icon name="lucideBus" /> {{ r.hasBus ? 'ยกเลิกรถ' : 'ใช้รถ' }}
                        </button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr hlmTr><td hlmTd colspan="6" class="text-muted-foreground py-8 text-center">ไม่พบข้อมูล</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>

    <hlm-dialog [state]="invoiceOpen() ? 'open' : 'closed'" (closed)="invoiceOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>สร้างใบแจ้งหนี้ภาคเรียน {{ fs.termText(fs.termId()) }}</h3>
          <p class="text-muted-foreground text-sm">รวมค่าธรรมเนียมที่ยังไม่ออกใบแจ้งหนี้ของนักเรียน {{ pendingStudents() }} คน เป็นใบละ 1 คน</p>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="วันที่ออกใบแจ้งหนี้">
            <input hlmInput type="date" [(ngModel)]="invoiceForm.invoice_date" />
          </app-field>
          <app-field label="วันครบกำหนดชำระ">
            <input hlmInput type="date" [(ngModel)]="invoiceForm.due_date" />
          </app-field>
          <label class="flex items-start gap-2 text-sm sm:col-span-2">
            <hlm-checkbox [checked]="invoiceForm.issue" (checkedChange)="invoiceForm.issue = $event" />
            <span>ออกใบแจ้งหนี้ทันที (สถานะ "รอชำระ" และบันทึกบัญชีลูกหนี้อัตโนมัติ) · ถ้าไม่เลือกจะบันทึกเป็น "ร่าง" เพื่อตรวจสอบก่อน</span>
          </label>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="invoiceOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="createInvoices()">สร้างใบแจ้งหนี้</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class StudentFeesPage {
  protected readonly fs = inject(FinanceService);
  protected readonly room = signal('');
  protected readonly q = signal('');
  protected readonly invoiceOpen = signal(false);
  protected invoiceForm = { invoice_date: this.fs.today, due_date: addDays(this.fs.today, 30), issue: true };

  protected readonly fees = computed(() => this.fs.db().studentFees.filter((f) => f.semester_id === this.fs.termId()));
  protected readonly totalAmount = computed(() => sum(this.fees(), (f) => f.amount));
  protected readonly busFee = computed(() => this.fs.db().feeTypes.find((f) => f.optional && f.status === 'ACTIVE'));

  protected readonly rows = computed(() => {
    const students = this.fs.students();
    const invoices = new Map(this.fs.db().invoices.map((i) => [i.invoice_id, i]));
    const bus = this.busFee()?.fee_type_id;
    const map = new Map<string, FnStudentFee[]>();
    for (const f of this.fees()) map.set(f.student_id, [...(map.get(f.student_id) ?? []), f]);
    return [...map].map(([student_id, fees]) => {
      const s = students.get(student_id);
      const invoiceId = fees.find((f) => f.invoice_id)?.invoice_id;
      return {
        student_id,
        name: s?.name ?? student_id,
        code: s?.code ?? '-',
        classCode: s?.classCode ?? '-',
        fees,
        total: sum(fees, (f) => f.amount),
        invoice: invoiceId ? invoices.get(invoiceId) : undefined,
        pending: fees.some((f) => !f.invoice_id),
        hasBus: fees.some((f) => f.fee_type_id === bus),
      };
    }).sort((a, b) => a.classCode.localeCompare(b.classCode, 'th', { numeric: true }) || a.code.localeCompare(b.code));
  });

  protected readonly pendingStudents = computed(() => this.rows().filter((r) => r.pending).length);
  protected readonly rooms = computed(() => [...new Set(this.rows().map((r) => r.classCode))]);
  protected readonly filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.rows().filter((r) => (!this.room() || r.classCode === this.room()) && (!q || r.name.toLowerCase().includes(q) || r.code.includes(q)));
  });

  protected readonly byType = computed(() => {
    const map = new Map<string, { id: string; name: string; count: number; amount: number }>();
    for (const f of this.fees()) {
      const row = map.get(f.fee_type_id) ?? { id: f.fee_type_id, name: this.feeName(f.fee_type_id), count: 0, amount: 0 };
      row.count++;
      row.amount += f.amount;
      map.set(f.fee_type_id, row);
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  });

  protected feeName(id: string): string {
    return this.fs.feeTypeById().get(id)?.fee_name ?? id;
  }

  protected tone(status: string): string {
    return toneOf(INVOICE_STATUSES, status);
  }

  protected statusLabel(status: string): string {
    return labelOf(INVOICE_STATUSES, status as never);
  }

  protected async generate(): Promise<void> {
    const term = this.fs.term();
    if (!term) return;
    const res = await this.fs.run(['studentFees'], (db) => generateStudentFees(db, this.fs.reg.db(), term));
    if (res) toast.success(res.value ? `เพิ่มค่าธรรมเนียม ${res.value} รายการ` : 'นักเรียนทุกคนได้รับการกำหนดค่าธรรมเนียมครบแล้ว');
  }

  protected async createInvoices(): Promise<void> {
    const term = this.fs.term();
    const f = this.invoiceForm;
    if (!term) return;
    if (!f.invoice_date || !f.due_date || f.due_date < f.invoice_date) {
      toast.error('วันครบกำหนดต้องไม่ก่อนวันที่ออกใบแจ้งหนี้');
      return;
    }
    const res = await this.fs.run(['studentFees', 'invoices', 'invoiceDetails', ...POSTING], (db) => {
      const before = new Set(db.invoices.map((i) => i.invoice_id));
      const n = createInvoices(db, term, { invoiceDate: f.invoice_date, dueDate: f.due_date, now: this.fs.now() });
      if (f.issue) issueInvoices(db, db.invoices.filter((i) => !before.has(i.invoice_id)).map((i) => i.invoice_id), FINANCE_OFFICER, this.fs.now());
      return n;
    });
    if (!res) return;
    this.invoiceOpen.set(false);
    toast.success(`สร้างใบแจ้งหนี้ ${res.value} ใบ${f.issue ? ' และบันทึกบัญชีลูกหนี้แล้ว' : ' (ร่าง)'}`);
  }

  protected async removeFee(f: FnStudentFee): Promise<void> {
    await this.fs.store.mutate(['studentFees'], (db) => {
      db.studentFees = db.studentFees.filter((x) => x.student_fee_id !== f.student_fee_id);
    });
    toast.success('ลบรายการค่าธรรมเนียมแล้ว');
  }

  protected async toggleBus(studentId: string, has: boolean): Promise<void> {
    const bus = this.busFee();
    const term = this.fs.term();
    const info = this.fs.students().get(studentId);
    if (!bus || !term) return;
    await this.fs.store.mutate(['studentFees'], (db) => {
      if (has) {
        db.studentFees = db.studentFees.filter((x) => !(x.student_id === studentId && x.semester_id === term.academic_year_id && x.fee_type_id === bus.fee_type_id && !x.invoice_id));
        return;
      }
      const amount = (info?.stage && bus.level_amounts[info.stage]) || bus.amount;
      db.studentFees.push({ student_fee_id: uid('SF'), student_id: studentId, academic_year: term.academic_year, semester_id: term.academic_year_id, fee_type_id: bus.fee_type_id, amount, invoice_id: null });
    });
    toast.success(has ? 'ยกเลิกรถรับส่งแล้ว' : 'เพิ่มค่ารถรับส่งแล้ว');
  }
}
