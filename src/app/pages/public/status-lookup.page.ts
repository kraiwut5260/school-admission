import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AdmissionStore } from '../../core/admission-store';
import type { Stage } from '../../core/models';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-status-lookup-page',
  imports: [FormsModule, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-lg">
      <div hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ตรวจสอบสถานะการสมัคร</h3>
          <p hlmCardDescription>ชำระเงิน · อัปโหลดเอกสาร · พิมพ์บัตรสอบ · ดูผล · ยืนยันสิทธิ์</p>
        </div>
        <form hlmCardContent class="space-y-4" (ngSubmit)="search()">
          <div class="flex flex-col gap-1.5">
            <label hlmLabel for="q">เลขที่สมัคร หรือ เลขประจำตัวประชาชน</label>
            <input hlmInput id="q" name="q" [(ngModel)]="query" placeholder="ADM202600001 หรือ 13 หลัก" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel for="birth">วันเดือนปีเกิด</label>
            <input hlmInput id="birth" name="birth" type="date" [(ngModel)]="birthDate" />
          </div>
          <button hlmBtn type="submit" class="w-full">
            <ng-icon name="lucideSearch" />
            ค้นหา
          </button>
        </form>
      </div>

      <div hlmCard class="mt-6">
        <div hlmCardHeader>
          <h3 hlmCardTitle class="text-sm">ข้อมูลตัวอย่างสำหรับทดลอง</h3>
          <p hlmCardDescription>คลิกเพื่อเติมข้อมูลผู้สมัครตัวอย่างในแต่ละสถานะ</p>
        </div>
        <div hlmCardContent class="space-y-2">
          @for (s of samples(); track s.no) {
            <button
              type="button"
              class="hover:bg-muted flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm"
              (click)="fill(s.no, s.birth)"
            >
              <span>
                <span class="font-mono text-xs">{{ s.no }}</span>
                <span class="text-muted-foreground ml-2">{{ s.name }}</span>
              </span>
              <app-status-badge kind="stage" [value]="s.stage" />
            </button>
          }
        </div>
      </div>
    </div>
  `,
})
export class StatusLookupPage {
  private readonly store = inject(AdmissionStore);
  private readonly router = inject(Router);
  protected query = '';
  protected birthDate = '';

  protected readonly samples = computed(() => {
    const wanted: Stage[] = ['SUBMITTED', 'DOCUMENTS', 'PAID', 'EXAM_ASSIGNED', 'ANNOUNCED', 'CONFIRMED', 'ENROLLED'];
    const stages = this.store.stageMap();
    return wanted
      .map((stage) => {
        const a = this.store.applicants().find((x) => stages.get(x.application_no) === stage);
        return a
          ? { no: a.application_no, birth: a.birth_date, name: `${a.first_name} ${a.last_name}`, stage }
          : null;
      })
      .filter((x) => x !== null);
  });

  protected fill(no: string, birth: string): void {
    this.query = no;
    this.birthDate = birth;
    this.search();
  }

  protected search(): void {
    if (!this.query.trim() || !this.birthDate) {
      toast.error('กรุณากรอกเลขที่สมัคร/เลขประจำตัวประชาชน และวันเกิด');
      return;
    }
    const a = this.store.findApplicant(this.query, this.birthDate);
    if (!a) {
      toast.error('ไม่พบข้อมูลผู้สมัคร กรุณาตรวจสอบข้อมูลอีกครั้ง');
      return;
    }
    this.router.navigate(['/applicant', a.application_no]);
  }
}
