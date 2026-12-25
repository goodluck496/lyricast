import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationStart, RouteReuseStrategy, Router } from '@angular/router';
import {
  AmbientBackgroundManager,
  AmbientBackgroundPresetId,
  AppLanguage,
  AppLanguageOption,
  AppUpdateService,
  AuthStorageService,
  I18nService,
  SettingsService,
  TranslatePipe,
  UserSettingsService,
  WindowService,
} from '@lyri-cast/common-browser';
import {
  AppDisplay,
  AppWindowTypes,
  NDI_PROFILES,
  NDI_RESOLUTIONS,
  NdiResolution,
  ndiFps,
  OutputChannelConfig,
  OutputRole,
  OutputTargetType,
} from '@lyri-cast/common-electron';
import { ButtonDirective } from 'primeng/button';
import { ConfirmationService } from 'primeng/api';
import { Observable, filter } from 'rxjs';
import { DividerModule } from 'primeng/divider';
import { AssetManagementComponent } from '@lyri-cast/asset-management';
import { TabsModule } from 'primeng/tabs';
import { ToggleButtonModule } from 'primeng/togglebutton';
import { SelectModule } from 'primeng/select';
import { FloatLabelModule } from 'primeng/floatlabel';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SnowfallManager } from '../../../services/common/snowfall.service';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { Card } from 'primeng/card';
import { TableModule } from 'primeng/table';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { SliderModule } from 'primeng/slider';
import { DialogModule } from 'primeng/dialog';
import { SongDictionariesManagerComponent } from '../../components/song-dictionaries-manager/song-dictionaries-manager.component';
import { BibleDictionariesManagerComponent } from '../../components/bible-dictionaries-manager/bible-dictionaries-manager.component';

@Component({
  selector: 'lyri-settings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonDirective,
    DividerModule,
    AssetManagementComponent,
    TabsModule,
    ToggleButtonModule,
    SelectModule,
    FloatLabelModule,
    ToggleSwitch,
    Card,
    TableModule,
    InputTextModule,
    TagModule,
    TooltipModule,
    DialogModule,
    SliderModule,
    TranslatePipe,
    SongDictionariesManagerComponent,
    BibleDictionariesManagerComponent,
  ],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent implements OnInit, OnDestroy {
  cdr = inject(ChangeDetectorRef);
  destroyRef = inject(DestroyRef);
  settingsSrv = inject(SettingsService);
  windowSrv = inject(WindowService);
  userSettings = inject(UserSettingsService);
  snowfall = inject(SnowfallManager);
  ambientBackground = inject(AmbientBackgroundManager);
  routeReuse = inject(RouteReuseStrategy);
  router = inject(Router);
  confirmSrv = inject(ConfirmationService);
  readonly authStorage = inject(AuthStorageService);
  readonly appUpdateService = inject(AppUpdateService);
  readonly i18n = inject(I18nService);

  readonly languageOptions: AppLanguageOption[] = [...this.i18n.languages];
  readonly selectedLanguageOption = computed(() =>
    this.languageOptions.find((option) => option.code === this.i18n.language())
  );
  readonly songsVersionHintParams = computed(() => ({
    songs: this.i18n.t('nav.songs'),
    songsNew: this.i18n.t('nav.songsNew'),
  }));

  constructor() {
    effect(() => {
      this.i18n.language();
      this.cdr.markForCheck();
    });
  }

  onLanguageChange(language: AppLanguage): void {
    void this.i18n.setLanguage(language);
    this.cdr.markForCheck();
  }

  activeTab = 0;
  isLoggingInGoogle = false;
  googleAuthError = '';

  get displays(): AppDisplay[] {
    return this.settingsSrv.displays;
  }
  channels: OutputChannelConfig[] = [];
  emulationMode = false;

  isNdiDialogVisible = false;
  selectedNdiChannel: OutputChannelConfig | null = null;
  ndiStreamName = '';
  ndiFps = 30;
  ndiResolution: NdiResolution = '1080p';
  ndiAdaptiveFps = false;
  ndiProfile: (typeof NDI_PROFILES)[number] | null = null;

  readonly ndiProfileOptions = computed(() => [
    ...NDI_PROFILES.map((profile) => ({
      label: `${profile.label} · ${profile.resolution} · ${profile.fps} FPS`,
      value: profile,
    })),
    { label: this.i18n.t('settings.displays.ndiDialog.customProfile'), value: null },
  ]);

  readonly ndiResolutionOptions = Object.entries(NDI_RESOLUTIONS).map(
    ([value, size]) => ({ value, label: `${value} (${size.width} × ${size.height})` })
  );

  onSelectNdiProfile(profile: typeof this.ndiProfile) {
    this.ndiProfile = profile;
    if (profile) {
      this.ndiFps = profile.fps;
      this.ndiResolution = profile.resolution;
    }
  }

  onOpenNdiSettings(channel: OutputChannelConfig) {
    this.selectedNdiChannel = channel;
    this.ndiStreamName = channel.ndiStreamName || `Lyricast-${channel.name}`;
    this.ndiFps = ndiFps(channel.ndiFps);
    this.ndiResolution = channel.ndiResolution || '1080p';
    this.ndiAdaptiveFps = channel.ndiAdaptiveFps === true;
    this.ndiProfile = NDI_PROFILES.find(
      (profile) => profile.resolution === this.ndiResolution && profile.fps === this.ndiFps
    ) ?? null;
    this.isNdiDialogVisible = true;
    this.cdr.markForCheck();
  }

  async onSaveNdiSettings() {
    if (!this.selectedNdiChannel) return;
    await this.settingsSrv.updateChannel(this.selectedNdiChannel.id, {
      ndiStreamName: this.ndiStreamName.trim(),
      ndiFps: this.ndiFps,
      ndiAdaptiveFps: this.ndiAdaptiveFps,
      ndiResolution: this.ndiResolution,
    });
    this.isNdiDialogVisible = false;
    this.selectedNdiChannel = null;
    this.cdr.markForCheck();
  }

  readonly roleOptions = computed<
    Array<{ label: string; value: OutputRole }>
  >(() => [
    { label: this.i18n.t('settings.displays.roles.main'), value: 'main' },
    { label: this.i18n.t('settings.displays.roles.stage'), value: 'stage' },
    {
      label: this.i18n.t('settings.displays.roles.secondaryBible'),
      value: 'secondary_bible',
    },
    {
      label: this.i18n.t('settings.displays.roles.lowerThird'),
      value: 'lower_third',
    },
  ]);

  get availableTargetTypeOptions(): Array<{
    label: string;
    value: OutputTargetType;
  }> {
    const base: Array<{ label: string; value: OutputTargetType }> = [
      { label: this.i18n.t('settings.displays.targets.display'), value: 'display' },
      { label: this.i18n.t('settings.displays.targets.ndi'), value: 'ndi' },
      { label: this.i18n.t('settings.displays.targets.obsWeb'), value: 'obs_web' },
    ];
    if (this.emulationMode) {
      base.push({
        label: this.i18n.t('settings.displays.targets.emulated'),
        value: 'emulated',
      });
    }
    return base;
  }

  get displaySelectOptions() {
    return this.displays.map((d, index) => ({
      label: `${d.label || this.i18n.t('settings.displays.screenFallback', { index: index + 1 })} (${d.bounds.width}x${d.bounds.height}${d.primary ? ' - ' + this.i18n.t('settings.displays.primarySuffix') : ''})`,
      value: d.id,
    }));
  }

  selectedDisplay$: Observable<AppDisplay | null> =
    this.settingsSrv.getDisplayForCasting();

  appVersion = '';
  updateInProgress = false;
  updatePercent = 0;
  updateLabel = '';
  private _updateHandler?: (s: any) => void;

  /**
   * Appearance settings
   */
  availableFonts: string[] = [
    'sans-serif',
    'Font-1',
    'Font-2',
    'Font-3',
    'Font-4',
    'Font-5',
  ];
  fontOptions = this.availableFonts.map((font) => ({
    label: font,
    value: font,
  }));
  selectedFont = 'sans-serif';
  isDarkTheme = true;
  snowEnabled = false;
  ambientBackgroundEnabled = false;
  ambientBackgroundPreset: AmbientBackgroundPresetId = 'aurora';
  ambientBackgroundPresetOptions = this.ambientBackground.presets.map((preset) => ({
    label: preset.label,
    value: preset.id,
    description: preset.description,
    swatches: preset.swatches,
  }));

  async ngOnInit() {
    this.router.events
      .pipe(
        filter((e): e is NavigationStart => e instanceof NavigationStart),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.confirmSrv.close();
      });

    const srv = await this.settingsSrv.init();
    this.channels = [...srv.getChannels()];
    this.emulationMode = srv.getEmulationMode();

    this.settingsSrv
      .getChannelsObservable()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((channels) => {
        this.channels = [...channels];
        this.cdr.markForCheck();
      });

    this.settingsSrv
      .getEmulationModeObservable()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((mode) => {
        this.emulationMode = mode;
        this.cdr.markForCheck();
      });

    // Текущая версия приложения
    try {
      this.appVersion = await this.windowSrv.electronContext.getAppVersion();
    } catch (e: any) {
      console.log('ERROR getAppVersion: ', e.message || e, '');
    }

    // Подписка на статусы обновления приложения
    this._updateHandler = (s: any) => {
      switch (s?.type) {
        case 'initialized':
        case 'checking-for-update':
          this.updateInProgress = true;
          this.updateLabel = this.i18n.t('settings.updates.checking');
          break;
        case 'update-available':
          this.updateInProgress = true;
          this.updateLabel = this.i18n.t('settings.updates.versionAvailable', {
            version: s.version ?? '',
          });
          break;
        case 'download-progress':
          this.updateInProgress = true;
          this.updatePercent = s.percent ?? 0;
          this.updateLabel = this.i18n.t('settings.updates.downloading', {
            percent: this.updatePercent,
          });
          break;
        case 'update-downloaded':
          this.updateInProgress = false;
          this.updatePercent = 100;
          this.updateLabel = this.i18n.t('settings.updates.downloaded');
          break;
        case 'update-not-available':
          this.updateInProgress = false;
          this.updatePercent = 0;
          this.updateLabel = this.i18n.t('settings.updates.upToDate');
          break;
        case 'error':
          this.updateInProgress = false;
          this.updateLabel = this.i18n.t('settings.updates.error');
          break;
      }
      this.cdr.detectChanges();
    };
    this.windowSrv.electronContext.onAppUpdateStatus(this._updateHandler);

    const loadedSettings = await this.userSettings.loadAndApplyAppearance();
    if (loadedSettings) {
      if (loadedSettings.theme === 'dark' || loadedSettings.theme === 'light') {
        this.isDarkTheme = loadedSettings.theme === 'dark';
      }

      if (
        loadedSettings.font &&
        this.availableFonts.includes(loadedSettings.font)
      ) {
        this.selectedFont = loadedSettings.font;
      }

      if (typeof loadedSettings.snowEnabled === 'boolean') {
        this.snowEnabled = loadedSettings.snowEnabled;
        this.snowfall.applyInitialEnabled(this.snowEnabled);
      }

      if (typeof loadedSettings.ambientBackgroundEnabled === 'boolean') {
        this.ambientBackgroundEnabled = loadedSettings.ambientBackgroundEnabled;
        this.ambientBackground.setEnabled(this.ambientBackgroundEnabled);
      }

      if (
        loadedSettings.ambientBackgroundPreset === 'aurora' ||
        loadedSettings.ambientBackgroundPreset === 'lagoon' ||
        loadedSettings.ambientBackgroundPreset === 'dusk'
      ) {
        this.ambientBackgroundPreset = loadedSettings.ambientBackgroundPreset;
        this.ambientBackground.setPreset(this.ambientBackgroundPreset);
      }
    }

    // Initialize appearance settings from localStorage or current DOM
    try {
      const storedTheme = localStorage.getItem('lyricast.theme');
      if (storedTheme === 'dark' || storedTheme === 'light') {
        this.isDarkTheme = storedTheme === 'dark';
      }

      const storedFont = localStorage.getItem('lyricast.font');
      if (storedFont && this.availableFonts.includes(storedFont)) {
        this.selectedFont = storedFont;
      }
    } catch {
      // localStorage may be unavailable in some environments; fall back to DOM detection
    }

    const html = document.documentElement;
    if (typeof this.isDarkTheme !== 'boolean') {
      this.isDarkTheme = html.classList.contains('my-app-dark');
    }

    if (!this.selectedFont) {
      const currentFont = getComputedStyle(document.body).fontFamily || '';
      const normalizedFont = currentFont.toLowerCase();
      if (normalizedFont.includes('cruinn')) {
        this.selectedFont = 'Cruinn';
      } else if (normalizedFont.includes('entropia')) {
        this.selectedFont = 'Entropia';
      } else if (normalizedFont.includes('share-tech-cyr')) {
        this.selectedFont = 'Share-Tech-CYR';
      } else {
        this.selectedFont = 'sans-serif';
      }
    }

    // Snowfall settings
    this.snowEnabled = this.snowfall.isEnabled();
    this.ambientBackgroundEnabled = this.ambientBackground.isEnabled();
    this.ambientBackgroundPreset = this.ambientBackground.presetId();

    // Apply detected or stored theme and font so UI is in sync immediately.
    // At this point dependent appearance toggles are already synchronized,
    // so snapshot persistence will not overwrite them with stale defaults.
    this.onThemeToggle(this.isDarkTheme);
    this.onFontChange(this.selectedFont);

    this.cdr.detectChanges();
  }

  onSnowToggle(enabled: boolean) {
    this.snowEnabled = enabled;
    this.snowfall.setEnabled(enabled);
    this.userSettings.saveAppearanceSnapshot({
      theme: this.isDarkTheme ? 'dark' : 'light',
      font: this.selectedFont,
      snowEnabled: this.snowEnabled,
      ambientBackgroundEnabled: this.ambientBackgroundEnabled,
      ambientBackgroundPreset: this.ambientBackgroundPreset,
    });
    this.cdr.detectChanges();
  }

  onAmbientBackgroundToggle(enabled: boolean) {
    this.ambientBackgroundEnabled = enabled;
    this.ambientBackground.setEnabled(enabled);
    this.persistAppearanceSettings();
  }

  onAmbientBackgroundPresetChange(presetId: AmbientBackgroundPresetId) {
    this.ambientBackgroundPreset = presetId;
    this.ambientBackground.setPreset(presetId);
    this.persistAppearanceSettings();
  }

  onSelectDisplay(display: AppDisplay) {
    this.settingsSrv.setDisplayForCasting(display);
  }

  async onToggleEmulationMode(enabled: boolean) {
    this.emulationMode = enabled;
    await this.settingsSrv.setEmulationMode(enabled);
  }

  async onToggleChannel(channel: OutputChannelConfig, enabled: boolean) {
    await this.settingsSrv.updateChannel(channel.id, { enabled });
  }

  async onToggleChannelAutoStart(channel: OutputChannelConfig, autoStart: boolean) {
    await this.settingsSrv.updateChannel(channel.id, { autoStart });
  }

  async onUpdateChannelRole(channel: OutputChannelConfig, role: OutputRole) {
    await this.settingsSrv.updateChannel(channel.id, { role });
  }

  async onUpdateChannelTarget(channel: OutputChannelConfig, targetType: OutputTargetType) {
    const patch: Partial<OutputChannelConfig> = { targetType };
    if (targetType === 'ndi') {
      if (!channel.ndiStreamName) {
        patch.ndiStreamName = `Lyricast-${channel.name || 'Screen'}`;
      }
      if (!channel.ndiFps) {
        patch.ndiFps = 30;
      }
      if (!channel.ndiResolution) {
        patch.ndiResolution = '1080p';
      }
    }
    await this.settingsSrv.updateChannel(channel.id, patch);
    this.cdr.markForCheck();
  }

  async onUpdateChannelDisplay(channel: OutputChannelConfig, displayId: number) {
    await this.settingsSrv.updateChannel(channel.id, { displayId });
  }

  async onUpdateChannelName(channel: OutputChannelConfig, name: string) {
    await this.settingsSrv.updateChannel(channel.id, { name });
  }

  async onAddChannel() {
    const nextIdx = this.channels.length + 1;
    const newId = `channel-${Date.now().toString(36)}`;
    await this.settingsSrv.addChannel({
      id: newId,
      name: this.i18n.t('settings.displays.defaultChannelName', { index: nextIdx }),
      role: 'stage',
      targetType: 'display',
      displayId: this.displays[0]?.id,
      enabled: true,
      autoStart: false,
    });
  }

  async onDeleteChannel(channel: OutputChannelConfig) {
    await this.settingsSrv.removeChannel(channel.id);
  }

  async onTestChannelWindow(channel: OutputChannelConfig) {
    if (channel.targetType === 'ndi') {
      await this.settingsSrv.startNdiChannel(channel);
      return;
    }
    const display = this.settingsSrv.getDisplayById(channel.displayId) || this.displays[0];
    const emulated = this.emulationMode || channel.targetType === 'emulated';
    await this.windowSrv.electronContext.openWindow({
      type: AppWindowTypes.CASTING,
      title: channel.name,
      channelId: channel.id,
      display,
      emulated,
    });
  }

  async onCloseChannelWindow(channel: OutputChannelConfig) {
    if (channel.targetType === 'ndi') {
      await this.settingsSrv.stopNdiChannel(channel.id);
      return;
    }
    if (this.windowSrv.electronContext.closeCastingWindow) {
      await this.windowSrv.electronContext.closeCastingWindow(channel.id);
    } else {
      await this.windowSrv.electronContext.closeWindow({
        type: AppWindowTypes.CASTING,
        channelId: channel.id,
      });
    }
  }

  onCheckUpdates() {
    this.appUpdateService.checkForUpdates();
  }

  onApplyUpdate() {
    this.appUpdateService.quitAndInstall();
  }

  onThemeToggle(isDark: boolean) {
    this.isDarkTheme = isDark;
    const html = document.documentElement;
    if (isDark) {
      html.classList.add('my-app-dark');
    } else {
      html.classList.remove('my-app-dark');
    }
    try {
      localStorage.setItem('lyricast.theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
    this.userSettings.saveAppearanceSnapshot({
      theme: this.isDarkTheme ? 'dark' : 'light',
      font: this.selectedFont,
      snowEnabled: this.snowEnabled,
      ambientBackgroundEnabled: this.ambientBackgroundEnabled,
      ambientBackgroundPreset: this.ambientBackgroundPreset,
    });
    this.cdr.detectChanges();
  }

  onFontChange(font: string | { label: string; value: string }) {
    const value = typeof font === 'string' ? font : font?.value;
    this.selectedFont = value;
    if (value === 'sans-serif') {
      document.body.style.fontFamily = 'sans-serif';
    } else {
      document.body.style.fontFamily = `"${value}", sans-serif`;
    }
    try {
      localStorage.setItem('lyricast.font', value);
    } catch {
      // ignore storage errors
    }
    this.userSettings.saveAppearanceSnapshot({
      theme: this.isDarkTheme ? 'dark' : 'light',
      font: this.selectedFont,
      snowEnabled: this.snowEnabled,
      ambientBackgroundEnabled: this.ambientBackgroundEnabled,
      ambientBackgroundPreset: this.ambientBackgroundPreset,
    });
    this.cdr.detectChanges();
  }

  private persistAppearanceSettings() {
    this.userSettings.saveAppearanceSnapshot({
      theme: this.isDarkTheme ? 'dark' : 'light',
      font: this.selectedFont,
      snowEnabled: this.snowEnabled,
      ambientBackgroundEnabled: this.ambientBackgroundEnabled,
      ambientBackgroundPreset: this.ambientBackgroundPreset,
    });
    this.cdr.detectChanges();
  }

  async loginGoogle(): Promise<void> {
    const electron = this.windowSrv.electronContext;
    if (electron?.loginGoogle) {
      this.isLoggingInGoogle = true;
      this.googleAuthError = '';
      this.cdr.detectChanges();
      try {
        const res = await electron.loginGoogle();
        if (res.ok && res.token) {
          await this.authStorage.saveToken(res.token);
          if (res.email) await this.authStorage.saveEmail(res.email);
        } else {
          this.googleAuthError =
            res.error === 'blocked'
              ? this.i18n.t('settings.dictionaries.userBlocked')
              : (res.error || this.i18n.t('settings.dictionaries.googleAuthError'));
        }
      } catch (e: unknown) {
        this.googleAuthError =
          e instanceof Error
            ? e.message
            : this.i18n.t('settings.dictionaries.signInFailed');
      } finally {
        this.isLoggingInGoogle = false;
        this.cdr.detectChanges();
      }
    }
  }

  async logout(): Promise<void> {
    await this.authStorage.clearAuth();
    this.cdr.detectChanges();
  }

  ngOnDestroy(): void {
    // В текущей реализации нет removeListener, но если добавите — используйте здесь
    console.log('destroy settings component');
  }
}
