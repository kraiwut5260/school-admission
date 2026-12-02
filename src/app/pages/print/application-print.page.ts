import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AdmissionStore } from '../../core/admission-store';
import { DOCUMENT_LABEL } from '../../core/master-data';
import { ageAt } from '../../core/utils';
import { BarcodeComponent } from '../../shared/barcode.component';
import { PIPES } from '../../shared/pipes';
import { QrCodeComponent } from '../../shared/qr-code.component';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-application-print-page',
  imports: [QrCodeComponent, BarcodeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="no-print bg-muted sticky top-0 z-10 flex justify-center gap-2 border-b p-3">
      <button hlmBtn (click)="print()">
        <ng-icon name="lucidePrinter" />
        พิมพ์ / บันทึกเป็น PDF
      </button>
    </div>
    @if (applicant(); as a) {
      <article class="mx-auto my-6 max-w-[210mm] bg-white p-10 text-[13px] text-black shadow print:my-0 print:p-0 print:shadow-none">
        <header class="flex items-start justify-between border-b-2 border-black pb-4">
          <div>
            <p class="text-lg font-bold">โรงเรียนตัวอย่างวิทยา</p>
            <p>ใบสมัครเข้าศึกษาต่อ ปีการศึกษา {{ a.academic_year }}</p>
            <p class="mt-2">เลขที่สมัคร <span class="font-mono text-base font-bold">{{ a.application_no }}</span></p>
            <p>วันที่สมัคร {{ a.created_at | thaiDate: true }}</p>
          </div>
          <div class="flex items-start gap-4">
            <app-qr-code [value]="a.application_no" [size]="88" />
            @if (a.photo_data_url) {
              <img [src]="a.photo_data_url" class="h-[40mm] w-[30mm] border object-cover" alt="" />
            } @else {
              <div class="flex h-[40mm] w-[30mm] items-center justify-center border text-xs text-gray-400">รูปถ่าย 1.5 นิ้ว</div>
            }
          </div>
        </header>

        <h2 class="mt-5 mb-2 font-bold">1. ข้อมูลผู้สมัคร</h2>
        <table class="w-full border-collapse">
          <tbody>
            <tr><td class="w-44 py-0.5 text-gray-600">ชื่อ-นามสกุล</td><td>{{ a.prefix_name }}{{ a.first_name }} {{ a.last_name }} ({{ a.first_name_en }} {{ a.last_name_en }})</td></tr>
            <tr><td class="py-0.5 text-gray-600">เลขประจำตัวประชาชน</td><td>{{ a.citizen_id | citizenId }}</td></tr>
            <tr><td class="py-0.5 text-gray-600">เพศ / วันเกิด / อายุ</td><td>{{ a.gender === 'M' ? 'ชาย' : 'หญิง' }} / {{ a.birth_date | thaiDate }} / {{ age() }} ปี</td></tr>
            <tr><td class="py-0.5 text-gray-600">ศาสนา / สัญชาติ / เชื้อชาติ</td><td>{{ a.religion }} / {{ a.nationality }} / {{ a.ethnicity }} · กรุ๊ปเลือด {{ a.blood_group || '-' }}</td></tr>
            <tr><td class="py-0.5 text-gray-600">ที่อยู่</td><td>{{ a.address }} ต.{{ a.subdistrict }} อ.{{ a.district }} จ.{{ a.province }} {{ a.zipcode }}</td></tr>
            <tr><td class="py-0.5 text-gray-600">ติดต่อ</td><td>โทร {{ a.phone_no }} · Email {{ a.email || '-' }} · Line {{ a.line_id || '-' }}</td></tr>
          </tbody>
        </table>

        <h2 class="mt-5 mb-2 font-bold">2. ข้อมูลผู้ปกครอง</h2>
        <table class="w-full border-collapse border border-gray-400 text-[12px]">
          <thead>
            <tr class="bg-gray-100">
              <th class="border border-gray-400 p-1 text-left">ประเภท</th>
              <th class="border border-gray-400 p-1 text-left">ชื่อ-นามสกุล</th>
              <th class="border border-gray-400 p-1 text-left">อาชีพ / สถานที่ทำงาน</th>
              <th class="border border-gray-400 p-1 text-left">โทรศัพท์</th>
              <th class="border border-gray-400 p-1 text-right">รายได้/เดือน</th>
            </tr>
          </thead>
          <tbody>
            @for (p of parents(); track p.parent_id) {
              <tr>
                <td class="border border-gray-400 p-1">{{ p.parent_type | label: 'parent' }}{{ p.parent_type === 'GUARDIAN' ? ' (' + p.relationship + ')' : '' }}</td>
                <td class="border border-gray-400 p-1">{{ p.full_name || '-' }}</td>
                <td class="border border-gray-400 p-1">{{ p.occupation || '-' }} {{ p.company_name ? '/ ' + p.company_name : '' }}</td>
                <td class="border border-gray-400 p-1">{{ p.phone_no || '-' }}</td>
                <td class="border border-gray-400 p-1 text-right">{{ p.income | money }}</td>
              </tr>
            }
          </tbody>
        </table>

        <h2 class="mt-5 mb-2 font-bold">3. ข้อมูลการศึกษาเดิม</h2>
        @if (education(); as e) {
          <p>
            {{ e.school_name }} จ.{{ e.province || '-' }} · ชั้น {{ e.previous_grade }} · GPA {{ e.gpa ?? '-' }} ·
            ปีที่จบ {{ e.graduate_year ?? '-' }} · เลขประจำตัวเดิม {{ e.previous_student_id || '-' }}
          </p>
        }

        <h2 class="mt-5 mb-2 font-bold">4. ระดับชั้นที่สมัคร</h2>
        <p>
          {{ a.grade_level | label: 'grade' }} ชั้น {{ a.entry_grade }} · {{ a.program | label: 'program' }} · {{ a.round | label: 'round' }}
        </p>

        <h2 class="mt-5 mb-2 font-bold">5. เอกสารแนบ</h2>
        <ul class="list-inside list-disc columns-2">
          @for (d of documents(); track d.document_id) {
            <li>{{ docLabel[d.document_type] }}</li>
          }
        </ul>

        <footer class="mt-10 flex items-end justify-between">
          <app-barcode [value]="a.application_no" [height]="40" />
          <div class="text-center">
            <p>ลงชื่อ ..................................................... ผู้ปกครอง</p>
            <p class="mt-1">( ..................................................... )</p>
          </div>
        </footer>
      </article>
    }
  `,
})
export class ApplicationPrintPage {
  readonly no = input.required<string>();
  private readonly store = inject(AdmissionStore);
  protected readonly docLabel = DOCUMENT_LABEL;

  protected readonly applicant = computed(() => this.store.applicant(this.no()));
  protected readonly parents = computed(() => this.store.db().parents.filter((p) => p.application_no === this.no()));
  protected readonly education = computed(() => this.store.db().educations.find((e) => e.application_no === this.no()));
  protected readonly documents = computed(() => this.store.db().documents.filter((d) => d.application_no === this.no()));
  protected readonly age = computed(() => {
    const a = this.applicant();
    return a ? ageAt(a.birth_date, this.store.settings().age_reference_date).years : 0;
  });

  protected print(): void {
    window.print();
  }
}
