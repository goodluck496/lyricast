import {
  ChangeDetectorRef,
  effect,
  inject,
  Pipe,
  PipeTransform,
} from '@angular/core';
import { AppLanguage, TranslationKey, TranslationParams } from '../i18n';
import { I18nService } from '../services/i18n.service';

function serializeParams(params?: TranslationParams): string {
  if (!params) {
    return '';
  }
  const keys = Object.keys(params).sort();
  return keys.map((k) => `${k}=${String(params[k])}`).join('&');
}

@Pipe({
  name: 'translate',
  standalone: true,
  pure: false,
})
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  private readonly cdr = inject(ChangeDetectorRef);

  private lastLanguage?: AppLanguage;
  private lastKey?: string;
  private lastParamsKey?: string;
  private lastValue = '';

  constructor() {
    effect(() => {
      this.i18n.language();
      this.cdr.markForCheck();
    });
  }

  transform(key: TranslationKey, params?: TranslationParams): string;
  transform(key: string | null | undefined, params?: TranslationParams): string;
  transform(
    key: string | null | undefined,
    params?: TranslationParams
  ): string {
    if (!key) {
      return '';
    }

    const currentLanguage = this.i18n.language();
    const paramsKey = serializeParams(params);

    if (
      this.lastLanguage === currentLanguage &&
      this.lastKey === key &&
      this.lastParamsKey === paramsKey
    ) {
      return this.lastValue;
    }

    this.lastLanguage = currentLanguage;
    this.lastKey = key;
    this.lastParamsKey = paramsKey;
    this.lastValue = this.i18n.t(key, params);
    return this.lastValue;
  }
}
