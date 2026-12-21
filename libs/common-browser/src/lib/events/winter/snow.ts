import { SnowfallEngine } from './snow-engine';

export interface SnowfallOptions {
  flakeCount?: number;
  /** @deprecated Не используется в непрерывной canvas-модели, сохранён для обратной совместимости */
  showDurationMs?: number;
  /** @deprecated Не используется в непрерывной canvas-модели, сохранён для обратной совместимости */
  periodMs?: number;
  /** Цвет снежинок (любой валидный CSS-цвет) */
  flakeColor?: string;
  /** Масштаб размера снежинок (1.0 основной экран, 1.3 кастинг) */
  sizeScale?: number;
  /** Функция для проверки, нужно ли отключить снежинки */
  shouldDisable?: () => boolean;
  /** Инжектируемый генератор случайных чисел (для детерминированных тестов) */
  random?: () => number;
}

export interface SnowfallController {
  /** Остановить снежинки */
  stop: () => void;
  /** Возобновить снежинки */
  resume: () => void;
  /** Проверить, работают ли снежинки */
  isRunning: () => boolean;
  /** Изменить масштаб размера снежинок */
  setScale: (scale: number) => void;
  /** Полностью уничтожить снежинки (удалить из DOM) */
  destroy: () => void;
}

export function setupSnowfall(options: SnowfallOptions = {}): SnowfallController {
  const engineController = SnowfallEngine.setup({
    flakeCount: options.flakeCount,
    showDurationMs: options.showDurationMs,
    periodMs: options.periodMs,
    flakeColor: options.flakeColor,
    sizeScale: options.sizeScale,
    shouldDisable: options.shouldDisable,
    random: options.random,
  });

  return {
    stop: () => engineController.stop(),
    resume: () => engineController.resume(),
    isRunning: () => engineController.isRunning(),
    setScale: (scale: number) => engineController.setScale(scale),
    destroy: () => engineController.destroy(),
  };
}
