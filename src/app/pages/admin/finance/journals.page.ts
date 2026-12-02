import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { ACCOUNT_TYPES, FINANCE_OFFICER, JOURNAL_SOURCES } from '../../../core/finance/master';
import type { FnJournal, JournalSource } from '../../../core/finance/models';
import { postJournal, POSTING, reverseJournal, round2, sum } from '../../../core/finance/ops';
import { labelOf } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, FySelectComponent } from './shared';

interface EntryLine {
  account: string;
  debit: number | null;
  credit: number | null;
  memo: string;
}

const PAGE = 200;

@Component({
  selector: 'app-journals-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, StatCardComponent, FySelectComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="สมุดรายวันทั่วไป (JOURNAL)" description="ทุกเอกสาร (ใบแจ้งหนี้ ใบเสร็จ รายจ่าย เจ้าหนี้ เงินเดือน ฯลฯ) ลงบัญชีคู่อัตโนมัติ · บันทึกรายการปรับปรุงด้วยมือได้ที่นี่">
      <app-fy-select />
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
      <button hlmBtn size="sm" (click)="openEntry()"><ng-icon name="lucidePlus" /> บันทึกรายการทั่วไป</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="รายการบัญชีในปี" [value]="yearJournals().length" icon="lucideNotebookTabs" />
      <app-stat-card label="บันทึกด้วยมือ" [value]="manualCount()" icon="lucidePencilLine" iconClass="bg-amber-100 text-amber-700" />
      <app-stat-card label="กลับรายการแล้ว" [value]="reversedCount()" icon="lucideUndo2" iconClass="bg-red-100 text-red-700" />
      <div hlmCard size="sm">
        <div hlmCardContent class="flex items-center gap-4">
          <div class="flex size-11 items-center justify-center rounded-lg" [class]="balanced().ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'">
            <ng-icon [name]="balanced().ok ? 'lucideScale' : 'lucideTriangleAlert'" class="text-xl" />
          </div>
          <div>
            <p class="text-muted-foreground text-xs">ยอดเดบิต = เครดิต (ทั้งระบบ)</p>
            <p class="font-semibold" [class.text-red-600]="!balanced().ok">{{ balanced().ok ? 'สมดุล' : 'ไม่สมดุล' }}</p>
            <p class="text-muted-foreground text-xs tabular-nums">฿{{ balanced().debit | baht }}</p>
          </div>
        </div>
      </div>
    </div>

    <section hlmCard>
      <div hlmCardHeader class="flex flex-row flex-wrap items-end gap-3">
        <app-field label="ค้นหา (เลขที่ / เอกสารอ้างอิง / คำอธิบาย)" class="min-w-64 flex-1">
          <input hlmInput placeholder="เช่น INV2569, RC2569-00012, ค่าไฟฟ้า" [ngModel]="search()" (ngModelChange)="search.set($event); limit.set(PAGE)" />
        </app-field>
        <app-field label="ที่มา">
          <hlm-native-select [ngModel]="source()" (ngModelChange)="source.set($event); limit.set(PAGE)">
            <option value="">ทั้งหมด</option>
            @for (s of sources; track s.value) {
              <option [value]="s.value">{{ s.label }}</option>
            }
          </hlm-native-select>
        </app-field>
        <app-field label="เดือน">
          <hlm-native-select [ngModel]="month()" (ngModelChange)="month.set($event); limit.set(PAGE)">
            <option value="">ทั้งปีงบประมาณ</option>
            @for (m of months(); track m.value) {
              <option [value]="m.value">{{ m.label }}</option>
            }
          </hlm-native-select>
        </app-field>
      </div>
      <div hlmCardContent>
        @if (search().trim()) {
          <p class="text-muted-foreground mb-2 text-xs">กำลังค้นหาในทุกปีงบประมาณ · พบ {{ filtered().length }} รายการ</p>
        }
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>วันที่</th>
                <th hlmTh>เลขที่</th>
                <th hlmTh>คำอธิบาย</th>
                <th hlmTh>ที่มา</th>
                <th hlmTh>เอกสารอ้างอิง</th>
                <th hlmTh class="text-right">จำนวนเงิน</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (j of visible(); track j.journal_id) {
                <tr hlmTr class="cursor-pointer" [class.opacity-60]="j.status === 'REVERSED'" (click)="detailId.set(j.journal_id)">
                  <td hlmTd class="text-xs whitespace-nowrap">{{ j.journal_date | thaiDate }}</td>
                  <td hlmTd class="font-mono text-xs">{{ j.journal_no }}</td>
                  <td hlmTd class="max-w-md truncate text-sm">{{ j.description }}</td>
                  <td hlmTd><span hlmBadge variant="outline">{{ sourceLabel(j.source) }}</span></td>
                  <td hlmTd class="font-mono text-xs">{{ j.ref_no || '-' }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ amountOf(j.journal_id) | baht }}</td>
                  <td hlmTd>
                    @if (j.status === 'REVERSED') {
                      <span hlmBadge class="bg-red-100 text-red-700">กลับรายการแล้ว</span>
                    } @else {
                      <span hlmBadge class="bg-emerald-100 text-emerald-800">ผ่านรายการ</span>
                    }
                  </td>
                  <td hlmTd class="text-right"><ng-icon name="lucideChevronRight" class="text-muted-foreground" /></td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="8" class="text-muted-foreground py-6 text-center">ไม่พบรายการบัญชี</td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (filtered().length > visible().length) {
          <div class="mt-3 text-center">
            <button hlmBtn variant="outline" size="sm" (click)="limit.set(limit() + PAGE)">แสดงเพิ่ม ({{ visible().length }}/{{ filtered().length }})</button>
          </div>
        }
      </div>
    </section>

    <hlm-dialog [state]="detail() ? 'open' : 'closed'" (closed)="detailId.set('')">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-3xl">
        @if (detail(); as d) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ d.journal_no }} · {{ d.journal_date | thaiDate }}</h3>
            <p hlmDialogDescription>{{ d.description }}</p>
          </hlm-dialog-header>
          <div class="text-muted-foreground flex flex-wrap gap-x-6 gap-y-1 text-xs">
            <span>ที่มา: {{ sourceLabel(d.source) }}</span>
            <span>เอกสาร: {{ d.ref_no || '-' }}</span>
            <span>ผู้บันทึก: {{ d.created_by }}</span>
            <span>บันทึกเมื่อ: {{ d.created_at | thaiDate: true }}</span>
          </div>
          <div hlmTableContainer>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>รหัสบัญชี</th>
                  <th hlmTh>ชื่อบัญชี</th>
                  <th hlmTh>หมายเหตุ</th>
                  <th hlmTh class="text-right">เดบิต</th>
                  <th hlmTh class="text-right">เครดิต</th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (l of detailLines(); track l.detail_id) {
                  <tr hlmTr>
                    <td hlmTd class="font-mono" [class.pl-8]="!l.debit_amount">{{ l.code }}</td>
                    <td hlmTd [class.pl-8]="!l.debit_amount">{{ l.name }}</td>
                    <td hlmTd class="text-muted-foreground text-xs">{{ l.memo }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ l.debit_amount ? (l.debit_amount | baht) : '' }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ l.credit_amount ? (l.credit_amount | baht) : '' }}</td>
                  </tr>
                }
                <tr hlmTr class="font-semibold">
                  <td hlmTd colspan="3" class="text-right">รวม</td>
                  <td hlmTd class="text-right tabular-nums">{{ lineTotal('debit') | baht }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ lineTotal('credit') | baht }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          @if (related(); as r) {
            <p class="text-sm">
              {{ d.reversal_of ? 'กลับรายการของ' : 'ถูกกลับรายการโดย' }}
              <button class="text-primary font-mono underline" (click)="detailId.set(r.journal_id)">{{ r.journal_no }}</button>
            </p>
          }
          <hlm-dialog-footer>
            @if (d.source === 'MANUAL' && d.status === 'POSTED') {
              <button hlmBtn variant="destructive" (click)="reverse(d)"><ng-icon name="lucideUndo2" /> กลับรายการ</button>
            } @else if (d.status === 'POSTED' && d.source !== 'REVERSAL') {
              <p class="text-muted-foreground mr-auto text-xs">รายการอัตโนมัติ: ยกเลิกที่เอกสารต้นทาง (เช่น ยกเลิกใบเสร็จ/ใบแจ้งหนี้) ระบบจะกลับรายการให้เอง</p>
            }
            <button hlmBtn variant="outline" (click)="detailId.set('')">ปิด</button>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="entryOpen() ? 'open' : 'closed'" (closed)="entryOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-4xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>บันทึกรายการทั่วไป (Manual Journal)</h3>
          <p hlmDialogDescription>ใช้สำหรับรายการปรับปรุง ค่าเสื่อมราคา โอนระหว่างบัญชี ฯลฯ · ยอดเดบิตต้องเท่ากับเครดิต</p>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-4">
          <app-field label="วันที่" [required]="true"><input hlmInput type="date" [(ngModel)]="entry.date" /></app-field>
          <app-field label="เลขที่เอกสารอ้างอิง"><input hlmInput [(ngModel)]="entry.ref_no" /></app-field>
          <app-field label="คำอธิบาย" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="entry.description" /></app-field>
        </div>
        <div class="max-h-[45vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh class="w-72">บัญชี</th>
                <th hlmTh class="w-36 text-right">เดบิต</th>
                <th hlmTh class="w-36 text-right">เครดิต</th>
                <th hlmTh>หมายเหตุ</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (l of lines(); track $index; let i = $index) {
                <tr hlmTr>
                  <td hlmTd>
                    <hlm-native-select size="sm" [ngModel]="l.account" (ngModelChange)="patchLine(i, { account: $event })">
                      <option value="">- เลือกบัญชี -</option>
                      @for (t of types; track t.value) {
                        <optgroup [label]="t.label">
                          @for (a of activeAccounts(t.value); track a.account_id) {
                            <option [value]="a.account_code">{{ a.account_code }} {{ a.account_name }}</option>
                          }
                        </optgroup>
                      }
                    </hlm-native-select>
                  </td>
                  <td hlmTd><input hlmInput type="number" min="0" class="h-8 text-right" [ngModel]="l.debit" (ngModelChange)="patchLine(i, { debit: $event, credit: $event ? null : l.credit })" /></td>
                  <td hlmTd><input hlmInput type="number" min="0" class="h-8 text-right" [ngModel]="l.credit" (ngModelChange)="patchLine(i, { credit: $event, debit: $event ? null : l.debit })" /></td>
                  <td hlmTd><input hlmInput class="h-8" [ngModel]="l.memo" (ngModelChange)="patchLine(i, { memo: $event })" /></td>
                  <td hlmTd>
                    <button hlmBtn variant="ghost" size="sm" [disabled]="lines().length <= 2" (click)="removeLine(i)"><ng-icon name="lucideTrash2" /></button>
                  </td>
                </tr>
              }
              <tr hlmTr class="font-semibold">
                <td hlmTd>
                  <button hlmBtn variant="outline" size="sm" (click)="addLine()"><ng-icon name="lucidePlus" /> เพิ่มบรรทัด</button>
                </td>
                <td hlmTd class="text-right tabular-nums">{{ entryTotals().debit | baht }}</td>
                <td hlmTd class="text-right tabular-nums">{{ entryTotals().credit | baht }}</td>
                <td hlmTd colspan="2">
                  @if (entryTotals().diff === 0 && entryTotals().debit > 0) {
                    <span class="text-emerald-700"><ng-icon name="lucideCircleCheck" /> สมดุล</span>
                  } @else {
                    <span class="text-red-600">ผลต่าง {{ entryTotals().diff | baht }}</span>
                  }
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="entryOpen.set(false)">ยกเลิก</button>
          <button hlmBtn [disabled]="entryTotals().diff !== 0 || !entryTotals().debit" (click)="saveEntry()">ผ่านรายการ</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class JournalsPage {
  protected readonly fs = inject(FinanceService);
  readonly q = input<string>();
  protected readonly PAGE = PAGE;
  protected readonly sources = JOURNAL_SOURCES;
  protected readonly types = ACCOUNT_TYPES;
  protected readonly search = signal('');
  protected readonly source = signal<JournalSource | ''>('');
  protected readonly month = signal('');
  protected readonly limit = signal(PAGE);
  protected readonly detailId = signal('');
  protected readonly entryOpen = signal(false);
  protected readonly lines = signal<EntryLine[]>([]);
  protected entry = { date: '', description: '', ref_no: '' };

  constructor() {
    effect(() => {
      const q = this.q();
      if (q) untracked(() => this.search.set(q));
    });
  }

  private readonly amounts = computed(() => {
    const out = new Map<string, number>();
    for (const d of this.fs.db().journalDetails) out.set(d.journal_id, (out.get(d.journal_id) ?? 0) + d.debit_amount);
    return out;
  });

  protected readonly yearJournals = computed(() => {
    const id = this.fs.fyId();
    return this.fs.db().journals.filter((j) => j.fiscal_year_id === id);
  });
  protected readonly manualCount = computed(() => this.yearJournals().filter((j) => j.source === 'MANUAL').length);
  protected readonly reversedCount = computed(() => this.yearJournals().filter((j) => j.status === 'REVERSED').length);
  protected readonly balanced = computed(() => {
    const details = this.fs.db().journalDetails;
    const debit = sum(details, (d) => d.debit_amount);
    const credit = sum(details, (d) => d.credit_amount);
    return { debit, ok: Math.abs(debit - credit) < 0.01 };
  });

  protected readonly months = computed(() => {
    const fy = this.fs.fy();
    if (!fy) return [];
    const out: { value: string; label: string }[] = [];
    for (let d = new Date(`${fy.start_date}T00:00:00Z`); d.toISOString().slice(0, 10) <= fy.end_date; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const ym = d.toISOString().slice(0, 7);
      out.push({ value: ym, label: this.monthText(ym) });
    }
    return out;
  });

  protected readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const source = this.source();
    const month = this.month();
    const base = q ? this.fs.db().journals : this.yearJournals();
    return base
      .filter((j) => !source || j.source === source)
      .filter((j) => q || !month || j.journal_date.startsWith(month))
      .filter((j) => !q || j.journal_no.toLowerCase().includes(q) || j.ref_no.toLowerCase().includes(q) || j.description.toLowerCase().includes(q))
      .sort((a, b) => b.journal_date.localeCompare(a.journal_date) || b.journal_no.localeCompare(a.journal_no));
  });
  protected readonly visible = computed(() => this.filtered().slice(0, this.limit()));

  protected readonly detail = computed(() => this.fs.db().journals.find((j) => j.journal_id === this.detailId()));
  protected readonly detailLines = computed(() => {
    const id = this.detailId();
    const accounts = this.fs.accountById();
    return this.fs
      .db()
      .journalDetails.filter((d) => d.journal_id === id)
      .sort((a, b) => b.debit_amount - a.debit_amount)
      .map((d) => ({ ...d, code: accounts.get(d.account_id)?.account_code ?? '', name: accounts.get(d.account_id)?.account_name ?? d.account_id }));
  });
  protected readonly related = computed(() => {
    const d = this.detail();
    if (!d) return undefined;
    const journals = this.fs.db().journals;
    return d.reversal_of ? journals.find((j) => j.journal_id === d.reversal_of) : journals.find((j) => j.reversal_of === d.journal_id);
  });

  protected readonly entryTotals = computed(() => {
    const debit = sum(this.lines(), (l) => Number(l.debit) || 0);
    const credit = sum(this.lines(), (l) => Number(l.credit) || 0);
    return { debit, credit, diff: round2(Math.abs(debit - credit)) };
  });

  protected amountOf(id: string): number {
    return round2(this.amounts().get(id) ?? 0);
  }

  protected lineTotal(side: 'debit' | 'credit'): number {
    return sum(this.detailLines(), (l) => (side === 'debit' ? l.debit_amount : l.credit_amount));
  }

  protected sourceLabel(source: JournalSource): string {
    return labelOf(JOURNAL_SOURCES, source);
  }

  protected activeAccounts(type: string) {
    return this.fs
      .db()
      .accounts.filter((a) => a.account_type === type && a.status === 'ACTIVE')
      .sort((a, b) => a.account_code.localeCompare(b.account_code));
  }

  private monthText(ym: string): string {
    const [y, m] = ym.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  protected openEntry(): void {
    this.entry = { date: this.fs.today, description: '', ref_no: '' };
    this.lines.set([this.blankLine(), this.blankLine()]);
    this.entryOpen.set(true);
  }

  private blankLine(): EntryLine {
    return { account: '', debit: null, credit: null, memo: '' };
  }

  protected addLine(): void {
    this.lines.update((ls) => [...ls, this.blankLine()]);
  }

  protected removeLine(i: number): void {
    this.lines.update((ls) => ls.filter((_, idx) => idx !== i));
  }

  protected patchLine(i: number, patch: Partial<EntryLine>): void {
    this.lines.update((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }

  protected async saveEntry(): Promise<void> {
    const e = this.entry;
    const lines = this.lines().filter((l) => Number(l.debit) || Number(l.credit));
    if (!e.date || !e.description.trim()) {
      toast.error('กรุณาระบุวันที่และคำอธิบาย');
      return;
    }
    if (lines.some((l) => !l.account)) {
      toast.error('กรุณาเลือกบัญชีให้ครบทุกบรรทัดที่มีจำนวนเงิน');
      return;
    }
    const res = await this.fs.run(POSTING, (db) =>
      postJournal(db, {
        date: e.date,
        description: e.description.trim(),
        source: 'MANUAL',
        ref_no: e.ref_no.trim(),
        lines: lines.map((l) => ({ account: l.account, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0, memo: l.memo })),
        by: FINANCE_OFFICER,
        now: this.fs.now(),
      }),
    );
    if (!res) return;
    this.entryOpen.set(false);
    toast.success(`ผ่านรายการ ${res.value.journal_no} แล้ว`, { action: { label: 'ดูรายการ', onClick: () => this.detailId.set(res.value.journal_id) } });
  }

  protected async reverse(j: FnJournal): Promise<void> {
    const reason = prompt(`เหตุผลการกลับรายการ ${j.journal_no}`, 'บันทึกผิดพลาด');
    if (reason === null) return;
    const date = j.journal_date > this.fs.today ? j.journal_date : this.fs.today;
    const res = await this.fs.run(POSTING, (db) => reverseJournal(db, j.journal_id, date, reason || 'ไม่ระบุเหตุผล', FINANCE_OFFICER, this.fs.now()));
    if (!res?.value) return;
    toast.success(`กลับรายการแล้ว (${res.value.journal_no})`);
    this.detailId.set(res.value.journal_id);
  }

  protected exportCsv(): void {
    const accounts = this.fs.accountById();
    const ids = new Set(this.filtered().map((j) => j.journal_id));
    const byId = new Map(this.filtered().map((j) => [j.journal_id, j]));
    const rows = this.fs
      .db()
      .journalDetails.filter((d) => ids.has(d.journal_id))
      .map((d) => {
        const j = byId.get(d.journal_id)!;
        return [j.journal_date, j.journal_no, j.description, this.sourceLabel(j.source), j.ref_no, accounts.get(d.account_id)?.account_code ?? '', accounts.get(d.account_id)?.account_name ?? '', d.debit_amount, d.credit_amount, d.memo];
      });
    downloadCsv('journals.csv', [['วันที่', 'เลขที่', 'คำอธิบาย', 'ที่มา', 'อ้างอิง', 'รหัสบัญชี', 'ชื่อบัญชี', 'เดบิต', 'เครดิต', 'หมายเหตุ'], ...rows]);
  }
}
