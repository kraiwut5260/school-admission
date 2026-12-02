import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { FIN_DEPARTMENTS, FINANCE_APPROVER } from '../../../core/finance/master';
import type { BudgetRequestStatus } from '../../../core/finance/models';
import { advanceBudgetRequest, newBudgetRequest } from '../../../core/finance/ops';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe, FySelectComponent } from './shared';

const LABEL: Record<BudgetRequestStatus, string> = {
  DRAFT: 'ร่าง',
  SUBMITTED: 'ส่งแล้ว',
  PENDING: 'รอผู้บริหาร',
  APPROVED: 'อนุมัติ จองงบแล้ว',
  REJECTED: 'ปฏิเสธ',
  CANCELLED: 'ยกเลิก',
  COMPLETED: 'เสร็จสิ้น',
};

@Component({
  selector: 'app-budget-requests-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, FySelectComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ขอใช้งบประมาณ" description="เจ้าหน้าที่ส่งคำขอ → หัวหน้าฝ่าย → ฝ่ายการเงิน → ผู้บริหารอนุมัติแล้วระบบจองงบ (Available = งบ − จอง − ใช้จริง)">
      <app-fy-select />
      @if (fs.can('view') && fs.role() !== 'TEACHER') {
        <button hlmBtn size="sm" (click)="open.set(true)"><ng-icon name="lucidePlus" /> สร้างคำขอ</button>
      }
    </app-page-header>

    <section hlmCard>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขที่</th>
                <th hlmTh>ฝ่าย / โครงการ</th>
                <th hlmTh>รายการ</th>
                <th hlmTh class="text-right">วงเงิน</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (r of rows(); track r.request_id) {
                <tr hlmTr>
                  <td hlmTd class="font-mono text-xs">{{ r.request_no }}<br /><span class="text-muted-foreground">{{ r.request_date | thaiDate }}</span></td>
                  <td hlmTd class="text-xs">{{ fs.departmentName(r.department_id) }}<br />{{ r.project }} · {{ r.category }}</td>
                  <td hlmTd class="text-xs">{{ r.description }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ r.amount | baht }}</td>
                  <td hlmTd class="text-xs">{{ label(r.status) }}@if (r.approved_by) {<br />{{ r.approved_by }}}</td>
                  <td hlmTd class="text-right whitespace-nowrap">
                    @if (fs.can('budget') && (r.status === 'DRAFT' || r.status === 'SUBMITTED' || r.status === 'PENDING' || r.status === 'APPROVED')) {
                      <button hlmBtn size="sm" (click)="step(r.request_id, 'NEXT')">{{ r.status === 'APPROVED' ? 'ปิดงาน' : 'ขั้นถัดไป' }}</button>
                    }
                    @if (fs.can('approve') && (r.status === 'SUBMITTED' || r.status === 'PENDING')) {
                      <button hlmBtn variant="ghost" size="sm" (click)="step(r.request_id, 'REJECT')">ปฏิเสธ</button>
                    }
                    @if (fs.can('budget') && r.status !== 'COMPLETED' && r.status !== 'REJECTED' && r.status !== 'CANCELLED') {
                      <button hlmBtn variant="ghost" size="sm" (click)="step(r.request_id, 'CANCEL')">ยกเลิก</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="6" class="text-muted-foreground py-8 text-center">ยังไม่มีคำขอในปีนี้</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <hlm-dialog [state]="open() ? 'open' : 'closed'" (closed)="open.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header><h3 hlmDialogTitle>คำขอใช้งบประมาณ</h3></hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="ฝ่าย">
            <hlm-native-select [(ngModel)]="form.department_id">
              @for (d of departments; track d.value) {
                <option hlmNativeSelectOption [value]="d.value">{{ d.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="วงเงิน"><input hlmInput type="number" min="0" [(ngModel)]="form.amount" /></app-field>
          <app-field label="โครงการ"><input hlmInput [(ngModel)]="form.project" /></app-field>
          <app-field label="หมวด"><input hlmInput [(ngModel)]="form.category" placeholder="ครุภัณฑ์ / วัสดุ" /></app-field>
          <app-field label="รายการ" class="sm:col-span-2"><input hlmInput [(ngModel)]="form.description" /></app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="open.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="save()">บันทึกร่าง</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class BudgetRequestsPage {
  protected readonly fs = inject(FinanceService);
  protected readonly departments = FIN_DEPARTMENTS;
  protected readonly open = signal(false);
  protected form = { department_id: 'D-IT', project: '', category: '', description: '', amount: 0 };

  protected readonly rows = computed(() => this.fs.db().budgetRequests.filter((r) => r.fiscal_year_id === this.fs.fyId()).sort((a, b) => b.request_date.localeCompare(a.request_date)));

  protected label(status: BudgetRequestStatus): string {
    return LABEL[status];
  }

  protected async save(): Promise<void> {
    const f = this.form;
    if (!f.description.trim() || !(Number(f.amount) > 0)) {
      toast.error('ระบุรายการและวงเงิน');
      return;
    }
    const res = await this.fs.run(['budgetRequests', 'meta'], (db) =>
      newBudgetRequest(db, { fiscal_year_id: this.fs.fyId(), department_id: f.department_id, project: f.project.trim(), category: f.category.trim(), description: f.description.trim(), amount: Number(f.amount), request_date: this.fs.today, requested_by: this.fs.roleLabel() }).request_no,
    );
    if (!res) return;
    this.open.set(false);
    toast.success(`บันทึก ${res.value}`);
  }

  protected async step(id: string, action: 'NEXT' | 'REJECT' | 'CANCEL'): Promise<void> {
    const res = await this.fs.run(['budgetRequests', 'budgetTransactions', 'auditLogs'], (db) => advanceBudgetRequest(db, id, action, FINANCE_APPROVER, this.fs.now()));
    if (res) toast.success(action === 'NEXT' ? 'เลื่อนขั้นคำขอแล้ว' : action === 'REJECT' ? 'ปฏิเสธคำขอแล้ว' : 'ยกเลิกคำขอแล้ว');
  }
}
