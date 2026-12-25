import { computed, inject, Injectable, signal } from '@angular/core';
import { WindowService } from './window.service';
import { I18nService } from './i18n.service';

export interface AppUpdateStatusPayload {
  type:
    | 'initialized'
    | 'checking-for-update'
    | 'update-available'
    | 'download-progress'
    | 'update-downloaded'
    | 'update-not-available'
    | 'error';
  version?: string;
  percent?: number;
  transferred?: number;
  total?: number;
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly winSrv = inject(WindowService);
  private readonly i18n = inject(I18nService);

  private readonly statusType = signal<AppUpdateStatusPayload['type'] | 'idle'>('idle');
  readonly isDownloading = signal(false);
  readonly downloadPercent = signal(0);
  readonly isUpdateDownloaded = signal(false);
  readonly updateVersion = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly statusLabel = computed<string>(() => {
    switch (this.statusType()) {
      case 'initialized':
      case 'checking-for-update':
        return this.i18n.t('settings.updates.checking');
      case 'update-available': {
        const version = this.updateVersion();
        return version
          ? this.i18n.t('settings.updates.downloadingVersion', { version })
          : this.i18n.t('settings.updates.downloadingGeneric');
      }
      case 'download-progress':
        return this.i18n.t('settings.updates.downloading', {
          percent: this.downloadPercent(),
        });
      case 'update-downloaded':
        return this.i18n.t('settings.updates.downloaded');
      case 'update-not-available':
        return this.i18n.t('settings.updates.upToDate');
      case 'error':
        return this.i18n.t('settings.updates.error');
      case 'idle':
      default:
        return this.i18n.t('settings.updates.checkUpdates');
    }
  });

  constructor() {
    this.init();
  }

  private init() {
    const electron = this.winSrv.electronContext;

    // Check if there is an existing update status already recorded by Electron
    electron.getAppUpdateStatus?.().then((status: AppUpdateStatusPayload | null) => {
      if (status) {
        this.handleStatus(status);
      }
    });

    electron.onAppUpdateStatus((status: AppUpdateStatusPayload) => {
      this.handleStatus(status);
    });
  }

  handleStatus(status: AppUpdateStatusPayload) {
    if (!status?.type) return;

    switch (status.type) {
      case 'initialized':
      case 'checking-for-update':
        this.statusType.set(status.type);
        this.isDownloading.set(true);
        this.errorMessage.set(null);
        break;

      case 'update-available':
        this.statusType.set('update-available');
        this.isDownloading.set(true);
        this.errorMessage.set(null);
        if (status.version) {
          this.updateVersion.set(status.version);
        }
        break;

      case 'download-progress': {
        this.statusType.set('download-progress');
        this.isDownloading.set(true);
        this.errorMessage.set(null);
        const pct = status.percent ?? 0;
        this.downloadPercent.set(pct);
        break;
      }

      case 'update-downloaded':
        this.statusType.set('update-downloaded');
        this.isDownloading.set(false);
        this.isUpdateDownloaded.set(true);
        this.downloadPercent.set(100);
        this.errorMessage.set(null);
        if (status.version) {
          this.updateVersion.set(status.version);
        }
        break;

      case 'update-not-available':
        this.statusType.set('update-not-available');
        this.isDownloading.set(false);
        this.isUpdateDownloaded.set(false);
        this.downloadPercent.set(0);
        this.errorMessage.set(null);
        break;

      case 'error':
        this.statusType.set('error');
        this.isDownloading.set(false);
        this.downloadPercent.set(0);
        this.errorMessage.set(status.message ?? this.i18n.t('settings.updates.error'));
        break;
    }
  }

  checkForUpdates() {
    this.statusType.set('checking-for-update');
    this.isDownloading.set(true);
    this.winSrv.electronContext.checkForAppUpdates();
  }

  quitAndInstall() {
    this.winSrv.electronContext.quitAndInstallUpdate?.();
  }
}
