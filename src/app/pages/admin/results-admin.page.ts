import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import * as ops from '../../core/admission-ops';
import { AdmissionStore } from '../../core/admission-store';
import { GRADE_LEVELS, labelOf, NOTIFY_CHANNEL_LABEL, PROGRAMS } from '../../core/master-data';
import type { AdmApplicant, AdmResult, NotifyChannel } from '../../core/models';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

interface Group {
  key: string;
  title: string;
  seats: { passed: number; reserve: number };
  rows: { a: AdmApplicant; r: AdmResult }[];
  examinees: number;
}

@Component({
  selector: 'app-results-admin-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ระบบประกาศผล" description="กำหนดจำนวนรับ คำนวณลำดับ ประกาศผลผ่านเว็บไซต์ SMS Email และ LINE">
      <button hlmBtn variant="outline" size="sm" (click)="compute()">
        <ng-icon name="lucideRefreshCw" />
        คำนวณผลการคัดเลือก
      </button>
      <button hlmBtn size="sm" [disabled]="!unannounced()" (click)="announceOpen.set(true)">
        <ng-icon name="lucideMegaphone" />
        ประกาศผล ({{ unannounced() }})
      </button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-4">
      <div hlmCard size="sm"><div hlmCardContent><p class="text-muted-foreground text-xs">ผ่านการคัดเลือก</p><p class="text-2xl font-semibold">{{ totals().passed }}</p></div></div>
      <div hlmCard size="sm"><div hlmCardContent><p class="text-muted-foreground text-xs">สำรอง</p><p class="text-2xl font-semibold">{{ totals().reserve }}</p></div></div>
      <div hlmCard size="sm"><div hlmCardContent><p class="text-muted-foreground text-xs">ไม่ผ่าน</p><p class="text-2xl font-semibold">{{ totals().failed }}</p></div></div>
      <div hlmCard size="sm"><div hlmCardContent><p class="text-muted-foreground text-xs">ส่งแจ้งเตือนแล้ว</p><p class="text-2xl font-semibold">{{ store.db().notifications.length }}</p></div></div>
    </div>

    <div class="space-y-6">
      @for (g of groups(); track g.key) {
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>{{ g.title }}</h3>
            <p hlmCardDescription>ผู้เข้าสอบ {{ g.examinees }} คน · จัดอันดับแล้ว {{ g.rows.length }} คน</p>
            <div hlmCardAction class="flex flex-wrap items-center gap-2 text-sm">
              <label class="flex items-center gap-1">รับ
                <input hlmInput type="number" min="0" class="h-8 w-16" [value]="g.seats.passed" (change)="setSeats(g.key, 'passed', $any($event.target).value)" />
              </label>
              <label class="flex items-center gap-1">สำรอง
                <input hlmInput type="number" min="0" class="h-8 w-16" [value]="g.seats.reserve" (change)="setSeats(g.key, 'reserve', $any($event.target).value)" />
              </label>
              <button hlmBtn variant="outline" size="sm" (click)="promote(g.key)">
                <ng-icon name="lucideArrowRight" /> เลื่อนสำรอง
              </button>
            </div>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer class="max-h-96 overflow-y-auto">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh class="w-16">ลำดับ</th>
                    <th hlmTh>เลขที่สมัคร</th>
                    <th hlmTh>ชื่อ-นามสกุล</th>
                    <th hlmTh class="text-right">คะแนนรวม</th>
                    <th hlmTh class="text-right">%</th>
                    <th hlmTh>ผล</th>
                    <th hlmTh>ประกาศ</th>
                    <th hlmTh>ยืนยันสิทธิ์</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (row of g.rows; track row.a.application_no) {
                    <tr hlmTr>
                      <td hlmTd class="tabular-nums">{{ row.r.rank_no }}</td>
                      <td hlmTd><a class="font-mono text-xs hover:underline" [routerLink]="['/admin/applicants', row.a.application_no]">{{ row.a.application_no }}</a></td>
                      <td hlmTd>{{ row.a.first_name }} {{ row.a.last_name }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ row.r.total_score }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ row.r.percent.toFixed(2) }}</td>
                      <td hlmTd><app-status-badge kind="result" [value]="row.r.result" /></td>
                      <td hlmTd class="text-xs">{{ row.r.announced ? (row.r.announced_at | thaiDate) : 'ยังไม่ประกาศ' }}</td>
                      <td hlmTd>
                        @if (confirmOf(row.a.application_no); as c) {
                          <app-status-badge kind="confirm" [value]="c" />
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="8" class="text-muted-foreground text-center">กด "คำนวณผลการคัดเลือก" เพื่อจัดอันดับ</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      } @empty {
        <div hlmAlert>
          <ng-icon name="lucideInfo" />
          <h4 hlmAlertTitle>ยังไม่มีผู้เข้าสอบ</h4>
          <p hlmAlertDescription>จัดที่นั่งสอบและบันทึกคะแนนก่อนคำนวณผล</p>
        </div>
      }
    </div>

    <hlm-dialog [state]="announceOpen() ? 'open' : 'closed'" (closed)="announceOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>ประกาศผลการคัดเลือก</h3>
          <p hlmDialogDescription>ประกาศผล {{ unannounced() }} รายการที่ยังไม่ได้ประกาศ และส่งการแจ้งเตือนตามช่องทางที่เลือก</p>
        </hlm-dialog-header>
        <div class="space-y-3">
          @for (c of channelOptions; track c.value) {
            <label class="flex items-center gap-3 rounded-md border p-3 text-sm">
              <hlm-checkbox [checked]="channels().includes(c.value)" (checkedChange)="toggleChannel(c.value, $event)" />
              <ng-icon [name]="c.icon" />
              <span class="flex-1">{{ c.label }}</span>
              @if (c.note) {
                <span class="text-muted-foreground text-xs">{{ c.note }}</span>
              }
            </label>
          }
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="announceOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="announce()">
            <ng-icon name="lucideMegaphone" /> ประกาศผล
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ResultsAdminPage {
  protected readonly store = inject(AdmissionStore);
  protected readonly announceOpen = signal(false);
  protected readonly channels = signal<NotifyChannel[]>(['WEB', 'SMS', 'EMAIL']);
  protected readonly channelOptions: { value: NotifyChannel; label: string; icon: string; note?: string }[] = [
    { value: 'WEB', label: NOTIFY_CHANNEL_LABEL.WEB, icon: 'lucideGlobe' },
    { value: 'SMS', label: NOTIFY_CHANNEL_LABEL.SMS, icon: 'lucideSmartphone', note: 'ส่งถึงเบอร์ผู้ปกครอง' },
    { value: 'EMAIL', label: NOTIFY_CHANNEL_LABEL.EMAIL, icon: 'lucideMail' },
    { value: 'LINE', label: 'LINE Messaging API', icon: 'lucideMessageSquare', note: 'ผู้ที่ระบุ Line ID' },
  ];

  protected readonly groups = computed<Group[]>(() => {
    const db = this.store.db();
    const map = new Map<string, Group>();
    for (const e of db.exams) {
      const a = db.applicants.find((x) => x.application_no === e.application_no);
      if (!a) continue;
      const key = ops.groupKeyOf(a);
      if (!map.has(key)) {
        map.set(key, {
          key,
          title: `${labelOf(GRADE_LEVELS, a.grade_level)} ชั้น ${a.entry_grade} · ${labelOf(PROGRAMS, a.program)}`,
          seats: ops.seatsFor(db, key),
          rows: [],
          examinees: 0,
        });
      }
      const g = map.get(key)!;
      g.examinees++;
      const r = db.results.find((x) => x.application_no === a.application_no);
      if (r) g.rows.push({ a, r });
    }
    map.forEach((g) => g.rows.sort((x, y) => x.r.rank_no - y.r.rank_no));
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
  });

  protected readonly unannounced = computed(() => this.store.db().results.filter((r) => !r.announced).length);
  protected readonly totals = computed(() => {
    const r = this.store.db().results;
    return {
      passed: r.filter((x) => x.result === 'PASSED').length,
      reserve: r.filter((x) => x.result === 'RESERVE').length,
      failed: r.filter((x) => x.result === 'FAILED').length,
    };
  });

  protected confirmOf(no: string): string | null {
    return this.store.db().confirms.find((c) => c.application_no === no)?.status ?? null;
  }

  protected async setSeats(key: string, field: 'passed' | 'reserve', raw: string): Promise<void> {
    const value = Math.max(0, Math.floor(Number(raw) || 0));
    await this.store.mutate(['settings'], (db) => {
      db.settings.seats[key] = { ...ops.seatsFor(db, key), [field]: value };
    });
    toast.info('บันทึกจำนวนรับแล้ว กด "คำนวณผลการคัดเลือก" เพื่ออัปเดตผล');
  }

  protected async compute(): Promise<void> {
    const n = await this.store.mutate(['results'], (db) => ops.computeResults(db));
    toast.success(`คำนวณผลการคัดเลือก ${n} คน`);
  }

  protected toggleChannel(c: NotifyChannel, on: boolean): void {
    this.channels.update((list) => (on ? [...new Set([...list, c])] : list.filter((x) => x !== c)));
  }

  protected async announce(): Promise<void> {
    const n = await this.store.mutate(['results', 'confirms', 'notifications'], (db) =>
      ops.announceResults(db, this.channels(), this.store.now()),
    );
    this.announceOpen.set(false);
    toast.success(`ประกาศผล ${n} รายการ`, { description: `ส่งแจ้งเตือนผ่าน ${this.channels().map((c) => NOTIFY_CHANNEL_LABEL[c]).join(', ')}` });
  }

  protected async promote(key: string): Promise<void> {
    const no = await this.store.mutate(['results', 'confirms', 'notifications'], (db) =>
      ops.promoteReserve(db, key, this.channels(), this.store.now()),
    );
    if (no) toast.success(`เลื่อน ${no} จากสำรองเป็นผ่านการคัดเลือก`);
    else toast.info('ไม่มีผู้สมัครสำรองในกลุ่มนี้');
  }
}
