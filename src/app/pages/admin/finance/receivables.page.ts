import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import type { ChartConfiguration } from 'chart.js';
import { FinanceService } from '../../../core/finance/finance.service';
import { AP_STATUSES, FINANCE_OFFICER, INCOME_TYPES, PAYMENT_METHODS } from '../../../core/finance/master';
import type { ApStatus, FnArInvoice, PaymentMethod } from '../../../core/finance/models';
import { AGING_LABEL, agingBucket, type AgingBucket, POSTING, receiveAr, recordArInvoice, round2, sendInvoices, sum } from '../../../core/finance/ops';
import { labelOf } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { ChartComponent } from '../../../shared/chart.component';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, MoneyCardComponent, toneOf } from './shared';

const BUCKETS: AgingBucket[] = ['CURRENT', 'D30', 'D60', 'D90', 'OVER90'];
const BUCKET_TONE: Record<AgingBucket, string> = {
  CURRENT: 'bg-slate-100 text-slate-700',
  D30: 'bg-amber-100 text-amber-800',
  D60: 'bg-orange-100 text-orange-800',
  D90: 'bg-red-100 text-red-700',
  OVER90: 'bg-red-200 text-red-900',
};

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

@Component({
  selector: 'app-receivables-page',
  imports: [FormsModule, RouterLink, ChartComponent, FieldComponent, PageHeaderComponent, StatCardComponent, MoneyCardComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ลูกหนี้ (ACCOUNT_RECEIVABLE)" [description]="'ลูกหนี้ค่าธรรมเนียมนักเรียนและลูกหนี้อื่น แยกตามอายุหนี้ ณ วันที่ ' + (fs.today | thaiDate)">
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
      <button hlmBtn size="sm" (click)="openAr()"><ng-icon name="lucidePlus" /> ตั้งลูกหนี้อื่น</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-money-card label="ลูกหนี้ค่าธรรมเนียมนักเรียน" [value]="fs.studentReceivable()" icon="lucideWalletCards" iconClass="bg-amber-100 text-amber-700" [hint]="students().length + ' คน'" />
      <app-money-card label="เกินกำหนดเกิน 90 วัน" [value]="bucketAmount('OVER90')" icon="lucideTriangleAlert" iconClass="bg-red-100 text-red-700" hint="ควรติดตามเร่งด่วน" />
      <app-money-card label="ลูกหนี้อื่นคงค้าง" [value]="fs.otherReceivable()" icon="lucideBuilding2" [hint]="openArList().length + ' ราย'" />
      <app-stat-card label="ส่งแจ้งเตือนแล้ววันนี้" [value]="remindedToday()" icon="lucideBell" iconClass="bg-sky-100 text-sky-700" />
    </div>

    <div class="mb-6 grid gap-4 xl:grid-cols-3">
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>อายุลูกหนี้ (Aging)</h3><p hlmCardDescription>นับจากวันครบกำหนดชำระ</p></div>
        <div hlmCardContent>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr><th hlmTh>ช่วงอายุ</th><th hlmTh class="text-right">นักเรียน</th><th hlmTh class="text-right">อื่น ๆ</th></tr>
            </thead>
            <tbody hlmTBody>
              @for (b of aging(); track b.bucket) {
                <tr hlmTr class="cursor-pointer" (click)="bucket.set(bucket() === b.bucket ? '' : b.bucket)" [class.bg-muted]="bucket() === b.bucket">
                  <td hlmTd><span hlmBadge variant="outline" [class]="bucketTone[b.bucket]">{{ b.label }}</span></td>
                  <td hlmTd class="text-right tabular-nums">{{ b.student | baht }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ b.other | baht }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader><h3 hlmCardTitle>ลูกหนี้ค่าธรรมเนียมตามช่วงอายุ</h3></div>
        <div hlmCardContent><app-chart class="h-64" [config]="agingChart()" /></div>
      </section>
    </div>

    <hlm-tabs tab="students">
      <hlm-tabs-list class="mb-4">
        <button hlmTabsTrigger="students">ลูกหนี้นักเรียน ({{ filteredStudents().length }})</button>
        <button hlmTabsTrigger="other">ลูกหนี้อื่น ({{ fs.db().arInvoices.length }})</button>
      </hlm-tabs-list>

      <div hlmTabsContent="students">
        <section hlmCard>
          <div hlmCardHeader class="flex flex-row flex-wrap items-center gap-2">
            @if (bucket()) {
              <span hlmBadge variant="outline" [class]="bucketTone[bucket() || 'CURRENT']">{{ agingLabel[bucket() || 'CURRENT'] }} <button type="button" (click)="bucket.set('')"><ng-icon name="lucideX" /></button></span>
            }
            <input hlmInput class="ml-auto h-8 w-56" placeholder="ค้นหาชื่อ / รหัส / ห้อง" [ngModel]="q()" (ngModelChange)="q.set($event)" />
          </div>
          <div hlmCardContent>
            <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>นักเรียน</th>
                    <th hlmTh>ห้อง</th>
                    <th hlmTh>ใบแจ้งหนี้ค้าง</th>
                    <th hlmTh>อายุหนี้</th>
                    <th hlmTh class="text-right">ยอดค้าง</th>
                    <th hlmTh>แจ้งล่าสุด</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (s of filteredStudents(); track s.student_id) {
                    <tr hlmTr>
                      <td hlmTd><p>{{ s.name }}</p><p class="text-muted-foreground font-mono text-xs">{{ s.code }}</p></td>
                      <td hlmTd>{{ s.classCode }}</td>
                      <td hlmTd class="text-xs">
                        @for (i of s.invoices; track i.invoice_id) {
                          <a class="font-mono underline" routerLink="/admin/finance/invoices" [queryParams]="{ invoice: i.invoice_id }">{{ i.invoice_no }}</a> ({{ i.termText }})<br />
                        }
                      </td>
                      <td hlmTd>
                        <span hlmBadge variant="outline" [class]="bucketTone[s.bucket]">{{ agingLabel[s.bucket] }}</span>
                        @if (s.days > 0) {
                          <p class="text-muted-foreground text-xs">{{ s.days }} วัน</p>
                        }
                      </td>
                      <td hlmTd class="text-right font-medium tabular-nums">{{ s.balance | baht }}</td>
                      <td hlmTd class="text-xs">{{ s.lastSent ? (s.lastSent | thaiDate) : '-' }}</td>
                      <td hlmTd class="text-right whitespace-nowrap">
                        <button hlmBtn variant="ghost" size="sm" (click)="remind(s.invoices)"><ng-icon name="lucideBell" /> แจ้งเตือน</button>
                        <a hlmBtn variant="ghost" size="sm" routerLink="/admin/finance/payments" [queryParams]="{ invoice: s.invoices[0].invoice_id }"><ng-icon name="lucideHandCoins" /></a>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ไม่มีลูกหนี้ค้างชำระ</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="other">
        <section hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>เลขที่ / วันที่</th>
                    <th hlmTh>ลูกหนี้</th>
                    <th hlmTh>รายละเอียด</th>
                    <th hlmTh>ครบกำหนด</th>
                    <th hlmTh class="text-right">ยอดหนี้</th>
                    <th hlmTh class="text-right">คงค้าง</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (a of arRows(); track a.ar_invoice_id) {
                    <tr hlmTr>
                      <td hlmTd><p class="font-mono text-xs">{{ a.invoice_no }}</p><p class="text-muted-foreground text-xs">{{ a.invoice_date | thaiDate }}</p></td>
                      <td hlmTd>{{ a.customer_name }}</td>
                      <td hlmTd class="max-w-xs">{{ a.description }}<p class="text-muted-foreground text-xs">{{ fs.incomeTypeLabel(a.income_type) }}</p></td>
                      <td hlmTd class="text-xs">
                        {{ a.due_date | thaiDate }}
                        @if (a.balance > 0) {
                          <br /><span hlmBadge variant="outline" [class]="bucketTone[a.bucket]">{{ agingLabel[a.bucket] }}</span>
                        }
                      </td>
                      <td hlmTd class="text-right tabular-nums">{{ a.amount | baht }}</td>
                      <td hlmTd class="text-right font-medium tabular-nums">{{ a.balance | baht }}</td>
                      <td hlmTd><span hlmBadge variant="outline" [class]="tone(a.status)">{{ statusLabel(a.status) }}</span></td>
                      <td hlmTd class="text-right">
                        @if (a.balance > 0) {
                          <button hlmBtn size="sm" (click)="openReceive(a)"><ng-icon name="lucideHandCoins" /> รับชำระ</button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </hlm-tabs>

    <hlm-dialog [state]="arOpen() ? 'open' : 'closed'" (closed)="arOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header><h3 hlmDialogTitle>ตั้งลูกหนี้อื่น</h3><p class="text-muted-foreground text-sm">ลงบัญชี Dr ลูกหนี้อื่น (1202) Cr รายได้ตามประเภท</p></hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="ชื่อลูกหนี้" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="arForm.customer_name" /></app-field>
          <app-field label="รายละเอียด" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="arForm.description" /></app-field>
          <app-field label="ประเภทรายได้">
            <hlm-native-select [(ngModel)]="arForm.income_type">
              @for (t of incomeTypes; track t.value) {
                <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="จำนวนเงิน (บาท)" [required]="true"><input hlmInput type="number" min="0" [(ngModel)]="arForm.amount" /></app-field>
          <app-field label="วันที่"><input hlmInput type="date" [(ngModel)]="arForm.invoice_date" /></app-field>
          <app-field label="ครบกำหนด"><input hlmInput type="date" [(ngModel)]="arForm.due_date" /></app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="arOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveAr()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="receiving() ? 'open' : 'closed'" (closed)="receiving.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        @if (receiving(); as a) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>รับชำระ {{ a.invoice_no }}</h3>
            <p class="text-muted-foreground text-sm">{{ a.customer_name }} · คงค้าง {{ a.amount - a.paid_amount | baht }} บาท</p>
          </hlm-dialog-header>
          <div class="grid gap-3 sm:grid-cols-2">
            <app-field label="จำนวนเงิน"><input hlmInput type="number" min="0" [(ngModel)]="receiveForm.amount" /></app-field>
            <app-field label="วันที่รับ"><input hlmInput type="date" [(ngModel)]="receiveForm.date" /></app-field>
            <app-field label="ช่องทาง" class="sm:col-span-2">
              <hlm-native-select [(ngModel)]="receiveForm.method">
                @for (m of methods; track m.value) {
                  <option hlmNativeSelectOption [value]="m.value">{{ m.label }}</option>
                }
              </hlm-native-select>
            </app-field>
          </div>
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="receiving.set(null)">ยกเลิก</button>
            <button hlmBtn (click)="receive(a)">บันทึกรับชำระ</button>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ReceivablesPage {
  protected readonly fs = inject(FinanceService);
  protected readonly bucketTone = BUCKET_TONE;
  protected readonly agingLabel = AGING_LABEL;
  protected readonly incomeTypes = INCOME_TYPES;
  protected readonly methods = PAYMENT_METHODS;
  protected readonly bucket = signal<AgingBucket | ''>('');
  protected readonly q = signal('');
  protected readonly arOpen = signal(false);
  protected readonly receiving = signal<FnArInvoice | null>(null);
  protected arForm = this.blankAr();
  protected receiveForm = { amount: 0, date: this.fs.today, method: 'TRANSFER' as PaymentMethod };

  protected readonly students = computed(() => {
    const today = this.fs.today;
    const map = new Map<string, ReturnType<FinanceService['openInvoices']>>();
    for (const i of this.fs.openInvoices()) map.set(i.student_id, [...(map.get(i.student_id) ?? []), i]);
    return [...map].map(([student_id, invoices]) => {
      const oldest = invoices.reduce((a, b) => (a.due_date < b.due_date ? a : b));
      const sent = invoices.map((i) => i.sent_at ?? '').sort().at(-1) || null;
      return {
        student_id,
        name: invoices[0].studentName,
        code: invoices[0].studentCode,
        classCode: invoices[0].classCode,
        invoices,
        balance: sum(invoices, (i) => i.balance),
        days: oldest.overdueDays,
        bucket: agingBucket(oldest.due_date, today),
        lastSent: sent,
      };
    }).sort((a, b) => b.days - a.days || b.balance - a.balance);
  });

  protected readonly filteredStudents = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.students().filter((s) => (!this.bucket() || s.bucket === this.bucket()) && (!q || s.name.toLowerCase().includes(q) || s.code.includes(q) || s.classCode.includes(q)));
  });

  protected readonly openArList = computed(() => this.fs.db().arInvoices.filter((a) => a.status === 'UNPAID' || a.status === 'PARTIAL'));
  protected readonly arRows = computed(() =>
    [...this.fs.db().arInvoices]
      .sort((a, b) => b.invoice_date.localeCompare(a.invoice_date))
      .map((a) => ({ ...a, balance: round2(a.amount - a.paid_amount), bucket: agingBucket(a.due_date, this.fs.today) })),
  );

  protected readonly aging = computed(() => {
    const today = this.fs.today;
    return BUCKETS.map((bucket) => ({
      bucket,
      label: AGING_LABEL[bucket],
      student: sum(this.fs.openInvoices().filter((i) => agingBucket(i.due_date, today) === bucket), (i) => i.balance),
      other: sum(this.openArList().filter((a) => agingBucket(a.due_date, today) === bucket), (a) => a.amount - a.paid_amount),
    }));
  });

  protected readonly remindedToday = computed(() => new Set(this.fs.openInvoices().filter((i) => i.sent_at?.startsWith(this.fs.today)).map((i) => i.student_id)).size);

  protected readonly agingChart = computed<ChartConfiguration>(() => {
    const rows = this.aging();
    return {
      type: 'bar',
      data: {
        labels: rows.map((r) => r.label),
        datasets: [{ label: 'ยอดค้างชำระ (บาท)', data: rows.map((r) => r.student), backgroundColor: ['#94a3b8', '#f59e0b', '#ea580c', '#dc2626', '#7f1d1d'] }],
      },
      options: { plugins: { legend: { display: false } } },
    } as ChartConfiguration;
  });

  protected bucketAmount(bucket: AgingBucket): number {
    return this.aging().find((b) => b.bucket === bucket)?.student ?? 0;
  }

  protected tone(status: string): string {
    return toneOf(AP_STATUSES, status);
  }

  protected statusLabel(status: ApStatus): string {
    return labelOf(AP_STATUSES, status);
  }

  protected async remind(invoices: { invoice_id: string }[]): Promise<void> {
    const ids = invoices.map((i) => i.invoice_id);
    await this.fs.store.mutate(['invoices', 'notices'], (db) => sendInvoices(db, ids, 'LINE', this.fs.now()));
    toast.success('ส่งแจ้งเตือนค้างชำระถึงผู้ปกครองทาง LINE แล้ว');
  }

  private blankAr() {
    return { customer_name: '', description: '', income_type: 'RENT', amount: 0, invoice_date: this.fs.today, due_date: addDays(this.fs.today, 30) };
  }

  protected openAr(): void {
    this.arForm = this.blankAr();
    this.arOpen.set(true);
  }

  protected async saveAr(): Promise<void> {
    const f = this.arForm;
    if (!f.customer_name.trim() || !f.description.trim()) {
      toast.error('กรุณากรอกชื่อลูกหนี้และรายละเอียด');
      return;
    }
    const res = await this.fs.run(['arInvoices', ...POSTING], (db) =>
      recordArInvoice(db, { ...f, customer_name: f.customer_name.trim(), description: f.description.trim(), amount: Number(f.amount) }, FINANCE_OFFICER, this.fs.now()),
    );
    if (!res) return;
    this.arOpen.set(false);
    toast.success(`ตั้งลูกหนี้ ${res.value.invoice_no} แล้ว`);
  }

  protected openReceive(a: FnArInvoice): void {
    this.receiveForm = { amount: round2(a.amount - a.paid_amount), date: this.fs.today, method: 'TRANSFER' };
    this.receiving.set(a);
  }

  protected async receive(a: FnArInvoice): Promise<void> {
    const f = this.receiveForm;
    const res = await this.fs.run(['arInvoices', 'arReceipts', ...POSTING], (db) => receiveAr(db, { ar_invoice_id: a.ar_invoice_id, amount: Number(f.amount), date: f.date, method: f.method }, FINANCE_OFFICER, this.fs.now()));
    if (!res) return;
    this.receiving.set(null);
    toast.success(`รับชำระ ${a.invoice_no} แล้ว`);
  }

  protected exportCsv(): void {
    downloadCsv('receivables.csv', [
      ['รหัสนักเรียน', 'ชื่อ', 'ห้อง', 'ใบแจ้งหนี้', 'อายุหนี้', 'เกินกำหนด(วัน)', 'ยอดค้าง'],
      ...this.filteredStudents().map((s) => [s.code, s.name, s.classCode, s.invoices.map((i) => i.invoice_no).join(' '), AGING_LABEL[s.bucket], s.days, s.balance]),
    ]);
  }
}
