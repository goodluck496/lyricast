import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { defer, finalize, tap } from 'rxjs';
import { I18nService } from '@lyri-cast/common-browser';
import { StartupReadinessService } from './startup-readiness.service';

export const startupLoadingInterceptor: HttpInterceptorFn = (request, next) => {
  const startup = inject(StartupReadinessService);
  const i18n = inject(I18nService, { optional: true });
  return defer(() => {
    const finish = startup.beginRequest();
    return next(request).pipe(
      tap({
        error: () =>
          startup.fail(
            i18n?.t('startup.requestError') ??
              'Не удалось загрузить данные приложения.'
          ),
      }),
      finalize(finish),
    );
  });
};
