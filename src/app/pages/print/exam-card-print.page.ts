import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AdmissionStore } from '../../core/admission-store';
import { BarcodeComponent } from '../../shared/barcode.component';
import { PIPES } from '../../shared/pipes';
import { QrCodeComponent } from '../../shared/qr-code.component';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-exam-card-print-page',
  imports: [QrCodeComponent, BarcodeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="no-print bg-muted sticky top-0 z-10 flex justify-center gap-2 border-b p-3">
      <button hlmBtn (click)="print()">
        <ng-icon name="lucidePrinter" />
        พิมพ์บัตรสอบ
      </button>
    </div>
    @if (applicant(); as a) {
      @if (exam(); as e) {
        <article class="mx-auto my-6 w-[180mm] rounded-lg border-2 border-black bg-white p-6 text-[13px] text-black print:my-0">
          <header class="flex items-center justify-between border-b border-black pb-3">
            <div>
              <p class="text-base font-bold">บัตรประจำตัวผู้เข้าสอบ</p>
              <p>โรงเรียนตัวอย่างวิทยา · ปีการศึกษา {{ a.academic_year }}</p>
            </div>
            <app-qr-code [value]="a.application_no + '|' + e.seat_no" [size]="80" />
          </header>
          <div class="mt-4 flex gap-6">
            @if (a.photo_data_url) {
              <img [src]="a.photo_data_url" class="h-[40mm] w-[30mm] border object-cover" alt="" />
            } @else {
              <div class="flex h-[40mm] w-[30mm] items-center justify-center border text-xs text-gray-400">ติดรูปถ่าย</div>
            }
            <table class="flex-1">
              <tbody>
                <tr><td class="w-32 py-1 text-gray-600">ชื่อผู้สมัคร</td><td class="font-semibold">{{ a.prefix_name }}{{ a.first_name }} {{ a.last_name }}</td></tr>
                <tr><td class="py-1 text-gray-600">เลขที่สมัคร</td><td class="font-mono">{{ a.application_no }}</td></tr>
                <tr><td class="py-1 text-gray-600">ระดับชั้น</td><td>{{ a.entry_grade }} · {{ a.program | label: 'program' }}</td></tr>
                <tr><td class="py-1 text-gray-600">วันสอบ / เวลา</td><td>{{ e.exam_date | thaiDate }} · {{ e.exam_time }}</td></tr>
                <tr><td class="py-1 text-gray-600">อาคาร / ห้องสอบ</td><td>{{ e.building }} ห้อง {{ e.room }}</td></tr>
                <tr><td class="py-1 text-gray-600">เลขที่นั่งสอบ</td><td class="font-mono text-xl font-bold">{{ e.seat_no }}</td></tr>
              </tbody>
            </table>
          </div>
          <div class="mt-4 flex items-end justify-between border-t border-dashed border-gray-500 pt-3">
            <ul class="list-inside list-disc text-[11px] text-gray-700">
              <li>นำบัตรนี้และบัตรประชาชนมาแสดงในวันสอบ</li>
              <li>มาถึงสนามสอบก่อนเวลาอย่างน้อย 30 นาที</li>
              <li>แต่งกายด้วยชุดนักเรียนหรือชุดสุภาพ</li>
            </ul>
            <app-barcode [value]="a.application_no" [height]="36" />
          </div>
        </article>
      } @else {
        <p class="p-10 text-center">ยังไม่มีการจัดที่นั่งสอบสำหรับผู้สมัครรายนี้</p>
      }
    }
  `,
})
export class ExamCardPrintPage {
  readonly no = input.required<string>();
  private readonly store = inject(AdmissionStore);
  protected readonly applicant = computed(() => this.store.applicant(this.no()));
  protected readonly exam = computed(() => this.store.db().exams.find((e) => e.application_no === this.no()));

  protected print(): void {
    window.print();
  }
}
