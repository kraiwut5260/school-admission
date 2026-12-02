import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import * as ops from '../../core/admission-ops';
import { AdmissionStore } from '../../core/admission-store';
import { NOTIFY_CHANNEL_LABEL } from '../../core/master-data';
import type { EligibilityStatus } from '../../core/models';
import { ageAt, fileSize } from '../../core/utils';
import { BarcodeComponent } from '../../shared/barcode.component';
import { PIPES } from '../../shared/pipes';
import { QrCodeComponent } from '../../shared/qr-code.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-applicant-detail-page',
  imports: [RouterLink, StatusBadgeComponent, QrCodeComponent, BarcodeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a hlmBtn variant="ghost" size="sm" routerLink="/admin/applicants" class="mb-4">
      <ng-icon name="lucideArrowLeft" />
      กลับไปหน้ารายชื่อ
    </a>
    @if (applicant(); as a) {
      <section hlmCard class="mb-6">
        <div hlmCardContent class="flex flex-col gap-6 md:flex-row md:items-center">
          @if (a.photo_data_url) {
            <img [src]="a.photo_data_url" class="aspect-[3/4] w-24 rounded-md border object-cover" alt="" />
          } @else {
            <div class="bg-muted flex aspect-[3/4] w-24 items-center justify-center rounded-md">
              <ng-icon name="lucideUser" class="text-muted-foreground text-3xl" />
            </div>
          }
          <div class="flex-1 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-xl font-semibold">{{ a.prefix_name }}{{ a.first_name }} {{ a.last_name }}</h1>
              <app-status-badge kind="stage" [value]="stage()" />
              @if (a.cancelled) {
                <span hlmBadge variant="destructive">ยกเลิกใบสมัคร</span>
              }
            </div>
            <p class="text-muted-foreground text-sm">{{ a.first_name_en }} {{ a.last_name_en }} · {{ a.citizen_id | citizenId }}</p>
            <p class="text-sm">
              <span class="font-mono font-semibold">{{ a.application_no }}</span> ·
              {{ a.grade_level | label: 'grade' }} {{ a.entry_grade }} · {{ a.program | label: 'program' }} · {{ a.round | label: 'round' }}
            </p>
            <div class="flex flex-wrap gap-2 pt-2">
              <a hlmBtn variant="outline" size="sm" [routerLink]="['/print/application', a.application_no]" target="_blank">
                <ng-icon name="lucidePrinter" /> ใบสมัคร PDF
              </a>
              @if (exam()) {
                <a hlmBtn variant="outline" size="sm" [routerLink]="['/print/exam-card', a.application_no]" target="_blank">
                  <ng-icon name="lucideTicket" /> บัตรสอบ
                </a>
              }
              <a hlmBtn variant="outline" size="sm" [routerLink]="['/applicant', a.application_no]" target="_blank">
                <ng-icon name="lucideEye" /> มุมมองผู้สมัคร
              </a>
            </div>
          </div>
          <div class="flex flex-col items-center gap-2">
            <app-qr-code [value]="a.application_no" [size]="88" />
            <app-barcode [value]="a.application_no" [height]="28" />
          </div>
        </div>
      </section>

      <hlm-tabs tab="info" class="w-full">
        <hlm-tabs-list class="flex h-auto w-full flex-wrap justify-start">
          <button hlmTabsTrigger="info">ข้อมูลผู้สมัคร</button>
          <button hlmTabsTrigger="parents">ผู้ปกครอง</button>
          <button hlmTabsTrigger="education">การศึกษาเดิม</button>
          <button hlmTabsTrigger="documents">เอกสาร ({{ documents().length }})</button>
          <button hlmTabsTrigger="payment">ชำระเงิน</button>
          <button hlmTabsTrigger="eligibility">คุณสมบัติ</button>
          <button hlmTabsTrigger="exam">สอบ / ผล</button>
          <button hlmTabsTrigger="notify">การแจ้งเตือน</button>
        </hlm-tabs-list>

        <div hlmTabsContent="info">
          <div hlmCard>
            <dl hlmCardContent class="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              @for (item of infoRows(); track item[0]) {
                <div>
                  <dt class="text-muted-foreground text-xs">{{ item[0] }}</dt>
                  <dd class="font-medium">{{ item[1] || '-' }}</dd>
                </div>
              }
            </dl>
          </div>
        </div>

        <div hlmTabsContent="parents">
          <div class="grid gap-4 md:grid-cols-3">
            @for (p of parents(); track p.parent_id) {
              <div hlmCard size="sm">
                <div hlmCardHeader>
                  <h3 hlmCardTitle>{{ p.parent_type | label: 'parent' }}</h3>
                  @if (p.parent_type === 'GUARDIAN') {
                    <p hlmCardDescription>ความสัมพันธ์: {{ p.relationship }}</p>
                  }
                </div>
                <dl hlmCardContent class="space-y-2 text-sm">
                  <div><dt class="text-muted-foreground text-xs">ชื่อ-นามสกุล</dt><dd>{{ p.full_name || '-' }}</dd></div>
                  @if (p.parent_type !== 'GUARDIAN') {
                    <div><dt class="text-muted-foreground text-xs">อาชีพ / สถานที่ทำงาน</dt><dd>{{ p.occupation || '-' }} / {{ p.company_name || '-' }}</dd></div>
                    <div><dt class="text-muted-foreground text-xs">รายได้ต่อเดือน</dt><dd>{{ p.income | money }} บาท</dd></div>
                  } @else {
                    <div><dt class="text-muted-foreground text-xs">ที่อยู่</dt><dd>{{ p.address || '-' }}</dd></div>
                    <div><dt class="text-muted-foreground text-xs">อีเมล</dt><dd>{{ p.email || '-' }}</dd></div>
                  }
                  <div><dt class="text-muted-foreground text-xs">โทรศัพท์</dt><dd>{{ p.phone_no || '-' }}</dd></div>
                </dl>
              </div>
            }
          </div>
        </div>

        <div hlmTabsContent="education">
          @if (education(); as e) {
            <div hlmCard>
              <dl hlmCardContent class="grid gap-4 text-sm sm:grid-cols-4">
                <div><dt class="text-muted-foreground text-xs">โรงเรียนเดิม</dt><dd class="font-medium">{{ e.school_name }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">จังหวัด</dt><dd>{{ e.province || '-' }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">ระดับชั้นเดิม</dt><dd>{{ e.previous_grade }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">เกรดเฉลี่ย (GPA)</dt><dd class="font-medium">{{ e.gpa ?? '-' }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">ปีการศึกษาที่จบ</dt><dd>{{ e.graduate_year ?? '-' }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">เลขประจำตัวนักเรียนเดิม</dt><dd>{{ e.previous_student_id || '-' }}</dd></div>
              </dl>
            </div>
          }
        </div>

        <div hlmTabsContent="documents">
          <div hlmCard>
            <div hlmCardContent>
              <div hlmTableContainer>
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>ประเภท</th>
                      <th hlmTh>ไฟล์</th>
                      <th hlmTh>อัปโหลดเมื่อ</th>
                      <th hlmTh>ผลตรวจ</th>
                      <th hlmTh class="text-right">ตรวจสอบ</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (d of documents(); track d.document_id) {
                      <tr hlmTr>
                        <td hlmTd>{{ d.document_type | label: 'document' }}</td>
                        <td hlmTd>
                          <div class="flex items-center gap-2">
                            @if (d.data_url && d.mime_type.startsWith('image/')) {
                              <a [href]="d.data_url" target="_blank"><img [src]="d.data_url" class="size-10 rounded object-cover" alt="" /></a>
                            } @else if (d.data_url) {
                              <a [href]="d.data_url" target="_blank" class="text-primary"><ng-icon name="lucideFileText" class="text-xl" /></a>
                            } @else {
                              <ng-icon name="lucideFileText" class="text-muted-foreground text-xl" />
                            }
                            <span class="text-xs">{{ d.file_name }} ({{ fileSize(d.file_size) }})</span>
                          </div>
                        </td>
                        <td hlmTd class="text-xs">{{ d.uploaded_at | thaiDate: true }}</td>
                        <td hlmTd>
                          @if (d.verified === true) {
                            <span class="text-xs text-emerald-600">ผ่าน</span>
                          } @else if (d.verified === false) {
                            <span class="text-destructive text-xs">ไม่ผ่าน</span>
                          } @else {
                            <span class="text-xs text-amber-600">รอตรวจ</span>
                          }
                        </td>
                        <td hlmTd class="text-right">
                          <div class="flex justify-end gap-1">
                            <button hlmBtn variant="outline" size="icon-sm" (click)="verifyDoc(d.document_id, true)"><ng-icon name="lucideCheck" /></button>
                            <button hlmBtn variant="outline" size="icon-sm" (click)="verifyDoc(d.document_id, false)"><ng-icon name="lucideX" /></button>
                          </div>
                        </td>
                      </tr>
                    } @empty {
                      <tr hlmTr><td hlmTd colspan="5" class="text-muted-foreground text-center">ยังไม่มีเอกสาร</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div hlmTabsContent="payment">
          <div hlmCard>
            <div hlmCardContent>
              <div hlmTableContainer>
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>รายการ</th>
                      <th hlmTh>เลขอ้างอิง</th>
                      <th hlmTh class="text-right">ยอดเงิน</th>
                      <th hlmTh>ช่องทาง</th>
                      <th hlmTh>วันที่ชำระ</th>
                      <th hlmTh>หลักฐาน</th>
                      <th hlmTh>สถานะ</th>
                      <th hlmTh class="text-right"></th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (p of payments(); track p.payment_id) {
                      <tr hlmTr>
                        <td hlmTd>{{ p.purpose === 'APPLICATION_FEE' ? 'ค่าสมัคร' : 'ค่าบำรุงการศึกษา' }}</td>
                        <td hlmTd class="font-mono text-xs">{{ p.ref_no }}</td>
                        <td hlmTd class="text-right">{{ p.amount | money }}</td>
                        <td hlmTd>{{ p.paid_at ? (p.channel | label: 'channel') : '-' }}</td>
                        <td hlmTd class="text-xs">{{ p.paid_at | thaiDate: true }}</td>
                        <td hlmTd class="text-xs">{{ p.slip_file_name || '-' }}</td>
                        <td hlmTd><app-status-badge kind="payment" [value]="p.status" /></td>
                        <td hlmTd class="text-right">
                          @if (p.status === 'WAITING_VERIFY') {
                            <div class="flex justify-end gap-1">
                              <button hlmBtn size="sm" (click)="verifyPayment(p.payment_id, true)">อนุมัติ</button>
                              <button hlmBtn size="sm" variant="destructive" (click)="verifyPayment(p.payment_id, false)">ปฏิเสธ</button>
                            </div>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div hlmTabsContent="eligibility">
          <div hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>ผลการตรวจสอบคุณสมบัติ</h3>
              <p hlmCardDescription>ตรวจล่าสุด {{ a.eligibility_checked_at | thaiDate: true }}</p>
              <div hlmCardAction><app-status-badge kind="eligibility" [value]="a.eligibility_status" /></div>
            </div>
            <div hlmCardContent class="space-y-3">
              @for (c of a.eligibility_notes; track c.code) {
                <div class="flex items-start gap-2 text-sm">
                  <ng-icon [name]="c.passed ? 'lucideCircleCheck' : 'lucideCircleX'" [class]="c.passed ? 'text-emerald-600' : 'text-destructive'" class="mt-0.5" />
                  <div>
                    <p class="font-medium">{{ c.label }}</p>
                    <p class="text-muted-foreground text-xs">{{ c.detail }}</p>
                  </div>
                </div>
              } @empty {
                <p class="text-muted-foreground text-sm">ยังไม่ได้ตรวจสอบ</p>
              }
            </div>
            <div hlmCardFooter class="flex flex-wrap gap-2">
              <button hlmBtn size="sm" (click)="runCheck()">
                <ng-icon name="lucideWandSparkles" /> ตรวจสอบอัตโนมัติ
              </button>
              <button hlmBtn size="sm" variant="outline" (click)="override('PASSED')">กำหนดผ่านคุณสมบัติ</button>
              <button hlmBtn size="sm" variant="destructive" (click)="override('FAILED')">กำหนดไม่ผ่าน</button>
            </div>
          </div>
        </div>

        <div hlmTabsContent="exam">
          <div class="grid gap-4 md:grid-cols-2">
            <div hlmCard>
              <div hlmCardHeader><h3 hlmCardTitle>สนามสอบ</h3></div>
              <div hlmCardContent class="text-sm">
                @if (exam(); as e) {
                  <dl class="grid grid-cols-2 gap-3">
                    <div><dt class="text-muted-foreground text-xs">วันสอบ</dt><dd>{{ e.exam_date | thaiDate }}</dd></div>
                    <div><dt class="text-muted-foreground text-xs">เวลา</dt><dd>{{ e.exam_time }}</dd></div>
                    <div><dt class="text-muted-foreground text-xs">อาคาร / ห้อง</dt><dd>{{ e.building }} / {{ e.room }}</dd></div>
                    <div><dt class="text-muted-foreground text-xs">เลขที่นั่งสอบ</dt><dd class="font-mono font-semibold">{{ e.seat_no }}</dd></div>
                  </dl>
                } @else {
                  <p class="text-muted-foreground">ยังไม่ได้จัดที่นั่งสอบ</p>
                }
              </div>
            </div>
            <div hlmCard>
              <div hlmCardHeader>
                <h3 hlmCardTitle>คะแนนและผลการคัดเลือก</h3>
                @if (result(); as r) {
                  <div hlmCardAction><app-status-badge kind="result" [value]="r.result" /></div>
                }
              </div>
              <div hlmCardContent class="text-sm">
                @for (s of scores(); track s.subject) {
                  <div class="flex justify-between border-b py-1.5 last:border-0">
                    <span>{{ s.subject | label: 'subject' }}</span>
                    <span class="tabular-nums">{{ s.score ?? '-' }} / {{ s.full_score }}</span>
                  </div>
                } @empty {
                  <p class="text-muted-foreground">ยังไม่มีคะแนน</p>
                }
                @if (result(); as r) {
                  <p class="mt-3 font-medium">รวม {{ r.total_score }} คะแนน ({{ r.percent.toFixed(2) }}%) · ลำดับที่ {{ r.rank_no }} · {{ r.announced ? 'ประกาศแล้ว' : 'ยังไม่ประกาศ' }}</p>
                }
                @if (confirm(); as c) {
                  <p class="mt-2 flex items-center gap-2">ยืนยันสิทธิ์: <app-status-badge kind="confirm" [value]="c.status" /></p>
                }
              </div>
            </div>
          </div>
        </div>

        <div hlmTabsContent="notify">
          <div hlmCard>
            <div hlmCardContent>
              <div hlmTableContainer>
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>เวลา</th>
                      <th hlmTh>ช่องทาง</th>
                      <th hlmTh>ปลายทาง</th>
                      <th hlmTh>ข้อความ</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (n of notifications(); track n.id) {
                      <tr hlmTr>
                        <td hlmTd class="text-xs">{{ n.sent_at | thaiDate: true }}</td>
                        <td hlmTd>{{ channelLabel[n.channel] }}</td>
                        <td hlmTd class="text-xs">{{ n.destination }}</td>
                        <td hlmTd class="text-xs whitespace-normal">{{ n.message }}</td>
                      </tr>
                    } @empty {
                      <tr hlmTr><td hlmTd colspan="4" class="text-muted-foreground text-center">ยังไม่มีการแจ้งเตือน</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </hlm-tabs>

      <div class="mt-6 flex justify-end">
        @if (!a.cancelled) {
          <button hlmBtn variant="destructive" size="sm" (click)="cancel()">
            <ng-icon name="lucideTrash2" /> ยกเลิกใบสมัคร
          </button>
        }
      </div>
    } @else {
      <p class="text-muted-foreground">ไม่พบผู้สมัคร {{ no() }}</p>
    }
  `,
})
export class ApplicantDetailPage {
  readonly no = input.required<string>();
  protected readonly store = inject(AdmissionStore);
  protected readonly fileSize = fileSize;
  protected readonly channelLabel = NOTIFY_CHANNEL_LABEL;

  private readonly db = computed(() => this.store.db());
  protected readonly applicant = computed(() => this.store.applicant(this.no()));
  protected readonly stage = computed(() => this.store.stageMap().get(this.no()));
  protected readonly parents = computed(() => this.db().parents.filter((p) => p.application_no === this.no()));
  protected readonly education = computed(() => this.db().educations.find((e) => e.application_no === this.no()));
  protected readonly documents = computed(() => this.db().documents.filter((d) => d.application_no === this.no()));
  protected readonly payments = computed(() => this.db().payments.filter((p) => p.application_no === this.no()));
  protected readonly exam = computed(() => this.db().exams.find((e) => e.application_no === this.no()));
  protected readonly scores = computed(() => this.db().scores.filter((s) => s.application_no === this.no()));
  protected readonly result = computed(() => this.db().results.find((r) => r.application_no === this.no()));
  protected readonly confirm = computed(() => this.db().confirms.find((c) => c.application_no === this.no()));
  protected readonly notifications = computed(() =>
    this.db().notifications.filter((n) => n.application_no === this.no()).sort((a, b) => b.sent_at.localeCompare(a.sent_at)),
  );

  protected readonly infoRows = computed<[string, string][]>(() => {
    const a = this.applicant();
    if (!a) return [];
    const age = ageAt(a.birth_date, this.store.settings().age_reference_date);
    return [
      ['เพศ', a.gender === 'M' ? 'ชาย' : 'หญิง'],
      ['วันเกิด', `${new Date(a.birth_date).toLocaleDateString('th-TH', { dateStyle: 'long' })}`],
      ['อายุ (ณ วันคำนวณเกณฑ์)', `${age.years} ปี ${age.months} เดือน`],
      ['ศาสนา', a.religion],
      ['สัญชาติ', a.nationality],
      ['เชื้อชาติ', a.ethnicity],
      ['กรุ๊ปเลือด', a.blood_group],
      ['โทรศัพท์', a.phone_no],
      ['Email', a.email],
      ['Line ID', a.line_id],
      ['ที่อยู่', a.address],
      ['ตำบล/แขวง', a.subdistrict],
      ['อำเภอ/เขต', a.district],
      ['จังหวัด', a.province],
      ['รหัสไปรษณีย์', a.zipcode],
      ['วันที่สมัคร', new Date(a.created_at).toLocaleString('th-TH')],
    ];
  });

  protected async verifyDoc(id: string, ok: boolean): Promise<void> {
    await this.store.mutate(['documents'], (db) => ops.verifyDocument(db, id, ok));
    toast.success(ok ? 'เอกสารผ่านการตรวจสอบ' : 'ทำเครื่องหมายเอกสารไม่ผ่าน');
  }

  protected async verifyPayment(id: string, ok: boolean): Promise<void> {
    await this.store.mutate(['payments', 'confirms'], (db) => ops.verifyPayment(db, id, ok));
    toast.success(ok ? 'อนุมัติการชำระเงินแล้ว' : 'ปฏิเสธหลักฐานการชำระเงิน');
  }

  protected async runCheck(): Promise<void> {
    await this.store.mutate(['applicants'], (db) => ops.runEligibility(db, [this.no()], this.store.now()));
    const a = this.applicant();
    if (a?.eligibility_status === 'PASSED') toast.success('ผ่านคุณสมบัติ');
    else toast.error('ไม่ผ่านคุณสมบัติ', { description: a?.eligibility_notes.filter((c) => !c.passed).map((c) => c.label).join(', ') });
  }

  protected async override(status: EligibilityStatus): Promise<void> {
    await this.store.mutate(['applicants'], (db) => ops.setEligibility(db, this.no(), status, this.store.now()));
    toast.success('บันทึกผลการตรวจสอบคุณสมบัติแล้ว');
  }

  protected async cancel(): Promise<void> {
    if (!confirm('ยืนยันยกเลิกใบสมัครนี้?')) return;
    await this.store.mutate(['applicants'], (db) => {
      const a = db.applicants.find((x) => x.application_no === this.no());
      if (a) a.cancelled = true;
    });
    toast.info('ยกเลิกใบสมัครแล้ว');
  }
}
