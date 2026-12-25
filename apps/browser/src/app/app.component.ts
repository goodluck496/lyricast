import {
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import {
  ActivatedRoute,
  NavigationEnd,
  NavigationStart,
  Router,
  RouterModule,
} from '@angular/router';
import { MenuItem } from 'primeng/api';
import { Toast } from 'primeng/toast';
import { ExportNotificationsComponent } from '@lyri-cast/ui-lib';
import { IconsService } from '@lyri-cast/svg-icons';
import { lyriBible } from '@lyri-cast/svg-icons/lyri-icons/lyri-bible.icon';
import { lyriControl } from '@lyri-cast/svg-icons/lyri-icons/lyri-control.icon';
import { lyriStoryboard } from '@lyri-cast/svg-icons/lyri-icons/lyri-storyboard.icon';
import { lyriSongLyrics } from '@lyri-cast/svg-icons/lyri-icons/lyri-song-lyrics.icon';
import { lyriOpenedBook } from '@lyri-cast/svg-icons/lyri-icons/lyri-opened-book.icon';
import { lyriGrid } from '@lyri-cast/svg-icons/lyri-icons/lyri-grid.icon';
import { lyriBulletList } from '@lyri-cast/svg-icons/lyri-icons/lyri-bullet-list.icon';
import { ConfirmationService } from 'primeng/api';

import { combineLatest, filter, firstValueFrom, forkJoin, from, map, startWith, take } from 'rxjs';
import { Store } from '@ngrx/store';
import {
  AppActions,
  AmbientBackgroundManager,
  BridgeService,
  I18nService,
  LoadingStatusService,
  Pages,
  PageTitlesMap,
  selectAppInit,
  SettingsService,
  TranslatePipe,
  UserSettingsService,
} from '@lyri-cast/common-browser';
import { SnowfallManager } from '../services/common/snowfall.service';
import { SplashScreenComponent } from './components/splash-screen/splash-screen.component';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AuthOverlayComponent } from './auth/auth-overlay.component';
import { TourPrimeNgModule } from 'ngx-ui-tour-primeng';
import { StartupReadinessService } from './startup/startup-readiness.service';
import { BibleApiService } from '@lyri-cast/data-access-bible';
import { SongsApiService } from '@lyri-cast/data-access-songs';
import { AppWindowTypes } from '@lyri-cast/common-electron';
import { ButtonDirective } from 'primeng/button';
import { WindowChromeService } from './window-chrome.service';

@Component({
  standalone: true,
  imports: [
    RouterModule,
    SplashScreenComponent,
    AuthOverlayComponent,
    Toast,
    ExportNotificationsComponent,
    TourPrimeNgModule,
    ButtonDirective,
    TranslatePipe,
  ],
  selector: 'lyri-root',
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  providers: [ConfirmationService],
})
export class AppComponent implements OnInit {
  //не удалять
  bridge = inject(BridgeService);
  store = inject(Store);
  settingsSrv = inject(SettingsService);
  loadingStatusService = inject(LoadingStatusService);
  snowfall = inject(SnowfallManager);
  ambientBackground = inject(AmbientBackgroundManager);
  userSettings = inject(UserSettingsService);
  readonly i18n = inject(I18nService);
  readonly windowChrome = inject(WindowChromeService);

  cdr = inject(ChangeDetectorRef);
  route = inject(ActivatedRoute);
  router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly icons = inject(IconsService);
  private readonly confirmation = inject(ConfirmationService);

  private readonly startup = inject(StartupReadinessService);
  private readonly bibleApi = inject(BibleApiService);
  private readonly songsApi = inject(SongsApiService);
  readonly isLoading = this.startup.isLoading;

  activePage?: MenuItem;

  readonly pages = computed<MenuItem[]>(() => [
    {
      routerLink: ['./', Pages.BIBLE],
      label: this.i18n.t('nav.bible'),
    },
    {
      routerLink: ['./', Pages.SONGS],
      label: this.userSettings.newSongsEnabled()
        ? this.i18n.t('nav.songsNew')
        : this.i18n.t('nav.songs'),
    },
    {
      routerLink: ['./', Pages.PROGRAMS],
      label: this.i18n.t('nav.programs'),
    },
    {
      routerLink: ['./', Pages.TEST],
      label: PageTitlesMap.get(Pages.TEST) || Pages.TEST,
    },
  ]);

  private readonly windowTypeReady = this.bridge.windowSrv.electronContext.getWindowType();
  isNotCastingPage$ = combineLatest([
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(event => event.urlAfterRedirects),
      startWith(this.router.url),
    ),
    from(this.windowTypeReady),
  ]).pipe(map(([url, type]) => type === AppWindowTypes.MAIN && !url.includes(Pages.CASTING)));
  $isNotCastingPage = toSignal(this.isNotCastingPage$, {
    initialValue: false,
  });

  constructor() {
    this.icons.registerIcons([
      lyriBible,
      lyriControl,
      lyriStoryboard,
      lyriSongLyrics,
      lyriOpenedBook,
      lyriGrid,
      lyriBulletList,
    ]);

    // Закрываем любые висящие ConfirmPopup при смене маршрута
    this.router.events
      .pipe(
        filter((event): event is NavigationStart => event instanceof NavigationStart)
      )
      .subscribe(() => this.confirmation.close());
  }

  ngOnInit() {
    // Readiness is driven by completed requests and rendering, never a timeout.

    if (this.router.url && this.router.url !== '/') {
      this.snowfall.updateRoute(this.router.url);
    }

    this.router.events
      .pipe(
        filter(
          (event): event is NavigationEnd => event instanceof NavigationEnd
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((event: NavigationEnd) => {
        this.snowfall.updateRoute(event.urlAfterRedirects);
        if (event.urlAfterRedirects !== '/') {
          this.startup.finishNavigation(
            event.urlAfterRedirects.includes(Pages.BIBLE_FEATURE)
            || event.urlAfterRedirects.includes(Pages.SONGS_FEATURE)
          );
        }
      });

    this.router.events
      .pipe(
        filter(
          (event): event is NavigationEnd => event instanceof NavigationEnd
        ),
        take(1)
      )
      .subscribe((event: NavigationEnd) => {
        if (event.urlAfterRedirects === '/') {
          this.onGo();
        }
      });

    const appearanceReady = this.userSettings
      .loadAndApplyAppearance()
      .then((settings) => {
        this.i18n.applyLoadedLanguage(settings?.language);

        if (settings && typeof settings.snowEnabled === 'boolean') {
          this.snowfall.applyInitialEnabled(settings.snowEnabled);
        }

        if (
          settings &&
          typeof settings.ambientBackgroundEnabled === 'boolean'
        ) {
          this.ambientBackground.setEnabled(settings.ambientBackgroundEnabled);
        }

        if (
          settings &&
          (settings.ambientBackgroundPreset === 'aurora' ||
            settings.ambientBackgroundPreset === 'lagoon' ||
            settings.ambientBackgroundPreset === 'dusk')
        ) {
          this.ambientBackground.setPreset(settings.ambientBackgroundPreset);
        }

        this.snowfall.ensureRunning();
      })
      .catch(() => {
        this.i18n.markReady();
        this.snowfall.ensureRunning();
      });

    Promise.all([this.settingsSrv.init(), appearanceReady, document.fonts.ready])
      .then(() => this.startup.finishSettings())
      .catch(() => this.startup.fail(this.i18n.t('startup.settingsLoadError')));

    this.windowTypeReady.then(type => {
      if (type !== AppWindowTypes.MAIN) return;
      return firstValueFrom(forkJoin({
        bibles: this.bibleApi.getTranslates(),
        songs: this.songsApi.getAllSongBooks(),
      }))
        .then(() => this.startup.finishDictionaries())
        .catch(() => this.startup.fail(this.i18n.t('startup.dictionariesLoadError')));
    }).catch(() => this.startup.fail(this.i18n.t('startup.windowTypeError')));

    this.store
      .select(selectAppInit)
      .subscribe(() => console.log('selectAppInit'));

    this.store.dispatch(AppActions.appInit());
  }

  onGo(url: string = ['/', Pages.MAIN, Pages.BIBLE_FEATURE].join('/')) {
    this.router.navigateByUrl(url);
  }
}
