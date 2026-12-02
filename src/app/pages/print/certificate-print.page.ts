import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { gpa, gradeRecords, type GradeRecord } from '../../core/linked-systems';
import { CLASS_STATUS_LABEL, ISSUE_DOCUMENT_LABEL, SCHOOL, STUDENT_STATUS_LABEL } from '../../core/master-data';
import { isStudying } from '../../core/registry-ops';
import { RegistryService } from '../../core/registry.service';
import { formatCitizenId } from '../../core/utils';
import { UI } from '../../shared/ui';

const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function thLong(value: string | null | undefined): string {
  if (!value) return '-';
  const d = new Date(value);
  return `${d.getDate()} ${TH_MONTHS[d.getMonth()]} พ.ศ. ${d.getFullYear() + 543}`;
}

function enLong(value: string | null | undefined): string {
  if (!value) return '-';
  const d = new Date(value);
  return `${EN_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

interface TermBlock {
  key: string;
  titleTh: string;
  titleEn: string;
  rows: GradeRecord[];
  gpa: number | null;
  weight: number;
}

@Component({
  selector: 'app-certificate-print-page',
  imports: [...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .doc td,
    .doc th {
      border: 1px solid #9ca3af;
      padding: 2px 6px;
    }
  `,
  template: `
    <div class="no-print bg-muted sticky top-0 z-10 flex justify-center gap-2 border-b p-3">
      <button hlmBtn (click)="print()"><ng-icon name="lucidePrinter" /> พิมพ์ / บันทึกเป็น PDF</button>
    </div>
    @if (data(); as d) {
      <article class="mx-auto my-6 min-h-[297mm] max-w-[210mm] bg-white p-12 text-[14px] leading-relaxed text-black shadow print:my-0 print:min-h-0 print:p-0 print:shadow-none">
        @if (d.issue.doc_type === 'TRANSCRIPT') {
          <!-- English transcript -->
          <header class="border-b-2 border-black pb-3 text-center">
            <p class="text-lg font-bold">{{ school.name_en }}</p>
            <p class="text-xs">{{ school.address_en }} · Tel. {{ school.phone }}</p>
            <p class="mt-3 text-base font-bold tracking-wide">TRANSCRIPT OF ACADEMIC RECORD</p>
            <p class="text-xs">Document No. {{ d.issue.doc_no }} · Issued {{ en(d.issue.issued_date) }}</p>
          </header>
          <table class="mt-4 w-full text-[13px]">
            <tbody>
              <tr><td class="w-40 text-gray-600">Name</td><td class="font-semibold">{{ d.nameEn }}</td><td class="w-40 text-gray-600">Student ID</td><td>{{ d.s.student_id }}</td></tr>
              <tr><td class="text-gray-600">Date of Birth</td><td>{{ en(d.s.birth_date) }}</td><td class="text-gray-600">Gender</td><td>{{ d.s.gender === 'M' ? 'Male' : 'Female' }}</td></tr>
              <tr><td class="text-gray-600">Nationality</td><td>{{ d.nationalityEn }}</td><td class="text-gray-600">ID Number</td><td>{{ cid(d.s.citizen_id) }}</td></tr>
              <tr><td class="text-gray-600">Date of Admission</td><td>{{ en(d.s.admission_date) }}</td><td class="text-gray-600">Date of Graduation</td><td>{{ d.graduation ? en(d.graduation.graduation_date) : '-' }}</td></tr>
              <tr><td class="text-gray-600">Current Level</td><td>{{ d.levelEn }}</td><td class="text-gray-600">Status</td><td>{{ d.statusEn }}</td></tr>
            </tbody>
          </table>
          <div class="mt-4 grid grid-cols-2 gap-4 text-[11px]">
            @for (t of d.terms; track t.key) {
              <table class="doc w-full border-collapse">
                <thead>
                  <tr class="bg-gray-100"><th colspan="3" class="text-left">{{ t.titleEn }}</th></tr>
                  <tr><th class="text-left">Code / Course</th><th class="w-12">{{ d.primary ? 'Hrs' : 'Cr.' }}</th><th class="w-12">Grade</th></tr>
                </thead>
                <tbody>
                  @for (g of t.rows; track g.subject_code) {
                    <tr><td>{{ g.subject_code }} {{ g.subject_en }}</td><td class="text-center">{{ g.weight }}</td><td class="text-center">{{ g.grade.toFixed(1) }}</td></tr>
                  }
                  <tr class="font-semibold"><td class="text-right">GPA</td><td class="text-center">{{ t.weight }}</td><td class="text-center">{{ fmt(t.gpa) }}</td></tr>
                </tbody>
              </table>
            }
          </div>
          <p class="mt-4 text-[13px]">
            Total {{ d.primary ? 'hours' : 'credits' }}: <b>{{ d.totalWeight }}</b> · Cumulative GPA: <b>{{ fmt(d.gpax) }}</b>
          </p>
          <p class="mt-1 text-[11px] text-gray-600">Grading: 4 = Excellent, 3.5 = Very Good, 3 = Good, 2.5 = Fairly Good, 2 = Fair, 1.5 = Poor, 1 = Pass, 0 = Fail</p>
          <footer class="mt-14 grid grid-cols-2 gap-8 text-center text-[13px]">
            <div><p>.......................................................</p><p>({{ school.registrar_en }})</p><p>Registrar</p></div>
            <div><p>.......................................................</p><p>({{ school.director_en }})</p><p>Director</p></div>
          </footer>
        } @else {
          <header class="text-center">
            <div class="mx-auto flex size-16 items-center justify-center rounded-full border-2 border-black">
              <ng-icon name="lucideSchool" class="text-3xl" />
            </div>
            <div class="mt-2 flex justify-between text-[13px]">
              <span>{{ school.doc_prefix }} {{ d.issue.doc_no }}</span>
              <span class="max-w-[60%] text-right">{{ school.name_th }}<br />{{ school.address_th }}</span>
            </div>
            <p class="mt-4 text-lg font-bold">{{ title(d.issue.doc_type) }}</p>
          </header>

          @switch (d.issue.doc_type) {
            @case ('STUDENT_CERT') {
              <p class="mt-6 indent-12">
                หนังสือฉบับนี้ให้ไว้เพื่อรับรองว่า <b>{{ d.nameTh }}</b> เลขประจำตัวนักเรียน {{ d.s.student_id }} เลขประจำตัวประชาชน {{ cid(d.s.citizen_id) }}
                เกิดวันที่ {{ th(d.s.birth_date) }} บิดาชื่อ {{ d.father }} มารดาชื่อ {{ d.mother }}
                เป็นนักเรียนของ{{ school.name_th }} ปัจจุบันกำลังศึกษาอยู่ชั้น{{ d.levelTh }} ห้อง {{ d.room }}
                ภาคเรียนที่ {{ d.semester }} ปีการศึกษา {{ d.year }} จริง
              </p>
              <p class="mt-3 indent-12">ออกให้เพื่อ{{ d.issue.purpose }}</p>
            }
            @case ('STATUS_CERT') {
              <p class="mt-6 indent-12">
                หนังสือฉบับนี้ให้ไว้เพื่อรับรองว่า <b>{{ d.nameTh }}</b> เลขประจำตัวนักเรียน {{ d.s.student_id }} เลขประจำตัวประชาชน {{ cid(d.s.citizen_id) }}
                เกิดวันที่ {{ th(d.s.birth_date) }} ได้เข้าเป็นนักเรียนของ{{ school.name_th }} เมื่อวันที่ {{ th(d.s.admission_date) }}
                ปัจจุบันมีสถานภาพ <b>"{{ d.statusTh }}"</b> ตั้งแต่วันที่ {{ th(d.statusSince) }}
                @if (d.studying) {
                  ศึกษาอยู่ชั้น{{ d.levelTh }} ห้อง {{ d.room }} ปีการศึกษา {{ d.year }}
                } @else if (d.statusRemark) {
                  ({{ d.statusRemark }})
                }
              </p>
              <p class="mt-3 indent-12">ออกให้เพื่อ{{ d.issue.purpose }}</p>
            }
            @case ('EDUCATION_CERT') {
              <p class="mt-6 indent-12">
                หนังสือฉบับนี้ให้ไว้เพื่อรับรองว่า <b>{{ d.nameTh }}</b> เลขประจำตัวนักเรียน {{ d.s.student_id }} เลขประจำตัวประชาชน {{ cid(d.s.citizen_id) }}
                ได้เข้าศึกษาใน{{ school.name_th }} เมื่อวันที่ {{ th(d.s.admission_date) }} ชั้น{{ d.firstLevel }}
                @if (d.graduation; as g) {
                  และสำเร็จการศึกษาชั้น{{ d.gradLevel }} เมื่อวันที่ {{ th(g.graduation_date) }} ปีการศึกษา {{ g.graduation_year }} ประกาศนียบัตรเลขที่ {{ g.certificate_no }}
                } @else if (d.studying) {
                  ปัจจุบันกำลังศึกษาอยู่ชั้น{{ d.levelTh }} ปีการศึกษา {{ d.year }}
                } @else {
                  และออกจากโรงเรียนเมื่อวันที่ {{ th(d.statusSince) }} เนื่องจาก{{ d.statusTh }}{{ d.statusRemark ? ' (' + d.statusRemark + ')' : '' }} ขณะศึกษาอยู่ชั้น{{ d.levelTh }}
                }
              </p>
              <table class="doc mt-4 w-full border-collapse text-[13px]">
                <thead><tr class="bg-gray-100"><th>ปีการศึกษา</th><th>ชั้น</th><th>ห้อง</th><th>ผลการศึกษา</th></tr></thead>
                <tbody>
                  @for (c of d.history; track c.key) {
                    <tr><td class="text-center">{{ c.year }}</td><td>{{ c.level }}</td><td class="text-center">{{ c.room }}</td><td>{{ c.status }}</td></tr>
                  }
                </tbody>
              </table>
              <p class="mt-3 indent-12">ออกให้เพื่อ{{ d.issue.purpose }}</p>
            }
            @case ('POR_POR_1') {
              <p class="text-center text-[13px]">ระดับ{{ d.stageTh }} · หลักสูตรแกนกลางการศึกษาขั้นพื้นฐาน</p>
              <div class="mt-3 flex gap-4 text-[12px]">
                <table class="flex-1">
                  <tbody>
                    <tr><td class="w-36 text-gray-600">ชื่อ-นามสกุล</td><td class="font-semibold">{{ d.nameTh }}</td><td class="w-28 text-gray-600">เลขประจำตัว</td><td>{{ d.s.student_id }}</td></tr>
                    <tr><td class="text-gray-600">เลขประจำตัวประชาชน</td><td>{{ cid(d.s.citizen_id) }}</td><td class="text-gray-600">เพศ</td><td>{{ d.s.gender === 'M' ? 'ชาย' : 'หญิง' }}</td></tr>
                    <tr><td class="text-gray-600">วันเกิด</td><td>{{ th(d.s.birth_date) }}</td><td class="text-gray-600">สัญชาติ / ศาสนา</td><td>{{ d.nationalityTh }} / {{ d.religionTh }}</td></tr>
                    <tr><td class="text-gray-600">ชื่อบิดา</td><td>{{ d.father }}</td><td class="text-gray-600">ชื่อมารดา</td><td>{{ d.mother }}</td></tr>
                    <tr><td class="text-gray-600">วันเข้าเรียน</td><td>{{ th(d.s.admission_date) }}</td><td class="text-gray-600">โรงเรียนเดิม</td><td>{{ d.previousSchool }}</td></tr>
                    <tr><td class="text-gray-600">วันที่จบ / ออก</td><td>{{ d.graduation ? th(d.graduation.graduation_date) : d.studying ? '-' : th(d.statusSince) }}</td><td class="text-gray-600">สาเหตุ</td><td>{{ d.graduation ? 'จบหลักสูตร' : d.studying ? 'กำลังศึกษา' : d.statusTh }}</td></tr>
                  </tbody>
                </table>
                <div class="flex h-[40mm] w-[30mm] shrink-0 items-center justify-center border text-xs text-gray-400">
                  @if (d.s.photo_path) { <img [src]="d.s.photo_path" alt="" class="h-full w-full object-cover" /> } @else { รูปถ่าย }
                </div>
              </div>
              <div class="mt-3 grid grid-cols-2 gap-3 text-[11px]">
                @for (t of d.terms; track t.key) {
                  <table class="doc w-full border-collapse">
                    <thead>
                      <tr class="bg-gray-100"><th colspan="3" class="text-left">{{ t.titleTh }}</th></tr>
                      <tr><th class="text-left">รหัส / รายวิชา</th><th class="w-12">{{ d.primary ? 'ชม.' : 'นก.' }}</th><th class="w-10">ผล</th></tr>
                    </thead>
                    <tbody>
                      @for (g of t.rows; track g.subject_code) {
                        <tr><td>{{ g.subject_code }} {{ g.subject_th }}</td><td class="text-center">{{ g.weight }}</td><td class="text-center">{{ g.grade.toFixed(1) }}</td></tr>
                      }
                      <tr class="font-semibold"><td class="text-right">ผลการเรียนเฉลี่ย</td><td class="text-center">{{ t.weight }}</td><td class="text-center">{{ fmt(t.gpa) }}</td></tr>
                    </tbody>
                  </table>
                }
              </div>
              <table class="doc mt-3 w-full border-collapse text-[12px]">
                <tbody>
                  <tr><td class="w-1/2">{{ d.primary ? 'เวลาเรียนรวม (ชั่วโมง)' : 'หน่วยกิตรวม' }}</td><td class="text-center font-semibold">{{ d.totalWeight }}</td></tr>
                  <tr><td>ผลการเรียนเฉลี่ยสะสม (GPAX)</td><td class="text-center font-semibold">{{ fmt(d.gpax) }}</td></tr>
                  <tr><td>ผลการประเมินการอ่าน คิดวิเคราะห์ และเขียน</td><td class="text-center">ดีเยี่ยม</td></tr>
                  <tr><td>ผลการประเมินคุณลักษณะอันพึงประสงค์</td><td class="text-center">ดีเยี่ยม</td></tr>
                  <tr><td>ผลการประเมินกิจกรรมพัฒนาผู้เรียน</td><td class="text-center">ผ่าน</td></tr>
                  @if (d.graduation; as g) {
                    <tr><td>เลขที่ประกาศนียบัตร / เลขที่ ปพ.1</td><td class="text-center">{{ g.certificate_no }} / {{ g.transcript_no }}</td></tr>
                  }
                </tbody>
              </table>
            }
            @case ('POR_POR_7') {
              <div class="mt-6 flex gap-6">
                <div class="flex-1">
                  <p class="indent-12">
                    ขอรับรองว่า <b>{{ d.nameTh }}</b> เลขประจำตัวนักเรียน {{ d.s.student_id }} เลขประจำตัวประชาชน {{ cid(d.s.citizen_id) }}
                    เกิดวันที่ {{ th(d.s.birth_date) }} บิดาชื่อ {{ d.father }} มารดาชื่อ {{ d.mother }}
                    ได้เข้าศึกษาใน{{ school.name_th }} เมื่อวันที่ {{ th(d.s.admission_date) }}
                    @if (d.graduation; as g) {
                      และสำเร็จการศึกษาชั้น{{ d.gradLevel }} เมื่อวันที่ {{ th(g.graduation_date) }}
                    } @else if (d.studying) {
                      ปัจจุบันศึกษาอยู่ชั้น{{ d.levelTh }} ภาคเรียนที่ {{ d.semester }} ปีการศึกษา {{ d.year }}
                    } @else {
                      ออกจากโรงเรียนเมื่อวันที่ {{ th(d.statusSince) }} ({{ d.statusTh }})
                    }
                  </p>
                  <p class="mt-3 indent-12">
                    @if (d.terms.length) {
                      มีผลการเรียนเฉลี่ยสะสม <b>{{ fmt(d.gpax) }}</b> {{ d.primary ? 'เวลาเรียนสะสม' : 'หน่วยกิตสะสม' }} {{ d.totalWeight }}
                      {{ d.primary ? 'ชั่วโมง' : 'หน่วยกิต' }} จาก {{ d.terms.length }} {{ d.primary ? 'ปีการศึกษา' : 'ภาคเรียน' }}
                    } @else {
                      ขณะนี้อยู่ระหว่างภาคเรียนแรกที่เข้าศึกษา จึงยังไม่มีผลการเรียนที่โรงเรียนนี้
                    }
                  </p>
                  <p class="mt-3 indent-12">ออกให้เพื่อ{{ d.issue.purpose }} · ใบรับรองนี้มีอายุ 120 วันนับตั้งแต่วันที่ออก</p>
                </div>
                <div class="flex h-[40mm] w-[30mm] shrink-0 items-center justify-center border text-xs text-gray-400">
                  @if (d.s.photo_path) { <img [src]="d.s.photo_path" alt="" class="h-full w-full object-cover" /> } @else { รูปถ่าย }
                </div>
              </div>
            }
          }

          <p class="mt-8 text-center">ให้ไว้ ณ วันที่ {{ th(d.issue.issued_date) }}</p>
          <footer class="mt-14 grid grid-cols-2 gap-8 text-center text-[13px]">
            <div>
              @if (d.issue.doc_type === 'POR_POR_1') {
                <p>.......................................................</p>
                <p>({{ school.registrar_th }})</p>
                <p>นายทะเบียน</p>
              }
            </div>
            <div>
              <p>.......................................................</p>
              <p>({{ school.director_th }})</p>
              <p>ผู้อำนวยการ{{ school.name_th }}</p>
            </div>
          </footer>
        }
        <p class="mt-10 text-right text-[10px] text-gray-500">เอกสารเลขที่ {{ d.issue.doc_no }} · ออกโดย {{ d.issue.issued_by }} · อ้างอิง ST_ISSUED_DOCUMENT {{ d.issue.issue_id }}</p>
      </article>
    } @else {
      <p class="text-muted-foreground p-10 text-center">ไม่พบเอกสาร {{ issueId() }}</p>
    }
  `,
})
export class CertificatePrintPage {
  readonly issueId = input.required<string>();
  private readonly reg = inject(RegistryService);
  protected readonly school = SCHOOL;

  protected readonly data = computed(() => {
    const db = this.reg.db();
    const issue = db.issuedDocuments.find((d) => d.issue_id === this.issueId());
    const s = issue && db.students.find((x) => x.student_id === issue.student_id);
    if (!issue || !s) return null;
    const placement = this.reg.latestPlacement().get(s.student_id);
    const level = placement?.level;
    const graduation = db.graduations.find((g) => g.student_id === s.student_id);
    const parents = db.studentParents.filter((p) => p.student_id === s.student_id);
    const parentName = (type: string) => {
      const p = parents.find((x) => x.relation_type === type);
      return p ? `${p.prefix_name}${p.first_name} ${p.last_name}` : '-';
    };
    const history = db.statusHistory.filter((h) => h.student_id === s.student_id).sort((a, b) => a.effective_date.localeCompare(b.effective_date));
    const currentStatus = history.filter((h) => !h.end_date).at(-1) ?? history.at(-1);
    const classes = db.studentClasses
      .filter((c) => c.student_id === s.student_id && c.status !== 'MOVED')
      .map((c) => ({ c, year: this.reg.yearsById().get(c.academic_year_id), room: this.reg.rooms().get(c.classroom_id) }))
      .sort((a, b) => (a.year?.academic_year ?? '').localeCompare(b.year?.academic_year ?? ''));
    const stage = level?.stage;
    const records = gradeRecords(db, s.student_id, issue.issued_date.slice(0, 10)).filter(
      (g) => this.reg.levels().get(g.level_code)?.stage === stage,
    );
    const blocks = new Map<string, GradeRecord[]>();
    for (const g of records) blocks.set(`${g.academic_year}-${g.semester}`, [...(blocks.get(`${g.academic_year}-${g.semester}`) ?? []), g]);
    const terms: TermBlock[] = [...blocks.entries()].map(([key, rows]) => {
      const lv = this.reg.levels().get(rows[0].level_code);
      return {
        key,
        rows,
        gpa: gpa(rows),
        weight: rows.reduce((sum, r) => sum + r.weight, 0),
        titleTh: `ปีการศึกษา ${rows[0].academic_year}${rows[0].semester ? ' ภาคเรียนที่ ' + rows[0].semester : ''} · ${lv?.name_th ?? ''}`,
        titleEn: `Academic Year ${Number(rows[0].academic_year) - 543}${rows[0].semester ? ' Semester ' + rows[0].semester : ''} · ${lv?.name_en ?? ''}`,
      };
    });
    const transferIn = db.transfers.find((t) => t.student_id === s.student_id && t.transfer_type === 'IN');
    const firstRoom = classes[0]?.room;
    const statusEn: Record<string, string> = {
      ACTIVE: 'Studying',
      SUSPEND: 'Suspended',
      LEAVE: 'Withdrawn',
      TRANSFER_OUT: 'Transferred out',
      TRANSFER_IN: 'Studying',
      DROPOUT: 'Dismissed',
      GRADUATED: 'Graduated',
    };
    const stageTh: Record<string, string> = {
      KINDERGARTEN: 'ก่อนประถมศึกษา',
      PRIMARY: 'ประถมศึกษา',
      LOWER_SECONDARY: 'มัธยมศึกษาตอนต้น',
      UPPER_SECONDARY: 'มัธยมศึกษาตอนปลาย',
    };
    return {
      issue,
      s,
      nameTh: this.reg.fullName(s),
      nameEn: this.reg.fullNameEn(s),
      father: parentName('FATHER'),
      mother: parentName('MOTHER'),
      levelTh: level?.full_name_th ?? '-',
      levelEn: level?.name_en ?? '-',
      stageTh: stage ? stageTh[stage] : '-',
      room: placement?.room.room_no ?? '-',
      year: placement?.year?.academic_year ?? this.reg.currentYear(),
      semester: this.reg.term()?.semester ?? 1,
      studying: isStudying(s.current_status),
      statusTh: STUDENT_STATUS_LABEL[s.current_status],
      statusEn: statusEn[s.current_status],
      statusSince: currentStatus?.effective_date ?? s.admission_date,
      statusRemark: currentStatus?.remark ?? '',
      nationalityTh: this.reg.nationalities().get(s.nationality_code) ?? '-',
      nationalityEn: db.mNationality.find((n) => n.code === s.nationality_code)?.name_en ?? '-',
      religionTh: this.reg.religions().get(s.religion_code) ?? '-',
      graduation,
      gradLevel: this.reg.levels().get(graduation?.level_code ?? '')?.full_name_th ?? '-',
      firstLevel: firstRoom ? (this.reg.levels().get(firstRoom.level_code)?.full_name_th ?? '-') : '-',
      previousSchool: transferIn?.school_name ?? '-',
      history: classes.map(({ c, year, room }) => ({
        key: c.student_class_id,
        year: year?.academic_year ?? '-',
        level: room ? (this.reg.levels().get(room.level_code)?.full_name_th ?? '-') : '-',
        room: room?.room_no ?? '-',
        status: CLASS_STATUS_LABEL[c.status],
      })),
      terms,
      primary: stage === 'PRIMARY',
      gpax: gpa(records),
      totalWeight: records.reduce((sum, r) => sum + r.weight, 0),
    };
  });

  protected title(type: keyof typeof ISSUE_DOCUMENT_LABEL): string {
    return ISSUE_DOCUMENT_LABEL[type];
  }

  protected th(v: string | null | undefined): string {
    return thLong(v);
  }

  protected en(v: string | null | undefined): string {
    return enLong(v);
  }

  protected cid(v: string): string {
    return formatCitizenId(v);
  }

  protected fmt(v: number | null): string {
    return v === null ? '-' : v.toFixed(2);
  }

  protected print(): void {
    window.print();
  }
}
