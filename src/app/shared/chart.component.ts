import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  OnDestroy,
  viewChild,
} from '@angular/core';
import { Chart, type ChartConfiguration, registerables } from 'chart.js';

Chart.register(...registerables);
Chart.defaults.font.family = '"Noto Sans Thai", system-ui, sans-serif';

@Component({
  selector: 'app-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block w-full' },
  template: `<canvas #canvas></canvas>`,
})
export class ChartComponent implements OnDestroy {
  readonly config = input.required<ChartConfiguration>();
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private chart?: Chart;
  private chartType?: string;
  private rendered = false;

  constructor() {
    afterNextRender(() => {
      this.rendered = true;
      this.render(this.config());
    });
    effect(() => {
      const config = this.config();
      if (this.rendered) this.render(config);
    });
  }

  private render(config: ChartConfiguration): void {
    if (this.chart && this.chartType === config.type) {
      this.chart.data = config.data;
      this.chart.options = { responsive: true, maintainAspectRatio: false, ...config.options };
      this.chart.update();
      return;
    }
    this.chart?.destroy();
    this.chartType = config.type;
    this.chart = new Chart(this.canvas().nativeElement, {
      ...config,
      options: { responsive: true, maintainAspectRatio: false, ...config.options },
    });
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }
}
