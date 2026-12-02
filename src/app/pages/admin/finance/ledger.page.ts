import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { ACCOUNT_TYPES, JOURNAL_SOURCES, NORMAL_SIDE } from '../../../core/finance/master';
import type { AccountType, FnAccount } from '../../../core/finance/models';
import { accountTotals, fiscalYearOf, normalBalance, round2, sum } from '../../../core/finance/ops';
import { labelOf } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe, FySelectComponent, toneOf } from './shared';

@Component({
  selector: 'app-ledger-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, FySelectComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="บัญชีแยกประเภท (GENERAL_LEDGER)" description="ผังบัญชี 5 หมวด (สินทรัพย์ หนี้สิน ส่วนของเจ้าของ รายได้ ค่าใช้จ่าย) และความเคลื่อนไหวรายบัญชีพร้อมยอดคงเหลือสะสม">
      <app-fy-select />
    </app-page-header>

    <hlm-tabs [tab]="tab()" (tabActivated)="tab.set($event)">
      <hlm-tabs-list class="mb-4">
        <button hlmTabsTrigger="ledger">บัญชีแยกประเภท</button>
        <button hlmTabsTrigger="accounts">ผังบัญชี (CHART_OF_ACCOUNT)</button>
      </hlm-tabs-list>

      <div hlmTabsContent="ledger">
        <section hlmCard>
          <div hlmCardHeader class="flex flex-row flex-wrap items-end gap-3">
            <app-field label="บัญชี" class="min-w-72">
              <hlm-native-select [ngModel]="accountId()" (ngModelChange)="accountId.set($event)">
                @for (t of types; track t.value) {
                  <optgroup [label]="t.label">
                    @for (a of accountsOf(t.value); track a.account_id) {
                      <option [value]="a.account_id">{{ a.account_code }} {{ a.account_name }}</option>
                    }
                  </optgroup>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="ตั้งแต่"><input hlmInput type="date" [ngModel]="from()" (ngModelChange)="from.set($event)" /></app-field>
            <app-field label="ถึง"><input hlmInput type="date" [ngModel]="to()" (ngModelChange)="to.set($event)" /></app-field>
            <button hlmBtn variant="outline" size="sm" class="ml-auto" (click)="exportLedger()"><ng-icon name="lucideDownload" /> CSV</button>
          </div>
          <div hlmCardContent>
            @if (current(); as a) {
              <div class="mb-3 grid gap-3 sm:grid-cols-4">
                <div class="rounded-md border p-3"><p class="text-muted-foreground text-xs">ยอดยกมา</p><p class="font-semibold tabular-nums">{{ ledger().opening | baht }}</p></div>
                <div class="rounded-md border p-3"><p class="text-muted-foreground text-xs">เดบิตรวม</p><p class="font-semibold tabular-nums">{{ ledger().debit | baht }}</p></div>
                <div class="rounded-md border p-3"><p class="text-muted-foreground text-xs">เครดิตรวม</p><p class="font-semibold tabular-nums">{{ ledger().credit | baht }}</p></div>
                <div class="rounded-md border p-3">
                  <p class="text-muted-foreground text-xs">ยอดคงเหลือ (ด้าน{{ side(a.account_type) === 'DEBIT' ? 'เดบิต' : 'เครดิต' }})</p>
                  <p class="font-semibold tabular-nums">{{ ledger().closing | baht }}</p>
                </div>
              </div>
            }
            <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>วันที่</th>
                    <th hlmTh>เลขที่รายการ</th>
                    <th hlmTh>คำอธิบาย</th>
                    <th hlmTh>ที่มา</th>
                    <th hlmTh class="text-right">เดบิต</th>
                    <th hlmTh class="text-right">เครดิต</th>
                    <th hlmTh class="text-right">คงเหลือ</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  <tr hlmTr class="bg-muted/40">
                    <td hlmTd colspan="6" class="font-medium">ยอดยกมา ณ {{ from() | thaiDate }}</td>
                    <td hlmTd class="text-right font-medium tabular-nums">{{ ledger().opening | baht }}</td>
                  </tr>
                  @for (e of visibleEntries(); track e.detail_id) {
                    <tr hlmTr [class.opacity-60]="e.reversed">
                      <td hlmTd class="text-xs whitespace-nowrap">{{ e.date | thaiDate }}</td>
                      <td hlmTd class="font-mono text-xs">{{ e.journal_no }}</td>
                      <td hlmTd class="max-w-md text-sm">{{ e.description }}{{ e.memo ? ' · ' + e.memo : '' }}</td>
                      <td hlmTd class="text-xs">{{ sourceLabel(e.source) }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ e.debit ? (e.debit | baht) : '' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ e.credit ? (e.credit | baht) : '' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ e.balance | baht }}</td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-6 text-center">ไม่มีความเคลื่อนไหวในช่วงเวลานี้</td></tr>
                  }
                </tbody>
              </table>
            </div>
            @if (ledger().entries.length > visibleEntries().length) {
              <p class="text-muted-foreground mt-2 text-center text-xs">แสดง {{ visibleEntries().length }} รายการล่าสุดจาก {{ ledger().entries.length }} รายการ (ดาวน์โหลด CSV เพื่อดูทั้งหมด)</p>
            }
          </div>
        </section>
      </div>

      <div hlmTabsContent="accounts">
        <section hlmCard>
          <div hlmCardHeader class="flex flex-row items-center justify-between">
            <div>
              <h3 hlmCardTitle>ผังบัญชี</h3>
              <p hlmCardDescription>ยอดคงเหลือ ณ {{ fs.range().to | thaiDate }} (ด้านปกติของหมวดบัญชี)</p>
            </div>
            <button hlmBtn size="sm" (click)="openAccount(null)"><ng-icon name="lucidePlus" /> เพิ่มบัญชี</button>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>รหัสบัญชี</th>
                    <th hlmTh>ชื่อบัญชี</th>
                    <th hlmTh>หมวด</th>
                    <th hlmTh>ด้านปกติ</th>
                    <th hlmTh class="text-right">ยอดคงเหลือ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (a of accountRows(); track a.account_id) {
                    <tr hlmTr [class.opacity-50]="a.status !== 'ACTIVE'">
                      <td hlmTd class="font-mono">{{ a.account_code }}</td>
                      <td hlmTd>
                        {{ a.account_name }}
                        @if (a.is_cash) {
                          <span hlmBadge variant="outline" class="ml-1">เงินสด/เทียบเท่า</span>
                        }
                      </td>
                      <td hlmTd><span hlmBadge variant="outline" [class]="typeTone(a.account_type)">{{ typeLabel(a.account_type) }}</span></td>
                      <td hlmTd class="text-xs">{{ side(a.account_type) === 'DEBIT' ? 'เดบิต' : 'เครดิต' }}</td>
                      <td hlmTd class="text-right tabular-nums" [class.text-red-600]="a.balance < 0">{{ a.balance | baht }}</td>
                      <td hlmTd class="text-right whitespace-nowrap">
                        <button hlmBtn variant="ghost" size="sm" (click)="viewLedger(a.account_id)"><ng-icon name="lucideBookKey" /></button>
                        <button hlmBtn variant="ghost" size="sm" (click)="openAccount(a)"><ng-icon name="lucidePencilLine" /></button>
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

    <hlm-dialog [state]="accountOpen() ? 'open' : 'closed'" (closed)="accountOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <hlm-dialog-header><h3 hlmDialogTitle>{{ editingId ? 'แก้ไขบัญชี' : 'เพิ่มบัญชี' }}</h3></hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="รหัสบัญชี (4 หลัก)" [required]="true"><input hlmInput maxlength="4" [(ngModel)]="accountForm.account_code" [disabled]="!!editingId" /></app-field>
          <app-field label="หมวด" [required]="true">
            <hlm-native-select [(ngModel)]="accountForm.account_type" [disabled]="!!editingId">
              @for (t of types; track t.value) {
                <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ชื่อบัญชี" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="accountForm.account_name" /></app-field>
          <label class="flex items-center gap-2 text-sm"><hlm-checkbox [checked]="accountForm.is_cash" (checkedChange)="accountForm.is_cash = $event" /> เงินสด/รายการเทียบเท่าเงินสด</label>
          <label class="flex items-center gap-2 text-sm"><hlm-checkbox [checked]="accountForm.status === 'ACTIVE'" (checkedChange)="accountForm.status = $event ? 'ACTIVE' : 'INACTIVE'" /> ใช้งาน</label>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="accountOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveAccount()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class LedgerPage {
  protected readonly fs = inject(FinanceService);
  readonly accountQuery = input<string>(undefined, { alias: 'account' });
  protected readonly types = ACCOUNT_TYPES;
  protected readonly tab = signal('ledger');
  protected readonly accountId = signal(`AC-1102`);
  protected readonly from = linkedSignal(() => this.fs.range().from);
  protected readonly to = linkedSignal(() => this.fs.range().to);
  protected readonly accountOpen = signal(false);
  protected editingId = '';
  protected accountForm = this.blank();

  constructor() {
    effect(() => {
      const id = this.accountQuery();
      if (id) untracked(() => this.accountId.set(id.startsWith('AC-') ? id : `AC-${id}`));
    });
  }

  protected readonly current = computed(() => this.fs.accountById().get(this.accountId()));

  protected readonly ledger = computed(() => {
    const a = this.current();
    const db = this.fs.db();
    const from = this.from();
    const to = this.to();
    if (!a) return { opening: 0, debit: 0, credit: 0, closing: 0, entries: [] };
    const nominal = a.account_type === 'REVENUE' || a.account_type === 'EXPENSE';
    // Revenue/expense accounts restart each fiscal year; balance-sheet accounts carry forward.
    const yearStart = nominal ? (fiscalYearOf(db, from)?.start_date ?? from) : undefined;
    const before = accountTotals(db, { from: yearStart, to: prevDay(from), exclude: nominal ? ['CLOSING'] : [] }).get(a.account_id);
    const opening = normalBalance(a.account_type, before);
    const journals = new Map(db.journals.filter((j) => j.journal_date >= from && j.journal_date <= to).map((j) => [j.journal_id, j]));
    const debitSide = NORMAL_SIDE[a.account_type] === 'DEBIT';
    let running = opening;
    const entries = db.journalDetails
      .filter((d) => d.account_id === a.account_id && journals.has(d.journal_id))
      .map((d) => ({ d, j: journals.get(d.journal_id)! }))
      .sort((x, y) => x.j.journal_date.localeCompare(y.j.journal_date) || x.j.journal_no.localeCompare(y.j.journal_no))
      .map(({ d, j }) => {
        running = round2(running + (debitSide ? d.debit_amount - d.credit_amount : d.credit_amount - d.debit_amount));
        return { detail_id: d.detail_id, date: j.journal_date, journal_no: j.journal_no, description: j.description, source: j.source, memo: d.memo, debit: d.debit_amount, credit: d.credit_amount, balance: running, reversed: j.status === 'REVERSED' };
      });
    return { opening, debit: sum(entries, (e) => e.debit), credit: sum(entries, (e) => e.credit), closing: running, entries };
  });
  protected readonly visibleEntries = computed(() => this.ledger().entries.slice(-400));

  protected readonly accountRows = computed(() => {
    const db = this.fs.db();
    const { from, to } = this.fs.range();
    const all = accountTotals(db, { to });
    const nominal = accountTotals(db, { from, to, exclude: ['CLOSING'] });
    return [...db.accounts]
      .sort((a, b) => a.account_code.localeCompare(b.account_code))
      .map((a) => ({ ...a, balance: normalBalance(a.account_type, (a.account_type === 'REVENUE' || a.account_type === 'EXPENSE' ? nominal : all).get(a.account_id)) }));
  });

  protected accountsOf(type: AccountType): FnAccount[] {
    return this.fs.db().accounts.filter((a) => a.account_type === type).sort((a, b) => a.account_code.localeCompare(b.account_code));
  }

  protected side(type: AccountType): 'DEBIT' | 'CREDIT' {
    return NORMAL_SIDE[type];
  }

  protected typeLabel(type: AccountType): string {
    return labelOf(ACCOUNT_TYPES, type);
  }

  protected typeTone(type: AccountType): string {
    return toneOf(ACCOUNT_TYPES, type);
  }

  protected sourceLabel(source: string): string {
    return labelOf(JOURNAL_SOURCES, source as never);
  }

  protected viewLedger(id: string): void {
    this.accountId.set(id);
    this.tab.set('ledger');
  }

  private blank() {
    return { account_code: '', account_name: '', account_type: 'EXPENSE' as AccountType, is_cash: false, status: 'ACTIVE' as FnAccount['status'] };
  }

  protected openAccount(a: FnAccount | null): void {
    this.editingId = a?.account_id ?? '';
    this.accountForm = a ? { account_code: a.account_code, account_name: a.account_name, account_type: a.account_type, is_cash: a.is_cash, status: a.status } : this.blank();
    this.accountOpen.set(true);
  }

  protected async saveAccount(): Promise<void> {
    const f = this.accountForm;
    const code = f.account_code.trim();
    if (!/^\d{4}$/.test(code) || !f.account_name.trim()) {
      toast.error('รหัสบัญชีต้องเป็นตัวเลข 4 หลัก และต้องมีชื่อบัญชี');
      return;
    }
    const prefix = { ASSET: '1', LIABILITY: '2', EQUITY: '3', REVENUE: '4', EXPENSE: '5' }[f.account_type];
    if (!code.startsWith(prefix)) {
      toast.error(`บัญชีหมวด${this.typeLabel(f.account_type)}ต้องขึ้นต้นด้วย ${prefix}`);
      return;
    }
    if (!this.editingId && this.fs.db().accounts.some((a) => a.account_code === code)) {
      toast.error(`มีรหัสบัญชี ${code} อยู่แล้ว`);
      return;
    }
    await this.fs.store.mutate(['accounts'], (db) => {
      const row = db.accounts.find((a) => a.account_id === this.editingId);
      if (row) Object.assign(row, { account_name: f.account_name.trim(), is_cash: f.is_cash, status: f.status });
      else db.accounts.push({ account_id: `AC-${code}`, account_code: code, account_name: f.account_name.trim(), account_type: f.account_type, is_cash: f.is_cash, status: f.status });
    });
    this.accountOpen.set(false);
    toast.success('บันทึกผังบัญชีแล้ว');
  }

  protected exportLedger(): void {
    const a = this.current();
    if (!a) return;
    downloadCsv(`ledger-${a.account_code}.csv`, [
      ['วันที่', 'เลขที่รายการ', 'คำอธิบาย', 'เดบิต', 'เครดิต', 'คงเหลือ'],
      ['', '', 'ยอดยกมา', '', '', this.ledger().opening],
      ...this.ledger().entries.map((e) => [e.date, e.journal_no, e.description, e.debit, e.credit, e.balance]),
    ]);
  }
}

function prevDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
