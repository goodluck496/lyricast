import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { defer, finalize, tap } from 'rxjs';
import { StartupReadinessService } from './startup-readiness.service';

export const startupLoadingInterceptor: HttpInterceptorFn = (request, next) => {
  const startup = inject(StartupReadinessService);
  return defer(() => {
    const finish = startup.beginRequest();
    return next(request).pipe(
      tap({ error: () => startup.fail('Не удалось загрузить данные приложения. Проверьте подключение и повторите запуск.') }),
      finalize(finish),
    );
  });
};
