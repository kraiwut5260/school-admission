import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FinanceService } from '../../../core/finance/finance.service';
import { FINANCE_ROLES, ROLE_PERMS } from '../../../core/finance/master';
import type { NoticeTopic } from '../../../core/finance/models';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';

const TOPIC: Record<NoticeTopic, string> = {
  DUE_SOON: 'ใกล้ครบกำหนด',
  DUE_TODAY: 'ครบกำหนดวันนี้',
  OVERDUE: 'เกินกำหนด',
  PAID: 'ชำระเงินสำเร็จ',
  RECEIPT: 'ออกใบเสร็จแล้ว',
  REFUND: 'คืนเงินสำเร็จ',
};

@Component({
  selector: 'app-finance-notices-page',
  imports: [PageHeaderComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="การแจ้งเตือนและบันทึกตรวจสอบ" description="แจ้งผู้ปกครองเมื่อใกล้ครบกำหนด ชำระสำเร็จ หรือคืนเงิน และเก็บว่าใครทำอะไรกับรายการใด" />

    <section hlmCard class="mb-4">
      <div hlmCardHeader><h3 hlmCardTitle>สิทธิ์ตามบทบาท</h3><p hlmCardDescription>กำลังใช้สิทธิ์ {{ fs.roleLabel() }} เปลี่ยนได้ที่มุมขวาบน</p></div>
      <div hlmCardContent>
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr><th hlmTh>บทบาท</th><th hlmTh>ทำได้</th></tr>
          </thead>
          <tbody hlmTBody>
            @for (r of roles; track r.value) {
              <tr hlmTr [class.bg-muted]="fs.role() === r.value">
                <td hlmTd>{{ r.label }}<br /><span class="text-muted-foreground text-xs">{{ r.hint }}</span></td>
                <td hlmTd class="text-xs">{{ perms(r.value) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    <div class="grid gap-4 xl:grid-cols-2">
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>แจ้งเตือนผู้ปกครอง</h3><p hlmCardDescription>{{ notices().length }} ข้อความล่าสุด</p></div>
        <div hlmCardContent>
          <div class="max-h-[28rem] space-y-2 overflow-y-auto">
            @for (n of notices(); track n.notice_id) {
              <div class="rounded-md border p-2 text-sm">
                <p class="text-muted-foreground text-xs">{{ n.notice_date | thaiDate }} · {{ n.channel }} · {{ topic(n.topic) }}</p>
                <p>{{ fs.studentName(n.student_id) }}</p>
                <p>{{ n.message }}</p>
              </div>
            } @empty {
              <p class="text-muted-foreground text-sm">ยังไม่มีการแจ้งเตือน</p>
            }
          </div>
        </div>
      </section>
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>Audit log</h3></div>
        <div hlmCardContent>
          <div hlmTableContainer class="max-h-[28rem] overflow-y-auto">
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr><th hlmTh>เวลา</th><th hlmTh>ผู้ทำ</th><th hlmTh>การกระทำ</th><th hlmTh>ก่อน → หลัง</th></tr>
              </thead>
              <tbody hlmTBody>
                @for (a of audits(); track a.audit_id) {
                  <tr hlmTr>
                    <td hlmTd class="text-xs whitespace-nowrap">{{ a.at | thaiDate: true }}</td>
                    <td hlmTd class="text-xs">{{ a.actor }}<br /><span class="text-muted-foreground">{{ a.ip }}</span></td>
                    <td hlmTd class="text-xs">{{ a.action }}<br /><span class="font-mono">{{ a.ref_no }}</span></td>
                    <td hlmTd class="text-xs">{{ a.before }} → {{ a.after }}</td>
                  </tr>
                } @empty {
                  <tr hlmTr><td hlmTd colspan="4" class="text-muted-foreground py-6 text-center">ยังไม่มีบันทึก</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  `,
})
export class FinanceNoticesPage {
  protected readonly fs = inject(FinanceService);
  protected readonly roles = FINANCE_ROLES;

  protected readonly notices = computed(() => [...this.fs.db().notices].sort((a, b) => b.notice_date.localeCompare(a.notice_date) || b.notice_id.localeCompare(a.notice_id)).slice(0, 80));
  protected readonly audits = computed(() => [...this.fs.db().auditLogs].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 80));

  protected topic(value: NoticeTopic): string {
    return TOPIC[value];
  }

  protected perms(role: (typeof FINANCE_ROLES)[number]['value']): string {
    const names: Record<string, string> = { collect: 'รับเงิน/ใบเสร็จ/สลิป', approve: 'อนุมัติ', account: 'บัญชี/ใบสำคัญจ่าย', budget: 'งบประมาณ', view: 'ดูข้อมูล' };
    return ROLE_PERMS[role].map((p) => names[p]).join(' · ');
  }
}
