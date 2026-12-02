import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, model, type Signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AcademicService } from '../../../core/academic/academic.service';
import { UI } from '../../../shared/ui';

@Component({
  selector: 'app-term-select',
  imports: [FormsModule, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hlm-native-select size="sm" [ngModel]="ac.termId()" (ngModelChange)="ac.termId.set($event)">
      @for (t of ac.terms(); track t.academic_year_id) {
        <option hlmNativeSelectOption [value]="t.academic_year_id">
          ภาคเรียนที่ {{ t.semester }}/{{ t.academic_year }}{{ t.is_current ? ' (ปัจจุบัน)' : '' }}
        </option>
      }
    </hlm-native-select>
  `,
})
export class TermSelectComponent {
  protected readonly ac = inject(AcademicService);
}

/** Class group + section selects for the selected semester. */
@Component({
  selector: 'app-section-picker',
  imports: [FormsModule, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-center gap-2">
      <hlm-native-select size="sm" [ngModel]="classId()" (ngModelChange)="pickClass($event)">
        @for (c of ac.classGroups(); track c.classroom_id) {
          <option hlmNativeSelectOption [value]="c.classroom_id">ห้อง {{ c.classroom_code }}</option>
        }
      </hlm-native-select>
      <hlm-native-select size="sm" class="min-w-72" [ngModel]="value()" (ngModelChange)="value.set($event)">
        @for (s of classSections(); track s.section_id) {
          <option hlmNativeSelectOption [value]="s.section_id">{{ s.subjectCode }} {{ s.subjectName }} · {{ s.teacherName }}</option>
        } @empty {
          <option hlmNativeSelectOption value="">ไม่มีรายวิชาที่เปิดสอน</option>
        }
      </hlm-native-select>
    </div>
  `,
})
export class SectionPickerComponent {
  protected readonly ac = inject(AcademicService);
  readonly value = model<string>('');

  protected readonly classId = linkedSignal(
    () => this.ac.sectionById().get(this.value())?.classroom_id ?? this.ac.classGroups()[0]?.classroom_id ?? '',
  );
  protected readonly classSections = computed(() => this.ac.openSections().filter((s) => s.classroom_id === this.classId()));

  protected pickClass(id: string): void {
    this.classId.set(id);
    this.value.set(this.ac.openSections().find((s) => s.classroom_id === id)?.section_id ?? '');
  }
}

/**
 * Selected section for a page: follows `?section=` when it changes, keeps the user's choice across
 * data updates, and falls back to the first open section of the semester.
 */
export function sectionSelection(ac: AcademicService, query: Signal<string | undefined>) {
  return linkedSignal<{ q: string | undefined; ids: Set<string>; first: string }, string>({
    source: () => ({ q: query(), ids: new Set(ac.openSections().map((s) => s.section_id)), first: ac.openSections()[0]?.section_id ?? '' }),
    computation: (src, prev) => {
      if (src.q && src.ids.has(src.q) && src.q !== prev?.source.q) return src.q;
      if (prev && src.ids.has(prev.value)) return prev.value;
      if (src.q && src.ids.has(src.q)) return src.q;
      return src.first;
    },
  });
}

export function gradeTone(code: string | null | undefined): string {
  switch (code) {
    case 'A':
      return 'bg-emerald-100 text-emerald-800';
    case 'B+':
    case 'B':
      return 'bg-sky-100 text-sky-800';
    case 'C+':
    case 'C':
      return 'bg-slate-100 text-slate-800';
    case 'D+':
    case 'D':
      return 'bg-amber-100 text-amber-800';
    case 'F':
    case 'มส':
    case 'มผ':
      return 'bg-red-100 text-red-800';
    case 'ร':
      return 'bg-violet-100 text-violet-800';
    case 'ผ':
      return 'bg-emerald-100 text-emerald-800';
    default:
      return 'bg-muted text-muted-foreground';
  }
}

export const CHART_COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569'];
