import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import * as ops from '../../core/admission-ops';
import { AdmissionStore } from '../../core/admission-store';
import { PAYMENT_CHANNELS, PAYMENT_STATUS_LABEL } from '../../core/master-data';
import type { PaymentStatus } from '../../core/models';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatCardComponent } from '../../shared/stat-card.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-payments-page',
  imports: [RouterLink, PageHeaderComponent, StatusBadgeComponent, StatCardComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ระบบชำระเงินค่าสมัคร" description="ตรวจสอบหลักฐานการชำระเงินและยอดรับชำระแยกตามช่องทาง">
      @if (filter() === 'WAITING_VERIFY' && rows().length) {
        <button hlmBtn size="sm" (click)="approveAll()">
          <ng-icon name="lucideCheck" />
          อนุมัติทั้งหมด ({{ rows().length }})
        </button>
      }
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      @for (c of channelStats(); track c.value) {
        <app-stat-card [label]="c.label" [value]="c.amount" icon="lucideBanknote" [hint]="c.count + ' รายการ (บาท)'" />
      }
    </div>

    <div hlmCard>
      <div hlmCardHeader>
        <div class="flex flex-wrap gap-2">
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
                <th hlmTh>เลขใบสมัคร</th>
                <th hlmTh>ผู้สมัคร</th>
                <th hlmTh>รายการ</th>
                <th hlmTh class="text-right">ยอดเงิน</th>
                <th hlmTh>ช่องทาง</th>
                <th hlmTh>วันที่ชำระ</th>
                <th hlmTh>หลักฐานการชำระ</th>
                <th hlmTh>สถานะการชำระ</th>
                <th hlmTh class="text-right"></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (r of rows(); track r.p.payment_id) {
                <tr hlmTr>
                  <td hlmTd><a class="font-mono text-xs hover:underline" [routerLink]="['/admin/applicants', r.p.application_no]">{{ r.p.application_no }}</a></td>
                  <td hlmTd>{{ r.name }}</td>
                  <td hlmTd>{{ r.p.purpose === 'APPLICATION_FEE' ? 'ค่าสมัคร' : 'ค่าบำรุงการศึกษา' }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ r.p.amount | money }}</td>
                  <td hlmTd>{{ r.p.paid_at ? (r.p.channel | label: 'channel') : '-' }}</td>
                  <td hlmTd class="text-xs">{{ r.p.paid_at | thaiDate: true }}</td>
                  <td hlmTd class="text-xs">{{ r.p.slip_file_name || (r.p.channel === 'CREDIT_CARD' && r.p.paid_at ? 'Gateway' : '-') }}</td>
                  <td hlmTd><app-status-badge kind="payment" [value]="r.p.status" /></td>
                  <td hlmTd class="text-right">
                    @if (r.p.status === 'WAITING_VERIFY') {
                      <div class="flex justify-end gap-1">
                        <button hlmBtn size="sm" (click)="verify(r.p.payment_id, true)">อนุมัติ</button>
                        <button hlmBtn size="sm" variant="destructive" (click)="verify(r.p.payment_id, false)">ปฏิเสธ</button>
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
export class PaymentsPage {
  protected readonly store = inject(AdmissionStore);
  protected readonly filter = signal<PaymentStatus>('WAITING_VERIFY');
  protected readonly statuses = Object.entries(PAYMENT_STATUS_LABEL) as [PaymentStatus, string][];

  private readonly all = computed(() => {
    const db = this.store.db();
    return db.payments.map((p) => {
      const a = db.applicants.find((x) => x.application_no === p.application_no);
      return { p, name: a ? `${a.first_name} ${a.last_name}` : '-' };
    });
  });
  protected readonly rows = computed(() =>
    this.all()
      .filter((r) => r.p.status === this.filter())
      .sort((a, b) => (b.p.paid_at ?? '').localeCompare(a.p.paid_at ?? '')),
  );
  protected readonly channelStats = computed(() =>
    PAYMENT_CHANNELS.map((c) => {
      const paid = this.all().filter((r) => r.p.status === 'PAID' && r.p.channel === c.value);
      return { ...c, count: paid.length, amount: paid.reduce((s, r) => s + r.p.amount, 0) };
    }),
  );

  protected countBy(status: PaymentStatus): number {
    return this.all().filter((r) => r.p.status === status).length;
  }

  protected async verify(id: string, ok: boolean): Promise<void> {
    await this.store.mutate(['payments', 'confirms'], (db) => ops.verifyPayment(db, id, ok));
    toast.success(ok ? 'อนุมัติการชำระเงินแล้ว' : 'ปฏิเสธหลักฐานการชำระเงิน');
  }

  protected async approveAll(): Promise<void> {
    const ids = this.rows().map((r) => r.p.payment_id);
    await this.store.mutate(['payments', 'confirms'], (db) => ids.forEach((id) => ops.verifyPayment(db, id, true)));
    toast.success(`อนุมัติ ${ids.length} รายการ`);
  }
}
