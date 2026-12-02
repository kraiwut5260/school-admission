import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { HlmCardImports } from '@spartan-ng/helm/card';

@Component({
  selector: 'app-stat-card',
  imports: [NgIcon, DecimalPipe, ...HlmCardImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div hlmCard size="sm">
      <div hlmCardContent class="flex items-center gap-4">
        <div class="flex size-11 shrink-0 items-center justify-center rounded-lg" [class]="iconClass()">
          <ng-icon [name]="icon()" class="text-xl" />
        </div>
        <div class="min-w-0">
          <p class="text-muted-foreground truncate text-xs">{{ label() }}</p>
          <p class="text-2xl font-semibold tabular-nums">{{ value() | number }}</p>
          @if (hint()) {
            <p class="text-muted-foreground text-xs">{{ hint() }}</p>
          }
        </div>
      </div>
    </div>
  `,
})
export class StatCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  readonly icon = input.required<string>();
  readonly hint = input<string>('');
  readonly iconClass = input('bg-primary/10 text-primary');
}
