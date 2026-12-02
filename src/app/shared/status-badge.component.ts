import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { HlmBadge } from '@spartan-ng/helm/badge';
import {
  CLASS_STATUS_LABEL,
  CONFIRM_LABEL,
  ELIGIBILITY_LABEL,
  PAYMENT_STATUS_LABEL,
  RESULT_LABEL,
  STAGE_LABEL,
  STUDENT_STATUS_LABEL,
} from '../core/master-data';

type Kind = 'stage' | 'eligibility' | 'payment' | 'result' | 'confirm' | 'student' | 'class';
type Tone = 'green' | 'red' | 'amber' | 'blue' | 'slate' | 'violet';

const LABELS: Record<Kind, Record<string, string>> = {
  stage: STAGE_LABEL,
  eligibility: ELIGIBILITY_LABEL,
  payment: PAYMENT_STATUS_LABEL,
  result: RESULT_LABEL,
  confirm: CONFIRM_LABEL,
  student: STUDENT_STATUS_LABEL,
  class: CLASS_STATUS_LABEL,
};

const TONES: Record<string, Tone> = {
  PASSED: 'green',
  PAID: 'green',
  CONFIRMED: 'green',
  ENROLLED: 'green',
  ACTIVE: 'green',
  ELIGIBLE: 'green',
  FAILED: 'red',
  INELIGIBLE: 'red',
  REJECTED: 'red',
  WAIVED: 'red',
  EXPIRED: 'red',
  DROPOUT: 'red',
  RESERVE: 'amber',
  WAITING_VERIFY: 'amber',
  PENDING: 'amber',
  SUSPEND: 'amber',
  REPEATED: 'amber',
  EXAM_ASSIGNED: 'blue',
  SCORED: 'blue',
  TRANSFER_IN: 'blue',
  PROMOTED: 'blue',
  ANNOUNCED: 'violet',
  GRADUATED: 'violet',
  LEAVE: 'slate',
  TRANSFER_OUT: 'slate',
  MOVED: 'slate',
  LEFT: 'red',
  STUDYING: 'green',
};

const TONE_CLASS: Record<Tone, string> = {
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  red: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  blue: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
  violet: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

@Component({
  selector: 'app-status-badge',
  imports: [HlmBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span hlmBadge variant="secondary" [class]="toneClass()">{{ label() }}</span>`,
})
export class StatusBadgeComponent {
  readonly kind = input.required<Kind>();
  readonly value = input.required<string | null | undefined>();

  protected readonly label = computed(() => {
    const v = this.value();
    return v ? (LABELS[this.kind()][v] ?? v) : '-';
  });
  protected readonly toneClass = computed(() => TONE_CLASS[TONES[this.value() ?? ''] ?? 'slate']);
}
