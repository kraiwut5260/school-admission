import { Pipe, type PipeTransform } from '@angular/core';
import {
  DOCUMENT_LABEL,
  GRADE_LEVELS,
  labelOf,
  PARENT_TYPE_LABEL,
  PAYMENT_CHANNELS,
  PROGRAMS,
  ROUNDS,
  SUBJECTS,
} from '../core/master-data';
import { formatCitizenId, money, thaiDate } from '../core/utils';

@Pipe({ name: 'thaiDate' })
export class ThaiDatePipe implements PipeTransform {
  transform(value: string | null | undefined, withTime = false): string {
    return thaiDate(value, withTime);
  }
}

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return money(value);
  }
}

@Pipe({ name: 'citizenId' })
export class CitizenIdPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return value ? formatCitizenId(value) : '-';
  }
}

type LabelKind = 'grade' | 'program' | 'round' | 'channel' | 'subject' | 'document' | 'parent';

@Pipe({ name: 'label' })
export class LabelPipe implements PipeTransform {
  transform(value: string | null | undefined, kind: LabelKind): string {
    if (!value) return '-';
    switch (kind) {
      case 'grade':
        return labelOf(GRADE_LEVELS, value as never);
      case 'program':
        return labelOf(PROGRAMS, value as never);
      case 'round':
        return labelOf(ROUNDS, value as never);
      case 'channel':
        return labelOf(PAYMENT_CHANNELS, value as never);
      case 'subject':
        return labelOf(SUBJECTS, value as never);
      case 'document':
        return (DOCUMENT_LABEL as Record<string, string>)[value] ?? value;
      case 'parent':
        return (PARENT_TYPE_LABEL as Record<string, string>)[value] ?? value;
    }
  }
}

export const PIPES = [ThaiDatePipe, MoneyPipe, CitizenIdPipe, LabelPipe] as const;
