import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AdmissionStore } from '../core/admission-store';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-muted/30 flex min-h-screen flex-col">
      <header class="bg-background/90 sticky top-0 z-30 border-b backdrop-blur">
        <div class="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <a routerLink="/" class="flex items-center gap-2 font-semibold">
            <span class="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-lg">
              <ng-icon name="lucideSchool" class="text-lg" />
            </span>
            <span class="leading-tight">
              โรงเรียนตัวอย่างวิทยา
              <span class="text-muted-foreground block text-xs font-normal">
                รับสมัครนักเรียน ปีการศึกษา {{ store.settings().academic_year }}
              </span>
            </span>
          </a>
          <nav class="ml-auto hidden items-center gap-1 md:flex">
            @for (item of nav; track item.path) {
              <a
                hlmBtn
                variant="ghost"
                size="sm"
                [routerLink]="item.path"
                routerLinkActive="bg-muted text-foreground"
                [routerLinkActiveOptions]="{ exact: item.path === '/' }"
              >
                <ng-icon [name]="item.icon" />
                {{ item.label }}
              </a>
            }
            <a hlmBtn variant="outline" size="sm" routerLink="/admin">
              <ng-icon name="lucideLogIn" />
              เจ้าหน้าที่
            </a>
          </nav>
          <button hlmBtn variant="ghost" size="icon" class="ml-auto md:hidden" (click)="menuOpen.set(!menuOpen())">
            <ng-icon name="lucideMenu" />
          </button>
        </div>
        @if (menuOpen()) {
          <nav class="flex flex-col gap-1 border-t p-2 md:hidden">
            @for (item of nav; track item.path) {
              <a hlmBtn variant="ghost" class="justify-start" [routerLink]="item.path" (click)="menuOpen.set(false)">
                <ng-icon [name]="item.icon" />
                {{ item.label }}
              </a>
            }
            <a hlmBtn variant="ghost" class="justify-start" routerLink="/admin" (click)="menuOpen.set(false)">
              <ng-icon name="lucideLogIn" />
              เจ้าหน้าที่
            </a>
          </nav>
        }
      </header>
      <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <router-outlet />
      </main>
      <footer class="text-muted-foreground border-t py-6 text-center text-xs">
        โรงเรียนตัวอย่างวิทยา · ระบบรับสมัครนักเรียนออนไลน์ · โทร 02-000-0000
      </footer>
    </div>
  `,
})
export class PublicLayout {
  protected readonly store = inject(AdmissionStore);
  protected readonly menuOpen = signal(false);
  protected readonly nav = [
    { path: '/', label: 'หน้าแรก', icon: 'lucideHouse' },
    { path: '/apply', label: 'สมัครเรียน', icon: 'lucideUserPlus' },
    { path: '/status', label: 'ตรวจสอบสถานะ', icon: 'lucideSearch' },
    { path: '/results', label: 'ประกาศผล', icon: 'lucideMegaphone' },
  ];
}
