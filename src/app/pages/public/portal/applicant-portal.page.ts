import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import * as ops from '../../../core/admission-ops';
import { AdmissionStore } from '../../../core/admission-store';
import {
  APPLICATION_DOCUMENTS,
  PAYMENT_CHANNELS,
  requiredDocumentTypes,
  STAGE_LABEL,
  teacherName,
} from '../../../core/master-data';
import type { AdmPayment, DocumentType, PaymentChannel, Stage } from '../../../core/models';
import { fileSize, readFileAsDataUrl, resizeImage } from '../../../core/utils';
import { BarcodeComponent } from '../../../shared/barcode.component';
import { FilePickerComponent } from '../../../shared/file-picker.component';
import { PIPES } from '../../../shared/pipes';
import { QrCodeComponent } from '../../../shared/qr-code.component';
import { StatusBadgeComponent } from '../../../shared/status-badge.component';
import { UI } from '../../../shared/ui';

const TIMELINE: { stage: Stage; label: string }[] = [
  { stage: 'SUBMITTED', label: 'ส่งใบสมัคร' },
  { stage: 'DOCUMENTS', label: 'อัปโหลดเอกสาร' },
  { stage: 'PAID', label: 'ชำระเงิน' },
  { stage: 'ELIGIBLE', label: 'ตรวจสอบคุณสมบัติ' },
  { stage: 'EXAM_ASSIGNED', label: 'ออกบัตรสอบ' },
  { stage: 'SCORED', label: 'สอบคัดเลือก' },
  { stage: 'ANNOUNCED', label: 'ประกาศผล' },
  { stage: 'CONFIRMED', label: 'ยืนยันสิทธิ์' },
  { stage: 'ENROLLED', label: 'มอบตัว' },
];
const ORDER: Stage[] = [
  'SUBMITTED',
  'DOCUMENTS',
  'PAID',
  'ELIGIBLE',
  'EXAM_ASSIGNED',
  'SCORED',
  'ANNOUNCED',
  'CONFIRMED',
  'ENROLLED',
];

@Component({
  selector: 'app-applicant-portal-page',
  imports: [
    FormsModule,
    RouterLink,
    QrCodeComponent,
    BarcodeComponent,
    FilePickerComponent,
    StatusBadgeComponent,
    ...UI,
    ...PIPES,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './applicant-portal.page.html',
})
export class ApplicantPortalPage {
  readonly no = input.required<string>();
  protected readonly store = inject(AdmissionStore);
  protected readonly fileSize = fileSize;
  protected readonly channels = PAYMENT_CHANNELS;
  protected readonly timeline = TIMELINE;
  protected readonly stageLabel = STAGE_LABEL;

  protected readonly applicant = computed(() => this.store.applicant(this.no()));
  protected readonly stage = computed(() => this.store.stageMap().get(this.no()) ?? 'SUBMITTED');
  private readonly db = computed(() => this.store.db());
  protected readonly documents = computed(() => this.db().documents.filter((d) => d.application_no === this.no()));
  protected readonly extraDocuments = computed(() => this.documents().filter((d) => d.document_type === 'EXTRA'));
  protected readonly docRows = computed(() => {
    const a = this.applicant();
    if (!a) return [];
    const required = requiredDocumentTypes(a.grade_level);
    return APPLICATION_DOCUMENTS.map((spec) => ({
      ...spec,
      required: required.includes(spec.type),
      doc: this.documents().find((d) => d.document_type === spec.type) ?? null,
    }));
  });
  protected readonly appPayment = computed(() =>
    this.db().payments.find((p) => p.application_no === this.no() && p.purpose === 'APPLICATION_FEE'),
  );
  protected readonly tuitionPayment = computed(() =>
    this.db().payments.find((p) => p.application_no === this.no() && p.purpose === 'TUITION_FEE'),
  );
  protected readonly exam = computed(() => this.db().exams.find((e) => e.application_no === this.no()));
  protected readonly result = computed(() =>
    this.db().results.find((r) => r.application_no === this.no() && r.announced),
  );
  protected readonly scores = computed(() => this.db().scores.filter((s) => s.application_no === this.no()));
  protected readonly confirm = computed(() => this.db().confirms.find((c) => c.application_no === this.no()));
  protected readonly student = computed(() => this.db().students.find((s) => s.application_no === this.no()));
  protected readonly studentClass = computed(() => {
    const s = this.student();
    if (!s) return null;
    const sc = this.db().studentClasses.find((c) => c.student_id === s.student_id && !c.leave_date);
    const room = this.db().classrooms.find((c) => c.classroom_id === sc?.classroom_id);
    return sc && room ? { ...sc, room, teacher: teacherName(room.homeroom_teacher_id) } : null;
  });
  protected readonly groupSize = computed(() => {
    const a = this.applicant();
    if (!a) return 0;
    const key = ops.groupKeyOf(a);
    return this.db().results.filter((r) => {
      const x = this.db().applicants.find((y) => y.application_no === r.application_no);
      return x && ops.groupKeyOf(x) === key;
    }).length;
  });
  protected readonly confirmOpen = computed(
    () => Date.now() <= new Date(this.store.settings().confirm_deadline).getTime(),
  );

  protected readonly progressIndex = computed(() => {
    const s = this.stage();
    if (s === 'INELIGIBLE') return ORDER.indexOf('PAID');
    if (s === 'WAIVED') return ORDER.indexOf('ANNOUNCED');
    return ORDER.indexOf(s);
  });

  protected readonly payChannel = signal<PaymentChannel>('QR');
  protected readonly payPurpose = signal<'APPLICATION_FEE' | 'TUITION_FEE'>('APPLICATION_FEE');
  protected readonly payDialog = signal(false);
  protected readonly slipName = signal<string | null>(null);
  protected cardNumber = '';
  protected readonly waiveDialog = signal(false);
  protected waiveReason = '';

  protected readonly payAmount = computed(() => {
    const a = this.applicant();
    if (!a) return 0;
    const s = this.store.settings();
    return this.payPurpose() === 'APPLICATION_FEE' ? s.application_fee[a.grade_level] : s.tuition_fee[a.grade_level];
  });
  protected readonly payRef = computed(() => `${this.no()}${this.payPurpose() === 'APPLICATION_FEE' ? '01' : '02'}`);
  protected readonly promptPayPayload = computed(
    () => `PROMPTPAY|0994000000000|${this.payAmount().toFixed(2)}|REF1:${this.no()}|REF2:${this.payRef()}`,
  );

  protected isPaid(p: AdmPayment | undefined): boolean {
    return p?.status === 'PAID';
  }

  protected openPay(purpose: 'APPLICATION_FEE' | 'TUITION_FEE'): void {
    this.payPurpose.set(purpose);
    this.payChannel.set('QR');
    this.slipName.set(null);
    this.cardNumber = '';
    this.payDialog.set(true);
  }

  protected onSlip(file: File): void {
    this.slipName.set(file.name);
  }

  protected async submitPayment(): Promise<void> {
    const channel = this.payChannel();
    if (channel === 'CREDIT_CARD' && this.cardNumber.replace(/\s/g, '').length < 15) {
      toast.error('กรุณากรอกหมายเลขบัตรให้ถูกต้อง');
      return;
    }
    if (channel !== 'CREDIT_CARD' && !this.slipName()) {
      toast.error('กรุณาแนบหลักฐานการชำระเงิน');
      return;
    }
    await this.store.mutate(['payments', 'confirms'], (db) =>
      ops.submitPayment(db, this.no(), this.payPurpose(), channel, this.slipName(), this.store.now()),
    );
    this.payDialog.set(false);
    toast.success(channel === 'CREDIT_CARD' ? 'ชำระเงินสำเร็จ' : 'ส่งหลักฐานการชำระเงินแล้ว รอเจ้าหน้าที่ตรวจสอบ');
  }

  protected async upload(type: DocumentType, file: File): Promise<void> {
    try {
      const isImage = file.type.startsWith('image/');
      if (type === 'PHOTO' && !isImage) {
        toast.error('รูปถ่ายต้องเป็นไฟล์ภาพ');
        return;
      }
      const data_url = isImage
        ? await resizeImage(file, type === 'PHOTO' ? 360 : 1000, type === 'PHOTO' ? 0.85 : 0.7)
        : file.size < 150_000
          ? await readFileAsDataUrl(file)
          : null;
      await this.store.mutate(['documents', 'applicants'], (db) =>
        ops.addDocument(
          db,
          this.no(),
          { document_type: type, file_name: file.name, file_size: file.size, mime_type: file.type, data_url },
          this.store.now(),
        ),
      );
      toast.success('อัปโหลดเอกสารแล้ว');
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  protected onRejected(message: string): void {
    toast.error(message);
  }

  protected async confirmSeat(): Promise<void> {
    await this.store.mutate(['confirms'], (db) => ops.confirmSeat(db, this.no(), this.store.now()));
    toast.success('ยืนยันสิทธิ์เรียบร้อย', { description: 'กรุณาชำระค่าบำรุงการศึกษาและเตรียมเอกสารมอบตัว' });
  }

  protected async waiveSeat(): Promise<void> {
    await this.store.mutate(['confirms'], (db) =>
      ops.waiveSeat(db, this.no(), this.waiveReason || 'ผู้สมัครสละสิทธิ์', this.store.now()),
    );
    this.waiveDialog.set(false);
    toast.info('บันทึกการสละสิทธิ์แล้ว');
  }
}
