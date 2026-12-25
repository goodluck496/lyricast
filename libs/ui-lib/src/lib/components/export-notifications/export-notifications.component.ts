import { AsyncPipe, NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmPopupModule } from 'primeng/confirmpopup';
import { ProgressBarModule } from 'primeng/progressbar';
import { TagModule } from 'primeng/tag';
import {
  ExportJobView,
  ExportJobsService,
} from '@lyri-cast/shared-browser/data-access/dictionaries';
import { I18nService, TranslatePipe } from '@lyri-cast/common-browser';

@Component({
  selector: 'lyri-export-notifications',
  standalone: true,
  imports: [
    AsyncPipe,
    NgClass,
    ProgressBarModule,
    ButtonModule,
    TagModule,
    ConfirmPopupModule,
    TranslatePipe,
  ],
  templateUrl: './export-notifications.component.html',
  styleUrl: './export-notifications.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ConfirmationService],
})
export class ExportNotificationsComponent {
  private readonly exportService = inject(ExportJobsService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly i18n = inject(I18nService);

  readonly jobs$ = this.exportService.jobsObservable;

  formatLabel(job: ExportJobView): string {
    const base = job.format === 'json' ? 'JSON' : 'SQLite';
    return job.label ? `${base} — ${job.label}` : base;
  }

  statusSeverity(job: ExportJobView): 'info' | 'success' | 'danger' | 'warn' {
    if (job.status === 'done') return 'success';
    if (job.status === 'failed' || job.status === 'cancelled') return 'danger';
    if (job.status === 'pending') return 'warn';
    return 'info';
  }

  statusLabel(job: ExportJobView): string {
    switch (job.status) {
      case 'pending':
        return this.i18n.t('exportNotifications.pending');
      case 'running':
        return this.i18n.t('exportNotifications.running');
      case 'done':
        return this.i18n.t('exportNotifications.done');
      case 'failed':
        return this.i18n.t('exportNotifications.failed');
      case 'cancelled':
        return this.i18n.t('exportNotifications.cancelled');
      default:
        return job.status;
    }
  }

  progressStyles(job: ExportJobView) {
    const styles: Record<string, string> = { height: '20px' };
    if (job.status === 'cancelled') {
      styles['--p-progressbar-value-bg'] = 'var(--red-500, #d32f2f)';
    } else if (job.status === 'failed') {
      styles['--p-progressbar-value-bg'] = 'var(--red-600, #c62828)';
    }
    return styles;
  }

  progressClass(job: ExportJobView): string {
    return `export-card__progress export-card__progress--${job.status}`;
  }

  onDownload(job: ExportJobView) {
    this.exportService.openDownload(job.jobId);
  }

  onClose(event: Event, job: ExportJobView) {
    if (
      job.status === 'done' ||
      job.status === 'failed' ||
      job.status === 'cancelled'
    ) {
      this.exportService.removeJob(job.jobId);
      return;
    }

    this.confirmationService.confirm({
      target: event.currentTarget as HTMLElement,
      message: this.i18n.t('exportNotifications.confirmStop'),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: this.i18n.t('exportNotifications.confirmStopAccept'),
      rejectLabel: this.i18n.t('common.cancel'),
      accept: () => this.exportService.cancel(job.jobId),
    });
  }
}
