import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AdmissionStore } from '../../core/admission-store';
import { gradeRecords } from '../../core/linked-systems';
import { ISSUE_DOCUMENT_LABEL, ISSUE_DOCUMENTS, ISSUE_PURPOSES } from '../../core/master-data';
import type { IssueDocType } from '../../core/models';
import { isStudying, issueDocument } from '../../core/registry-ops';
import { RegistryService } from '../../core/registry.service';
import { FieldComponent } from '../../shared/field.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-certificates-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ออกเอกสารทะเบียน" description="ใบรับรองนักเรียน ใบรับรองสถานภาพ หนังสือรับรองการศึกษา Transcript ปพ.1 และ ปพ.7" />

    <div class="mb-6 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
      @for (d of typeCounts(); track d.type) {
        <div hlmCard size="sm">
          <div hlmCardContent>
            <p class="text-muted-foreground truncate text-xs">{{ d.label }}</p>
            <p class="text-2xl font-semibold tabular-nums">{{ d.count }}</p>
          </div>
        </div>
      }
    </div>

    <div class="grid gap-6 xl:grid-cols-5">
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <h3 hlmCardTitle>ขอเอกสาร</h3>
          <p hlmCardDescription>ค้นหานักเรียน เลือกประเภทเอกสาร แล้วออกเลขที่เอกสาร</p>
        </div>
        <div hlmCardContent class="space-y-4">
          @if (selected(); as s) {
            <div class="flex items-center justify-between gap-2 rounded-lg border p-3">
              <div>
                <p class="font-medium">{{ s.name }}</p>
                <p class="text-muted-foreground text-xs">{{ s.student_id }} · {{ s.roomCode }} · <app-status-badge kind="student" [value]="s.current_status" /></p>
              </div>
              <button hlmBtn variant="ghost" size="sm" (click)="studentId.set('')">เปลี่ยน</button>
            </div>

            <div class="space-y-2">
              @for (d of options(); track d.type) {
                <label class="flex items-start gap-3 rounded-md border p-3 text-sm" [class.opacity-50]="!d.allowed" [class.border-primary]="docType() === d.type">
                  <input type="radio" name="docType" class="mt-1" [disabled]="!d.allowed" [checked]="docType() === d.type" (change)="docType.set(d.type)" />
                  <span>
                    <span class="block font-medium">{{ d.label }}</span>
                    <span class="text-muted-foreground text-xs">{{ d.allowed ? d.description : d.reason }}</span>
                  </span>
                </label>
              }
            </div>

            <app-field label="วัตถุประสงค์">
              <hlm-native-select [ngModel]="purpose()" (ngModelChange)="purpose.set($event)">
                @for (p of purposes; track p) {
                  <option hlmNativeSelectOption [value]="p">{{ p }}</option>
                }
              </hlm-native-select>
            </app-field>
            @if (purpose() === 'อื่น ๆ') {
              <app-field label="ระบุวัตถุประสงค์">
                <input hlmInput [ngModel]="customPurpose()" (ngModelChange)="customPurpose.set($event)" />
              </app-field>
            }
            <button hlmBtn class="w-full" (click)="issue()"><ng-icon name="lucidePrinter" /> ออกเลขที่และพิมพ์เอกสาร</button>
          } @else {
            <input hlmInput placeholder="พิมพ์ชื่อ / เลขประจำตัว / เลขประชาชน" [ngModel]="q()" (ngModelChange)="q.set($event)" />
            <div class="space-y-1">
              @for (s of results(); track s.student_id) {
                <button type="button" class="hover:bg-muted flex w-full items-center justify-between rounded-md border p-2 text-left text-sm" (click)="pick(s.student_id)">
                  <span>
                    <span class="block">{{ s.name }}</span>
                    <span class="text-muted-foreground font-mono text-xs">{{ s.student_id }} · {{ s.roomCode }}</span>
                  </span>
                  <app-status-badge kind="student" [value]="s.current_status" />
                </button>
              } @empty {
                <p class="text-muted-foreground py-4 text-center text-sm">{{ q() ? 'ไม่พบนักเรียน' : 'พิมพ์อย่างน้อย 2 ตัวอักษรเพื่อค้นหา' }}</p>
              }
            </div>
          }
        </div>
      </section>

      <section hlmCard class="xl:col-span-3">
        <div hlmCardHeader>
          <h3 hlmCardTitle>ทะเบียนคุมการออกเอกสาร (ST_ISSUED_DOCUMENT)</h3>
          <div hlmCardAction>
            <hlm-native-select size="sm" [ngModel]="filter()" (ngModelChange)="filter.set($event)">
              <option hlmNativeSelectOption value="">ทุกประเภท</option>
              @for (d of docs; track d.type) {
                <option hlmNativeSelectOption [value]="d.type">{{ d.label }}</option>
              }
            </hlm-native-select>
          </div>
        </div>
        <div hlmCardContent>
          <div hlmTableContainer>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>เลขที่</th>
                  <th hlmTh>วันที่</th>
                  <th hlmTh>เอกสาร</th>
                  <th hlmTh>นักเรียน</th>
                  <th hlmTh>วัตถุประสงค์</th>
                  <th hlmTh></th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (d of log(); track d.issue_id) {
                  <tr hlmTr>
                    <td hlmTd class="font-mono text-xs">{{ d.doc_no }}</td>
                    <td hlmTd class="text-xs whitespace-nowrap">{{ d.issued_date | thaiDate }}</td>
                    <td hlmTd class="text-xs">{{ label[d.doc_type] }}</td>
                    <td hlmTd>
                      <a class="hover:underline" [routerLink]="['/admin/students', d.student_id]">{{ d.name }}</a>
                      <span class="text-muted-foreground block font-mono text-xs">{{ d.student_id }}</span>
                    </td>
                    <td hlmTd class="text-xs">{{ d.purpose }}</td>
                    <td hlmTd class="text-right">
                      <a hlmBtn variant="outline" size="sm" [routerLink]="['/print/certificate', d.issue_id]" target="_blank"><ng-icon name="lucidePrinter" /></a>
                    </td>
                  </tr>
                } @empty {
                  <tr hlmTr><td hlmTd colspan="6" class="text-muted-foreground py-8 text-center">ยังไม่มีการออกเอกสาร</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  `,
})
export class CertificatesPage implements OnInit {
  readonly student = input<string>();
  private readonly store = inject(AdmissionStore);
  protected readonly reg = inject(RegistryService);
  protected readonly docs = ISSUE_DOCUMENTS;
  protected readonly label = ISSUE_DOCUMENT_LABEL;
  protected readonly purposes = ISSUE_PURPOSES;

  protected readonly q = signal('');
  protected readonly studentId = signal('');
  protected readonly docType = signal<IssueDocType>('STUDENT_CERT');
  protected readonly purpose = signal(ISSUE_PURPOSES[0]);
  protected readonly customPurpose = signal('');
  protected readonly filter = signal('');

  ngOnInit(): void {
    if (this.student()) this.pick(this.student()!);
  }

  protected readonly results = computed(() => {
    const q = this.q().trim().toLowerCase();
    if (q.length < 2) return [];
    return this.reg
      .studentRows()
      .filter((s) => `${s.student_id} ${s.first_name_th} ${s.last_name_th} ${s.first_name_en} ${s.last_name_en} ${s.citizen_id}`.toLowerCase().includes(q))
      .slice(0, 8);
  });

  protected readonly selected = computed(() => this.reg.studentRows().find((s) => s.student_id === this.studentId()));

  protected readonly options = computed(() => {
    const s = this.selected();
    if (!s) return [];
    const studying = isStudying(s.current_status);
    const hasGrades = gradeRecords(this.reg.db(), s.student_id, this.store.now().slice(0, 10)).length > 0;
    return ISSUE_DOCUMENTS.map((d) => {
      const reason = d.studyingOnly && !studying ? 'ออกได้เฉพาะนักเรียนที่กำลังศึกษา' : d.needsGrades && !hasGrades ? 'ยังไม่มีผลการเรียนในระบบวัดผล' : '';
      return { ...d, allowed: !reason, reason };
    });
  });

  protected readonly typeCounts = computed(() =>
    ISSUE_DOCUMENTS.map((d) => ({ ...d, count: this.reg.db().issuedDocuments.filter((x) => x.doc_type === d.type).length })),
  );

  protected readonly log = computed(() => {
    const names = new Map(this.reg.db().students.map((s) => [s.student_id, this.reg.fullName(s)]));
    return this.reg
      .db()
      .issuedDocuments.filter((d) => !this.filter() || d.doc_type === this.filter())
      .map((d) => ({ ...d, name: names.get(d.student_id) ?? '-' }))
      .sort((a, b) => b.issued_date.localeCompare(a.issued_date));
  });

  protected pick(id: string): void {
    this.studentId.set(id);
    const first = this.options().find((d) => d.allowed);
    if (first) this.docType.set(first.type);
  }

  protected async issue(): Promise<void> {
    const s = this.selected();
    const type = this.docType();
    if (!s || !this.options().find((d) => d.type === type)?.allowed) {
      toast.error('ไม่สามารถออกเอกสารประเภทนี้ได้');
      return;
    }
    const purpose = this.purpose() === 'อื่น ๆ' ? this.customPurpose().trim() || 'อื่น ๆ' : this.purpose();
    const id = await this.store.mutate(['issuedDocuments'], (db) =>
      issueDocument(db, s.student_id, type, purpose, 'เจ้าหน้าที่ฝ่ายทะเบียน', this.store.now()),
    );
    toast.success(`ออก${ISSUE_DOCUMENT_LABEL[type]}แล้ว`);
    window.open(`/print/certificate/${id}`, '_blank');
  }
}
