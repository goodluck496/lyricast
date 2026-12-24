import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MonthlyAppearanceService } from './monthly-appearance.service';

@Component({
  selector: 'lyri-monthly-background',
  standalone: true,
  template: `
    <div class="monthly-image monthly-image--preview"
      [class.monthly-image--hidden]="appearance.fullImageReady()"
      [style.background-image]="'url(' + appearance.preview + ')'" ></div>
    <div class="monthly-image monthly-image--full"
      [class.monthly-image--ready]="appearance.fullImageReady()"></div>
  `,
  styleUrl: './monthly-background.component.scss',
  host: {
    'aria-hidden': 'true',
    '[style.--monthly-position]': 'appearance.current.position',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MonthlyBackgroundComponent {
  protected readonly appearance = inject(MonthlyAppearanceService);
}
