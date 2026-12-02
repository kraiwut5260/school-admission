import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { LESSON_STATUS_LABEL, MATERIAL_ACCEPT, MATERIAL_ICON, MATERIAL_TYPES } from '../../../core/academic/master';
import type { AcAnnouncement, AcLesson, LessonStatus, MaterialType } from '../../../core/academic/models';
import { ACADEMIC_OFFICER_ID, labelOf } from '../../../core/master-data';
import { fileSize, uid } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { SectionPickerComponent, sectionSelection, TermSelectComponent } from './shared';

@Component({
  selector: 'app-teaching-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatCardComponent, TermSelectComponent, SectionPickerComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="การเรียนการสอน (LESSON / LEARNING_MATERIAL / ANNOUNCEMENT)" description="บันทึกบทเรียนรายคาบ แนบสื่อการสอน และประกาศถึงนักเรียน">
      <app-term-select />
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="บทเรียนที่สอนแล้ว (ทั้งภาค)" [value]="termStats().taught" icon="lucideBookText" [hint]="'วางแผนไว้ ' + termStats().planned + ' บท'" />
      <app-stat-card label="คาบสอนวันนี้" [value]="termStats().today" icon="lucideCalendarCheck" iconClass="bg-sky-100 text-sky-700" [hint]="ac.today | thaiDate" />
      <app-stat-card label="สื่อการสอน" [value]="termStats().materials" icon="lucideFolderOpen" iconClass="bg-violet-100 text-violet-700" />
      <app-stat-card label="ประกาศ" [value]="termStats().announcements" icon="lucideMegaphone" iconClass="bg-amber-100 text-amber-700" />
    </div>

    <div class="mb-4 flex flex-wrap items-center gap-2">
      <app-section-picker [(value)]="selected" />
      @if (section(); as s) {
        <span class="text-muted-foreground text-sm">ครู {{ s.teacherName }} · {{ s.students }} คน</span>
      }
    </div>

    <hlm-tabs tab="lessons">
      <hlm-tabs-list>
        <button hlmTabsTrigger="lessons">บทเรียน ({{ lessons().length }})</button>
        <button hlmTabsTrigger="materials">สื่อการสอน ({{ materials().length }})</button>
        <button hlmTabsTrigger="news">ประกาศ ({{ announcements().length }})</button>
      </hlm-tabs-list>

      <div hlmTabsContent="lessons">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>บทเรียน</h3>
            <p hlmCardDescription>สอนแล้ว {{ lessonCount('TAUGHT') }} · วางแผน {{ lessonCount('PLANNED') }} · งดสอน {{ lessonCount('CANCELLED') }}</p>
            <div hlmCardAction><button hlmBtn size="sm" [disabled]="!selected()" (click)="openLesson(null)"><ng-icon name="lucidePlus" /> เพิ่มบทเรียน</button></div>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh class="w-12 text-right">ครั้งที่</th>
                    <th hlmTh>วันที่</th>
                    <th hlmTh>หัวข้อ</th>
                    <th hlmTh class="text-right">นาที</th>
                    <th hlmTh class="text-right">สื่อ</th>
                    <th hlmTh>เช็กชื่อ</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (l of lessons(); track l.lesson_id) {
                    <tr hlmTr [class.bg-sky-50]="l.lesson_date === ac.today">
                      <td hlmTd class="text-right tabular-nums">{{ l.lesson_no }}</td>
                      <td hlmTd class="text-xs whitespace-nowrap">{{ l.lesson_date | thaiDate }}</td>
                      <td hlmTd>
                        {{ l.topic }}
                        @if (l.description) {
                          <span class="text-muted-foreground block text-xs">{{ l.description }}</span>
                        }
                      </td>
                      <td hlmTd class="text-right tabular-nums">{{ l.duration }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ l.materials || '-' }}</td>
                      <td hlmTd class="text-xs">
                        @if (l.attendance === 'CLOSED') {
                          <span class="text-emerald-700">บันทึกแล้ว</span>
                        } @else if (l.attendance === 'OPEN') {
                          <a class="text-amber-700 hover:underline" routerLink="/admin/academic/attendance" [queryParams]="{ section: l.section_id, lesson: l.lesson_id }">กำลังเช็กชื่อ</a>
                        } @else if (l.status !== 'CANCELLED' && l.lesson_date <= ac.today) {
                          <a class="text-red-600 hover:underline" routerLink="/admin/academic/attendance" [queryParams]="{ section: l.section_id, lesson: l.lesson_id }">ยังไม่เช็กชื่อ</a>
                        } @else {
                          -
                        }
                      </td>
                      <td hlmTd>
                        <span hlmBadge [variant]="l.status === 'TAUGHT' ? 'default' : l.status === 'PLANNED' ? 'outline' : 'destructive'">{{ statusLabel[l.status] }}</span>
                      </td>
                      <td hlmTd class="text-right whitespace-nowrap">
                        @if (l.status === 'PLANNED' && l.lesson_date <= ac.today) {
                          <button hlmBtn variant="ghost" size="sm" (click)="setLessonStatus(l, 'TAUGHT')"><ng-icon name="lucideCheck" /> สอนแล้ว</button>
                        }
                        <button hlmBtn variant="ghost" size="sm" (click)="openLesson(l)"><ng-icon name="lucidePencilLine" /></button>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="8" class="text-muted-foreground py-8 text-center">ยังไม่มีบทเรียน</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="materials">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>สื่อการสอน</h3>
            <div hlmCardAction><button hlmBtn size="sm" [disabled]="!lessons().length" (click)="openMaterial()"><ng-icon name="lucideUpload" /> เพิ่มสื่อ</button></div>
          </div>
          <div hlmCardContent class="grid gap-2 md:grid-cols-2">
            @for (m of materials(); track m.material_id) {
              <div class="flex items-center gap-3 rounded-lg border p-3 text-sm">
                <span class="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-md"><ng-icon [name]="icon[m.material_type]" /></span>
                <div class="min-w-0 flex-1">
                  <p class="truncate font-medium">{{ m.title }}</p>
                  <p class="text-muted-foreground truncate text-xs">ครั้งที่ {{ m.lessonNo }} · {{ typeLabel(m.material_type) }} · {{ m.file_size ? size(m.file_size) : m.file_path }}</p>
                </div>
                <button hlmBtn variant="ghost" size="sm" (click)="removeMaterial(m.material_id)"><ng-icon name="lucideTrash2" /></button>
              </div>
            } @empty {
              <p class="text-muted-foreground py-6 text-center text-sm md:col-span-2">ยังไม่มีสื่อการสอน</p>
            }
          </div>
        </section>
      </div>

      <div hlmTabsContent="news">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>ประกาศ</h3>
            <p hlmCardDescription>ประกาศของรายวิชานี้ และประกาศทั้งโรงเรียน</p>
            <div hlmCardAction><button hlmBtn size="sm" (click)="openNews()"><ng-icon name="lucideMegaphone" /> สร้างประกาศ</button></div>
          </div>
          <div hlmCardContent class="space-y-2">
            @for (a of announcements(); track a.announcement_id) {
              <div class="rounded-lg border p-3 text-sm" [class.border-amber-300]="a.pinned" [class.bg-amber-50]="a.pinned">
                <div class="flex items-start gap-2">
                  @if (a.pinned) {
                    <ng-icon name="lucidePin" class="mt-0.5 text-amber-600" />
                  }
                  <div class="min-w-0 flex-1">
                    <p class="font-medium">{{ a.title }}</p>
                    <p class="text-muted-foreground mt-0.5 whitespace-pre-line">{{ a.content }}</p>
                    <p class="text-muted-foreground mt-1 text-xs">
                      {{ a.section_id ? 'รายวิชา' : 'ทั้งโรงเรียน' }} · {{ ac.teacherName(a.posted_by) }} · {{ a.posted_at | thaiDate: true }}
                    </p>
                  </div>
                  <button hlmBtn variant="ghost" size="sm" (click)="togglePin(a)" [title]="a.pinned ? 'เลิกปักหมุด' : 'ปักหมุด'"><ng-icon name="lucidePin" /></button>
                  <button hlmBtn variant="ghost" size="sm" (click)="removeNews(a)"><ng-icon name="lucideTrash2" /></button>
                </div>
              </div>
            } @empty {
              <p class="text-muted-foreground py-6 text-center text-sm">ยังไม่มีประกาศ</p>
            }
          </div>
        </section>
      </div>
    </hlm-tabs>

    <hlm-dialog [state]="lessonOpen() ? 'open' : 'closed'" (closed)="lessonOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ lessonForm.lesson_id ? 'แก้ไขบทเรียน' : 'เพิ่มบทเรียน' }}</h3>
          <p hlmDialogDescription>{{ ac.sectionLabel(selected()) }}</p>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-3">
          <app-field label="ครั้งที่" [required]="true">
            <input hlmInput type="number" [(ngModel)]="lessonForm.lesson_no" />
          </app-field>
          <app-field label="วันที่สอน" [required]="true">
            <input hlmInput type="date" [(ngModel)]="lessonForm.lesson_date" />
          </app-field>
          <app-field label="ระยะเวลา (นาที)">
            <input hlmInput type="number" [(ngModel)]="lessonForm.duration" />
          </app-field>
          <app-field label="หัวข้อ" [required]="true" class="sm:col-span-3">
            <input hlmInput [(ngModel)]="lessonForm.topic" />
          </app-field>
          <app-field label="รายละเอียด / กิจกรรม" class="sm:col-span-3">
            <textarea hlmTextarea rows="3" [(ngModel)]="lessonForm.description"></textarea>
          </app-field>
          <app-field label="สถานะ">
            <hlm-native-select [(ngModel)]="lessonForm.status">
              @for (s of lessonStatuses; track s[0]) {
                <option hlmNativeSelectOption [value]="s[0]">{{ s[1] }}</option>
              }
            </hlm-native-select>
          </app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="lessonOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveLesson()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="materialOpen() ? 'open' : 'closed'" (closed)="materialOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>เพิ่มสื่อการสอน</h3>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="บทเรียน" [required]="true" class="sm:col-span-2">
            <hlm-native-select [(ngModel)]="materialForm.lesson_id">
              @for (l of lessons(); track l.lesson_id) {
                <option hlmNativeSelectOption [value]="l.lesson_id">ครั้งที่ {{ l.lesson_no }} · {{ l.topic }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ประเภท" [required]="true">
            <hlm-native-select [(ngModel)]="materialForm.material_type">
              @for (t of materialTypes; track t.value) {
                <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ชื่อสื่อ" [required]="true">
            <input hlmInput [(ngModel)]="materialForm.title" />
          </app-field>
          @if (materialForm.material_type === 'LINK' || materialForm.material_type === 'VIDEO') {
            <app-field label="ลิงก์ (URL)" [required]="true" class="sm:col-span-2">
              <input hlmInput [(ngModel)]="materialForm.file_path" placeholder="https://" />
            </app-field>
          } @else {
            <app-field label="ไฟล์" [required]="true" class="sm:col-span-2" [hint]="materialForm.file_path ? materialForm.file_path + ' · ' + size(materialForm.file_size) : 'ไม่เกิน 20 MB'">
              <input hlmInput type="file" [attr.accept]="accept[materialForm.material_type] ?? null" (change)="pickFile($event)" />
            </app-field>
          }
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="materialOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveMaterial()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="newsOpen() ? 'open' : 'closed'" (closed)="newsOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>สร้างประกาศ</h3>
        </hlm-dialog-header>
        <div class="grid gap-3">
          <app-field label="ส่งถึง">
            <hlm-native-select [(ngModel)]="newsForm.scope">
              <option hlmNativeSelectOption value="section">เฉพาะรายวิชา {{ section()?.subjectCode }} ห้อง {{ section()?.classCode }}</option>
              <option hlmNativeSelectOption value="all">นักเรียนทั้งโรงเรียน</option>
            </hlm-native-select>
          </app-field>
          <app-field label="หัวข้อ" [required]="true">
            <input hlmInput [(ngModel)]="newsForm.title" />
          </app-field>
          <app-field label="รายละเอียด" [required]="true">
            <textarea hlmTextarea rows="4" [(ngModel)]="newsForm.content"></textarea>
          </app-field>
          <label class="flex items-center gap-2 text-sm"><hlm-checkbox [checked]="newsForm.pinned" (checkedChange)="newsForm.pinned = $event" /> ปักหมุดไว้ด้านบน</label>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="newsOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveNews()"><ng-icon name="lucideSend" /> ประกาศ</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class TeachingPage {
  protected readonly ac = inject(AcademicService);
  readonly sectionParam = input<string | undefined>(undefined, { alias: 'section' });
  protected readonly selected = sectionSelection(this.ac, this.sectionParam);
  protected readonly statusLabel = LESSON_STATUS_LABEL;
  protected readonly lessonStatuses = Object.entries(LESSON_STATUS_LABEL) as [LessonStatus, string][];
  protected readonly materialTypes = MATERIAL_TYPES;
  protected readonly icon = MATERIAL_ICON;
  protected readonly accept = MATERIAL_ACCEPT;
  protected readonly size = fileSize;

  protected readonly lessonOpen = signal(false);
  protected readonly materialOpen = signal(false);
  protected readonly newsOpen = signal(false);
  protected lessonForm = { lesson_id: '', lesson_no: 1, lesson_date: '', topic: '', description: '', duration: 60, status: 'PLANNED' as LessonStatus };
  protected materialForm = { lesson_id: '', material_type: 'PDF' as MaterialType, title: '', file_path: '', file_size: 0 };
  protected newsForm = { scope: 'section', title: '', content: '', pinned: false };

  protected readonly section = computed(() => this.ac.sectionById().get(this.selected()));

  protected readonly termStats = computed(() => {
    const ids = new Set(this.ac.sections().map((s) => s.section_id));
    const db = this.ac.db();
    const lessons = db.lessons.filter((l) => ids.has(l.section_id));
    const lessonIds = new Set(lessons.map((l) => l.lesson_id));
    return {
      taught: lessons.filter((l) => l.status === 'TAUGHT').length,
      planned: lessons.filter((l) => l.status === 'PLANNED').length,
      today: lessons.filter((l) => l.lesson_date === this.ac.today && l.status !== 'CANCELLED').length,
      materials: db.materials.filter((m) => lessonIds.has(m.lesson_id)).length,
      announcements: db.announcements.filter((a) => !a.section_id || ids.has(a.section_id)).length,
    };
  });

  protected readonly lessons = computed(() => {
    const id = this.selected();
    const db = this.ac.db();
    const materials = new Map<string, number>();
    for (const m of db.materials) materials.set(m.lesson_id, (materials.get(m.lesson_id) ?? 0) + 1);
    const attendance = new Map(db.attendance.filter((a) => a.section_id === id).map((a) => [a.lesson_id, a.status]));
    return db.lessons
      .filter((l) => l.section_id === id)
      .sort((a, b) => a.lesson_no - b.lesson_no)
      .map((l) => ({ ...l, materials: materials.get(l.lesson_id) ?? 0, attendance: attendance.get(l.lesson_id) }));
  });

  protected readonly materials = computed(() => {
    const lessons = new Map(this.lessons().map((l) => [l.lesson_id, l.lesson_no]));
    return this.ac
      .db()
      .materials.filter((m) => lessons.has(m.lesson_id))
      .map((m) => ({ ...m, lessonNo: lessons.get(m.lesson_id) ?? 0 }))
      .sort((a, b) => a.lessonNo - b.lessonNo);
  });

  protected readonly announcements = computed(() =>
    this.ac
      .db()
      .announcements.filter((a) => !a.section_id || a.section_id === this.selected())
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.posted_at.localeCompare(a.posted_at)),
  );

  protected lessonCount(status: LessonStatus): number {
    return this.lessons().filter((l) => l.status === status).length;
  }

  protected typeLabel(t: MaterialType): string {
    return labelOf(MATERIAL_TYPES, t);
  }

  protected openLesson(l: AcLesson | null): void {
    const next = (this.lessons().at(-1)?.lesson_no ?? 0) + 1;
    this.lessonForm = l
      ? { lesson_id: l.lesson_id, lesson_no: l.lesson_no, lesson_date: l.lesson_date, topic: l.topic, description: l.description, duration: l.duration, status: l.status }
      : { lesson_id: '', lesson_no: next, lesson_date: this.ac.today, topic: '', description: '', duration: 60, status: 'PLANNED' };
    this.lessonOpen.set(true);
  }

  protected async saveLesson(): Promise<void> {
    const f = this.lessonForm;
    const sectionId = this.selected();
    if (!f.topic.trim() || !f.lesson_date || !sectionId) {
      toast.error('กรุณากรอกหัวข้อและวันที่สอน');
      return;
    }
    const term = this.ac.term();
    if (term && (f.lesson_date < term.start_date || f.lesson_date > term.end_date)) {
      toast.error('วันที่สอนต้องอยู่ในช่วงภาคเรียน');
      return;
    }
    if (f.status === 'TAUGHT' && f.lesson_date > this.ac.today) {
      toast.error('บันทึก "สอนแล้ว" ล่วงหน้าไม่ได้');
      return;
    }
    await this.ac.store.mutate(['lessons'], (db) => {
      const values = { lesson_no: Number(f.lesson_no) || 1, lesson_date: f.lesson_date, topic: f.topic.trim(), description: f.description.trim(), duration: Number(f.duration) || 60, status: f.status };
      const row = f.lesson_id ? db.lessons.find((l) => l.lesson_id === f.lesson_id) : undefined;
      if (row) Object.assign(row, values);
      else db.lessons.push({ lesson_id: uid('LS'), section_id: sectionId, ...values });
    });
    this.lessonOpen.set(false);
    toast.success('บันทึกบทเรียนแล้ว');
  }

  protected async setLessonStatus(l: AcLesson, status: LessonStatus): Promise<void> {
    await this.ac.store.mutate(['lessons'], (db) => {
      const row = db.lessons.find((x) => x.lesson_id === l.lesson_id);
      if (row) row.status = status;
    });
    toast.success(`ครั้งที่ ${l.lesson_no}: ${LESSON_STATUS_LABEL[status]}`);
  }

  protected openMaterial(): void {
    const taught = this.lessons().filter((l) => l.lesson_date <= this.ac.today).at(-1) ?? this.lessons()[0];
    this.materialForm = { lesson_id: taught?.lesson_id ?? '', material_type: 'PDF', title: '', file_path: '', file_size: 0 };
    this.materialOpen.set(true);
  }

  protected pickFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      toast.error('ไฟล์มีขนาดเกิน 20 MB');
      return;
    }
    this.materialForm = { ...this.materialForm, file_path: file.name, file_size: file.size, title: this.materialForm.title || file.name.replace(/\.[^.]+$/, '') };
  }

  protected async saveMaterial(): Promise<void> {
    const f = this.materialForm;
    if (!f.lesson_id || !f.title.trim() || !f.file_path.trim()) {
      toast.error('กรุณาเลือกบทเรียน ระบุชื่อ และแนบไฟล์/ลิงก์');
      return;
    }
    const isLink = f.material_type === 'LINK' || f.material_type === 'VIDEO';
    if (isLink && !/^https?:\/\//.test(f.file_path.trim())) {
      toast.error('ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://');
      return;
    }
    const by = this.section()?.teacherId ?? ACADEMIC_OFFICER_ID;
    await this.ac.store.mutate(['materials'], (db) => {
      db.materials.push({
        material_id: uid('LM'),
        lesson_id: f.lesson_id,
        material_type: f.material_type,
        title: f.title.trim(),
        file_path: isLink ? f.file_path.trim() : `materials/${f.file_path}`,
        file_size: isLink ? 0 : f.file_size,
        uploaded_by: by,
        created_at: this.ac.now(),
      });
    });
    this.materialOpen.set(false);
    toast.success('เพิ่มสื่อการสอนแล้ว');
  }

  protected async removeMaterial(id: string): Promise<void> {
    if (!confirm('ลบสื่อการสอนนี้?')) return;
    await this.ac.store.mutate(['materials'], (db) => {
      db.materials = db.materials.filter((m) => m.material_id !== id);
    });
    toast.success('ลบสื่อแล้ว');
  }

  protected openNews(): void {
    this.newsForm = { scope: this.selected() ? 'section' : 'all', title: '', content: '', pinned: false };
    this.newsOpen.set(true);
  }

  protected async saveNews(): Promise<void> {
    const f = this.newsForm;
    if (!f.title.trim() || !f.content.trim()) {
      toast.error('กรุณากรอกหัวข้อและรายละเอียด');
      return;
    }
    const sectionId = f.scope === 'section' ? this.selected() : null;
    const by = sectionId ? (this.section()?.teacherId ?? ACADEMIC_OFFICER_ID) : ACADEMIC_OFFICER_ID;
    await this.ac.store.mutate(['announcements'], (db) => {
      db.announcements.push({ announcement_id: uid('AN'), section_id: sectionId, title: f.title.trim(), content: f.content.trim(), posted_by: by, posted_at: this.ac.now(), pinned: f.pinned });
    });
    this.newsOpen.set(false);
    toast.success('ประกาศแล้ว');
  }

  protected async togglePin(a: AcAnnouncement): Promise<void> {
    await this.ac.store.mutate(['announcements'], (db) => {
      const row = db.announcements.find((x) => x.announcement_id === a.announcement_id);
      if (row) row.pinned = !row.pinned;
    });
  }

  protected async removeNews(a: AcAnnouncement): Promise<void> {
    if (!confirm(`ลบประกาศ "${a.title}"?`)) return;
    await this.ac.store.mutate(['announcements'], (db) => {
      db.announcements = db.announcements.filter((x) => x.announcement_id !== a.announcement_id);
    });
    toast.success('ลบประกาศแล้ว');
  }
}
