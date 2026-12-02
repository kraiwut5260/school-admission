import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { TABLE_NAMES } from '../../core/api/admission-api';
import { AcademicStore } from '../../core/academic/store';
import { AdmissionStore } from '../../core/admission-store';
import { FinanceStore } from '../../core/finance/store';
import { GRADE_LEVELS, PROGRAMS, WORKFLOW_STEPS } from '../../core/master-data';
import type { AdmissionDb, AdmissionSettings } from '../../core/models';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-settings-page',
  imports: [FormsModule, PageHeaderComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ตั้งค่าการรับสมัคร" description="กำหนดช่วงเวลา ค่าธรรมเนียม และเกณฑ์คุณสมบัติ">
      <button hlmBtn size="sm" (click)="save()">
        <ng-icon name="lucideSave" /> บันทึกการตั้งค่า
      </button>
    </app-page-header>

    <div class="grid gap-6 xl:grid-cols-2">
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>ช่วงเวลา</h3></div>
        <div hlmCardContent class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>ปีการศึกษา (พ.ศ.)</label>
            <input hlmInput type="number" [(ngModel)]="draft.academic_year" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>วันที่ใช้คำนวณอายุ</label>
            <input hlmInput type="date" [(ngModel)]="draft.age_reference_date" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>เปิดรับสมัคร</label>
            <input hlmInput type="datetime-local" step="1" [(ngModel)]="draft.open_at" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>ปิดรับสมัคร</label>
            <input hlmInput type="datetime-local" step="1" [(ngModel)]="draft.close_at" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>กำหนดยืนยันสิทธิ์</label>
            <input hlmInput type="datetime-local" step="1" [(ngModel)]="draft.confirm_deadline" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>เลขที่สมัครล่าสุด</label>
            <input hlmInput disabled [value]="draft.application_seq" />
          </div>
        </div>
      </section>

      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>ค่าธรรมเนียม และเกณฑ์อายุ</h3></div>
        <div hlmCardContent>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>ระดับชั้น</th>
                <th hlmTh>ค่าสมัคร</th>
                <th hlmTh>ค่าบำรุงการศึกษา</th>
                <th hlmTh>อายุต่ำสุด</th>
                <th hlmTh>อายุสูงสุด</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (g of grades; track g.value) {
                <tr hlmTr>
                  <td hlmTd>{{ g.label }}</td>
                  <td hlmTd><input hlmInput type="number" class="h-8 w-24" [(ngModel)]="draft.application_fee[g.value]" /></td>
                  <td hlmTd><input hlmInput type="number" class="h-8 w-28" [(ngModel)]="draft.tuition_fee[g.value]" /></td>
                  <td hlmTd><input hlmInput type="number" class="h-8 w-16" [(ngModel)]="draft.grade_rules[g.value].min_age" /></td>
                  <td hlmTd><input hlmInput type="number" class="h-8 w-16" [(ngModel)]="draft.grade_rules[g.value].max_age" /></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>GPA ขั้นต่ำตามแผนการเรียน</h3></div>
        <div hlmCardContent class="grid gap-3 sm:grid-cols-2">
          @for (p of programs; track p.value) {
            <div class="flex items-center justify-between gap-3 rounded-md border p-3">
              <span class="text-sm">{{ p.label }}</span>
              <input hlmInput type="number" step="0.01" min="0" max="4" class="h-8 w-20" [(ngModel)]="draft.program_rules[p.value].min_gpa" />
            </div>
          }
        </div>
      </section>

      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ข้อมูลตัวอย่าง</h3>
          <p hlmCardDescription>ข้อมูลเก็บใน localStorage ของเบราว์เซอร์ (โหมดสาธิต) · เปลี่ยนเป็น HttpAdmissionApi เพื่อต่อ Backend</p>
        </div>
        <div hlmCardContent class="flex flex-wrap gap-2">
          <button hlmBtn variant="outline" (click)="reset(false)">
            <ng-icon name="lucideRefreshCw" /> สร้างข้อมูลตัวอย่างใหม่ (ผู้สมัคร 150 คน + นักเรียนเดิม)
          </button>
          <button hlmBtn variant="destructive" (click)="reset(true)">
            <ng-icon name="lucideTrash2" /> ล้างข้อมูลทั้งหมด
          </button>
        </div>
      </section>

      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>Workflow การรับสมัคร</h3></div>
        <div hlmCardContent>
          <ol class="space-y-1">
            @for (s of steps; track s; let i = $index; let last = $last) {
              <li class="flex flex-col items-start">
                <span class="rounded-md border px-3 py-1 text-sm">{{ i + 1 }}. {{ s }}</span>
                @if (!last) {
                  <ng-icon name="lucideArrowRight" class="text-muted-foreground ml-4 rotate-90" />
                }
              </li>
            }
          </ol>
        </div>
      </section>

      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ตารางฐานข้อมูล (จำนวนแถว)</h3>
        </div>
        <div hlmCardContent>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>ตาราง</th>
                <th hlmTh class="text-right">แถว</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (t of tables(); track t.name) {
                <tr hlmTr>
                  <td hlmTd class="font-mono text-xs">{{ t.name }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ t.rows }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class SettingsPage {
  private readonly store = inject(AdmissionStore);
  private readonly academic = inject(AcademicStore);
  private readonly finance = inject(FinanceStore);
  protected readonly grades = GRADE_LEVELS;
  protected readonly programs = PROGRAMS;
  protected readonly steps = WORKFLOW_STEPS;
  protected draft: AdmissionSettings = structuredClone(this.store.settings());

  protected tables(): { name: string; rows: number }[] {
    const db = this.store.db();
    return (Object.keys(TABLE_NAMES) as (keyof AdmissionDb)[])
      .filter((k) => k !== 'settings')
      .map((k) => ({ name: TABLE_NAMES[k], rows: (db[k] as unknown[]).length }));
  }

  protected async save(): Promise<void> {
    const d = this.draft;
    if (new Date(d.open_at) >= new Date(d.close_at)) {
      toast.error('วันปิดรับสมัครต้องอยู่หลังวันเปิดรับสมัคร');
      return;
    }
    await this.store.mutate(['settings'], (db) => {
      db.settings = {
        ...structuredClone(d),
        academic_year: Number(d.academic_year),
        application_seq: db.settings.application_seq,
        seats: db.settings.seats,
      };
    });
    toast.success('บันทึกการตั้งค่าแล้ว');
  }

  protected async reset(empty: boolean): Promise<void> {
    if (!confirm(empty ? 'ล้างข้อมูลทั้งหมด?' : 'สร้างข้อมูลตัวอย่างใหม่ (ข้อมูลเดิมจะถูกลบ)?')) return;
    await this.store.resetDemo(empty);
    await this.academic.resetDemo(empty);
    await this.finance.resetDemo(empty);
    this.draft = structuredClone(this.store.settings());
    toast.success(empty ? 'ล้างข้อมูลแล้ว' : 'สร้างข้อมูลตัวอย่างใหม่แล้ว');
  }
}
