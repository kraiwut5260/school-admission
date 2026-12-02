import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import type { DiscountType, FnScholarship, FnStudentScholarship, SchemeCategory } from '../../../core/finance/models';
import { sum } from '../../../core/finance/ops';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, MoneyCardComponent } from './shared';

@Component({
  selector: 'app-scholarships-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, StatCardComponent, MoneyCardComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="isScholarship() ? 'ทุนการศึกษา (SCHOLARSHIP)' : 'ส่วนลด (DISCOUNT)'" [description]="description()">
      <hlm-native-select size="sm" [ngModel]="year()" (ngModelChange)="year.set($event)">
        @for (y of years(); track y) {
          <option hlmNativeSelectOption [value]="y">ปีการศึกษา {{ y }}</option>
        }
      </hlm-native-select>
      <button hlmBtn variant="outline" size="sm" (click)="openScheme(null)"><ng-icon name="lucidePlus" /> {{ isScholarship() ? 'เพิ่มทุน' : 'เพิ่มส่วนลด' }}</button>
      <button hlmBtn size="sm" (click)="openAssign()"><ng-icon name="lucideUserPlus" /> มอบให้นักเรียน</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card [label]="isScholarship() ? 'ทุนที่เปิดใช้งาน' : 'ส่วนลดที่เปิดใช้งาน'" [value]="activeSchemes()" [icon]="isScholarship() ? 'lucideGift' : 'lucideBadgePercent'" />
      <app-stat-card label="นักเรียนที่ได้รับ (คน)" [value]="activeRecipients()" icon="lucideUsers" iconClass="bg-sky-100 text-sky-700" [hint]="'ปีการศึกษา ' + year()" />
      <app-money-card label="มูลค่าที่หักในใบแจ้งหนี้" [value]="grantedTotal()" icon="lucideHandCoins" iconClass="bg-emerald-100 text-emerald-700" hint="บันทึกบัญชี 5401 ทุนการศึกษาและส่วนลด" />
      <app-stat-card label="ถูกเพิกถอน/สละสิทธิ์" [value]="revokedCount()" icon="lucideBan" iconClass="bg-red-100 text-red-700" />
    </div>

    <hlm-tabs [tab]="tab()" (tabActivated)="tab.set($event)">
      <hlm-tabs-list class="mb-4">
        <button hlmTabsTrigger="schemes">{{ isScholarship() ? 'ประเภททุน' : 'ประเภทส่วนลด' }}</button>
        <button hlmTabsTrigger="recipients">ผู้ได้รับ ({{ recipients().length }})</button>
      </hlm-tabs-list>

      <div hlmTabsContent="schemes">
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          @for (s of schemes(); track s.scholarship_id) {
            <section hlmCard [class.opacity-60]="s.status !== 'ACTIVE'">
              <div hlmCardHeader>
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <h3 hlmCardTitle>{{ s.scholarship_name }}</h3>
                    <p hlmCardDescription>{{ s.scholarship_code }} · {{ s.sponsor || '-' }}</p>
                  </div>
                  <span hlmBadge variant="outline" class="text-base font-semibold">{{ valueText(s) }}</span>
                </div>
              </div>
              <div hlmCardContent class="space-y-2 text-sm">
                <p class="text-muted-foreground">{{ s.description || 'ไม่มีรายละเอียดเงื่อนไข' }}</p>
                <p>หักจาก: {{ appliesLabel(s) }}</p>
                <div>
                  <div class="mb-1 flex justify-between text-xs">
                    <span>ผู้ได้รับปี {{ year() }}</span>
                    <span class="tabular-nums">{{ s.used }}{{ s.quota ? ' / ' + s.quota : '' }} คน</span>
                  </div>
                  @if (s.quota) {
                    <hlm-progress class="h-1.5" [value]="s.used / s.quota * 100 > 100 ? 100 : s.used / s.quota * 100"><hlm-progress-indicator /></hlm-progress>
                  }
                </div>
                <p class="text-xs">มูลค่าที่หักแล้ว <span class="font-medium tabular-nums">฿{{ s.granted | baht }}</span></p>
                <div class="flex justify-end gap-1">
                  @if (s.status !== 'ACTIVE') {
                    <span hlmBadge variant="outline" class="mr-auto">ปิดใช้งาน</span>
                  }
                  <button hlmBtn variant="ghost" size="sm" (click)="openScheme(s)"><ng-icon name="lucidePencilLine" /> แก้ไข</button>
                  <button hlmBtn variant="ghost" size="sm" (click)="removeScheme(s)"><ng-icon name="lucideTrash2" /></button>
                </div>
              </div>
            </section>
          }
        </div>
      </div>

      <div hlmTabsContent="recipients">
        <section hlmCard>
          <div hlmCardHeader class="flex flex-row flex-wrap items-center gap-2">
            <hlm-native-select size="sm" [ngModel]="schemeFilter()" (ngModelChange)="schemeFilter.set($event)">
              <option hlmNativeSelectOption value="">ทุกประเภท</option>
              @for (s of schemes(); track s.scholarship_id) {
                <option hlmNativeSelectOption [value]="s.scholarship_id">{{ s.scholarship_name }}</option>
              }
            </hlm-native-select>
            <input hlmInput class="ml-auto h-8 w-56" placeholder="ค้นหาชื่อ / รหัส / ห้อง" [ngModel]="q()" (ngModelChange)="q.set($event)" />
          </div>
          <div hlmCardContent>
            <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>นักเรียน</th>
                    <th hlmTh>ห้อง</th>
                    <th hlmTh>{{ isScholarship() ? 'ทุน' : 'ส่วนลด' }}</th>
                    <th hlmTh>อนุมัติ</th>
                    <th hlmTh class="text-right">มูลค่าที่หักแล้ว</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (r of filteredRecipients(); track r.student_scholarship_id) {
                    <tr hlmTr [class.opacity-60]="r.status !== 'ACTIVE'">
                      <td hlmTd>
                        <p>{{ r.name }}</p>
                        <p class="text-muted-foreground font-mono text-xs">{{ r.code }}</p>
                      </td>
                      <td hlmTd>{{ r.classCode }}</td>
                      <td hlmTd>{{ r.schemeName }}</td>
                      <td hlmTd class="text-xs">{{ r.approve_date | thaiDate }}<br /><span class="text-muted-foreground">{{ r.approved_by }}</span></td>
                      <td hlmTd class="text-right tabular-nums">{{ r.granted | baht }}</td>
                      <td hlmTd>
                        @if (r.status === 'ACTIVE') {
                          <span hlmBadge variant="outline" class="bg-emerald-100 text-emerald-800">ได้รับสิทธิ์</span>
                        } @else {
                          <span hlmBadge variant="outline" class="bg-red-100 text-red-700">เพิกถอน</span>
                          <p class="text-muted-foreground text-xs">{{ r.remark }}</p>
                        }
                      </td>
                      <td hlmTd class="text-right">
                        <button hlmBtn variant="ghost" size="sm" (click)="toggleStatus(r)">{{ r.status === 'ACTIVE' ? 'เพิกถอน' : 'คืนสิทธิ์' }}</button>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ยังไม่มีผู้ได้รับในปีการศึกษานี้</td></tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="text-muted-foreground mt-3 text-xs">สิทธิ์จะถูกหักอัตโนมัติเมื่อสร้างใบแจ้งหนี้ครั้งถัดไป ใบแจ้งหนี้ที่ออกไปแล้วไม่เปลี่ยนแปลง</p>
          </div>
        </section>
      </div>
    </hlm-tabs>

    <hlm-dialog [state]="schemeOpen() ? 'open' : 'closed'" (closed)="schemeOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ editingId ? 'แก้ไข' : 'เพิ่ม' }}{{ isScholarship() ? 'ทุนการศึกษา' : 'ส่วนลด' }}</h3>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="รหัส" [required]="true"><input hlmInput [(ngModel)]="schemeForm.scholarship_code" /></app-field>
          <app-field label="ผู้ให้ทุน / ผู้รับผิดชอบ"><input hlmInput [(ngModel)]="schemeForm.sponsor" /></app-field>
          <app-field label="ชื่อ" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="schemeForm.scholarship_name" /></app-field>
          <app-field label="รูปแบบ">
            <hlm-native-select [(ngModel)]="schemeForm.discount_type">
              <option hlmNativeSelectOption value="PERCENT">เปอร์เซ็นต์</option>
              <option hlmNativeSelectOption value="AMOUNT">จำนวนเงิน</option>
              <option hlmNativeSelectOption value="FULL">เต็มจำนวน</option>
            </hlm-native-select>
          </app-field>
          @if (schemeForm.discount_type !== 'FULL') {
            <app-field [label]="schemeForm.discount_type === 'PERCENT' ? 'ร้อยละ' : 'จำนวนเงิน (บาท/ภาค)'" [required]="true">
              <input hlmInput type="number" min="0" [(ngModel)]="schemeForm.discount_value" />
            </app-field>
          }
          <app-field label="หักจาก">
            <hlm-native-select [(ngModel)]="schemeForm.applies_to">
              <option hlmNativeSelectOption value="TUITION">ค่าเล่าเรียนเท่านั้น</option>
              <option hlmNativeSelectOption value="ALL">ทุกรายการในใบแจ้งหนี้</option>
              <option hlmNativeSelectOption value="FEE">ค่าธรรมเนียมรายการที่ระบุ</option>
            </hlm-native-select>
          </app-field>
          @if (schemeForm.applies_to === 'FEE') {
            <app-field label="ค่าธรรมเนียมที่ลด" class="sm:col-span-2">
              <hlm-native-select [(ngModel)]="schemeForm.fee_type_id">
                <option hlmNativeSelectOption value="">เลือก</option>
                @for (f of fs.db().feeTypes; track f.fee_type_id) {
                  <option hlmNativeSelectOption [value]="f.fee_type_id">{{ f.fee_name }}</option>
                }
              </hlm-native-select>
            </app-field>
          }
          <app-field label="จำนวนทุน/สิทธิ์ต่อปี (ว่าง = ไม่จำกัด)"><input hlmInput type="number" min="0" [(ngModel)]="schemeForm.quota" /></app-field>
          <app-field label="เงื่อนไข / รายละเอียด" class="sm:col-span-2"><textarea hlmTextarea rows="2" [(ngModel)]="schemeForm.description"></textarea></app-field>
          <label class="flex items-center gap-2 text-sm">
            <hlm-checkbox [checked]="schemeForm.status === 'ACTIVE'" (checkedChange)="schemeForm.status = $event ? 'ACTIVE' : 'INACTIVE'" /> เปิดใช้งาน
          </label>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="schemeOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveScheme()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="assignOpen() ? 'open' : 'closed'" (closed)="assignOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>มอบ{{ isScholarship() ? 'ทุน' : 'ส่วนลด' }}ให้นักเรียน · ปีการศึกษา {{ year() }}</h3>
        </hlm-dialog-header>
        <div class="grid gap-3">
          <app-field [label]="isScholarship() ? 'ทุน' : 'ส่วนลด'" [required]="true">
            <hlm-native-select [(ngModel)]="assignForm.scholarship_id">
              @for (s of activeSchemeList(); track s.scholarship_id) {
                <option hlmNativeSelectOption [value]="s.scholarship_id">{{ s.scholarship_name }} ({{ valueText(s) }})</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ค้นหานักเรียน">
            <input hlmInput placeholder="ชื่อ / รหัส / ห้อง" [ngModel]="studentQ()" (ngModelChange)="studentQ.set($event)" />
          </app-field>
          <app-field label="นักเรียน" [required]="true">
            <hlm-native-select [(ngModel)]="assignForm.student_id">
              <option hlmNativeSelectOption value="">- เลือกนักเรียน -</option>
              @for (s of studentMatches(); track s.id) {
                <option hlmNativeSelectOption [value]="s.id">{{ s.code }} {{ s.name }} ({{ s.classCode }})</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="หมายเหตุ"><input hlmInput [(ngModel)]="assignForm.remark" /></app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="assignOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="assign()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ScholarshipsPage {
  protected readonly fs = inject(FinanceService);
  readonly category = input<SchemeCategory>('SCHOLARSHIP');
  protected readonly isScholarship = computed(() => this.category() === 'SCHOLARSHIP');
  protected readonly description = computed(() =>
    this.isScholarship()
      ? 'ทุนการศึกษาจากโรงเรียน มูลนิธิ และสมาคม กำหนดเงื่อนไข จำนวนทุน และหักจากใบแจ้งหนี้อัตโนมัติ'
      : 'ส่วนลดค่าธรรมเนียมแบบเปอร์เซ็นต์ (PERCENT) หรือจำนวนเงิน (AMOUNT) เช่น ส่วนลดพี่น้อง บุตรบุคลากร',
  );
  protected readonly tab = signal('schemes');
  protected readonly years = computed(() => [...new Set(this.fs.terms().map((t) => t.academic_year))]);
  protected readonly year = linkedSignal(() => this.fs.reg.currentYear());
  protected readonly schemeFilter = signal('');
  protected readonly q = signal('');
  protected readonly schemeOpen = signal(false);
  protected readonly assignOpen = signal(false);
  protected readonly studentQ = signal('');
  protected editingId = '';
  protected schemeForm = this.blankScheme();
  protected assignForm = { scholarship_id: '', student_id: '', remark: '' };

  /** Discount value granted per student_scholarship key `student|scheme|year`, from issued invoices. */
  private readonly granted = computed(() => {
    const years = this.fs.reg.yearsById();
    const invoices = new Map(this.fs.db().invoices.filter((i) => i.status !== 'CANCEL').map((i) => [i.invoice_id, i]));
    const map = new Map<string, number>();
    for (const d of this.fs.db().invoiceDetails) {
      if (!d.scholarship_id) continue;
      const inv = invoices.get(d.invoice_id);
      if (!inv) continue;
      const key = `${inv.student_id}|${d.scholarship_id}|${years.get(inv.semester_id)?.academic_year ?? ''}`;
      map.set(key, (map.get(key) ?? 0) - d.amount);
    }
    return map;
  });

  protected readonly schemes = computed(() => {
    const granted = this.granted();
    const year = this.year();
    const links = this.fs.db().studentScholarships.filter((s) => s.academic_year === year && s.status === 'ACTIVE');
    return this.fs
      .db()
      .scholarships.filter((s) => s.category === this.category())
      .map((s) => ({
        ...s,
        used: links.filter((l) => l.scholarship_id === s.scholarship_id).length,
        granted: sum([...granted].filter(([k]) => k.split('|')[1] === s.scholarship_id && k.endsWith(`|${year}`)), ([, v]) => v),
      }));
  });
  protected readonly activeSchemeList = computed(() => this.schemes().filter((s) => s.status === 'ACTIVE'));
  protected readonly activeSchemes = computed(() => this.activeSchemeList().length);

  protected readonly recipients = computed(() => {
    const ids = new Set(this.schemes().map((s) => s.scholarship_id));
    const names = new Map(this.schemes().map((s) => [s.scholarship_id, s.scholarship_name]));
    const students = this.fs.students();
    const granted = this.granted();
    return this.fs
      .db()
      .studentScholarships.filter((s) => s.academic_year === this.year() && ids.has(s.scholarship_id))
      .map((s) => {
        const st = students.get(s.student_id);
        return {
          ...s,
          name: st?.name ?? s.student_id,
          code: st?.code ?? '-',
          classCode: st?.classCode ?? '-',
          schemeName: names.get(s.scholarship_id) ?? s.scholarship_id,
          granted: granted.get(`${s.student_id}|${s.scholarship_id}|${s.academic_year}`) ?? 0,
        };
      })
      .sort((a, b) => a.classCode.localeCompare(b.classCode, 'th', { numeric: true }) || a.code.localeCompare(b.code));
  });
  protected readonly filteredRecipients = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.recipients().filter((r) => (!this.schemeFilter() || r.scholarship_id === this.schemeFilter()) && (!q || r.name.toLowerCase().includes(q) || r.code.includes(q) || r.classCode.includes(q)));
  });
  protected readonly activeRecipients = computed(() => this.recipients().filter((r) => r.status === 'ACTIVE').length);
  protected readonly revokedCount = computed(() => this.recipients().filter((r) => r.status !== 'ACTIVE').length);
  protected readonly grantedTotal = computed(() => sum(this.recipients(), (r) => r.granted));

  protected readonly studentMatches = computed(() => {
    const q = this.studentQ().trim().toLowerCase();
    return [...this.fs.students()]
      .filter(([, s]) => s.classCode !== '-' && (!q || s.name.toLowerCase().includes(q) || s.code.includes(q) || s.classCode.includes(q)))
      .slice(0, 80)
      .map(([id, s]) => ({ id, ...s }));
  });

  protected valueText(s: FnScholarship): string {
    if (s.discount_type === 'FULL') return 'เต็มจำนวน';
    return s.discount_type === 'PERCENT' ? `${s.discount_value}%` : `฿${s.discount_value.toLocaleString()}`;
  }

  protected appliesLabel(s: FnScholarship): string {
    if (s.applies_to === 'FEE') return this.fs.db().feeTypes.find((f) => f.fee_type_id === s.fee_type_id)?.fee_name ?? 'ค่าธรรมเนียมที่ระบุ';
    return s.applies_to === 'TUITION' ? 'ค่าเล่าเรียนเท่านั้น' : 'ทุกรายการในใบแจ้งหนี้';
  }

  private blankScheme() {
    return {
      scholarship_code: '',
      scholarship_name: '',
      discount_type: 'PERCENT' as DiscountType,
      discount_value: 0,
      applies_to: 'TUITION' as FnScholarship['applies_to'],
      fee_type_id: '' as string | null,
      sponsor: '',
      quota: null as number | null,
      description: '',
      status: 'ACTIVE' as FnScholarship['status'],
    };
  }

  protected openScheme(s: FnScholarship | null): void {
    this.editingId = s?.scholarship_id ?? '';
    this.schemeForm = s
      ? { scholarship_code: s.scholarship_code, scholarship_name: s.scholarship_name, discount_type: s.discount_type, discount_value: s.discount_value, applies_to: s.applies_to, fee_type_id: s.fee_type_id, sponsor: s.sponsor, quota: s.quota, description: s.description, status: s.status }
      : this.blankScheme();
    this.schemeOpen.set(true);
  }

  protected async saveScheme(): Promise<void> {
    const f = this.schemeForm;
    const code = f.scholarship_code.trim().toUpperCase();
    const value = f.discount_type === 'FULL' ? 100 : Number(f.discount_value);
    if (!code || !f.scholarship_name.trim() || !(value > 0)) {
      toast.error('กรุณากรอกรหัส ชื่อ และมูลค่าให้ครบ');
      return;
    }
    if (f.discount_type === 'PERCENT' && value > 100) {
      toast.error('ร้อยละต้องไม่เกิน 100');
      return;
    }
    const values = {
      scholarship_code: code,
      scholarship_name: f.scholarship_name.trim(),
      category: this.category(),
      discount_type: f.discount_type,
      discount_value: value,
      applies_to: f.applies_to,
      fee_type_id: f.applies_to === 'FEE' ? f.fee_type_id || null : null,
      sponsor: f.sponsor.trim(),
      quota: f.quota === null || String(f.quota) === '' ? null : Number(f.quota),
      description: f.description.trim(),
      status: f.status,
    };
    await this.fs.store.mutate(['scholarships'], (db) => {
      const row = db.scholarships.find((s) => s.scholarship_id === this.editingId);
      if (row) Object.assign(row, values);
      else db.scholarships.push({ scholarship_id: `${this.isScholarship() ? 'SC' : 'DC'}-${code}`, ...values });
    });
    this.schemeOpen.set(false);
    toast.success(`บันทึก ${values.scholarship_name} แล้ว`);
  }

  protected async removeScheme(s: FnScholarship): Promise<void> {
    const db = this.fs.db();
    if (db.studentScholarships.some((x) => x.scholarship_id === s.scholarship_id) || db.invoiceDetails.some((d) => d.scholarship_id === s.scholarship_id)) {
      toast.error('ลบไม่ได้ มีนักเรียนได้รับสิทธิ์นี้แล้ว (ปิดใช้งานแทน)');
      return;
    }
    if (!confirm(`ลบ ${s.scholarship_name}?`)) return;
    await this.fs.store.mutate(['scholarships'], (d) => {
      d.scholarships = d.scholarships.filter((x) => x.scholarship_id !== s.scholarship_id);
    });
    toast.success('ลบแล้ว');
  }

  protected openAssign(): void {
    this.assignForm = { scholarship_id: this.activeSchemeList()[0]?.scholarship_id ?? '', student_id: '', remark: '' };
    this.studentQ.set('');
    this.assignOpen.set(true);
  }

  protected async assign(): Promise<void> {
    const f = this.assignForm;
    const scheme = this.schemes().find((s) => s.scholarship_id === f.scholarship_id);
    if (!scheme || !f.student_id) {
      toast.error('กรุณาเลือกประเภทและนักเรียน');
      return;
    }
    const year = this.year();
    if (this.fs.db().studentScholarships.some((s) => s.student_id === f.student_id && s.academic_year === year && s.scholarship_id === scheme.scholarship_id && s.status === 'ACTIVE')) {
      toast.error('นักเรียนได้รับสิทธิ์นี้อยู่แล้ว');
      return;
    }
    if (scheme.quota && scheme.used >= scheme.quota && !confirm(`${scheme.scholarship_name} ครบจำนวน ${scheme.quota} คนแล้ว ยืนยันเพิ่ม?`)) return;
    await this.fs.store.mutate(['studentScholarships'], (db) => {
      db.studentScholarships.push({
        student_scholarship_id: `SS-${year}-${f.student_id}-${scheme.scholarship_id}`,
        student_id: f.student_id,
        scholarship_id: scheme.scholarship_id,
        academic_year: year,
        approve_date: this.fs.today,
        approved_by: this.isScholarship() ? 'คณะกรรมการพิจารณาทุนการศึกษา' : 'ฝ่ายการเงิน',
        status: 'ACTIVE',
        remark: f.remark.trim(),
      });
    });
    this.assignOpen.set(false);
    toast.success(`มอบ ${scheme.scholarship_name} ให้ ${this.fs.studentName(f.student_id)} แล้ว`);
  }

  protected async toggleStatus(r: FnStudentScholarship): Promise<void> {
    const revoke = r.status === 'ACTIVE';
    const reason = revoke ? prompt('เหตุผลการเพิกถอนสิทธิ์') : '';
    if (revoke && !reason?.trim()) return;
    await this.fs.store.mutate(['studentScholarships'], (db) => {
      const row = db.studentScholarships.find((x) => x.student_scholarship_id === r.student_scholarship_id)!;
      row.status = revoke ? 'REVOKED' : 'ACTIVE';
      row.remark = revoke ? reason!.trim() : '';
    });
    toast.success(revoke ? 'เพิกถอนสิทธิ์แล้ว' : 'คืนสิทธิ์แล้ว');
  }
}
