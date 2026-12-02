import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import type { ChartConfiguration } from 'chart.js';
import { AcademicService, type SectionView } from '../../../core/academic/academic.service';
import { DEFAULT_GRADE_CONFIG, GRADE_STATUS_LABEL, SPECIAL_GRADES } from '../../../core/academic/master';
import type { AcGrade, AcGradeConfig } from '../../../core/academic/models';
import { announceGrades, approveGrades, computeSectionGrades, gpaOf, gradeContext, round, subjectWeight, validateGradeConfig } from '../../../core/academic/ops';
import { ACADEMIC_OFFICER_ID } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { ChartComponent } from '../../../shared/chart.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { gradeTone, TermSelectComponent } from './shared';

const PAGE = 40;
type Stage = 'NONE' | 'DRAFT' | 'APPROVED' | 'ANNOUNCED' | 'MIXED';

const STAGE_LABEL: Record<Stage, string> = { NONE: 'ยังไม่คำนวณ', DRAFT: 'รออนุมัติ', APPROVED: 'อนุมัติแล้ว', ANNOUNCED: 'ประกาศแล้ว', MIXED: 'บางส่วน' };

@Component({
  selector: 'app-grades-page',
  imports: [FormsModule, ChartComponent, PageHeaderComponent, StatCardComponent, TermSelectComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ผลการเรียน (STUDENT_GRADE)" description="คำนวณเกรดจากคะแนนรวมตามเกณฑ์ (Master Grade Configuration) → อนุมัติ → ประกาศผลให้นักเรียน/ผู้ปกครอง">
      <app-term-select />
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <app-stat-card label="รายวิชาที่ยังไม่คำนวณ" [value]="stageCount('NONE')" icon="lucideCalculator" iconClass="bg-slate-100 text-slate-700" />
      <app-stat-card label="รออนุมัติ" [value]="stageCount('DRAFT') + stageCount('MIXED')" icon="lucideHourglass" iconClass="bg-amber-100 text-amber-700" />
      <app-stat-card label="อนุมัติแล้ว (รอประกาศ)" [value]="stageCount('APPROVED')" icon="lucideBadgeCheck" iconClass="bg-sky-100 text-sky-700" />
      <app-stat-card label="ประกาศผลแล้ว" [value]="stageCount('ANNOUNCED')" icon="lucideMegaphone" iconClass="bg-emerald-100 text-emerald-700" />
      <app-stat-card label="GPA เฉลี่ยทั้งภาค" [value]="termGpa()" icon="lucideAward" hint="จากเกรดที่คำนวณแล้ว" />
    </div>

    <hlm-tabs tab="sections">
      <hlm-tabs-list>
        <button hlmTabsTrigger="sections">ผลการเรียนรายวิชา</button>
        <button hlmTabsTrigger="config">เกณฑ์การตัดเกรด</button>
        <button hlmTabsTrigger="dist">การกระจายของเกรด</button>
      </hlm-tabs-list>

      <div hlmTabsContent="sections">
        <div class="mb-4 flex flex-wrap items-center gap-2">
          <hlm-native-select size="sm" [ngModel]="classId()" (ngModelChange)="classId.set($event); page.set(1)">
            <option hlmNativeSelectOption value="">ทุกห้องเรียน</option>
            @for (c of ac.classGroups(); track c.classroom_id) {
              <option hlmNativeSelectOption [value]="c.classroom_id">{{ c.classroom_code }}</option>
            }
          </hlm-native-select>
          <hlm-native-select size="sm" [ngModel]="stage()" (ngModelChange)="stage.set($event); page.set(1)">
            <option hlmNativeSelectOption value="">ทุกสถานะ</option>
            @for (s of stages; track s[0]) {
              <option hlmNativeSelectOption [value]="s[0]">{{ s[1] }}</option>
            }
          </hlm-native-select>
          <div class="ml-auto flex flex-wrap items-center gap-2">
            <span class="text-muted-foreground text-sm">เลือก {{ picked().length }} รายวิชา</span>
            <button hlmBtn variant="outline" size="sm" (click)="pickPage()">เลือกทั้งหน้า</button>
            <button hlmBtn variant="outline" size="sm" [disabled]="!picked().length" (click)="picked.set([])">ล้าง</button>
            <button hlmBtn size="sm" [disabled]="!picked().length" (click)="compute()"><ng-icon name="lucideCalculator" /> คำนวณเกรด</button>
            <button hlmBtn size="sm" variant="secondary" [disabled]="!picked().length" (click)="approve()"><ng-icon name="lucideBadgeCheck" /> อนุมัติ</button>
            <button hlmBtn size="sm" variant="secondary" [disabled]="!picked().length" (click)="announce()"><ng-icon name="lucideMegaphone" /> ประกาศผล</button>
          </div>
        </div>
        <section hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh class="w-10"></th>
                    <th hlmTh>รายวิชา</th>
                    <th hlmTh>ห้อง</th>
                    <th hlmTh>ครูผู้สอน</th>
                    <th hlmTh class="text-right">นักเรียน</th>
                    <th hlmTh class="text-right">GPA วิชา</th>
                    <th hlmTh>ผลพิเศษ</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (r of paged(); track r.section_id) {
                    <tr hlmTr>
                      <td hlmTd><hlm-checkbox [checked]="picked().includes(r.section_id)" (checkedChange)="toggle(r.section_id, $event)" /></td>
                      <td hlmTd><span class="font-mono">{{ r.subjectCode }}</span> {{ r.subjectName }}</td>
                      <td hlmTd>{{ r.classCode }}</td>
                      <td hlmTd class="text-xs">{{ r.teacherName }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.graded }}/{{ r.students }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.gpa ?? '-' }}</td>
                      <td hlmTd class="text-xs">
                        @if (r.fail) {
                          <span class="mr-1 rounded bg-red-100 px-1.5 text-red-800">0/F {{ r.fail }}</span>
                        }
                        @if (r.ms) {
                          <span class="mr-1 rounded bg-red-100 px-1.5 text-red-800">มส {{ r.ms }}</span>
                        }
                        @if (r.incomplete) {
                          <span class="rounded bg-violet-100 px-1.5 text-violet-800">ร {{ r.incomplete }}</span>
                        }
                      </td>
                      <td hlmTd>
                        <span hlmBadge [variant]="r.stage === 'ANNOUNCED' ? 'default' : r.stage === 'NONE' ? 'outline' : 'secondary'">{{ stageLabel[r.stage] }}</span>
                      </td>
                      <td hlmTd class="text-right">
                        <button hlmBtn variant="ghost" size="sm" [disabled]="!r.graded" (click)="detail.set(r.section_id)"><ng-icon name="lucideEye" /></button>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="9" class="text-muted-foreground py-8 text-center">ไม่พบรายวิชา</td></tr>
                  }
                </tbody>
              </table>
            </div>
            @if (pages() > 1) {
              <div class="mt-3 flex items-center justify-end gap-2 text-sm">
                <button hlmBtn variant="outline" size="sm" [disabled]="page() === 1" (click)="page.set(page() - 1)"><ng-icon name="lucideChevronLeft" /></button>
                <span class="tabular-nums">หน้า {{ page() }} / {{ pages() }}</span>
                <button hlmBtn variant="outline" size="sm" [disabled]="page() === pages()" (click)="page.set(page() + 1)"><ng-icon name="lucideChevronRight" /></button>
              </div>
            }
          </div>
        </section>
      </div>

      <div hlmTabsContent="config">
        <div class="grid gap-6 xl:grid-cols-3">
          <section hlmCard class="xl:col-span-2">
            <div hlmCardHeader>
              <h3 hlmCardTitle>Master Grade Configuration (GRADE_CONFIG)</h3>
              <p hlmCardDescription>ช่วงคะแนนต้องครอบคลุม 0–100 ไม่ซ้อนและไม่มีช่องว่าง · เปลี่ยนเกณฑ์แล้วต้องคำนวณเกรดใหม่ (ผลที่ประกาศแล้วจะไม่ถูกเปลี่ยน)</p>
            </div>
            <div hlmCardContent>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>เกรด</th>
                    <th hlmTh>ค่าระดับ</th>
                    <th hlmTh>คะแนนต่ำสุด</th>
                    <th hlmTh>คะแนนสูงสุด</th>
                    <th hlmTh>ความหมาย</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (c of config(); track $index; let i = $index) {
                    <tr hlmTr>
                      <td hlmTd><input hlmInput class="h-8 w-16" [ngModel]="c.grade_code" (ngModelChange)="patchConfig(i, { grade_code: $event })" /></td>
                      <td hlmTd><input hlmInput type="number" step="0.5" class="h-8 w-20" [ngModel]="c.grade_point" (ngModelChange)="patchConfig(i, { grade_point: +$event })" /></td>
                      <td hlmTd><input hlmInput type="number" step="0.01" class="h-8 w-24" [ngModel]="c.min_score" (ngModelChange)="patchConfig(i, { min_score: +$event })" /></td>
                      <td hlmTd><input hlmInput type="number" step="0.01" class="h-8 w-24" [ngModel]="c.max_score" (ngModelChange)="patchConfig(i, { max_score: +$event })" /></td>
                      <td hlmTd><input hlmInput class="h-8" [ngModel]="c.description" (ngModelChange)="patchConfig(i, { description: $event })" /></td>
                      <td hlmTd><button hlmBtn variant="ghost" size="sm" (click)="removeConfig(i)"><ng-icon name="lucideTrash2" /></button></td>
                    </tr>
                  }
                </tbody>
              </table>
              @if (configError()) {
                <p class="mt-3 flex items-center gap-1 text-sm text-red-600"><ng-icon name="lucideTriangleAlert" /> {{ configError() }}</p>
              } @else {
                <p class="mt-3 flex items-center gap-1 text-sm text-emerald-700"><ng-icon name="lucideCircleCheck" /> เกณฑ์ถูกต้อง</p>
              }
            </div>
            <div hlmCardFooter class="flex flex-wrap gap-2">
              <button hlmBtn variant="outline" size="sm" (click)="addConfig()"><ng-icon name="lucidePlus" /> เพิ่มระดับ</button>
              <button hlmBtn variant="ghost" size="sm" (click)="config.set(defaults())"><ng-icon name="lucideUndo2" /> ค่าเริ่มต้น</button>
              <button hlmBtn size="sm" class="ml-auto" [disabled]="!!configError() || !configDirty()" (click)="saveConfig()"><ng-icon name="lucideSave" /> บันทึกเกณฑ์</button>
            </div>
          </section>
          <section hlmCard>
            <div hlmCardHeader><h3 hlmCardTitle>ผลการเรียนพิเศษ</h3></div>
            <div hlmCardContent class="space-y-2 text-sm">
              @for (s of specials; track s[0]) {
                <div class="flex items-center gap-2 rounded-md border px-3 py-2">
                  <span class="w-10 rounded px-1.5 py-0.5 text-center text-xs font-semibold" [class]="tone(s[0])">{{ s[0] }}</span>
                  {{ s[1] }}
                </div>
              }
              <p class="text-muted-foreground pt-2 text-xs">การคำนวณ: คะแนนรวม = Σ (คะแนนที่ได้ ÷ คะแนนเต็ม × น้ำหนัก) · ตัวอย่าง: คะแนนเก็บ 25/30 + กลางภาค 24/30 + ปลายภาค 32/40 = 81 → เกรด A</p>
            </div>
          </section>
        </div>
      </div>

      <div hlmTabsContent="dist">
        <div class="grid gap-6 xl:grid-cols-2">
          <section hlmCard>
            <div hlmCardHeader><h3 hlmCardTitle>การกระจายของเกรด · ภาคเรียนที่ {{ ac.termText() }}</h3></div>
            <div hlmCardContent><app-chart class="h-80" [config]="distChart()" /></div>
          </section>
          <section hlmCard>
            <div hlmCardHeader><h3 hlmCardTitle>GPA เฉลี่ยรายระดับชั้น</h3></div>
            <div hlmCardContent><app-chart class="h-80" [config]="levelChart()" /></div>
          </section>
        </div>
      </div>
    </hlm-tabs>

    <hlm-dialog [state]="detail() ? 'open' : 'closed'" (closed)="detail.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-3xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>ผลการเรียน · {{ ac.sectionLabel(detail()) }}</h3>
          <p hlmDialogDescription>{{ detailRows().length }} คน</p>
        </hlm-dialog-header>
        <div class="max-h-[60vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขประจำตัว</th>
                <th hlmTh>ชื่อ-นามสกุล</th>
                <th hlmTh class="text-right">คะแนนรวม</th>
                <th hlmTh class="text-center">เกรด</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh>หมายเหตุ</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (g of detailRows(); track g.grade_id) {
                <tr hlmTr>
                  <td hlmTd class="font-mono text-xs">{{ g.student_id }}</td>
                  <td hlmTd>{{ g.name }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ g.total_score ?? '-' }}</td>
                  <td hlmTd class="text-center"><span class="rounded px-1.5 py-0.5 text-xs font-semibold" [class]="tone(g.grade_code)">{{ g.grade_code }}</span></td>
                  <td hlmTd class="text-xs">{{ statusLabel[g.status] }}</td>
                  <td hlmTd class="text-xs">{{ g.remark }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="exportDetail()"><ng-icon name="lucideDownload" /> CSV</button>
          <button hlmBtn (click)="detail.set(null)">ปิด</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class GradesPage {
  protected readonly ac = inject(AcademicService);
  protected readonly stageLabel = STAGE_LABEL;
  protected readonly statusLabel = GRADE_STATUS_LABEL;
  protected readonly stages = Object.entries(STAGE_LABEL) as [Stage, string][];
  protected readonly specials = Object.entries(SPECIAL_GRADES);
  protected readonly tone = gradeTone;
  protected readonly classId = signal('');
  protected readonly stage = signal('');
  protected readonly page = signal(1);
  protected readonly picked = signal<string[]>([]);
  protected readonly detail = signal<string | null>(null);

  private readonly gradesBySection = computed(() => {
    const map = new Map<string, AcGrade[]>();
    for (const g of this.ac.db().grades) {
      const list = map.get(g.section_id) ?? [];
      list.push(g);
      map.set(g.section_id, list);
    }
    return map;
  });

  protected readonly rows = computed(() =>
    this.ac.openSections().map((s: SectionView) => {
      const grades = this.gradesBySection().get(s.section_id) ?? [];
      const statuses = new Set(grades.map((g) => g.status));
      const stage: Stage = !grades.length ? 'NONE' : statuses.size > 1 ? 'MIXED' : ([...statuses][0] as Stage);
      const points = grades.filter((g) => g.grade_point !== null).map((g) => g.grade_point!);
      return {
        ...s,
        graded: grades.length,
        stage,
        gpa: points.length ? round(points.reduce((a, b) => a + b, 0) / points.length, 2) : null,
        fail: grades.filter((g) => g.grade_code === 'F').length,
        ms: grades.filter((g) => g.grade_code === 'มส').length,
        incomplete: grades.filter((g) => g.grade_code === 'ร').length,
      };
    }),
  );

  protected readonly filtered = computed(() => this.rows().filter((r) => (!this.classId() || r.classroom_id === this.classId()) && (!this.stage() || r.stage === this.stage())));
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE)));
  protected readonly paged = computed(() => this.filtered().slice((this.page() - 1) * PAGE, this.page() * PAGE));

  protected stageCount(stage: Stage): number {
    return this.rows().filter((r) => r.stage === stage).length;
  }

  private readonly termGrades = computed(() => this.ac.openSections().flatMap((s) => (this.gradesBySection().get(s.section_id) ?? []).map((g) => ({ g, s }))));

  protected readonly termGpa = computed(() => {
    const rows = this.termGrades().filter((x) => x.s.subject).map((x) => ({ grade_point: x.g.grade_point, weight: subjectWeight(x.s.subject!) }));
    return gpaOf(rows) ?? 0;
  });

  protected toggle(id: string, on: boolean): void {
    this.picked.update((list) => (on ? [...list, id] : list.filter((x) => x !== id)));
  }

  protected pickPage(): void {
    this.picked.set([...new Set([...this.picked(), ...this.paged().map((r) => r.section_id)])]);
  }

  protected async compute(): Promise<void> {
    const ids = this.picked();
    const now = this.ac.now();
    const result = await this.ac.store.mutate(['grades'], (db) => {
      const ctx = gradeContext(db);
      let students = 0;
      const errors: string[] = [];
      for (const id of ids) {
        const r = computeSectionGrades(db, id, ctx, now);
        students += r.count;
        if (r.error) errors.push(`${this.ac.sectionLabel(id)}: ${r.error}`);
      }
      return { students, errors };
    });
    toast.success(`คำนวณเกรดแล้ว ${result.students} รายการ (สถานะ: รออนุมัติ)`);
    if (result.errors.length) toast.warning(`คำนวณไม่ได้ ${result.errors.length} รายวิชา — ${result.errors.slice(0, 2).join(' · ')}`);
  }

  protected async approve(): Promise<void> {
    const ids = this.picked();
    const n = await this.ac.store.mutate(['grades'], (db) => approveGrades(db, ids, ACADEMIC_OFFICER_ID));
    if (n) toast.success(`อนุมัติผลการเรียน ${n} รายการ`);
    else toast.info('ไม่มีผลการเรียนที่รออนุมัติในรายวิชาที่เลือก');
  }

  protected async announce(): Promise<void> {
    const ids = this.picked();
    const n = await this.ac.store.mutate(['grades'], (db) => announceGrades(db, ids, this.ac.now()));
    if (n) toast.success(`ประกาศผลการเรียน ${n} รายการ — นักเรียนและผู้ปกครองดูได้แล้ว`);
    else toast.info('ต้องอนุมัติผลการเรียนก่อนจึงจะประกาศได้');
    this.picked.set([]);
  }

  protected readonly detailRows = computed(() => {
    const names = this.ac.studentNames();
    return (this.gradesBySection().get(this.detail() ?? '') ?? [])
      .map((g) => ({ ...g, name: names.get(g.student_id) ?? g.student_id }))
      .sort((a, b) => a.student_id.localeCompare(b.student_id));
  });

  protected exportDetail(): void {
    const s = this.ac.sectionById().get(this.detail() ?? '');
    downloadCsv(`grades-${s?.section_code ?? 'section'}.csv`, [
      ['เลขประจำตัว', 'ชื่อ-นามสกุล', 'คะแนนรวม', 'เกรด', 'ค่าระดับ', 'สถานะ', 'หมายเหตุ'],
      ...this.detailRows().map((g) => [g.student_id, g.name, g.total_score, g.grade_code, g.grade_point, GRADE_STATUS_LABEL[g.status], g.remark]),
    ]);
  }

  // ---------- grade configuration ----------

  protected defaults(): AcGradeConfig[] {
    return DEFAULT_GRADE_CONFIG.map((c) => ({ ...c }));
  }

  private readonly savedConfig = computed(() => this.ac.db().gradeConfig);
  protected readonly config = linkedSignal(() => this.savedConfig().map((c) => ({ ...c })));
  protected readonly configError = computed(() => validateGradeConfig(this.config()));
  protected readonly configDirty = computed(() => JSON.stringify(this.config()) !== JSON.stringify(this.savedConfig()));

  protected patchConfig(i: number, patch: Partial<AcGradeConfig>): void {
    this.config.update((list) => list.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  }

  protected addConfig(): void {
    this.config.update((list) => [...list, { grade_code: '', grade_point: 0, min_score: 0, max_score: 0, description: '' }]);
  }

  protected removeConfig(i: number): void {
    this.config.update((list) => list.filter((_, j) => j !== i));
  }

  protected async saveConfig(): Promise<void> {
    const list = [...this.config()].sort((a, b) => b.min_score - a.min_score);
    await this.ac.store.mutate(['gradeConfig'], (db) => {
      db.gradeConfig = list;
    });
    toast.success('บันทึกเกณฑ์การตัดเกรดแล้ว — คำนวณเกรดใหม่เพื่อใช้เกณฑ์นี้');
  }

  // ---------- charts ----------

  protected readonly distChart = computed<ChartConfiguration>(() => {
    const codes = [...this.ac.db().gradeConfig.map((c) => c.grade_code), 'ร', 'มส', 'ผ', 'มผ'];
    const counts = new Map<string, number>();
    for (const { g } of this.termGrades()) counts.set(g.grade_code, (counts.get(g.grade_code) ?? 0) + 1);
    const shown = codes.filter((c) => counts.get(c));
    const colors: Record<string, string> = { A: '#16a34a', 'B+': '#22c55e', B: '#0ea5e9', 'C+': '#38bdf8', C: '#64748b', 'D+': '#f59e0b', D: '#fb923c', F: '#dc2626', ร: '#7c3aed', มส: '#b91c1c', ผ: '#10b981', มผ: '#ef4444' };
    return {
      type: 'bar',
      data: { labels: shown, datasets: [{ label: 'จำนวน', data: shown.map((c) => counts.get(c) ?? 0), backgroundColor: shown.map((c) => colors[c] ?? '#94a3b8') }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
    };
  });

  protected readonly levelChart = computed<ChartConfiguration>(() => {
    const levels = this.ac.reg.db().mGradeLevel.filter((l) => l.stage !== 'KINDERGARTEN');
    const data = levels.map((l) => {
      const rows = this.termGrades().filter((x) => x.s.level_code === l.level_code && x.s.subject).map((x) => ({ grade_point: x.g.grade_point, weight: subjectWeight(x.s.subject!) }));
      return gpaOf(rows) ?? 0;
    });
    return {
      type: 'bar',
      data: { labels: levels.map((l) => l.name_th), datasets: [{ label: 'GPA', data, backgroundColor: '#2563eb' }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, max: 4 } } },
    };
  });
}
