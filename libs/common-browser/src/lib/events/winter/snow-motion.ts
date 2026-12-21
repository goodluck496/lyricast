export type SnowLayerId = 'far' | 'mid' | 'near';

export type SnowFlakeShape = 'soft' | 'crystal' | 'star';

export interface SnowLayerConfig {
  readonly id: SnowLayerId;
  readonly weight: number;
  readonly minSizePx: number;
  readonly maxSizePx: number;
  readonly minSpeedY: number;
  readonly maxSpeedY: number;
  readonly minOpacity: number;
  readonly maxOpacity: number;
  /** Мягкость отрисовки: выше у дальнего слоя, 0 у ближнего */
  readonly softness: number;
  readonly windFactor: number;
  readonly cursorResponse: number;
  readonly minSwayAmplitude: number;
  readonly maxSwayAmplitude: number;
  readonly minSwayFrequency: number;
  readonly maxSwayFrequency: number;
  readonly minAngularVelocity: number;
  readonly maxAngularVelocity: number;
}

export interface SnowFlake {
  readonly id: number;
  readonly layer: SnowLayerId;
  x: number;
  y: number;
  readonly baseSize: number;
  size: number;
  readonly speedY: number;
  readonly baseOpacity: number;
  opacity: number;
  readonly softness: number;
  readonly windFactor: number;
  readonly cursorResponse: number;
  swayPhase: number;
  readonly swayFrequency: number;
  readonly swayAmplitude: number;
  rotation: number;
  readonly angularVelocity: number;
  impulseVx: number;
  impulseVy: number;
  melting: boolean;
  meltProgress: number;
  readonly shape: SnowFlakeShape;
}

export interface SnowMotionOptions {
  flakeCount?: number;
  viewportWidth?: number;
  viewportHeight?: number;
  sizeScale?: number;
  minIntensity?: number;
  maxIntensity?: number;
  cursorRadius?: number;
  random?: () => number;
}

export const DEFAULT_SNOW_LAYERS: readonly SnowLayerConfig[] = [
  {
    id: 'far',
    weight: 0.44,
    minSizePx: 2,
    maxSizePx: 4,
    minSpeedY: 18,
    maxSpeedY: 30,
    minOpacity: 0.28,
    maxOpacity: 0.46,
    softness: 1.0,
    windFactor: 0.45,
    cursorResponse: 0.15,
    minSwayAmplitude: 6,
    maxSwayAmplitude: 14,
    minSwayFrequency: 0.7,
    maxSwayFrequency: 1.3,
    minAngularVelocity: 0.18,
    maxAngularVelocity: 0.45,
  },
  {
    id: 'mid',
    weight: 0.36,
    minSizePx: 4,
    maxSizePx: 7,
    minSpeedY: 34,
    maxSpeedY: 54,
    minOpacity: 0.52,
    maxOpacity: 0.74,
    softness: 0.45,
    windFactor: 0.8,
    cursorResponse: 0.55,
    minSwayAmplitude: 12,
    maxSwayAmplitude: 24,
    minSwayFrequency: 0.9,
    maxSwayFrequency: 1.7,
    minAngularVelocity: 0.25,
    maxAngularVelocity: 0.65,
  },
  {
    id: 'near',
    weight: 0.2,
    minSizePx: 7,
    maxSizePx: 10,
    minSpeedY: 58,
    maxSpeedY: 86,
    minOpacity: 0.78,
    maxOpacity: 0.95,
    softness: 0,
    windFactor: 1.15,
    cursorResponse: 1.0,
    minSwayAmplitude: 16,
    maxSwayAmplitude: 32,
    minSwayFrequency: 1.0,
    maxSwayFrequency: 2.0,
    minAngularVelocity: 0.3,
    maxAngularVelocity: 0.85,
  },
];

const MAX_STEP_DT = 0.05;
const IMPULSE_DAMPING = 3.2;
const MAX_IMPULSE_SPEED = 420;
const MELT_SPEED = 1.8;
const WIND_SMOOTHING = 0.75;
const GUST_SMOOTHING = 1.4;
const INTENSITY_SMOOTHING = 0.28;
const TOP_FADE_RATIO = 0.08;
const BOTTOM_FADE_START_RATIO = 0.82;
const HORIZONTAL_WRAP_MARGIN = 24;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerpRange(min: number, max: number, t: number): number {
  return min + (max - min) * t;
}

/**
 * Чистая модель физики, слоёв глубины, ветра, интенсивности и реакции на курсор.
 * Не зависит от DOM и использует инжектируемый генератор случайных чисел.
 */
export class SnowMotionModel {
  private readonly random: () => number;
  private readonly flakeCount: number;
  private readonly minIntensity: number;
  private readonly maxIntensity: number;
  private readonly cursorRadius: number;

  private viewportWidth: number;
  private viewportHeight: number;
  private sizeScale: number;

  private flakes: SnowFlake[] = [];
  private nextFlakeId = 1;

  private windX = 0;
  private targetWindX = 0;
  private windRetargetTimer = 0;

  private gustX = 0;
  private targetGustX = 0;
  private gustRetargetTimer = 0;

  private intensity: number;
  private targetIntensity: number;
  private intensityRetargetTimer = 0;

  private nextSpawnTimer = 0;

  constructor(options: SnowMotionOptions = {}) {
    this.random = options.random ?? Math.random;
    this.flakeCount = Math.max(0, Math.floor(options.flakeCount ?? 60));
    this.viewportWidth = Math.max(0, options.viewportWidth ?? 0);
    this.viewportHeight = Math.max(0, options.viewportHeight ?? 0);
    this.sizeScale = this.normalizeScale(options.sizeScale ?? 1);
    this.minIntensity = clamp(options.minIntensity ?? 0.28, 0.05, 1);
    this.maxIntensity = clamp(options.maxIntensity ?? 1, this.minIntensity, 1);
    this.cursorRadius = Math.max(16, options.cursorRadius ?? 68);

    this.intensity = lerpRange(this.minIntensity, this.maxIntensity, 0.55);
    this.targetIntensity = this.pickTargetIntensity();
    this.intensityRetargetTimer = lerpRange(4, 9, this.nextRandom());

    this.targetWindX = this.pickTargetWind();
    this.windX = this.targetWindX * 0.5;
    this.windRetargetTimer = lerpRange(4, 10, this.nextRandom());
    this.gustRetargetTimer = lerpRange(2, 6, this.nextRandom());

    this.nextSpawnTimer = this.sampleSpawnDelay();
  }

  getFlakes(): readonly SnowFlake[] {
    return this.flakes;
  }

  getWindX(): number {
    return this.windX + this.gustX;
  }

  getIntensity(): number {
    return this.intensity;
  }

  getScale(): number {
    return this.sizeScale;
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = Math.max(0, width);
    this.viewportHeight = Math.max(0, height);
  }

  setScale(scale: number): void {
    this.sizeScale = this.normalizeScale(scale);
    for (const flake of this.flakes) {
      flake.size = this.computeEffectiveSize(flake);
    }
  }

  clear(): void {
    this.flakes = [];
    this.nextSpawnTimer = this.sampleSpawnDelay();
  }

  /**
   * Начальное распределение снежинок по всей высоте viewport,
   * чтобы снегопад выглядел живым с первого кадра.
   */
  seedInitialFlakes(): void {
    if (this.viewportWidth <= 0 || this.viewportHeight <= 0 || this.flakeCount <= 0) {
      return;
    }

    this.flakes = [];
    const initialTarget = Math.min(
      this.flakeCount,
      Math.max(1, Math.round(this.flakeCount * this.intensity)),
    );

    for (let i = 0; i < initialTarget; i++) {
      const y = lerpRange(0, this.viewportHeight, this.nextRandom());
      const flake = this.createFlake(y);
      this.flakes.push(flake);
    }

    this.nextSpawnTimer = this.sampleSpawnDelay();
  }

  /**
   * Один шаг симуляции. Длинные dt ограничиваются, чтобы избежать телепортации
   * и пакетного навёрстывания снежинок после простоя вкладки.
   */
  step(rawDtSeconds: number): void {
    if (!Number.isFinite(rawDtSeconds) || rawDtSeconds <= 0) {
      return;
    }

    const dt = Math.min(rawDtSeconds, MAX_STEP_DT);
    this.updateWind(dt);
    this.updateIntensity(dt);

    if (this.viewportWidth <= 0 || this.viewportHeight <= 0) {
      return;
    }

    this.updateFlakes(dt);
    this.updateSpawning(dt);
  }

  /**
   * Передаёт импульс снежинкам вдоль отрезка движения курсора (x1, y1) -> (x2, y2).
   * Учитывает глубину слоя: ближний реагирует заметнее, дальний — мягко.
   */
  applyCursorSegment(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dtSeconds = 1 / 60,
  ): void {
    if (this.flakes.length === 0) {
      return;
    }

    const dx = x2 - x1;
    const dy = y2 - y1;
    const segLenSq = dx * dx + dy * dy;
    const safeDt = Math.max(dtSeconds, 1 / 240);
    const cursorVx = clamp(dx / safeDt, -900, 900);
    const cursorVy = clamp(dy / safeDt, -900, 900);
    const effectiveRadius = this.cursorRadius * (0.7 + 0.3 * this.sizeScale);

    for (const flake of this.flakes) {
      const t =
        segLenSq > 1e-6
          ? clamp(((flake.x - x1) * dx + (flake.y - y1) * dy) / segLenSq, 0, 1)
          : 0;
      const closestX = x1 + t * dx;
      const closestY = y1 + t * dy;

      const offsetX = flake.x - closestX;
      const offsetY = flake.y - closestY;
      const dist = Math.hypot(offsetX, offsetY);

      if (dist >= effectiveRadius) {
        continue;
      }

      const falloff = 1 - dist / effectiveRadius;
      const strength = falloff * flake.cursorResponse;

      const radialX = dist > 1e-4 ? offsetX / dist : 0;
      const radialY = dist > 1e-4 ? offsetY / dist : -1;
      const radialPush = 90 * strength;

      flake.impulseVx = clamp(
        flake.impulseVx + cursorVx * 0.28 * strength + radialX * radialPush,
        -MAX_IMPULSE_SPEED,
        MAX_IMPULSE_SPEED,
      );
      flake.impulseVy = clamp(
        flake.impulseVy + cursorVy * 0.22 * strength + radialY * radialPush,
        -MAX_IMPULSE_SPEED,
        MAX_IMPULSE_SPEED,
      );

      // Прямое задевание ближних/средних снежинок может запустить плавное таяние
      const directHitRadius = flake.size * 1.3 + 6;
      if (
        !flake.melting &&
        dist <= directHitRadius &&
        flake.cursorResponse >= 0.5 &&
        this.nextRandom() < 0.35
      ) {
        flake.melting = true;
      }
    }
  }

  private updateWind(dt: number): void {
    this.windRetargetTimer -= dt;
    if (this.windRetargetTimer <= 0) {
      this.targetWindX = this.pickTargetWind();
      this.windRetargetTimer = lerpRange(5, 12, this.nextRandom());
    }

    this.gustRetargetTimer -= dt;
    if (this.gustRetargetTimer <= 0) {
      const hasGust = this.nextRandom() < 0.6;
      this.targetGustX = hasGust ? lerpRange(-26, 26, this.nextRandom()) : 0;
      this.gustRetargetTimer = hasGust
        ? lerpRange(1.2, 3.2, this.nextRandom())
        : lerpRange(2.5, 6.0, this.nextRandom());
    }

    const windBlend = 1 - Math.exp(-WIND_SMOOTHING * dt);
    this.windX += (this.targetWindX - this.windX) * windBlend;

    const gustBlend = 1 - Math.exp(-GUST_SMOOTHING * dt);
    this.gustX += (this.targetGustX - this.gustX) * gustBlend;
  }

  private updateIntensity(dt: number): void {
    this.intensityRetargetTimer -= dt;
    if (this.intensityRetargetTimer <= 0) {
      this.targetIntensity = this.pickTargetIntensity();
      this.intensityRetargetTimer = lerpRange(5, 12, this.nextRandom());
    }

    const blend = 1 - Math.exp(-INTENSITY_SMOOTHING * dt);
    this.intensity = clamp(
      this.intensity + (this.targetIntensity - this.intensity) * blend,
      this.minIntensity,
      this.maxIntensity,
    );
  }

  private updateFlakes(dt: number): void {
    const totalWind = this.getWindX();
    const impulseDecay = Math.exp(-IMPULSE_DAMPING * dt);
    const alive: SnowFlake[] = [];

    for (const flake of this.flakes) {
      flake.swayPhase += flake.swayFrequency * dt;
      flake.rotation += flake.angularVelocity * dt;

      const swayVx = Math.sin(flake.swayPhase) * flake.swayAmplitude;
      flake.x += (totalWind * flake.windFactor + swayVx + flake.impulseVx) * dt;
      // Базовая вертикальная скорость не меняется у нижней границы
      flake.y += (flake.speedY + flake.impulseVy) * dt;

      flake.impulseVx *= impulseDecay;
      flake.impulseVy *= impulseDecay;
      if (Math.abs(flake.impulseVx) < 0.05) {
        flake.impulseVx = 0;
      }
      if (Math.abs(flake.impulseVy) < 0.05) {
        flake.impulseVy = 0;
      }

      if (flake.melting) {
        flake.meltProgress = Math.min(1, flake.meltProgress + MELT_SPEED * dt);
      }

      // Горизонтальный перенос через край экрана при сильном ветре
      if (flake.x < -HORIZONTAL_WRAP_MARGIN) {
        flake.x = this.viewportWidth + HORIZONTAL_WRAP_MARGIN;
      } else if (flake.x > this.viewportWidth + HORIZONTAL_WRAP_MARGIN) {
        flake.x = -HORIZONTAL_WRAP_MARGIN;
      }

      const outOfBottom = flake.y > this.viewportHeight + flake.size * 2;
      const melted = flake.meltProgress >= 1;
      if (outOfBottom || melted) {
        continue;
      }

      flake.size = this.computeEffectiveSize(flake);
      flake.opacity = this.computeEffectiveOpacity(flake);
      alive.push(flake);
    }

    this.flakes = alive;
  }

  private updateSpawning(dt: number): void {
    if (this.flakeCount <= 0 || this.flakes.length >= this.flakeCount) {
      return;
    }

    const desiredCount = Math.min(
      this.flakeCount,
      Math.max(1, Math.round(this.flakeCount * this.intensity)),
    );

    this.nextSpawnTimer -= dt;
    if (this.nextSpawnTimer > 0) {
      return;
    }

    // Не более одной снежинки за шаг — защита от пакетных волн
    if (this.flakes.length < desiredCount) {
      const flake = this.createFlake(-lerpRange(4, 18, this.nextRandom()));
      this.flakes.push(flake);
    }

    this.nextSpawnTimer = this.sampleSpawnDelay();
  }

  private createFlake(initialY: number): SnowFlake {
    const layer = this.pickLayer();
    const baseSize = lerpRange(layer.minSizePx, layer.maxSizePx, this.nextRandom());
    const speedY = lerpRange(layer.minSpeedY, layer.maxSpeedY, this.nextRandom());
    const baseOpacity = lerpRange(layer.minOpacity, layer.maxOpacity, this.nextRandom());
    const swayAmplitude = lerpRange(
      layer.minSwayAmplitude,
      layer.maxSwayAmplitude,
      this.nextRandom(),
    );
    const swayFrequency = lerpRange(
      layer.minSwayFrequency,
      layer.maxSwayFrequency,
      this.nextRandom(),
    );
    const angularSpeed = lerpRange(
      layer.minAngularVelocity,
      layer.maxAngularVelocity,
      this.nextRandom(),
    );
    const angularDirection = this.nextRandom() < 0.5 ? -1 : 1;

    const shape: SnowFlakeShape =
      layer.id === 'far'
        ? 'soft'
        : layer.id === 'mid'
          ? this.nextRandom() < 0.5
            ? 'soft'
            : 'crystal'
          : this.nextRandom() < 0.45
            ? 'crystal'
            : 'star';

    const flake: SnowFlake = {
      id: this.nextFlakeId++,
      layer: layer.id,
      x: lerpRange(0, this.viewportWidth, this.nextRandom()),
      y: initialY,
      baseSize,
      size: baseSize * this.sizeScale,
      speedY,
      baseOpacity,
      opacity: 0,
      softness: layer.softness,
      windFactor: layer.windFactor,
      cursorResponse: layer.cursorResponse,
      swayPhase: lerpRange(0, Math.PI * 2, this.nextRandom()),
      swayFrequency,
      swayAmplitude,
      rotation: lerpRange(0, Math.PI * 2, this.nextRandom()),
      angularVelocity: angularDirection * angularSpeed,
      impulseVx: 0,
      impulseVy: 0,
      melting: false,
      meltProgress: 0,
      shape,
    };

    flake.opacity = this.computeEffectiveOpacity(flake);
    return flake;
  }

  private pickLayer(): SnowLayerConfig {
    const r = this.nextRandom();
    let acc = 0;
    for (const layer of DEFAULT_SNOW_LAYERS) {
      acc += layer.weight;
      if (r <= acc) {
        return layer;
      }
    }
    return DEFAULT_SNOW_LAYERS[DEFAULT_SNOW_LAYERS.length - 1];
  }

  private sampleSpawnDelay(): number {
    // Среднее время падения снежинки через экран
    const avgHeight = Math.max(300, this.viewportHeight);
    const avgLifetime = avgHeight / 42;
    const desiredCount = Math.max(1, this.flakeCount * this.intensity);
    const meanRatePerSec = Math.max(0.4, desiredCount / avgLifetime);

    // Экспоненциальное распределение даёт естественные неравномерные паузы
    const u = clamp(1 - this.nextRandom(), 1e-4, 1);
    const rawDelay = -Math.log(u) / meanRatePerSec;
    return clamp(rawDelay, 0.03, 1.4);
  }

  private computeEffectiveSize(flake: SnowFlake): number {
    const meltScale = 1 - flake.meltProgress * 0.75;
    return Math.max(0.5, flake.baseSize * this.sizeScale * meltScale);
  }

  private computeEffectiveOpacity(flake: SnowFlake): number {
    const height = Math.max(1, this.viewportHeight);
    const topFadeHeight = Math.max(24, height * TOP_FADE_RATIO);
    const bottomFadeStart = height * BOTTOM_FADE_START_RATIO;

    let edgeAlpha = 1;
    if (flake.y < topFadeHeight) {
      edgeAlpha = clamp((flake.y + 18) / (topFadeHeight + 18), 0, 1);
    } else if (flake.y > bottomFadeStart) {
      const fadeSpan = Math.max(1, height - bottomFadeStart);
      edgeAlpha = clamp(1 - (flake.y - bottomFadeStart) / fadeSpan, 0, 1);
    }

    const meltAlpha = 1 - flake.meltProgress;
    return clamp(flake.baseOpacity * edgeAlpha * meltAlpha, 0, 1);
  }

  private pickTargetWind(): number {
    return lerpRange(-22, 22, this.nextRandom());
  }

  private pickTargetIntensity(): number {
    return lerpRange(this.minIntensity, this.maxIntensity, this.nextRandom());
  }

  private normalizeScale(scale: number): number {
    if (!Number.isFinite(scale) || scale <= 0) {
      return 1;
    }
    return clamp(scale, 0.4, 3);
  }

  private nextRandom(): number {
    return clamp(this.random(), 0, 0.999999);
  }
}
