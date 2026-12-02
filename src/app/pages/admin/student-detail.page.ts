import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AdmissionStore } from '../../core/admission-store';
import { gpa, gradeRecords, linkedSummary, LINKED_SYSTEMS, type GradeRecord } from '../../core/linked-systems';
import {
  ADDRESS_TYPE_LABEL,
  CHANGEABLE_STATUSES,
  EXIT_STATUSES,
  ISSUE_DOCUMENT_LABEL,
  ISSUE_DOCUMENTS,
  ISSUE_PURPOSES,
  PARENT_TYPE_LABEL,
  STUDENT_DOCUMENT_LABEL,
  STUDENT_DOCUMENT_TYPES,
  STUDENT_STATUS_LABEL,
  teacherName,
} from '../../core/master-data';
import type { IssueDocType, StudentStatusCode } from '../../core/models';
import { addStudentDocument, changeStatus, isStudying, issueDocument } from '../../core/registry-ops';
import { RegistryService } from '../../core/registry.service';
import { ageAt } from '../../core/utils';
import { FieldComponent } from '../../shared/field.component';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

interface TermGrades {
  key: string;
  title: string;
  rows: GradeRecord[];
  gpa: number | null;
}

@Component({
  selector: 'app-student-detail-page',
  imports: [FormsModule, RouterLink, FieldComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a hlmBtn variant="ghost" size="sm" routerLink="/admin/students" class="mb-4">
      <ng-icon name="lucideArrowLeft" /> ข้อมูลนักเรียน
    </a>
    @if (student(); as s) {
      <section hlmCard class="mb-6">
        <div hlmCardContent class="flex flex-col gap-6 md:flex-row md:items-center">
          @if (s.photo_path) {
            <img [src]="s.photo_path" class="aspect-[3/4] w-24 rounded-md border object-cover" alt="" />
          } @else {
            <div class="bg-muted flex aspect-[3/4] w-24 items-center justify-center rounded-md">
              <ng-icon name="lucideUser" class="text-muted-foreground text-3xl" />
            </div>
          }
          <div class="flex-1 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-xl font-semibold">{{ reg.fullName(s) }}</h1>
              <app-status-badge kind="student" [value]="s.current_status" />
            </div>
            <p class="text-muted-foreground text-sm">{{ reg.fullNameEn(s) }}</p>
            <p class="text-sm">
              เลขประจำตัวนักเรียน <span class="font-mono font-semibold">{{ s.student_id }}</span> · รหัส {{ s.student_code }} ·
              เลขประชาชน {{ s.citizen_id | citizenId }}
            </p>
            @if (placement(); as p) {
              <p class="text-muted-foreground text-sm">
                {{ p.level?.full_name_th }} ห้อง {{ p.room.classroom_code }} เลขที่ {{ p.row.student_no }} · ปีการศึกษา {{ p.year?.academic_year }} ·
                ครูประจำชั้น {{ teacher(p.room.homeroom_teacher_id) }}
              </p>
            }
            @if (s.application_no) {
              <a class="text-primary text-xs hover:underline" [routerLink]="['/admin/applicants', s.application_no]">
                ใบสมัครต้นทาง (ADM_APPLICANT) {{ s.application_no }}
              </a>
            }
          </div>
          <div class="flex flex-wrap gap-2 md:flex-col">
            <a hlmBtn variant="outline" size="sm" [routerLink]="['/admin/students', s.student_id, 'edit']"><ng-icon name="lucideUserPen" /> แก้ไขข้อมูล</a>
            <button hlmBtn variant="outline" size="sm" (click)="openStatus()"><ng-icon name="lucideRepeat" /> เปลี่ยนสถานะ</button>
            <button hlmBtn size="sm" (click)="openIssue()"><ng-icon name="lucideFileBadge" /> ออกเอกสาร</button>
          </div>
        </div>
      </section>

      <hlm-tabs tab="profile">
        <hlm-tabs-list class="flex h-auto w-full flex-wrap justify-start">
          <button hlmTabsTrigger="profile">ข้อมูลส่วนตัว</button>
          <button hlmTabsTrigger="parents">ผู้ปกครอง</button>
          <button hlmTabsTrigger="health">สุขภาพ</button>
          <button hlmTabsTrigger="classes">ประวัติการศึกษา</button>
          <button hlmTabsTrigger="grades">ผลการเรียน</button>
          <button hlmTabsTrigger="documents">เอกสาร ({{ documents().length }})</button>
          <button hlmTabsTrigger="status">สถานะ</button>
          <button hlmTabsTrigger="issued">เอกสารที่ออก ({{ issued().length }})</button>
          <button hlmTabsTrigger="linked">ระบบที่เชื่อมโยง</button>
        </hlm-tabs-list>

        <div hlmTabsContent="profile" class="space-y-4">
          <div hlmCard>
            <dl hlmCardContent class="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt class="text-muted-foreground text-xs">เพศ</dt><dd>{{ s.gender === 'M' ? 'ชาย' : 'หญิง' }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">วันเกิด / อายุ</dt><dd>{{ s.birth_date | thaiDate }} ({{ age() }} ปี)</dd></div>
              <div><dt class="text-muted-foreground text-xs">กรุ๊ปเลือด</dt><dd>{{ s.blood_group || '-' }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">ศาสนา</dt><dd>{{ reg.religions().get(s.religion_code) ?? '-' }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">สัญชาติ</dt><dd>{{ reg.nationalities().get(s.nationality_code) ?? '-' }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">เชื้อชาติ</dt><dd>{{ reg.ethnicities().get(s.ethnicity_code) ?? '-' }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">โทรศัพท์</dt><dd>{{ s.phone_no || '-' }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">อีเมล</dt><dd>{{ s.email || '-' }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">วันที่เข้าเรียน</dt><dd>{{ s.admission_date | thaiDate }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">วันที่จบการศึกษา</dt><dd>{{ s.graduate_date | thaiDate }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">สร้างเมื่อ</dt><dd>{{ s.created_at | thaiDate: true }}</dd></div>
              <div><dt class="text-muted-foreground text-xs">แก้ไขล่าสุด</dt><dd>{{ s.updated_at | thaiDate: true }}</dd></div>
            </dl>
          </div>
          <div hlmCard>
            <div hlmCardHeader><h3 hlmCardTitle>ที่อยู่ (ST_STUDENT_ADDRESS)</h3></div>
            <div hlmCardContent class="grid gap-4 md:grid-cols-2">
              @for (a of addresses(); track a.address_id) {
                <div class="rounded-lg border p-3 text-sm">
                  <p class="text-muted-foreground mb-1 flex items-center gap-1 text-xs"><ng-icon name="lucideMapPin" /> {{ addressLabel[a.address_type] }}</p>
                  <p>{{ reg.addressText(a) }}</p>
                  <p class="text-muted-foreground mt-1 font-mono text-xs">{{ a.province_code }} / {{ a.district_code }} / {{ a.subdistrict_code }}</p>
                </div>
              }
            </div>
          </div>
        </div>

        <div hlmTabsContent="parents">
          <div hlmCard>
            <div hlmCardContent>
              <div hlmTableContainer>
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>ความสัมพันธ์</th>
                      <th hlmTh>ชื่อ-นามสกุล</th>
                      <th hlmTh>อาชีพ</th>
                      <th hlmTh>สถานที่ทำงาน</th>
                      <th hlmTh>ติดต่อ</th>
                      <th hlmTh class="text-right">รายได้</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (p of parents(); track p.parent_id) {
                      <tr hlmTr>
                        <td hlmTd>
                          {{ parentLabel[p.relation_type] }}
                          @if (p.is_primary_contact) {
                            <span hlmBadge variant="secondary" class="ml-1">ผู้ติดต่อหลัก</span>
                          }
                        </td>
                        <td hlmTd>{{ p.prefix_name }}{{ p.first_name }} {{ p.last_name }}</td>
                        <td hlmTd>{{ p.occupation || '-' }}</td>
                        <td hlmTd>{{ p.workplace || '-' }}</td>
                        <td hlmTd class="text-xs">{{ p.phone_no || '-' }}<br />{{ p.email }}</td>
                        <td hlmTd class="text-right">{{ p.income | money }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div hlmTabsContent="health">
          @if (health(); as h) {
            <div hlmCard>
              <dl hlmCardContent class="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div><dt class="text-muted-foreground text-xs">น้ำหนัก / ส่วนสูง</dt><dd>{{ h.weight ?? '-' }} กก. / {{ h.height ?? '-' }} ซม.</dd></div>
                <div><dt class="text-muted-foreground text-xs">BMI</dt><dd>{{ bmi() ?? '-' }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">กรุ๊ปเลือด</dt><dd>{{ h.blood_group || '-' }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">โรคประจำตัว</dt><dd>{{ h.congenital_disease || '-' }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">แพ้อาหาร</dt><dd [class.text-destructive]="h.allergy_food">{{ h.allergy_food || '-' }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">แพ้ยา</dt><dd [class.text-destructive]="h.allergy_drug">{{ h.allergy_drug || '-' }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">ผู้ติดต่อฉุกเฉิน</dt><dd>{{ h.emergency_contact || '-' }}</dd></div>
                <div><dt class="text-muted-foreground text-xs">โทรฉุกเฉิน</dt><dd>{{ h.emergency_phone || '-' }}</dd></div>
              </dl>
            </div>
          }
        </div>

        <div hlmTabsContent="classes" class="space-y-4">
          <div hlmCard>
            <div hlmCardHeader><h3 hlmCardTitle>ประวัติห้องเรียน (ST_STUDENT_CLASS)</h3></div>
            <div hlmCardContent>
              <div hlmTableContainer>
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>ปีการศึกษา</th>
                      <th hlmTh>ชั้น</th>
                      <th hlmTh>ห้อง</th>
                      <th hlmTh class="text-right">เลขที่</th>
                      <th hlmTh>ครูประจำชั้น</th>
                      <th hlmTh>วันที่เข้า</th>
                      <th hlmTh>วันที่ออก</th>
                      <th hlmTh>สถานะ</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (c of classes(); track c.student_class_id) {
                      <tr hlmTr>
                        <td hlmTd>{{ c.year?.academic_year ?? '-' }}</td>
                        <td hlmTd>{{ c.level?.name_th ?? '-' }}</td>
                        <td hlmTd>{{ c.room?.classroom_code ?? '-' }}</td>
                        <td hlmTd class="text-right tabular-nums">{{ c.student_no }}</td>
                        <td hlmTd class="text-xs">{{ teacher(c.room?.homeroom_teacher_id) }}</td>
                        <td hlmTd class="text-xs">{{ c.enroll_date | thaiDate }}</td>
                        <td hlmTd class="text-xs">{{ c.leave_date | thaiDate }}</td>
                        <td hlmTd><app-status-badge kind="class" [value]="c.status" /></td>
                      </tr>
                    } @empty {
                      <tr hlmTr><td hlmTd colspan="8" class="text-muted-foreground py-6 text-center">ยังไม่ได้จัดห้องเรียน</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div class="grid gap-4 md:grid-cols-2">
            <div hlmCard>
              <div hlmCardHeader><h3 hlmCardTitle>การย้าย (ST_TRANSFER_HISTORY)</h3></div>
              <div hlmCardContent class="space-y-2 text-sm">
                @for (t of transfers(); track t.transfer_id) {
                  <div class="rounded-md border p-3">
                    <p class="font-medium">{{ t.transfer_type === 'IN' ? 'ย้ายเข้าจาก' : 'ย้ายออกไป' }} {{ t.school_name }}</p>
                    <p class="text-muted-foreground text-xs">{{ t.transfer_date | thaiDate }} · จ.{{ t.province || '-' }} · {{ t.reason || '-' }}</p>
                  </div>
                } @empty {
                  <p class="text-muted-foreground">ไม่มีประวัติการย้าย</p>
                }
              </div>
            </div>
            <div hlmCard>
              <div hlmCardHeader><h3 hlmCardTitle>การจบการศึกษา (ST_GRADUATION)</h3></div>
              <div hlmCardContent class="text-sm">
                @if (graduation(); as g) {
                  <dl class="grid grid-cols-2 gap-3">
                    <div><dt class="text-muted-foreground text-xs">ปีการศึกษาที่จบ</dt><dd>{{ g.graduation_year }}</dd></div>
                    <div><dt class="text-muted-foreground text-xs">วันที่จบ</dt><dd>{{ g.graduation_date | thaiDate }}</dd></div>
                    <div><dt class="text-muted-foreground text-xs">ชั้นที่จบ</dt><dd>{{ reg.levelName(g.level_code) }}</dd></div>
                    <div><dt class="text-muted-foreground text-xs">เลขที่ประกาศนียบัตร</dt><dd class="font-mono">{{ g.certificate_no }}</dd></div>
                    <div class="col-span-2"><dt class="text-muted-foreground text-xs">เลขที่ ปพ.1</dt><dd class="font-mono">{{ g.transcript_no }}</dd></div>
                  </dl>
                } @else {
                  <p class="text-muted-foreground">ยังไม่สำเร็จการศึกษา</p>
                }
              </div>
            </div>
          </div>
        </div>

        <div hlmTabsContent="grades" class="space-y-4">
          <div hlmAlert>
            <ng-icon name="lucideInfo" />
            <h4 hlmAlertTitle>ข้อมูลจากระบบวัดผล (AC_STUDENT_GRADE)</h4>
            <p hlmAlertDescription>
              ผลการเรียนเฉลี่ยสะสม (GPAX): <span class="font-semibold">{{ gpax() ?? '-' }}</span> · รายวิชาที่มีผลการเรียน {{ grades().length }} รายการ
            </p>
          </div>
          @for (t of terms(); track t.key) {
            <div hlmCard>
              <div hlmCardHeader>
                <h3 hlmCardTitle>{{ t.title }}</h3>
                <div hlmCardAction><span hlmBadge variant="outline">GPA {{ t.gpa ?? '-' }}</span></div>
              </div>
              <div hlmCardContent>
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>รหัสวิชา</th>
                      <th hlmTh>รายวิชา</th>
                      <th hlmTh class="text-right">{{ t.rows[0].unit }}</th>
                      <th hlmTh class="text-right">ผลการเรียน</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (g of t.rows; track g.subject_code) {
                      <tr hlmTr>
                        <td hlmTd class="font-mono text-xs">{{ g.subject_code }}</td>
                        <td hlmTd>{{ g.subject_th }}</td>
                        <td hlmTd class="text-right tabular-nums">{{ g.weight }}</td>
                        <td hlmTd class="text-right font-medium tabular-nums">{{ g.grade.toFixed(1) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          } @empty {
            <p class="text-muted-foreground py-6 text-center text-sm">ยังไม่มีผลการเรียนที่ประมวลผลแล้ว</p>
          }
        </div>

        <div hlmTabsContent="documents">
          <div hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>เอกสารนักเรียน (ST_STUDENT_DOCUMENT)</h3>
              <div hlmCardAction>
                <button hlmBtn variant="outline" size="sm" (click)="openDoc()"><ng-icon name="lucideUpload" /> เพิ่มเอกสาร</button>
              </div>
            </div>
            <div hlmCardContent>
              <div hlmTableContainer>
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>ประเภท</th>
                      <th hlmTh>เลขที่เอกสาร</th>
                      <th hlmTh>ไฟล์</th>
                      <th hlmTh>ที่เก็บ</th>
                      <th hlmTh>วันที่</th>
                      <th hlmTh></th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (d of documents(); track d.document_id) {
                      <tr hlmTr>
                        <td hlmTd>{{ docLabel[d.document_type] ?? d.document_type }}</td>
                        <td hlmTd class="font-mono text-xs">{{ d.document_no || '-' }}</td>
                        <td hlmTd class="text-xs">{{ d.file_name }}</td>
                        <td hlmTd class="max-w-64 truncate font-mono text-xs">{{ d.file_path }}</td>
                        <td hlmTd class="text-xs">{{ d.upload_date | thaiDate }}</td>
                        <td hlmTd class="text-right">
                          <button hlmBtn variant="ghost" size="icon-sm" (click)="removeDoc(d.document_id)"><ng-icon name="lucideTrash2" /></button>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div hlmTabsContent="status">
          <div hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>ประวัติสถานะ (ST_STUDENT_STATUS_HISTORY)</h3>
              <div hlmCardAction><button hlmBtn size="sm" (click)="openStatus()"><ng-icon name="lucideRepeat" /> เปลี่ยนสถานะ</button></div>
            </div>
            <div hlmCardContent>
              <ol class="relative ml-2 space-y-5 border-l pl-6">
                @for (h of statusHistory(); track h.status_history_id) {
                  <li>
                    <span class="bg-background absolute -left-[7px] mt-1.5 size-3 rounded-full border-2" [class.border-primary]="!h.end_date"></span>
                    <div class="flex flex-wrap items-center gap-2">
                      <app-status-badge kind="student" [value]="h.status_code" />
                      <span class="text-sm">{{ h.effective_date | thaiDate }} – {{ h.end_date ? (h.end_date | thaiDate) : 'ปัจจุบัน' }}</span>
                    </div>
                    <p class="mt-1 text-sm">{{ h.remark || '-' }}</p>
                    <p class="text-muted-foreground text-xs">อนุมัติโดย {{ h.approved_by || '-' }}</p>
                  </li>
                }
              </ol>
            </div>
          </div>
        </div>

        <div hlmTabsContent="issued">
          <div hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>เอกสารทะเบียนที่ออกให้ (ST_ISSUED_DOCUMENT)</h3>
              <div hlmCardAction><button hlmBtn size="sm" (click)="openIssue()"><ng-icon name="lucideFileBadge" /> ออกเอกสาร</button></div>
            </div>
            <div hlmCardContent>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>เลขที่</th>
                    <th hlmTh>เอกสาร</th>
                    <th hlmTh>วัตถุประสงค์</th>
                    <th hlmTh>วันที่ออก</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (d of issued(); track d.issue_id) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono text-xs">{{ d.doc_no }}</td>
                      <td hlmTd>{{ issueLabel[d.doc_type] }}</td>
                      <td hlmTd class="text-xs">{{ d.purpose }}</td>
                      <td hlmTd class="text-xs">{{ d.issued_date | thaiDate: true }}</td>
                      <td hlmTd class="text-right">
                        <a hlmBtn variant="outline" size="sm" [routerLink]="['/print/certificate', d.issue_id]" target="_blank"><ng-icon name="lucidePrinter" /> พิมพ์</a>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="5" class="text-muted-foreground py-6 text-center">ยังไม่เคยออกเอกสาร</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div hlmTabsContent="linked" class="space-y-4">
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <div hlmCard size="sm">
              <div hlmCardContent class="space-y-1 text-sm">
                <p class="text-muted-foreground flex items-center gap-1 text-xs"><ng-icon name="lucideWallet" /> การเงิน (FN_STUDENT_INVOICE)</p>
                @if (linked().invoice; as i) {
                  <p class="font-semibold">{{ i.amount | money }} บาท</p>
                  <p class="text-xs" [class]="i.paid ? 'text-emerald-600' : 'text-amber-600'">{{ i.term }} · {{ i.paid ? 'ชำระแล้ว' : 'ค้างชำระ' }}</p>
                } @else {
                  <p class="text-muted-foreground">-</p>
                }
              </div>
            </div>
            <div hlmCard size="sm">
              <div hlmCardContent class="space-y-1 text-sm">
                <p class="text-muted-foreground flex items-center gap-1 text-xs"><ng-icon name="lucideCalendarCheck" /> เวลาเรียน (AT_ATTENDANCE)</p>
                @if (linked().attendance; as a) {
                  <p class="font-semibold">{{ a.percent }}%</p>
                  <p class="text-muted-foreground text-xs">ขาด {{ a.absent }} วัน · สาย {{ a.late }} ครั้ง</p>
                } @else {
                  <p class="text-muted-foreground">-</p>
                }
              </div>
            </div>
            <div hlmCard size="sm">
              <div hlmCardContent class="space-y-1 text-sm">
                <p class="text-muted-foreground flex items-center gap-1 text-xs"><ng-icon name="lucideLibrary" /> ห้องสมุด (LB_MEMBER)</p>
                @if (linked().library; as l) {
                  <p class="font-mono font-semibold">{{ l.member_no }}</p>
                  <p class="text-xs" [class.text-destructive]="l.overdue">ยืมอยู่ {{ l.borrowed }} เล่ม{{ l.overdue ? ' · เกินกำหนด ' + l.overdue : '' }}</p>
                } @else {
                  <p class="text-muted-foreground">-</p>
                }
              </div>
            </div>
            <div hlmCard size="sm">
              <div hlmCardContent class="space-y-1 text-sm">
                <p class="text-muted-foreground flex items-center gap-1 text-xs"><ng-icon name="lucideBus" /> รถรับส่ง (TR_STUDENT_ROUTE)</p>
                @if (linked().transport; as t) {
                  <p class="font-semibold">{{ t.route }}</p>
                  <p class="text-muted-foreground text-xs">จุดรับ {{ t.stop }}</p>
                } @else {
                  <p class="text-muted-foreground">ไม่ใช้บริการ</p>
                }
              </div>
            </div>
            <div hlmCard size="sm">
              <div hlmCardContent class="space-y-1 text-sm">
                <p class="text-muted-foreground flex items-center gap-1 text-xs"><ng-icon name="lucideBed" /> หอพัก (DM_STUDENT_DORM)</p>
                @if (linked().dorm; as d) {
                  <p class="font-semibold">{{ d.building }}</p>
                  <p class="text-muted-foreground text-xs">ห้อง {{ d.room }}</p>
                } @else {
                  <p class="text-muted-foreground">ไม่ได้พักหอ</p>
                }
              </div>
            </div>
          </div>
          <div hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>ตารางที่เชื่อมกับระบบอื่น</h3>
              <p hlmCardDescription>ใช้ student_id = {{ s.student_id }} เป็นคีย์เชื่อมโยง (ข้อมูลตัวอย่างจำลองจากระบบปลายทาง)</p>
            </div>
            <div hlmCardContent>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>ระบบ</th>
                    <th hlmTh>ตาราง</th>
                    <th hlmTh>คีย์</th>
                    <th hlmTh>ค่า</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (l of linkedTables; track l.table) {
                    <tr hlmTr>
                      <td hlmTd>{{ l.system }}</td>
                      <td hlmTd class="font-mono text-xs">{{ l.table }}</td>
                      <td hlmTd class="font-mono text-xs">{{ l.key }}</td>
                      <td hlmTd class="font-mono text-xs">{{ linkValue(l.key) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </hlm-tabs>

      <!-- Change status -->
      <hlm-dialog [state]="statusOpen() ? 'open' : 'closed'" (closed)="statusOpen.set(false)">
        <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>เปลี่ยนสถานะนักเรียน</h3>
            <p hlmDialogDescription>สถานะปัจจุบัน: {{ statusLabel[s.current_status] }}</p>
          </hlm-dialog-header>
          <div class="grid gap-3 sm:grid-cols-2">
            <app-field label="สถานะใหม่" [required]="true">
              <hlm-native-select [(ngModel)]="statusForm.status_code">
                @for (c of statusOptions(); track c) {
                  <option hlmNativeSelectOption [value]="c">{{ statusLabel[c] }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="วันที่มีผล" [required]="true">
              <input hlmInput type="date" [(ngModel)]="statusForm.effective_date" />
            </app-field>
            @if (statusForm.status_code === 'TRANSFER_OUT') {
              <app-field label="ย้ายไปโรงเรียน" [required]="true" class="sm:col-span-2">
                <input hlmInput [(ngModel)]="statusForm.school_name" />
              </app-field>
              <app-field label="จังหวัด">
                <hlm-native-select [(ngModel)]="statusForm.province">
                  <option hlmNativeSelectOption value="">-</option>
                  @for (p of reg.db().mProvince; track p.province_code) {
                    <option hlmNativeSelectOption [value]="p.name_th">{{ p.name_th }}</option>
                  }
                </hlm-native-select>
              </app-field>
            }
            <app-field label="เหตุผล / หมายเหตุ" [required]="true" class="sm:col-span-2">
              <input hlmInput [(ngModel)]="statusForm.remark" />
            </app-field>
            <app-field label="ผู้อนุมัติ" class="sm:col-span-2">
              <input hlmInput [(ngModel)]="statusForm.approved_by" />
            </app-field>
          </div>
          @if (isExit(statusForm.status_code)) {
            <div hlmAlert class="mt-2">
              <ng-icon name="lucideTriangleAlert" />
              <h4 hlmAlertTitle>นักเรียนจะออกจากห้องเรียนปัจจุบัน</h4>
              <p hlmAlertDescription>
                ระบบจะปิดรายการห้องเรียน (ST_STUDENT_CLASS){{ statusForm.status_code === 'GRADUATED' ? ' และบันทึก ST_GRADUATION พร้อมเลขที่ประกาศนียบัตร' : '' }}
              </p>
            </div>
          }
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="statusOpen.set(false)">ยกเลิก</button>
            <button hlmBtn (click)="saveStatus()">บันทึกสถานะ</button>
          </hlm-dialog-footer>
        </hlm-dialog-content>
      </hlm-dialog>

      <!-- Add document -->
      <hlm-dialog [state]="docOpen() ? 'open' : 'closed'" (closed)="docOpen.set(false)">
        <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>เพิ่มเอกสารนักเรียน</h3>
          </hlm-dialog-header>
          <div class="grid gap-3">
            <app-field label="ประเภทเอกสาร" [required]="true">
              <hlm-native-select [(ngModel)]="docForm.document_type">
                @for (d of docTypes; track d.type) {
                  <option hlmNativeSelectOption [value]="d.type">{{ d.label }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="เลขที่เอกสาร">
              <input hlmInput [(ngModel)]="docForm.document_no" />
            </app-field>
            <app-field label="ไฟล์" [required]="true" [hint]="docForm.file_name">
              <input hlmInput type="file" accept="image/*,application/pdf" (change)="pickDoc($event)" />
            </app-field>
          </div>
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="docOpen.set(false)">ยกเลิก</button>
            <button hlmBtn (click)="saveDoc()">บันทึก</button>
          </hlm-dialog-footer>
        </hlm-dialog-content>
      </hlm-dialog>

      <!-- Issue document -->
      <hlm-dialog [state]="issueOpen() ? 'open' : 'closed'" (closed)="issueOpen.set(false)">
        <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>ออกเอกสารทะเบียน</h3>
            <p hlmDialogDescription>{{ reg.fullName(s) }} · {{ s.student_id }}</p>
          </hlm-dialog-header>
          <div class="grid gap-2">
            @for (d of issueOptions(); track d.type) {
              <label class="flex items-start gap-3 rounded-md border p-3 text-sm" [class.opacity-50]="!d.allowed" [class.border-primary]="issueForm.doc_type === d.type">
                <input type="radio" name="issueType" class="mt-1" [disabled]="!d.allowed" [checked]="issueForm.doc_type === d.type" (change)="issueForm.doc_type = d.type" />
                <span>
                  <span class="block font-medium">{{ d.label }}</span>
                  <span class="text-muted-foreground text-xs">{{ d.allowed ? d.description : d.reason }}</span>
                </span>
              </label>
            }
            <app-field label="วัตถุประสงค์" class="mt-2">
              <hlm-native-select [(ngModel)]="issueForm.purpose">
                @for (p of purposes; track p) {
                  <option hlmNativeSelectOption [value]="p">{{ p }}</option>
                }
              </hlm-native-select>
            </app-field>
          </div>
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="issueOpen.set(false)">ยกเลิก</button>
            <button hlmBtn (click)="saveIssue()"><ng-icon name="lucidePrinter" /> ออกเลขที่และพิมพ์</button>
          </hlm-dialog-footer>
        </hlm-dialog-content>
      </hlm-dialog>
    } @else {
      <p class="text-muted-foreground">ไม่พบนักเรียน {{ id() }}</p>
    }
  `,
})
export class StudentDetailPage {
  readonly id = input.required<string>();
  private readonly store = inject(AdmissionStore);
  protected readonly reg = inject(RegistryService);

  protected readonly addressLabel = ADDRESS_TYPE_LABEL;
  protected readonly parentLabel = PARENT_TYPE_LABEL;
  protected readonly docLabel: Partial<Record<string, string>> = STUDENT_DOCUMENT_LABEL;
  protected readonly docTypes = STUDENT_DOCUMENT_TYPES;
  protected readonly statusLabel = STUDENT_STATUS_LABEL;
  protected readonly issueLabel = ISSUE_DOCUMENT_LABEL;
  protected readonly purposes = ISSUE_PURPOSES;
  protected readonly linkedTables = LINKED_SYSTEMS;
  protected readonly teacher = teacherName;

  protected readonly statusOpen = signal(false);
  protected readonly docOpen = signal(false);
  protected readonly issueOpen = signal(false);
  protected statusForm = { status_code: 'SUSPEND' as StudentStatusCode, effective_date: '', remark: '', approved_by: '', school_name: '', province: '' };
  protected docForm = { document_type: 'OTHER', document_no: '', file_name: '' };
  protected issueForm = { doc_type: 'STUDENT_CERT' as IssueDocType, purpose: ISSUE_PURPOSES[0] };

  private readonly db = this.store.db;
  private readonly today = computed(() => this.store.now().slice(0, 10));
  protected readonly student = computed(() => this.db().students.find((s) => s.student_id === this.id()));
  protected readonly placement = computed(() => this.reg.latestPlacement().get(this.id()));
  protected readonly addresses = computed(() => this.db().studentAddresses.filter((a) => a.student_id === this.id()));
  protected readonly parents = computed(() => this.db().studentParents.filter((p) => p.student_id === this.id()));
  protected readonly health = computed(() => this.db().health.find((h) => h.student_id === this.id()));
  protected readonly documents = computed(() => this.db().studentDocuments.filter((d) => d.student_id === this.id()));
  protected readonly transfers = computed(() => this.db().transfers.filter((t) => t.student_id === this.id()));
  protected readonly graduation = computed(() => this.db().graduations.find((g) => g.student_id === this.id()));
  protected readonly issued = computed(() =>
    this.db()
      .issuedDocuments.filter((d) => d.student_id === this.id())
      .sort((a, b) => b.issued_date.localeCompare(a.issued_date)),
  );
  protected readonly statusHistory = computed(() =>
    this.db()
      .statusHistory.filter((s) => s.student_id === this.id())
      .sort((a, b) => b.effective_date.localeCompare(a.effective_date) || Number(!b.end_date) - Number(!a.end_date)),
  );
  protected readonly classes = computed(() => {
    const years = this.reg.yearsById();
    const rooms = this.reg.rooms();
    return this.db()
      .studentClasses.filter((c) => c.student_id === this.id())
      .map((c) => {
        const room = rooms.get(c.classroom_id);
        return { ...c, room, level: room ? this.reg.levels().get(room.level_code) : undefined, year: years.get(c.academic_year_id) };
      })
      .sort((a, b) => (b.year?.academic_year ?? '').localeCompare(a.year?.academic_year ?? '') || b.enroll_date.localeCompare(a.enroll_date));
  });
  protected readonly grades = computed(() => gradeRecords(this.db(), this.id(), this.today()));
  protected readonly gpax = computed(() => gpa(this.grades()));
  protected readonly terms = computed<TermGrades[]>(() => {
    const map = new Map<string, GradeRecord[]>();
    for (const g of this.grades()) {
      const key = `${g.academic_year}-${g.semester}`;
      map.set(key, [...(map.get(key) ?? []), g]);
    }
    return [...map.entries()]
      .map(([key, rows]) => ({
        key,
        rows,
        gpa: gpa(rows),
        title: `ปีการศึกษา ${rows[0].academic_year}${rows[0].semester ? ' ภาคเรียนที่ ' + rows[0].semester : ''} · ${rows[0].level_name}`,
      }))
      .reverse();
  });
  protected readonly age = computed(() => {
    const s = this.student();
    return s ? ageAt(s.birth_date, this.today()).years : 0;
  });
  protected readonly bmi = computed(() => {
    const h = this.health();
    if (!h?.weight || !h.height) return null;
    return (h.weight / (h.height / 100) ** 2).toFixed(1);
  });
  protected readonly linked = computed(() => {
    const s = this.student()!;
    const term = this.reg.term();
    return linkedSummary(this.db(), s, this.placement()?.level?.stage, term ? `ภาคเรียนที่ ${term.semester}/${term.academic_year}` : '');
  });
  protected readonly statusOptions = computed(() => CHANGEABLE_STATUSES.filter((c) => c !== this.student()?.current_status));
  protected readonly issueOptions = computed(() => {
    const s = this.student();
    const studying = s ? isStudying(s.current_status) : false;
    const hasGrades = this.grades().length > 0;
    return ISSUE_DOCUMENTS.map((d) => {
      const reason = d.studyingOnly && !studying ? 'ออกได้เฉพาะนักเรียนที่กำลังศึกษา' : d.needsGrades && !hasGrades ? 'ยังไม่มีผลการเรียนในระบบวัดผล' : '';
      return { ...d, allowed: !reason, reason };
    });
  });

  protected isExit(code: StudentStatusCode): boolean {
    return EXIT_STATUSES.includes(code);
  }

  protected linkValue(key: string): string {
    const s = this.student();
    if (!s) return '-';
    if (key === 'application_no') return s.application_no ?? '-';
    if (key === 'classroom_id') return this.placement()?.room.classroom_id ?? '-';
    return s.student_id;
  }

  protected openStatus(): void {
    this.statusForm = {
      status_code: this.statusOptions()[0],
      effective_date: this.today(),
      remark: '',
      approved_by: 'นางสาวกาญจนา ทองดี (นายทะเบียน)',
      school_name: '',
      province: '',
    };
    this.statusOpen.set(true);
  }

  protected async saveStatus(): Promise<void> {
    const f = this.statusForm;
    if (!f.effective_date || !f.remark.trim()) {
      toast.error('กรุณากรอกวันที่มีผลและเหตุผล');
      return;
    }
    if (f.status_code === 'TRANSFER_OUT' && !f.school_name.trim()) {
      toast.error('กรุณากรอกโรงเรียนที่ย้ายไป');
      return;
    }
    await this.store.mutate(['students', 'statusHistory', 'studentClasses', 'transfers', 'graduations'], (db) =>
      changeStatus(
        db,
        this.id(),
        {
          status_code: f.status_code,
          effective_date: f.effective_date,
          remark: f.remark.trim(),
          approved_by: f.approved_by,
          transfer: f.status_code === 'TRANSFER_OUT' ? { school_name: f.school_name, province: f.province, reason: f.remark } : undefined,
        },
        this.store.now(),
      ),
    );
    this.statusOpen.set(false);
    toast.success(`เปลี่ยนสถานะเป็น "${STUDENT_STATUS_LABEL[f.status_code]}" แล้ว`);
  }

  protected openDoc(): void {
    this.docForm = { document_type: 'OTHER', document_no: '', file_name: '' };
    this.docOpen.set(true);
  }

  protected pickDoc(event: Event): void {
    this.docForm.file_name = (event.target as HTMLInputElement).files?.[0]?.name ?? '';
  }

  protected async saveDoc(): Promise<void> {
    if (!this.docForm.file_name) {
      toast.error('กรุณาเลือกไฟล์');
      return;
    }
    const d = { ...this.docForm };
    await this.store.mutate(['studentDocuments'], (db) => addStudentDocument(db, this.id(), d, this.store.now()));
    this.docOpen.set(false);
    toast.success('เพิ่มเอกสารแล้ว');
  }

  protected async removeDoc(documentId: string): Promise<void> {
    if (!confirm('ลบเอกสารนี้?')) return;
    await this.store.mutate(['studentDocuments'], (db) => {
      db.studentDocuments = db.studentDocuments.filter((d) => d.document_id !== documentId);
    });
  }

  protected openIssue(): void {
    const first = this.issueOptions().find((d) => d.allowed);
    this.issueForm = { doc_type: first?.type ?? 'STATUS_CERT', purpose: ISSUE_PURPOSES[0] };
    this.issueOpen.set(true);
  }

  protected async saveIssue(): Promise<void> {
    const f = { ...this.issueForm };
    if (!this.issueOptions().find((d) => d.type === f.doc_type)?.allowed) {
      toast.error('ไม่สามารถออกเอกสารประเภทนี้ได้');
      return;
    }
    const issueId = await this.store.mutate(['issuedDocuments'], (db) =>
      issueDocument(db, this.id(), f.doc_type, f.purpose, 'เจ้าหน้าที่ฝ่ายทะเบียน', this.store.now()),
    );
    this.issueOpen.set(false);
    toast.success(`ออก${ISSUE_DOCUMENT_LABEL[f.doc_type]}แล้ว`);
    window.open(`/print/certificate/${issueId}`, '_blank');
  }
}
