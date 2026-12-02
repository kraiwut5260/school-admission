import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { teacherName, TEACHERS } from '../master-data';
import { RegistryService } from '../registry.service';
import type { AcClassSchedule, AcCourseSection, AcCourseTeacher, AcSubject } from './models';
import { attendanceIndex, findConflicts, teacherLoad, termLabel, termSections } from './ops';
import { DEMO_TODAY } from './seed';
import { AcademicStore } from './store';

export interface SectionView extends AcCourseSection {
  subject: AcSubject | undefined;
  subjectCode: string;
  subjectName: string;
  classCode: string;
  teacherId: string | undefined;
  teacherName: string;
  students: number;
  hours: number;
  scheduled: number;
}

/** Derived, read-only views over the academic tables shared by the ระบบการเรียนการสอน pages. */
@Injectable({ providedIn: 'root' })
export class AcademicService {
  readonly store = inject(AcademicStore);
  readonly reg = inject(RegistryService);
  readonly db = this.store.db;
  readonly teachers = TEACHERS;
  /** The demo is frozen on this date so seeded lessons, due dates and exams stay consistent. */
  readonly today = DEMO_TODAY;

  readonly terms = computed(() =>
    [...this.reg.db().academicYears].sort((a, b) => b.academic_year.localeCompare(a.academic_year) || b.semester - a.semester),
  );
  readonly currentTermId = computed(() => this.reg.term()?.academic_year_id ?? '');
  /** Semester selected on the academic pages (shared across pages). */
  readonly termId = linkedSignal(() => this.currentTermId());
  readonly term = computed(() => this.reg.yearsById().get(this.termId()));
  readonly termText = computed(() => termLabel(this.term()));

  readonly subjects = computed(() => new Map(this.db().subjects.map((s) => [s.subject_id, s])));
  readonly rooms = computed(() => new Map(this.db().rooms.map((r) => [r.room_id, r])));
  readonly studentNames = computed(() => new Map(this.reg.db().students.map((s) => [s.student_id, this.reg.fullName(s)])));

  readonly teachersBySection = computed(() => {
    const map = new Map<string, AcCourseTeacher[]>();
    for (const t of this.db().courseTeachers) {
      if (t.status !== 'ACTIVE') continue;
      const list = map.get(t.section_id) ?? [];
      list.push(t);
      map.set(t.section_id, list);
    }
    return map;
  });

  readonly enrolled = computed(() => {
    const map = new Map<string, string[]>();
    for (const c of this.db().courseStudents) {
      if (c.status !== 'ENROLLED') continue;
      const list = map.get(c.section_id) ?? [];
      list.push(c.student_id);
      map.set(c.section_id, list);
    }
    return map;
  });

  readonly schedulesBySection = computed(() => {
    const map = new Map<string, AcClassSchedule[]>();
    for (const e of this.db().schedules) {
      if (e.status !== 'ACTIVE') continue;
      const list = map.get(e.section_id) ?? [];
      list.push(e);
      map.set(e.section_id, list);
    }
    return map;
  });

  /** Sections of the selected semester, ordered by grade level, class group and subject code. */
  readonly sections = computed<SectionView[]>(() => {
    const subjects = this.subjects();
    const levels = this.reg.levels();
    const rooms = this.reg.rooms();
    const teachers = this.teachersBySection();
    const enrolled = this.enrolled();
    const schedules = this.schedulesBySection();
    return termSections(this.db(), this.termId())
      .map((s) => {
        const subject = subjects.get(s.subject_id);
        const main = teachers.get(s.section_id)?.find((t) => t.role === 'MAIN');
        return {
          ...s,
          subject,
          subjectCode: subject?.subject_code ?? '-',
          subjectName: subject?.subject_name ?? '-',
          classCode: rooms.get(s.classroom_id)?.classroom_code ?? '-',
          teacherId: main?.teacher_id,
          teacherName: main ? teacherName(main.teacher_id) : '-',
          students: enrolled.get(s.section_id)?.length ?? 0,
          hours: subject?.hours_per_week ?? 0,
          scheduled: schedules.get(s.section_id)?.length ?? 0,
        };
      })
      .sort(
        (a, b) =>
          (levels.get(a.level_code)?.seq ?? 0) - (levels.get(b.level_code)?.seq ?? 0) ||
          a.classCode.localeCompare(b.classCode, 'th', { numeric: true }) ||
          a.subjectCode.localeCompare(b.subjectCode, 'th'),
      );
  });

  readonly sectionById = computed(() => new Map(this.sections().map((s) => [s.section_id, s])));
  readonly openSections = computed(() => this.sections().filter((s) => s.status !== 'CANCELLED'));

  /** Class groups (ST_CLASSROOM) that have sections in the selected semester. */
  readonly classGroups = computed(() => {
    const ids = new Set(this.sections().map((s) => s.classroom_id));
    return this.reg.db().classrooms.filter((c) => ids.has(c.classroom_id));
  });

  readonly conflicts = computed(() => findConflicts(this.db(), this.termId()));
  readonly load = computed(() => teacherLoad(this.db(), this.termId()));
  readonly attendance = computed(() => attendanceIndex(this.db()));

  teacherName(id: string | null | undefined): string {
    return teacherName(id);
  }

  roomCode(id: string | null | undefined): string {
    const r = id ? this.rooms().get(id) : undefined;
    return r ? `${r.room_code} ${r.room_name}` : '-';
  }

  sectionLabel(id: string | null | undefined): string {
    const s = id ? this.sectionById().get(id) : undefined;
    return s ? `${s.subjectCode} ${s.subjectName} · ${s.classCode}` : '-';
  }

  /** Current time on the frozen demo date. */
  now(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${this.today}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
}
