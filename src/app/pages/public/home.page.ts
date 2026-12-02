import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdmissionStore } from '../../core/admission-store';
import { GRADE_LEVELS, PROGRAMS, ROUNDS, WORKFLOW_STEPS } from '../../core/master-data';
import { PIPES } from '../../shared/pipes';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="from-primary to-primary/80 text-primary-foreground relative overflow-hidden rounded-2xl bg-gradient-to-br p-8 md:p-12">
      <div class="relative z-10 max-w-2xl">
        <span hlmBadge variant="secondary" class="mb-4">
          {{ store.isOpen() ? 'เปิดรับสมัครแล้ว' : 'ปิดรับสมัคร' }}
        </span>
        <h1 class="text-3xl font-bold md:text-4xl">รับสมัครนักเรียนใหม่ ปีการศึกษา {{ settings().academic_year }}</h1>
        <p class="mt-3 opacity-90">
          สมัครเรียนออนไลน์ อัปโหลดเอกสาร ชำระค่าสมัคร พิมพ์บัตรสอบ และติดตามผลได้ในที่เดียว
        </p>
        <p class="mt-2 text-sm opacity-80">
          เปิดรับสมัคร {{ settings().open_at | thaiDate }} - {{ settings().close_at | thaiDate }}
        </p>
        <div class="mt-6 flex flex-wrap gap-3">
          <a hlmBtn variant="secondary" size="lg" routerLink="/apply">
            <ng-icon name="lucideUserPlus" />
            สมัครเรียนออนไลน์
          </a>
          <a hlmBtn variant="outline" size="lg" class="text-foreground" routerLink="/status">
            <ng-icon name="lucideSearch" />
            ตรวจสอบสถานะ / พิมพ์บัตรสอบ
          </a>
        </div>
      </div>
      <ng-icon name="lucideGraduationCap" class="absolute -right-6 -bottom-10 text-[16rem] opacity-10" />
    </section>

    <section class="mt-8 grid gap-4 md:grid-cols-3">
      <div hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ระดับชั้นที่เปิดรับ</h3>
        </div>
        <div hlmCardContent class="space-y-2">
          @for (g of grades; track g.value) {
            <div class="flex items-center justify-between text-sm">
              <span>{{ g.label }}</span>
              <span class="text-muted-foreground">ค่าสมัคร {{ settings().application_fee[g.value] | money }} บาท</span>
            </div>
          }
        </div>
      </div>
      <div hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ห้องเรียน / แผนการเรียน</h3>
        </div>
        <div hlmCardContent class="flex flex-wrap gap-2">
          @for (p of programs; track p.value) {
            <span hlmBadge variant="outline">{{ p.label }}</span>
          }
        </div>
      </div>
      <div hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>รอบการสมัคร</h3>
        </div>
        <div hlmCardContent class="flex flex-wrap gap-2">
          @for (r of rounds; track r.value) {
            <span hlmBadge variant="outline">{{ r.label }}</span>
          }
        </div>
      </div>
    </section>

    <section class="mt-8" hlmCard>
      <div hlmCardHeader>
        <h3 hlmCardTitle>ขั้นตอนการรับสมัคร</h3>
        <p hlmCardDescription>ผู้สมัครติดตามสถานะได้ทุกขั้นตอนผ่านเมนู "ตรวจสอบสถานะ"</p>
      </div>
      <div hlmCardContent>
        <ol class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          @for (step of steps; track step; let i = $index) {
            <li class="flex items-center gap-3 rounded-lg border p-3">
              <span class="bg-primary text-primary-foreground flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                {{ i + 1 }}
              </span>
              <span class="text-sm">{{ step }}</span>
            </li>
          }
        </ol>
      </div>
    </section>

    <section class="mt-8 grid gap-4 md:grid-cols-2">
      <div hlmAlert>
        <ng-icon name="lucideFileText" />
        <h4 hlmAlertTitle>เอกสารที่ต้องเตรียม</h4>
        <p hlmAlertDescription>
          รูปถ่าย, สำเนาบัตรประชาชน, สำเนาทะเบียนบ้าน, ปพ.1 และ Transcript (ไฟล์ภาพหรือ PDF ขนาดไม่เกิน 5 MB)
        </p>
      </div>
      <div hlmAlert>
        <ng-icon name="lucideCreditCard" />
        <h4 hlmAlertTitle>ช่องทางชำระเงิน</h4>
        <p hlmAlertDescription>QR Payment (PromptPay), Mobile Banking, Counter Service และบัตรเครดิต</p>
      </div>
    </section>
  `,
})
export class HomePage {
  protected readonly store = inject(AdmissionStore);
  protected readonly settings = computed(() => this.store.settings());
  protected readonly grades = GRADE_LEVELS;
  protected readonly programs = PROGRAMS;
  protected readonly rounds = ROUNDS;
  protected readonly steps = WORKFLOW_STEPS;
}
