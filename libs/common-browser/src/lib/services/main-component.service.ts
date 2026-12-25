import { inject, Injectable, signal } from '@angular/core';
import { PrimeTemplate } from 'primeng/api';
import { BehaviorSubject, filter, map, Observable, startWith } from 'rxjs';
import { NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { FreeSlidePages, Pages } from '../pages.types';

export enum PAGE_CONTAINER_TEMPLATES {
  PAGE_HEADER = 'page-header',
  PAGE_SIDEBAR = 'page-sidebar',
}

@Injectable({ providedIn: 'root' })
export class MainComponentService {
  private readonly _templates = new BehaviorSubject<
    Map<string, PrimeTemplate | null>
  >(new Map());
  templatesMap$: Observable<Map<string, PrimeTemplate | null>> =
    this._templates.asObservable();

  $disableSidebar = signal(false)
  private readonly router = inject(Router);
  // Cached routes are detached without destruction, so shell layout follows navigation.
  readonly hideMainHeader = toSignal(this.router.events.pipe(
    filter(event => event instanceof NavigationEnd),
    startWith(null),
    map(() => {
      const segments = this.router.url.split(/[?#]/, 1)[0].split('/').map(segment => segment.split(';', 1)[0]);
      return segments.includes(Pages.SETTINGS)
        || segments.includes(Pages.QUIZ_FEATURE)
        || (segments.includes(Pages.FREE_SLIDE_FEATURE) && segments.includes(FreeSlidePages.SLIDE));
    })
  ), { initialValue: false });

  setTemplates(type: PAGE_CONTAINER_TEMPLATES, template: PrimeTemplate): void {
    const templates = new Map(this._templates.value);
    templates.set(type, template);
    this._templates.next(templates);
  }

  clearTemplates(types: PAGE_CONTAINER_TEMPLATES[]): void {
    const templates = new Map(this._templates.value);

    types.forEach((type) => {
      templates.delete(type);
    });

    this._templates.next(templates);
  }
}
