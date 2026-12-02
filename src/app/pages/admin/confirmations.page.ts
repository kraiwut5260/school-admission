import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import * as ops from '../../core/admission-ops';
import { AdmissionStore } from '../../core/admission-store';
import { CONFIRM_LABEL } from '../../core/master-data';
import type { ConfirmStatus } from '../../core/models';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-confirmations-page',
  imports: [RouterLink, PageHeaderComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ระบบยืนยันสิทธิ์" [description]="'กำหนดยืนยันสิทธิ์ภายใน ' + (store.settings().confirm_deadline | thaiDate: true)">
      <button hlmBtn variant="destructive" size="sm" [disabled]="!countBy('PENDING')" (click)="expire()">
        <ng-icon name="lucideClock" />
        ตัดสิทธิ์ผู้ไม่ยืนยัน ({{ countBy('PENDING') }})
      </button>
      <a hlmBtn size="sm" routerLink="/admin/enrollment">
        <ng-icon name="lucideUserCheck" />
        ไปหน้ามอบตัว
      </a>
    </app-page-header>

    <div hlmCard>
      <div hlmCardHeader>
        <div class="flex flex-wrap gap-2">
          <button hlmBtn size="sm" [variant]="filter() === '' ? 'default' : 'outline'" (click)="filter.set('')">ทั้งหมด ({{ rows().length }})</button>
          @for (s of statuses; track s[0]) {
            <button hlmBtn size="sm" [variant]="filter() === s[0] ? 'default' : 'outline'" (click)="filter.set(s[0])">
              {{ s[1] }} ({{ countBy(s[0]) }})
            </button>
          }
        </div>
      </div>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขที่สมัคร</th>
                <th hlmTh>ชื่อ-นามสกุล</th>
                <th hlmTh>ชั้น/แผน</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh>วันที่ดำเนินการ</th>
                <th hlmTh>ค่าบำรุงการศึกษา</th>
                <th hlmTh>เอกสารเพิ่มเติม</th>
                <th hlmTh>หมายเหตุ</th>
                <th hlmTh class="text-right"></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (row of filtered(); track row.c.application_no) {
                <tr hlmTr>
                  <td hlmTd><a class="font-mono text-xs hover:underline" [routerLink]="['/admin/applicants', row.c.application_no]">{{ row.c.application_no }}</a></td>
                  <td hlmTd>{{ row.name }}</td>
                  <td hlmTd class="text-xs">{{ row.group }}</td>
                  <td hlmTd><app-status-badge kind="confirm" [value]="row.c.status" /></td>
                  <td hlmTd class="text-xs">{{ row.c.confirmed_at | thaiDate: true }}</td>
                  <td hlmTd>
                    @if (row.c.tuition_paid) {
                      <span class="text-xs text-emerald-600">ชำระแล้ว</span>
                    } @else {
                      <span class="text-muted-foreground text-xs">ยังไม่ชำระ</span>
                    }
                  </td>
                  <td hlmTd class="text-xs">{{ row.extraDocs }} ไฟล์</td>
                  <td hlmTd class="text-muted-foreground max-w-48 truncate text-xs">{{ row.c.remark || '-' }}</td>
                  <td hlmTd class="text-right">
                    @if (row.c.status === 'PENDING') {
                      <div class="flex justify-end gap-1">
                        <button hlmBtn size="sm" (click)="confirmFor(row.c.application_no)">ยืนยันแทน</button>
                        <button hlmBtn size="sm" variant="destructive" (click)="waive(row.c.application_no)">สละสิทธิ์</button>
                      </div>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="9" class="text-muted-foreground py-8 text-center">ไม่มีรายการ</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
})
export class ConfirmationsPage {
  protected readonly store = inject(AdmissionStore);
  protected readonly statuses = Object.entries(CONFIRM_LABEL) as [ConfirmStatus, string][];
  protected readonly filter = signal<ConfirmStatus | ''>('');

  protected readonly rows = computed(() => {
    const db = this.store.db();
    return db.confirms.map((c) => {
      const a = db.applicants.find((x) => x.application_no === c.application_no);
      return {
        c,
        name: a ? `${a.prefix_name}${a.first_name} ${a.last_name}` : '-',
        group: a ? `${a.entry_grade} ${a.program}` : '',
        extraDocs: db.documents.filter((d) => d.application_no === c.application_no && d.document_type === 'EXTRA').length,
      };
    });
  });
  protected readonly filtered = computed(() => this.rows().filter((r) => !this.filter() || r.c.status === this.filter()));

  protected countBy(status: ConfirmStatus): number {
    return this.rows().filter((r) => r.c.status === status).length;
  }

  protected async confirmFor(no: string): Promise<void> {
    await this.store.mutate(['confirms'], (db) => ops.confirmSeat(db, no, this.store.now()));
    toast.success('ยืนยันสิทธิ์แทนผู้สมัครแล้ว');
  }

  protected async waive(no: string): Promise<void> {
    await this.store.mutate(['confirms'], (db) => ops.waiveSeat(db, no, 'สละสิทธิ์ (บันทึกโดยเจ้าหน้าที่)', this.store.now()));
    toast.info('บันทึกการสละสิทธิ์แล้ว', { description: 'สามารถเลื่อนผู้สมัครสำรองได้ที่เมนูประกาศผล' });
  }

  protected async expire(): Promise<void> {
    if (!confirm('ตัดสิทธิ์ผู้ที่ยังไม่ยืนยันสิทธิ์ทั้งหมด?')) return;
    const n = await this.store.mutate(['confirms'], (db) => ops.expireUnconfirmed(db));
    toast.info(`ตัดสิทธิ์ ${n} รายการ (หมดสิทธิ์)`);
  }
}
