import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { MonthlyBackgroundComponent } from '../monthly-background/monthly-background.component';
import { MonthlyAppearanceService } from '../monthly-background/monthly-appearance.service';
import { StartupReadinessService } from '../../startup/startup-readiness.service';
import { TranslatePipe } from '@lyri-cast/common-browser';
import { ButtonDirective } from 'primeng/button';


@Component({
  selector: 'lyri-splash-screen',
  standalone: true,
  imports: [MonthlyBackgroundComponent, ButtonDirective, TranslatePipe],
  templateUrl: './splash-screen.component.html',
  styleUrl: './splash-screen.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SplashScreenComponent {
  protected readonly appearance = inject(MonthlyAppearanceService);
  protected readonly startup = inject(StartupReadinessService);
}
