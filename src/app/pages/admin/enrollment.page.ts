import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import * as ops from '../../core/admission-ops';
import { AdmissionStore } from '../../core/admission-store';
import { ENROLLMENT_DOCUMENTS, teacherName } from '../../core/master-data';
import type { AdmApplicant } from '../../core/models';
import { nextStudentId, yearRow } from '../../core/registry-ops';
import { RegistryService } from '../../core/registry.service';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-enrollment-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ระบบมอบตัวนักเรียนใหม่" description="บันทึกเลขประจำตัวนักเรียน ห้องเรียน แผนการเรียน ครูประจำชั้น และเอกสารมอบตัว" />

    <div class="grid gap-6 xl:grid-cols-5">
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <h3 hlmCardTitle>รอมอบตัว ({{ waiting().length }})</h3>
          <p hlmCardDescription>ผู้ยืนยันสิทธิ์แล้ว</p>
        </div>
        <div hlmCardContent class="max-h-[70vh] space-y-2 overflow-y-auto">
          @for (w of waiting(); track w.a.application_no) {
            <button
              type="button"
              class="flex w-full items-center justify-between rounded-lg border p-3 text-left text-sm"
              [class]="selectedNo() === w.a.application_no ? 'border-primary bg-primary/5' : 'hover:bg-muted'"
              (click)="select(w.a)"
            >
              <span>
                <span class="block font-medium">{{ w.a.prefix_name }}{{ w.a.first_name }} {{ w.a.last_name }}</span>
                <span class="text-muted-foreground font-mono text-xs">{{ w.a.application_no }} · {{ w.a.entry_grade }} {{ w.a.program | label: 'program' }}</span>
              </span>
              @if (w.tuitionPaid) {
                <span class="text-xs text-emerald-600">ชำระค่าบำรุงแล้ว</span>
              } @else {
                <span class="text-xs text-amber-600">ยังไม่ชำระ</span>
              }
            </button>
          } @empty {
            <p class="text-muted-foreground py-6 text-center text-sm">ไม่มีผู้รอมอบตัว</p>
          }
        </div>
      </section>

      <section hlmCard class="xl:col-span-3">
        @if (selected(); as a) {
          <div hlmCardHeader>
            <h3 hlmCardTitle>มอบตัว: {{ a.prefix_name }}{{ a.first_name }} {{ a.last_name }}</h3>
            <p hlmCardDescription>เลขประจำตัวนักเรียนถัดไป: <span class="font-mono font-semibold">{{ nextStudentId() }}</span></p>
          </div>
          <div hlmCardContent class="space-y-5">
            <div class="grid gap-4 md:grid-cols-2">
              <div class="flex flex-col gap-1.5">
                <label hlmLabel>ห้องเรียน</label>
                <hlm-native-select [ngModel]="classroomId()" (ngModelChange)="classroomId.set($event)">
                  <option hlmNativeSelectOption value="">เลือกห้องเรียน</option>
                  @for (c of classrooms(); track c.classroom_id) {
                    <option hlmNativeSelectOption [value]="c.classroom_id">
                      {{ c.classroom_code }} · {{ c.program | label: 'program' }} ({{ c.count }}/{{ c.max_student }})
                    </option>
                  }
                </hlm-native-select>
              </div>
              <div class="flex flex-col gap-1.5">
                <label hlmLabel>แผนการเรียน / ครูประจำชั้น</label>
                <input hlmInput disabled [value]="selectedRoom() ? (selectedRoom()!.program | label: 'program') + ' · ' + teacherName(selectedRoom()!.homeroom_teacher_id) : '-'" />
              </div>
            </div>

            <div>
              <p class="mb-2 text-sm font-medium">ข้อมูลสุขภาพ (ST_HEALTH)</p>
              <div class="grid gap-3 md:grid-cols-3">
                <input hlmInput type="number" placeholder="น้ำหนัก (กก.)" [(ngModel)]="health.weight" />
                <input hlmInput type="number" placeholder="ส่วนสูง (ซม.)" [(ngModel)]="health.height" />
                <input hlmInput placeholder="โรคประจำตัว" [(ngModel)]="health.congenital_disease" />
                <input hlmInput placeholder="แพ้อาหาร" [(ngModel)]="health.allergy_food" />
                <input hlmInput placeholder="แพ้ยา" [(ngModel)]="health.allergy_drug" />
                <input hlmInput placeholder="ผู้ติดต่อฉุกเฉิน" [(ngModel)]="health.emergency_contact" />
                <input hlmInput placeholder="โทรฉุกเฉิน" [(ngModel)]="health.emergency_phone" />
              </div>
            </div>

            <div>
              <p class="mb-2 text-sm font-medium">เอกสารมอบตัว</p>
              <div class="grid gap-2 md:grid-cols-3">
                @for (d of enrollmentDocs; track d.type) {
                  <label class="flex items-center gap-2 rounded-md border p-3 text-sm">
                    <hlm-checkbox [checked]="docs().includes(d.type)" (checkedChange)="toggleDoc(d.type, $event)" />
                    {{ d.label }}
                  </label>
                }
              </div>
            </div>

            @if (!tuitionPaid()) {
              <div hlmAlert>
                <ng-icon name="lucideTriangleAlert" />
                <h4 hlmAlertTitle>ยังไม่ได้ชำระค่าบำรุงการศึกษา</h4>
                <p hlmAlertDescription>สามารถมอบตัวได้ แต่ควรตรวจสอบการชำระเงินก่อน</p>
              </div>
            }
          </div>
          <div hlmCardFooter class="justify-end gap-2">
            <button hlmBtn variant="outline" (click)="selectedNo.set(null)">ยกเลิก</button>
            <button hlmBtn (click)="enroll()">
              <ng-icon name="lucideUserCheck" /> บันทึกมอบตัว และสร้างเลขประจำตัวนักเรียน
            </button>
          </div>
        } @else {
          <div hlmCardContent class="text-muted-foreground flex flex-col items-center gap-2 py-16 text-center text-sm">
            <ng-icon name="lucideUserCheck" class="text-4xl" />
            เลือกผู้สมัครจากรายการด้านซ้ายเพื่อมอบตัว
          </div>
        }
      </section>
    </div>

    <section hlmCard class="mt-6">
      <div hlmCardHeader>
        <h3 hlmCardTitle>มอบตัวล่าสุด</h3>
        <div hlmCardAction><a hlmBtn variant="outline" size="sm" routerLink="/admin/students">ทะเบียนนักเรียน</a></div>
      </div>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขประจำตัวนักเรียน</th>
                <th hlmTh>ชื่อ-นามสกุล</th>
                <th hlmTh>ห้อง</th>
                <th hlmTh>เลขที่</th>
                <th hlmTh>ครูประจำชั้น</th>
                <th hlmTh>วันที่มอบตัว</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (s of recent(); track s.student_id) {
                <tr hlmTr>
                  <td hlmTd><a class="font-mono hover:underline" [routerLink]="['/admin/students', s.student_id]">{{ s.student_id }}</a></td>
                  <td hlmTd>{{ s.name }}</td>
                  <td hlmTd>{{ s.roomCode }}</td>
                  <td hlmTd>{{ s.studentNo ?? '-' }}</td>
                  <td hlmTd>{{ s.teacher }}</td>
                  <td hlmTd class="text-xs">{{ s.created_at | thaiDate: true }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>
  `,
})
export class EnrollmentPage {
  protected readonly store = inject(AdmissionStore);
  private readonly registry = inject(RegistryService);
  protected readonly enrollmentDocs = ENROLLMENT_DOCUMENTS;
  protected readonly selectedNo = signal<string | null>(null);
  protected readonly docs = signal<string[]>([]);
  protected readonly classroomId = signal('');
  protected health = this.blankHealth();

  protected readonly waiting = computed(() => {
    const db = this.store.db();
    return db.confirms
      .filter((c) => c.status === 'CONFIRMED' && !db.students.some((s) => s.application_no === c.application_no))
      .map((c) => ({ a: db.applicants.find((a) => a.application_no === c.application_no)!, tuitionPaid: c.tuition_paid }))
      .filter((x) => x.a);
  });
  protected readonly selected = computed(() => (this.selectedNo() ? this.store.applicant(this.selectedNo()!) : undefined));
  protected readonly tuitionPaid = computed(
    () => this.store.db().confirms.find((c) => c.application_no === this.selectedNo())?.tuition_paid ?? false,
  );
  protected readonly classrooms = computed(() => {
    const a = this.selected();
    if (!a) return [];
    const db = this.store.db();
    const year = yearRow(db, String(db.settings.academic_year));
    return ops.enrollmentRooms(db, a).map((c) => ({
      ...c,
      count: db.studentClasses.filter((sc) => sc.academic_year_id === year?.academic_year_id && sc.classroom_id === c.classroom_id && !sc.leave_date).length,
    }));
  });
  protected readonly selectedRoom = computed(() =>
    this.store.db().classrooms.find((c) => c.classroom_id === this.classroomId()),
  );
  protected readonly nextStudentId = computed(() => nextStudentId(this.store.db(), this.store.settings().academic_year));
  protected readonly recent = computed(() =>
    this.registry
      .studentRows()
      .filter((s) => s.application_no)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 10),
  );
  protected readonly teacherName = teacherName;

  private blankHealth() {
    return {
      weight: null as number | null,
      height: null as number | null,
      congenital_disease: '',
      allergy_food: '',
      allergy_drug: '',
      emergency_contact: '',
      emergency_phone: '',
    };
  }

  protected select(a: AdmApplicant): void {
    const db = this.store.db();
    const guardian = db.parents.find((p) => p.application_no === a.application_no && p.parent_type === 'GUARDIAN');
    this.selectedNo.set(a.application_no);
    this.docs.set(ENROLLMENT_DOCUMENTS.map((d) => d.type));
    const rooms = this.classrooms();
    this.classroomId.set(
      rooms.find((c) => c.program === a.program && c.count < c.max_student)?.classroom_id ?? rooms[0]?.classroom_id ?? '',
    );
    this.health = { ...this.blankHealth(), emergency_contact: guardian?.full_name ?? '', emergency_phone: guardian?.phone_no ?? a.phone_no };
  }

  protected toggleDoc(type: string, on: boolean): void {
    this.docs.update((list) => (on ? [...new Set([...list, type])] : list.filter((x) => x !== type)));
  }

  protected async enroll(): Promise<void> {
    const no = this.selectedNo();
    if (!no) return;
    if (!this.classroomId()) {
      toast.error('กรุณาเลือกห้องเรียน');
      return;
    }
    if (this.docs().length < ENROLLMENT_DOCUMENTS.length) {
      toast.error('กรุณาตรวจสอบเอกสารมอบตัวให้ครบ');
      return;
    }
    const studentId = await this.store.mutate(
      ['students', 'studentAddresses', 'studentParents', 'studentClasses', 'health', 'statusHistory', 'studentDocuments', 'academicYears', 'mDistrict', 'mSubdistrict'],
      (db) =>
        ops.enrollStudent(
          db,
          no,
          {
            classroom_id: this.classroomId(),
            enrollment_documents: this.docs(),
            health: {
              ...this.health,
              weight: this.health.weight ? Number(this.health.weight) : null,
              height: this.health.height ? Number(this.health.height) : null,
            },
          },
          this.store.now(),
        ),
    );
    this.selectedNo.set(null);
    toast.success(`มอบตัวสำเร็จ เลขประจำตัวนักเรียน ${studentId}`);
  }
}
