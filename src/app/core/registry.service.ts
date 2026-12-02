import { computed, inject, Injectable } from '@angular/core';
import { AdmissionStore } from './admission-store';
import { teacherName } from './master-data';
import type { MGradeLevel, StAcademicYear, StClassroom, StStudent, StStudentAddress, StStudentClass } from './models';
import { academicYears, currentTerm } from './registry-ops';

export interface ClassPlacement {
  row: StStudentClass;
  room: StClassroom;
  level: MGradeLevel | undefined;
  year: StAcademicYear | undefined;
}

export interface StudentRow extends StStudent {
  name: string;
  placement: ClassPlacement | undefined;
  levelCode: string;
  roomCode: string;
  studentNo: number | null;
  teacher: string;
}

/** Derived, read-only views over the registry tables shared by the ทะเบียนนักเรียน pages. */
@Injectable({ providedIn: 'root' })
export class RegistryService {
  private readonly store = inject(AdmissionStore);
  readonly db = this.store.db;

  readonly term = computed(() => currentTerm(this.db()));
  readonly currentYear = computed(() => this.term()?.academic_year ?? '');
  readonly years = computed(() => academicYears(this.db()));

  readonly prefixes = computed(() => new Map(this.db().mPrefix.map((p) => [p.code, p])));
  readonly religions = computed(() => new Map(this.db().mReligion.map((r) => [r.code, r.name_th])));
  readonly nationalities = computed(() => new Map(this.db().mNationality.map((r) => [r.code, r.name_th])));
  readonly ethnicities = computed(() => new Map(this.db().mEthnicity.map((r) => [r.code, r.name_th])));
  readonly provinces = computed(() => new Map(this.db().mProvince.map((r) => [r.province_code, r.name_th])));
  readonly districts = computed(() => new Map(this.db().mDistrict.map((r) => [r.district_code, r.name_th])));
  readonly subdistricts = computed(() => new Map(this.db().mSubdistrict.map((r) => [r.subdistrict_code, r.name_th])));
  readonly levels = computed(() => new Map(this.db().mGradeLevel.map((l) => [l.level_code, l])));
  readonly rooms = computed(() => new Map(this.db().classrooms.map((r) => [r.classroom_id, r])));
  readonly yearsById = computed(() => new Map(this.db().academicYears.map((y) => [y.academic_year_id, y])));
  readonly statusStudying = computed(() => new Map(this.db().mStudentStatus.map((s) => [s.status_code, s.is_studying])));

  /** Latest ST_STUDENT_CLASS row of every student (by academic year, then enroll date). */
  readonly latestPlacement = computed(() => {
    const years = this.yearsById();
    const rooms = this.rooms();
    const levels = this.levels();
    const sorted = [...this.db().studentClasses].sort((a, b) => {
      const ya = years.get(a.academic_year_id)?.academic_year ?? '';
      const yb = years.get(b.academic_year_id)?.academic_year ?? '';
      return ya.localeCompare(yb) || a.enroll_date.localeCompare(b.enroll_date) || Number(!a.leave_date) - Number(!b.leave_date);
    });
    const map = new Map<string, ClassPlacement>();
    for (const row of sorted) {
      const room = rooms.get(row.classroom_id);
      if (!room) continue;
      map.set(row.student_id, { row, room, level: levels.get(room.level_code), year: years.get(row.academic_year_id) });
    }
    return map;
  });

  readonly studentRows = computed<StudentRow[]>(() => {
    const placements = this.latestPlacement();
    return this.db().students.map((s) => {
      const p = placements.get(s.student_id);
      return {
        ...s,
        name: this.fullName(s),
        placement: p,
        levelCode: p?.room.level_code ?? '',
        roomCode: p?.room.classroom_code ?? '-',
        studentNo: p?.row.student_no ?? null,
        teacher: teacherName(p?.room.homeroom_teacher_id),
      };
    });
  });

  readonly unassignedCount = computed(() => this.unassignedIn(this.currentYear()).length);

  /** Studying students without an open class row in `year`, excluding those already placed in a later year. */
  unassignedIn(year: string): StudentRow[] {
    const ids = new Set(this.db().academicYears.filter((y) => y.academic_year === year).map((y) => y.academic_year_id));
    const seated = new Set(this.db().studentClasses.filter((c) => ids.has(c.academic_year_id) && !c.leave_date).map((c) => c.student_id));
    const studying = this.statusStudying();
    return this.studentRows().filter(
      (s) => studying.get(s.current_status) && !seated.has(s.student_id) && (s.placement?.year?.academic_year ?? '') <= year,
    );
  }

  prefixName(code: string): string {
    return this.prefixes().get(code)?.name_th ?? '';
  }

  fullName(s: Pick<StStudent, 'prefix_code' | 'first_name_th' | 'last_name_th'>): string {
    return `${this.prefixName(s.prefix_code)}${s.first_name_th} ${s.last_name_th}`;
  }

  fullNameEn(s: Pick<StStudent, 'prefix_code' | 'first_name_en' | 'last_name_en'>): string {
    const prefix = this.prefixes().get(s.prefix_code)?.name_en;
    return `${prefix ? prefix + ' ' : ''}${s.first_name_en} ${s.last_name_en}`.trim();
  }

  levelName(code: string | undefined): string {
    return (code && this.levels().get(code)?.name_th) || '-';
  }

  roomCode(id: string | null | undefined): string {
    return (id && this.rooms().get(id)?.classroom_code) || '-';
  }

  addressText(a: StStudentAddress | undefined): string {
    if (!a) return '-';
    const bkk = a.province_code === '10';
    return [
      a.house_no,
      a.village,
      a.moo && `หมู่ ${a.moo}`,
      a.soi && `ซ.${a.soi}`,
      a.road && `ถ.${a.road}`,
      a.subdistrict_code && `${bkk ? 'แขวง' : 'ต.'}${this.subdistricts().get(a.subdistrict_code) ?? ''}`,
      a.district_code && `${bkk ? 'เขต' : 'อ.'}${this.districts().get(a.district_code) ?? ''}`,
      a.province_code && `${bkk ? '' : 'จ.'}${this.provinces().get(a.province_code) ?? ''}`,
      a.zipcode,
    ]
      .filter(Boolean)
      .join(' ');
  }

  /** Open class rows of a room in an academic year, ordered by student number. */
  roster(academicYearId: string, classroomId: string): StStudentClass[] {
    return this.db()
      .studentClasses.filter((c) => c.academic_year_id === academicYearId && c.classroom_id === classroomId && !c.leave_date)
      .sort((a, b) => a.student_no - b.student_no);
  }
}
