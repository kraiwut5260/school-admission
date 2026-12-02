import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { AP_STATUSES, EXPENSE_TYPES, FIN_DEPARTMENTS, FINANCE_OFFICER, PAYMENT_METHODS } from '../../../core/finance/master';
import type { ApStatus, FnApInvoice, FnVendor, PaymentMethod } from '../../../core/finance/models';
import { AGING_LABEL, agingBucket, daysBetween, outstanding, payAp, POSTING, recordApInvoice, sum } from '../../../core/finance/ops';
import { labelOf } from '../../../core/master-data';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, MoneyCardComponent, toneOf } from './shared';

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

@Component({
  selector: 'app-payables-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, StatCardComponent, MoneyCardComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="เจ้าหนี้ (ACCOUNT_PAYABLE)" description="ตั้งหนี้จากใบแจ้งหนี้ผู้ขาย (Dr ค่าใช้จ่าย Cr เจ้าหนี้การค้า) และจ่ายชำระตามกำหนด พร้อมรายงานอายุเจ้าหนี้">
      <button hlmBtn variant="outline" size="sm" (click)="openVendor(null)"><ng-icon name="lucideTruck" /> เพิ่มผู้ขาย</button>
      <button hlmBtn size="sm" (click)="openAp()"><ng-icon name="lucidePlus" /> ตั้งหนี้</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-money-card label="เจ้าหนี้คงค้าง" [value]="fs.payable()" icon="lucideTruck" iconClass="bg-amber-100 text-amber-700" [hint]="openCount() + ' ใบ'" />
      <app-money-card label="เกินกำหนดชำระ" [value]="overdue()" icon="lucideTriangleAlert" iconClass="bg-red-100 text-red-700" />
      <app-money-card label="ครบกำหนดใน 7 วัน" [value]="dueSoon()" icon="lucideCalendarClock" />
      <app-stat-card label="ผู้ขายที่ใช้งาน" [value]="activeVendors()" icon="lucideBuilding2" iconClass="bg-sky-100 text-sky-700" />
    </div>

    <hlm-tabs tab="ap">
      <hlm-tabs-list class="mb-4">
        <button hlmTabsTrigger="ap">ใบแจ้งหนี้ผู้ขาย</button>
        <button hlmTabsTrigger="vendors">ผู้ขาย ({{ fs.db().vendors.length }})</button>
        <button hlmTabsTrigger="payments">ประวัติการจ่าย</button>
      </hlm-tabs-list>

      <div hlmTabsContent="ap">
        <section hlmCard>
          <div hlmCardHeader class="flex flex-row flex-wrap items-center gap-2">
            <div class="flex flex-wrap gap-1">
              <button hlmBtn size="sm" [variant]="status() === 'OPEN' ? 'default' : 'outline'" (click)="status.set('OPEN')">ค้างชำระ</button>
              <button hlmBtn size="sm" [variant]="status() === 'PAID' ? 'default' : 'outline'" (click)="status.set('PAID')">ชำระแล้ว</button>
              <button hlmBtn size="sm" [variant]="status() === '' ? 'default' : 'outline'" (click)="status.set('')">ทั้งหมด</button>
            </div>
            <hlm-native-select size="sm" [ngModel]="vendor()" (ngModelChange)="vendor.set($event)">
              <option hlmNativeSelectOption value="">ทุกผู้ขาย</option>
              @for (v of fs.db().vendors; track v.vendor_id) {
                <option hlmNativeSelectOption [value]="v.vendor_id">{{ v.vendor_name }}</option>
              }
            </hlm-native-select>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>ผู้ขาย / เลขที่</th>
                    <th hlmTh>รายละเอียด</th>
                    <th hlmTh>วันที่ / ครบกำหนด</th>
                    <th hlmTh class="text-right">ยอดหนี้</th>
                    <th hlmTh class="text-right">คงค้าง</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (a of apRows(); track a.ap_invoice_id) {
                    <tr hlmTr>
                      <td hlmTd><p>{{ a.vendorName }}</p><p class="text-muted-foreground font-mono text-xs">{{ a.invoice_no }}</p></td>
                      <td hlmTd class="max-w-xs">
                        {{ a.description }}
                        <p class="text-muted-foreground text-xs">{{ fs.expenseTypeLabel(a.expense_type) }} · {{ fs.departmentName(a.department_id) }}</p>
                      </td>
                      <td hlmTd class="text-xs">
                        {{ a.invoice_date | thaiDate }}<br />
                        <span [class.text-red-600]="a.late > 0">{{ a.due_date | thaiDate }}{{ a.late > 0 ? ' (' + a.aging + ')' : '' }}</span>
                      </td>
                      <td hlmTd class="text-right tabular-nums">{{ a.total_amount | baht }}</td>
                      <td hlmTd class="text-right font-medium tabular-nums">{{ a.balance | baht }}</td>
                      <td hlmTd><span hlmBadge variant="outline" [class]="tone(a.status)">{{ statusLabel(a.status) }}</span></td>
                      <td hlmTd class="text-right">
                        @if (a.status === 'UNPAID' || a.status === 'PARTIAL') {
                          <button hlmBtn size="sm" (click)="openPay(a)"><ng-icon name="lucideBanknote" /> จ่ายชำระ</button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ไม่มีรายการ</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="vendors">
        <section hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>รหัส</th>
                    <th hlmTh>ชื่อผู้ขาย</th>
                    <th hlmTh>เลขประจำตัวผู้เสียภาษี</th>
                    <th hlmTh>ติดต่อ</th>
                    <th hlmTh>หมวด</th>
                    <th hlmTh class="text-right">ยอดซื้อปีนี้</th>
                    <th hlmTh class="text-right">คงค้าง</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (v of vendorRows(); track v.vendor_id) {
                    <tr hlmTr [class.opacity-50]="v.status !== 'ACTIVE'">
                      <td hlmTd class="font-mono text-xs">{{ v.vendor_code }}</td>
                      <td hlmTd>{{ v.vendor_name }}</td>
                      <td hlmTd class="font-mono text-xs">{{ v.tax_id }}</td>
                      <td hlmTd class="text-xs">{{ v.contact }}<br /><span class="text-muted-foreground">{{ v.phone }}</span></td>
                      <td hlmTd class="text-xs">{{ v.category }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ v.purchased | baht }}</td>
                      <td hlmTd class="text-right font-medium tabular-nums">{{ v.balance | baht }}</td>
                      <td hlmTd class="text-right"><button hlmBtn variant="ghost" size="sm" (click)="openVendor(v)"><ng-icon name="lucidePencilLine" /></button></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="payments">
        <section hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>วันที่จ่าย</th>
                    <th hlmTh>ผู้ขาย</th>
                    <th hlmTh>ใบแจ้งหนี้</th>
                    <th hlmTh>ช่องทาง / อ้างอิง</th>
                    <th hlmTh class="text-right">จำนวนเงิน</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (p of paymentRows(); track p.ap_payment_id) {
                    <tr hlmTr>
                      <td hlmTd>{{ p.payment_date | thaiDate }}</td>
                      <td hlmTd>{{ p.vendorName }}</td>
                      <td hlmTd class="font-mono text-xs">{{ p.invoiceNo }}</td>
                      <td hlmTd class="text-xs">{{ fs.methodLabel(p.payment_method) }} {{ p.ref_no }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ p.amount | baht }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </hlm-tabs>

    <hlm-dialog [state]="apOpen() ? 'open' : 'closed'" (closed)="apOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header><h3 hlmDialogTitle>ตั้งหนี้จากใบแจ้งหนี้ผู้ขาย</h3></hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="ผู้ขาย" [required]="true" class="sm:col-span-2">
            <hlm-native-select [(ngModel)]="apForm.vendor_id">
              @for (v of activeVendorList(); track v.vendor_id) {
                <option hlmNativeSelectOption [value]="v.vendor_id">{{ v.vendor_name }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="เลขที่ใบแจ้งหนี้ผู้ขาย" [required]="true"><input hlmInput [(ngModel)]="apForm.invoice_no" /></app-field>
          <app-field label="จำนวนเงิน (บาท)" [required]="true"><input hlmInput type="number" min="0" [(ngModel)]="apForm.total_amount" /></app-field>
          <app-field label="วันที่"><input hlmInput type="date" [(ngModel)]="apForm.invoice_date" /></app-field>
          <app-field label="ครบกำหนดชำระ"><input hlmInput type="date" [(ngModel)]="apForm.due_date" /></app-field>
          <app-field label="รายละเอียด" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="apForm.description" /></app-field>
          <app-field label="ประเภทค่าใช้จ่าย">
            <hlm-native-select [(ngModel)]="apForm.expense_type">
              @for (t of expenseTypes; track t.value) {
                <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ฝ่าย (ตัดงบประมาณ)">
            <hlm-native-select [(ngModel)]="apForm.department_id">
              @for (d of departments; track d.value) {
                <option hlmNativeSelectOption [value]="d.value">{{ d.label }}</option>
              }
            </hlm-native-select>
          </app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="apOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveAp()">ตั้งหนี้</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="paying() ? 'open' : 'closed'" (closed)="paying.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        @if (paying(); as a) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>จ่ายชำระ {{ a.invoice_no }}</h3>
            <p class="text-muted-foreground text-sm">{{ vendorName(a.vendor_id) }} · คงค้าง {{ balanceOf(a) | baht }} บาท</p>
          </hlm-dialog-header>
          <div class="grid gap-3 sm:grid-cols-2">
            <app-field label="จำนวนเงิน"><input hlmInput type="number" min="0" [(ngModel)]="payForm.amount" /></app-field>
            <app-field label="วันที่จ่าย"><input hlmInput type="date" [(ngModel)]="payForm.date" /></app-field>
            <app-field label="ช่องทาง">
              <hlm-native-select [(ngModel)]="payForm.method">
                @for (m of methods; track m.value) {
                  <option hlmNativeSelectOption [value]="m.value">{{ m.label }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="เลขอ้างอิง / เช็ค"><input hlmInput [(ngModel)]="payForm.ref_no" /></app-field>
          </div>
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="paying.set(null)">ยกเลิก</button>
            <button hlmBtn (click)="pay(a)">ยืนยันจ่ายชำระ</button>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="vendorOpen() ? 'open' : 'closed'" (closed)="vendorOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header><h3 hlmDialogTitle>{{ editingVendor ? 'แก้ไขผู้ขาย' : 'เพิ่มผู้ขาย' }}</h3></hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="รหัส" [required]="true"><input hlmInput [(ngModel)]="vendorForm.vendor_code" /></app-field>
          <app-field label="เลขประจำตัวผู้เสียภาษี"><input hlmInput maxlength="13" [(ngModel)]="vendorForm.tax_id" /></app-field>
          <app-field label="ชื่อผู้ขาย" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="vendorForm.vendor_name" /></app-field>
          <app-field label="ผู้ติดต่อ"><input hlmInput [(ngModel)]="vendorForm.contact" /></app-field>
          <app-field label="โทรศัพท์"><input hlmInput [(ngModel)]="vendorForm.phone" /></app-field>
          <app-field label="หมวดสินค้า/บริการ"><input hlmInput [(ngModel)]="vendorForm.category" /></app-field>
          <label class="flex items-center gap-2 pt-6 text-sm">
            <hlm-checkbox [checked]="vendorForm.status === 'ACTIVE'" (checkedChange)="vendorForm.status = $event ? 'ACTIVE' : 'INACTIVE'" /> ใช้งาน
          </label>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="vendorOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveVendor()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class PayablesPage {
  protected readonly fs = inject(FinanceService);
  protected readonly expenseTypes = EXPENSE_TYPES;
  protected readonly departments = FIN_DEPARTMENTS;
  protected readonly methods = PAYMENT_METHODS;
  protected readonly status = signal<'OPEN' | 'PAID' | ''>('OPEN');
  protected readonly vendor = signal('');
  protected readonly apOpen = signal(false);
  protected readonly vendorOpen = signal(false);
  protected readonly paying = signal<FnApInvoice | null>(null);
  protected editingVendor = '';
  protected apForm = this.blankAp();
  protected vendorForm = this.blankVendor();
  protected payForm = { amount: 0, date: this.fs.today, method: 'TRANSFER' as PaymentMethod, ref_no: '' };

  private readonly open = computed(() => this.fs.db().apInvoices.filter((a) => a.status === 'UNPAID' || a.status === 'PARTIAL'));
  protected readonly openCount = computed(() => this.open().length);
  protected readonly overdue = computed(() => sum(this.open().filter((a) => a.due_date < this.fs.today), (a) => outstanding(a)));
  protected readonly dueSoon = computed(() => {
    const limit = addDays(this.fs.today, 7);
    return sum(this.open().filter((a) => a.due_date >= this.fs.today && a.due_date <= limit), (a) => outstanding(a));
  });
  protected readonly activeVendorList = computed(() => this.fs.db().vendors.filter((v) => v.status === 'ACTIVE'));
  protected readonly activeVendors = computed(() => this.activeVendorList().length);

  protected readonly apRows = computed(() => {
    const vendors = this.fs.vendorById();
    const today = this.fs.today;
    return this.fs
      .db()
      .apInvoices.filter((a) => {
        const s = this.status();
        const open = a.status === 'UNPAID' || a.status === 'PARTIAL';
        return (!s || (s === 'OPEN' ? open : a.status === 'PAID')) && (!this.vendor() || a.vendor_id === this.vendor());
      })
      .map((a) => {
        const balance = outstanding(a);
        const late = balance > 0 ? daysBetween(a.due_date, today) : 0;
        return { ...a, vendorName: vendors.get(a.vendor_id)?.vendor_name ?? a.vendor_id, balance, late, aging: AGING_LABEL[agingBucket(a.due_date, today)] };
      })
      .sort((a, b) => b.invoice_date.localeCompare(a.invoice_date));
  });

  protected readonly vendorRows = computed(() => {
    const { from, to } = this.fs.range();
    return this.fs.db().vendors.map((v) => {
      const bills = this.fs.db().apInvoices.filter((a) => a.vendor_id === v.vendor_id && a.status !== 'CANCEL');
      return {
        ...v,
        purchased: sum(bills.filter((a) => a.invoice_date >= from && a.invoice_date <= to), (a) => a.total_amount),
        balance: sum(bills, (a) => outstanding(a)),
      };
    });
  });

  protected readonly paymentRows = computed(() => {
    const ap = new Map(this.fs.db().apInvoices.map((a) => [a.ap_invoice_id, a]));
    const vendors = this.fs.vendorById();
    return [...this.fs.db().apPayments]
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date))
      .map((p) => {
        const a = ap.get(p.ap_invoice_id);
        return { ...p, invoiceNo: a?.invoice_no ?? '-', vendorName: vendors.get(a?.vendor_id ?? '')?.vendor_name ?? '-' };
      });
  });

  protected tone(status: string): string {
    return toneOf(AP_STATUSES, status);
  }

  protected statusLabel(status: ApStatus): string {
    return labelOf(AP_STATUSES, status);
  }

  protected vendorName(id: string): string {
    return this.fs.vendorById().get(id)?.vendor_name ?? id;
  }

  protected balanceOf(a: FnApInvoice): number {
    return outstanding(a);
  }

  private blankAp() {
    return { vendor_id: 'V003', invoice_no: '', invoice_date: this.fs.today, due_date: addDays(this.fs.today, 30), description: '', expense_type: 'SERVICE', department_id: 'D-BUILDING', total_amount: 0 };
  }

  private blankVendor() {
    return { vendor_code: '', vendor_name: '', tax_id: '', phone: '', contact: '', category: '', status: 'ACTIVE' as FnVendor['status'] };
  }

  protected openAp(): void {
    this.apForm = this.blankAp();
    this.apForm.vendor_id = this.activeVendorList()[0]?.vendor_id ?? '';
    this.apOpen.set(true);
  }

  protected async saveAp(): Promise<void> {
    const f = this.apForm;
    if (!f.vendor_id || !f.invoice_no.trim() || !f.description.trim()) {
      toast.error('กรุณากรอกผู้ขาย เลขที่ใบแจ้งหนี้ และรายละเอียด');
      return;
    }
    if (f.due_date < f.invoice_date) {
      toast.error('วันครบกำหนดต้องไม่ก่อนวันที่ใบแจ้งหนี้');
      return;
    }
    const res = await this.fs.run(['apInvoices', 'budgetTransactions', ...POSTING], (db) =>
      recordApInvoice(db, { ...f, invoice_no: f.invoice_no.trim(), description: f.description.trim(), total_amount: Number(f.total_amount) }, FINANCE_OFFICER, this.fs.now()),
    );
    if (!res) return;
    this.apOpen.set(false);
    toast.success('ตั้งหนี้และลงบัญชีเจ้าหนี้แล้ว');
  }

  protected openPay(a: FnApInvoice): void {
    this.payForm = { amount: outstanding(a), date: this.fs.today, method: 'TRANSFER', ref_no: '' };
    this.paying.set(a);
  }

  protected async pay(a: FnApInvoice): Promise<void> {
    const f = this.payForm;
    const res = await this.fs.run(['apInvoices', 'apPayments', ...POSTING], (db) =>
      payAp(db, { ap_invoice_id: a.ap_invoice_id, amount: Number(f.amount), date: f.date, method: f.method, ref_no: f.ref_no.trim() }, FINANCE_OFFICER, this.fs.now()),
    );
    if (!res) return;
    this.paying.set(null);
    toast.success(`จ่ายชำระ ${a.invoice_no} แล้ว`);
  }

  protected openVendor(v: FnVendor | null): void {
    this.editingVendor = v?.vendor_id ?? '';
    this.vendorForm = v ? { vendor_code: v.vendor_code, vendor_name: v.vendor_name, tax_id: v.tax_id, phone: v.phone, contact: v.contact, category: v.category, status: v.status } : this.blankVendor();
    if (!v) this.vendorForm.vendor_code = `VD${String(this.fs.db().vendors.length + 1).padStart(3, '0')}`;
    this.vendorOpen.set(true);
  }

  protected async saveVendor(): Promise<void> {
    const f = this.vendorForm;
    if (!f.vendor_code.trim() || !f.vendor_name.trim()) {
      toast.error('กรุณากรอกรหัสและชื่อผู้ขาย');
      return;
    }
    if (f.tax_id && !/^\d{13}$/.test(f.tax_id)) {
      toast.error('เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก');
      return;
    }
    await this.fs.store.mutate(['vendors'], (db) => {
      const values = { ...f, vendor_code: f.vendor_code.trim(), vendor_name: f.vendor_name.trim() };
      const row = db.vendors.find((v) => v.vendor_id === this.editingVendor);
      if (row) Object.assign(row, values);
      else db.vendors.push({ vendor_id: `V${String(db.vendors.length + 1).padStart(3, '0')}-${Date.now().toString(36)}`, ...values });
    });
    this.vendorOpen.set(false);
    toast.success('บันทึกผู้ขายแล้ว');
  }
}
