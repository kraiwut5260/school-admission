import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AcademicService } from '../core/academic/academic.service';
import { AdmissionStore } from '../core/admission-store';
import { FinanceService } from '../core/finance/finance.service';
import { FINANCE_ROLES } from '../core/finance/master';
import { RegistryService } from '../core/registry.service';
import { UI } from '../shared/ui';

interface NavItem {
  path: string;
  label: string;
  icon: string;
  badge?: () => number;
}

type ModuleKey = 'admission' | 'registry' | 'academic' | 'finance';

interface NavGroup {
  title: string;
  module: ModuleKey;
  items: NavItem[];
}

const MODULES: { key: ModuleKey; label: string; icon: string; home: string }[] = [
  { key: 'admission', label: 'รับสมัคร', icon: 'lucideClipboardList', home: '/admin/dashboard' },
  { key: 'registry', label: 'ทะเบียน', icon: 'lucideGraduationCap', home: '/admin/registry' },
  { key: 'academic', label: 'วิชาการ', icon: 'lucideBookOpen', home: '/admin/academic/reports' },
  { key: 'finance', label: 'การเงิน', icon: 'lucideWallet', home: '/admin/finance/dashboard' },
];

const HEADER_USER: Record<ModuleKey, string> = {
  admission: 'เจ้าหน้าที่ฝ่ายทะเบียน',
  registry: 'เจ้าหน้าที่ฝ่ายทะเบียน',
  academic: 'เจ้าหน้าที่ฝ่ายวิชาการ',
  finance: 'เจ้าหน้าที่การเงิน',
};

const REGISTRY_PATHS = ['/admin/registry', '/admin/students', '/admin/classrooms', '/admin/promotion', '/admin/student-status', '/admin/certificates', '/admin/registry-masters'];

function moduleOf(url: string): ModuleKey {
  if (url.startsWith('/admin/academic')) return 'academic';
  if (url.startsWith('/admin/finance')) return 'finance';
  return REGISTRY_PATHS.some((p) => url.startsWith(p)) ? 'registry' : 'admission';
}

@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-muted/30 flex min-h-screen">
      <aside
        class="bg-sidebar text-sidebar-foreground no-print fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r transition-transform lg:translate-x-0"
        [class.-translate-x-full]="!sidebarOpen()"
      >
        <div class="flex h-16 items-center gap-2 border-b px-4">
          <span class="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg">
            <ng-icon name="lucideSchool" />
          </span>
          <div class="leading-tight">
            <p class="text-sm font-semibold">ระบบบริหารโรงเรียน</p>
            <p class="text-muted-foreground text-xs">รับสมัคร {{ store.settings().academic_year }} · ภาคเรียน {{ registry.term()?.semester }}/{{ registry.currentYear() }}</p>
          </div>
        </div>
        <div class="grid grid-cols-4 gap-1 border-b p-2">
          @for (m of modules; track m.key) {
            <button
              type="button"
              class="flex flex-col items-center gap-0.5 rounded-md px-1 py-1.5 text-xs transition"
              [class]="module() === m.key ? 'bg-primary text-primary-foreground' : 'hover:bg-sidebar-accent text-muted-foreground'"
              (click)="module.set(m.key)"
            >
              <ng-icon [name]="m.icon" class="text-base" />
              {{ m.label }}
            </button>
          }
        </div>
        <nav class="flex-1 space-y-4 overflow-y-auto p-3">
          @for (group of visibleGroups(); track group.title) {
            <div>
              <p class="text-muted-foreground px-2 pb-1 text-xs font-medium">{{ group.title }}</p>
              @for (item of group.items; track item.path) {
                <a
                  [routerLink]="item.path"
                  routerLinkActive="bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                  class="hover:bg-sidebar-accent/70 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm"
                  (click)="sidebarOpen.set(false)"
                >
                  <ng-icon [name]="item.icon" class="text-base" />
                  <span class="flex-1">{{ item.label }}</span>
                  @if (item.badge && item.badge() > 0) {
                    <span class="rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{{ item.badge() }}</span>
                  }
                </a>
              }
            </div>
          }
        </nav>
        <div class="border-t p-3">
          <a hlmBtn variant="outline" size="sm" class="w-full" routerLink="/">
            <ng-icon name="lucideGlobe" />
            ไปหน้าเว็บไซต์รับสมัคร
          </a>
        </div>
      </aside>
      @if (sidebarOpen()) {
        <div class="fixed inset-0 z-30 bg-black/40 lg:hidden" (click)="sidebarOpen.set(false)"></div>
      }
      <div class="flex min-w-0 flex-1 flex-col lg:pl-64 print:!pl-0">
        <header class="bg-background/90 no-print sticky top-0 z-20 flex h-16 items-center gap-3 border-b px-4 backdrop-blur">
          <button hlmBtn variant="ghost" size="icon" class="lg:hidden" (click)="sidebarOpen.set(true)">
            <ng-icon name="lucideMenu" />
          </button>
          <div class="text-muted-foreground flex items-center gap-2 text-sm">
            <span class="relative flex size-2">
              <span class="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
              <span class="relative inline-flex size-2 rounded-full bg-emerald-500"></span>
            </span>
            ข้อมูล Real-Time
          </div>
          <div class="ml-auto flex items-center gap-2">
            @if (routeModule() === 'finance' && finance.store.ready()) {
              <label class="hidden items-center gap-2 text-xs sm:flex">
                <span class="text-muted-foreground">สิทธิ์</span>
                <select class="bg-background h-8 rounded-md border px-2 text-sm" [value]="finance.role()" (change)="finance.role.set($any($event.target).value)">
                  @for (r of financeRoles; track r.value) {
                    <option [value]="r.value">{{ r.label }}</option>
                  }
                </select>
              </label>
            }
            <hlm-avatar class="size-8">
              <span hlmAvatarFallback>จน</span>
            </hlm-avatar>
            <div class="hidden text-sm leading-tight sm:block">
              <p class="font-medium">{{ headerUser[routeModule()] }}</p>
              <p class="text-muted-foreground text-xs">admin&#64;school.ac.th</p>
            </div>
          </div>
        </header>
        <main class="relative flex-1 p-4 md:p-6">
          @if (routeModule() === 'academic' && !academic.store.ready()) {
            <div class="bg-background/80 absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 text-sm backdrop-blur-sm">
              <hlm-spinner />
              กำลังโหลดข้อมูลการเรียนการสอน…
            </div>
          }
          @if (routeModule() === 'finance' && !finance.store.ready()) {
            <div class="bg-background/80 absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 text-sm backdrop-blur-sm">
              <hlm-spinner />
              กำลังโหลดข้อมูลการเงินและบัญชี…
            </div>
          }
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class AdminLayout {
  protected readonly store = inject(AdmissionStore);
  protected readonly registry = inject(RegistryService);
  protected readonly academic = inject(AcademicService);
  protected readonly finance = inject(FinanceService);
  protected readonly financeRoles = FINANCE_ROLES;
  protected readonly sidebarOpen = signal(false);
  protected readonly modules = MODULES;
  protected readonly headerUser = HEADER_USER;

  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly routeModule = computed(() => moduleOf(this.url()));
  /** Module whose menu is shown; follows navigation but can be switched to browse another module. */
  protected readonly module = linkedSignal(() => this.routeModule());
  protected readonly visibleGroups = computed(() => this.groups.filter((g) => g.module === this.module()));

  private readonly conflictCount = computed(() => (this.academic.store.ready() ? this.academic.conflicts().length : 0));

  private readonly pendingPayments = computed(
    () => this.store.db().payments.filter((p) => p.status === 'WAITING_VERIFY').length,
  );
  private readonly pendingEligibility = computed(
    () =>
      this.store
        .applicants()
        .filter((a) => a.eligibility_status === 'PENDING' && this.store.stageMap().get(a.application_no) === 'PAID')
        .length,
  );
  private readonly pendingEnroll = computed(() => {
    const db = this.store.db();
    return db.confirms.filter(
      (c) => c.status === 'CONFIRMED' && !db.students.some((s) => s.application_no === c.application_no),
    ).length;
  });
  private readonly unassigned = computed(() => this.registry.unassignedCount());
  private readonly draftExpenses = computed(() =>
    this.finance.store.ready() ? this.finance.db().expenses.filter((e) => e.status === 'DRAFT' || e.status === 'HEAD' || e.status === 'FINANCE').length : 0,
  );
  private readonly pendingSlips = computed(() => (this.finance.store.ready() ? this.finance.db().slips.filter((s) => s.status === 'PENDING').length : 0));
  private readonly pendingRefunds = computed(() =>
    this.finance.store.ready() ? this.finance.db().refunds.filter((r) => r.status === 'REQUESTED' || r.status === 'APPROVED').length : 0,
  );
  private readonly overdueInvoices = computed(() => (this.finance.store.ready() ? this.finance.openInvoices().filter((i) => i.overdueDays > 0).length : 0));

  protected readonly groups: NavGroup[] = [
    {
      title: 'ภาพรวม',
      module: 'admission',
      items: [{ path: '/admin/dashboard', label: 'Dashboard ผู้บริหาร', icon: 'lucideLayoutDashboard' }],
    },
    {
      title: 'รับสมัคร',
      module: 'admission',
      items: [
        { path: '/admin/applicants', label: 'ผู้สมัคร', icon: 'lucideUsers' },
        { path: '/admin/payments', label: 'ชำระเงินค่าสมัคร', icon: 'lucideCreditCard', badge: this.pendingPayments },
        { path: '/admin/eligibility', label: 'ตรวจสอบคุณสมบัติ', icon: 'lucideShieldCheck', badge: this.pendingEligibility },
      ],
    },
    {
      title: 'สอบคัดเลือก',
      module: 'admission',
      items: [
        { path: '/admin/exams', label: 'จัดสนามสอบ / บัตรสอบ', icon: 'lucideCalendarDays' },
        { path: '/admin/scores', label: 'บันทึกคะแนนสอบ', icon: 'lucidePencilLine' },
        { path: '/admin/results', label: 'ประกาศผล', icon: 'lucideMegaphone' },
      ],
    },
    {
      title: 'หลังประกาศผล',
      module: 'admission',
      items: [
        { path: '/admin/confirmations', label: 'ยืนยันสิทธิ์', icon: 'lucideBadgeCheck' },
        { path: '/admin/enrollment', label: 'มอบตัวนักเรียนใหม่', icon: 'lucideUserCheck', badge: this.pendingEnroll },
      ],
    },
    {
      title: 'ทะเบียนนักเรียน',
      module: 'registry',
      items: [
        { path: '/admin/registry', label: 'ภาพรวมทะเบียน', icon: 'lucideChartColumn' },
        { path: '/admin/students', label: 'ข้อมูลนักเรียน', icon: 'lucideGraduationCap' },
        { path: '/admin/classrooms', label: 'จัดการห้องเรียน', icon: 'lucideDoorOpen', badge: this.unassigned },
        { path: '/admin/promotion', label: 'เลื่อนชั้นประจำปี', icon: 'lucideTrendingUp' },
        { path: '/admin/student-status', label: 'สถานภาพนักเรียน', icon: 'lucideHistory' },
        { path: '/admin/certificates', label: 'ออกเอกสารทะเบียน', icon: 'lucideFileBadge' },
      ],
    },
    {
      title: 'ข้อมูลพื้นฐาน',
      module: 'registry',
      items: [{ path: '/admin/registry-masters', label: 'ข้อมูลพื้นฐานทะเบียน', icon: 'lucideDatabase' }],
    },
    {
      title: 'ระบบ',
      module: 'admission',
      items: [{ path: '/admin/settings', label: 'ตั้งค่าระบบ / ข้อมูลตัวอย่าง', icon: 'lucideSettings' }],
    },
    {
      title: 'ข้อมูลหลักวิชาการ',
      module: 'academic',
      items: [
        { path: '/admin/academic/years', label: 'ปีการศึกษา', icon: 'lucideCalendarRange' },
        { path: '/admin/academic/semesters', label: 'ภาคเรียน', icon: 'lucideCalendarDays' },
        { path: '/admin/academic/curricula', label: 'หลักสูตร', icon: 'lucideLibraryBig' },
        { path: '/admin/academic/subjects', label: 'รายวิชา', icon: 'lucideBookOpen' },
        { path: '/admin/academic/grade-levels', label: 'ระดับชั้น', icon: 'lucideLayers' },
        { path: '/admin/academic/rooms', label: 'ห้องเรียน / สถานที่', icon: 'lucideBuilding2' },
      ],
    },
    {
      title: 'จัดการเรียนการสอน',
      module: 'academic',
      items: [
        { path: '/admin/academic/sections', label: 'เปิดรายวิชา', icon: 'lucideBookCopy' },
        { path: '/admin/academic/teachers', label: 'จัดครูผู้สอน', icon: 'lucideUserCog' },
        { path: '/admin/academic/enrollments', label: 'จัดนักเรียนเข้ารายวิชา', icon: 'lucideUserPlus' },
        { path: '/admin/academic/schedule', label: 'จัดตารางเรียน', icon: 'lucideCalendarClock' },
        { path: '/admin/academic/conflicts', label: 'ตรวจสอบตารางชน', icon: 'lucideTriangleAlert', badge: this.conflictCount },
      ],
    },
    {
      title: 'การเรียนการสอน',
      module: 'academic',
      items: [
        { path: '/admin/academic/teaching', label: 'การเรียนการสอน', icon: 'lucidePresentation' },
        { path: '/admin/academic/attendance', label: 'การเข้าเรียน', icon: 'lucideClipboardCheck' },
        { path: '/admin/academic/assignments', label: 'การบ้าน', icon: 'lucideNotebookPen' },
        { path: '/admin/academic/assessments', label: 'การสอบ', icon: 'lucideFileCheck' },
        { path: '/admin/academic/scores', label: 'คะแนน', icon: 'lucideCalculator' },
        { path: '/admin/academic/grades', label: 'ผลการเรียน', icon: 'lucideAward' },
        { path: '/admin/academic/reports', label: 'รายงาน', icon: 'lucideChartColumn' },
      ],
    },
    {
      title: 'ภาพรวม',
      module: 'finance',
      items: [
        { path: '/admin/finance/dashboard', label: 'Dashboard การเงิน', icon: 'lucideLayoutDashboard' },
        { path: '/admin/finance/fiscal-years', label: 'ปีงบประมาณ / ปิดงวด', icon: 'lucideCalendarRange' },
      ],
    },
    {
      title: 'รายรับ',
      module: 'finance',
      items: [
        { path: '/admin/finance/fee-types', label: 'ประเภทค่าธรรมเนียม', icon: 'lucideCoins' },
        { path: '/admin/finance/student-fees', label: 'ค่าเล่าเรียน', icon: 'lucideFilePlus' },
        { path: '/admin/finance/invoices', label: 'ใบแจ้งหนี้', icon: 'lucideReceiptText' },
        { path: '/admin/finance/payments', label: 'การรับชำระเงิน', icon: 'lucideHandCoins' },
        { path: '/admin/finance/slips', label: 'ตรวจสอบสลิป', icon: 'lucideUpload', badge: this.pendingSlips },
        { path: '/admin/finance/refunds', label: 'คืนเงิน', icon: 'lucideUndo2', badge: this.pendingRefunds },
        { path: '/admin/finance/scholarships', label: 'ทุนการศึกษา', icon: 'lucideGift' },
        { path: '/admin/finance/discounts', label: 'ส่วนลด', icon: 'lucideBadgePercent' },
        { path: '/admin/finance/other-income', label: 'รายรับอื่น', icon: 'lucideArrowDownLeft' },
      ],
    },
    {
      title: 'รายจ่ายและหนี้',
      module: 'finance',
      items: [
        { path: '/admin/finance/expenses', label: 'รายจ่าย', icon: 'lucideArrowUpRight', badge: this.draftExpenses },
        { path: '/admin/finance/vouchers', label: 'ใบสำคัญจ่าย', icon: 'lucideReceipt' },
        { path: '/admin/finance/petty', label: 'เงินสดย่อย', icon: 'lucideBanknote' },
        { path: '/admin/finance/payables', label: 'เจ้าหนี้', icon: 'lucideTruck' },
        { path: '/admin/finance/receivables', label: 'ลูกหนี้', icon: 'lucideWalletCards', badge: this.overdueInvoices },
        { path: '/admin/finance/budgets', label: 'งบประมาณ', icon: 'lucidePiggyBank' },
        { path: '/admin/finance/budget-requests', label: 'ขอใช้งบประมาณ', icon: 'lucideFilePlus' },
      ],
    },
    {
      title: 'บัญชี',
      module: 'finance',
      items: [
        { path: '/admin/finance/ledger', label: 'บัญชีแยกประเภท', icon: 'lucideBookKey' },
        { path: '/admin/finance/journals', label: 'สมุดรายวัน', icon: 'lucideNotebookTabs' },
        { path: '/admin/finance/trial-balance', label: 'งบทดลอง', icon: 'lucideScale' },
        { path: '/admin/finance/income-statement', label: 'งบกำไรขาดทุน', icon: 'lucideTrendingUp' },
        { path: '/admin/finance/balance-sheet', label: 'งบดุล', icon: 'lucideLandmark' },
        { path: '/admin/finance/cash-flow', label: 'งบกระแสเงินสด', icon: 'lucideTrendingUp' },
      ],
    },
    {
      title: 'บุคลากรและรายงาน',
      module: 'finance',
      items: [
        { path: '/admin/finance/payroll', label: 'เงินเดือน', icon: 'lucideBriefcase' },
        { path: '/admin/finance/tax', label: 'ภาษี', icon: 'lucideFileSpreadsheet' },
        { path: '/admin/finance/reports', label: 'รายงาน', icon: 'lucideChartColumn' },
        { path: '/admin/finance/notices', label: 'แจ้งเตือน / Audit', icon: 'lucideBell' },
      ],
    },
  ];
}
