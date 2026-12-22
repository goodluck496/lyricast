import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { PrimeTemplate } from 'primeng/api';
import { firstValueFrom } from 'rxjs';
import { PageContainerComponent } from '@lyri-cast/ui-lib';
import { MainComponentService, PAGE_CONTAINER_TEMPLATES, SONG_RENDERER_CONFIG, songPagePath } from '@lyri-cast/common-browser';

@Component({ standalone: true, imports: [PageContainerComponent, PrimeTemplate],
  template: `<lyri-page-container [pagePath]="pagePath">
    <ng-template pTemplate="page-header">Header</ng-template>
    <ng-template pTemplate="page-sidebar">Sidebar</ng-template>
  </lyri-page-container>`,
})
class SongPageShell {
  readonly pagePath = songPagePath(inject(SONG_RENDERER_CONFIG));
}

describe('Song sidebar template registration', () => {
  it.each([
    { pixi: false, castingFeaturePath: 'songs-feature' },
    { pixi: true, castingFeaturePath: 'songs-feature/pixi' },
  ])('publishes header and sidebar for $castingFeaturePath', async config => {
    const path = songPagePath(config).join('/');
    TestBed.configureTestingModule({ providers: [
      provideRouter([{ path, component: SongPageShell }]),
      { provide: SONG_RENDERER_CONFIG, useValue: config },
    ] });
    const harness = await RouterTestingHarness.create(`/${path}`);
    harness.detectChanges();
    const templates = await firstValueFrom(TestBed.inject(MainComponentService).templatesMap$);
    expect(templates.get(PAGE_CONTAINER_TEMPLATES.PAGE_HEADER)).toBeTruthy();
    expect(templates.get(PAGE_CONTAINER_TEMPLATES.PAGE_SIDEBAR)).toBeTruthy();
  });
});
