import {
  DEFAULT_SNOW_LAYERS,
  SnowMotionModel,
  SnowLayerId,
} from './snow-motion';

/** Детерминированный LCG PRNG в диапазоне [0, 1) */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('SnowMotionModel', () => {
  describe('слои глубины и масштаб', () => {
    it('определяет 3 слоя с согласованным ростом размера, скорости, прозрачности, чёткости, отклика на ветер и курсор', () => {
      const far = DEFAULT_SNOW_LAYERS.find((l) => l.id === 'far');
      const mid = DEFAULT_SNOW_LAYERS.find((l) => l.id === 'mid');
      const near = DEFAULT_SNOW_LAYERS.find((l) => l.id === 'near');

      expect(far).toBeDefined();
      expect(mid).toBeDefined();
      expect(near).toBeDefined();
      if (!far || !mid || !near) {
        return;
      }

      // Размеры меньше прежних 14–26 px: дальний 2–4, средний 4–7, ближний 7–10 CSS px
      expect(far.minSizePx).toBe(2);
      expect(far.maxSizePx).toBe(4);
      expect(mid.minSizePx).toBe(4);
      expect(mid.maxSizePx).toBe(7);
      expect(near.minSizePx).toBe(7);
      expect(near.maxSizePx).toBe(10);

      // Скорость падения растёт от дальнего к ближнему
      expect(far.maxSpeedY).toBeLessThan(mid.minSpeedY);
      expect(mid.maxSpeedY).toBeLessThan(near.minSpeedY);

      // Прозрачность растёт от дальнего к ближнему
      expect(far.maxOpacity).toBeLessThan(mid.minOpacity);
      expect(mid.maxOpacity).toBeLessThan(near.minOpacity);

      // Мягкость убывает (чёткость растёт) от дальнего к ближнему
      expect(far.softness).toBeGreaterThan(mid.softness);
      expect(mid.softness).toBeGreaterThan(near.softness);

      // Отклик на ветер и курсор растёт от дальнего к ближнему
      expect(far.windFactor).toBeLessThan(mid.windFactor);
      expect(mid.windFactor).toBeLessThan(near.windFactor);
      expect(far.cursorResponse).toBeLessThan(mid.cursorResponse);
      expect(mid.cursorResponse).toBeLessThan(near.cursorResponse);
    });

    it('применяет sizeScale (1.0 основной, 1.3 кастинг) к существующим и новым снежинкам', () => {
      const model = new SnowMotionModel({
        flakeCount: 30,
        viewportWidth: 1280,
        viewportHeight: 720,
        sizeScale: 1,
        random: createSeededRandom(42),
      });
      model.seedInitialFlakes();

      expect(model.getFlakes().length).toBeGreaterThan(0);
      const initialSizes = model.getFlakes().map((f) => ({
        id: f.id,
        baseSize: f.baseSize,
        size: f.size,
      }));

      for (const item of initialSizes) {
        expect(item.size).toBeCloseTo(item.baseSize, 5);
        expect(item.baseSize).toBeGreaterThanOrEqual(2);
        expect(item.baseSize).toBeLessThanOrEqual(10);
      }

      model.setScale(1.3);
      for (const flake of model.getFlakes()) {
        expect(flake.size).toBeCloseTo(flake.baseSize * 1.3, 5);
      }
    });
  });

  describe('естественное движение: ветер, покачивание, вращение и границы', () => {
    it('обеспечивает непрерывное индивидуальное горизонтальное покачивание и вращение без рывков и замираний', () => {
      const model = new SnowMotionModel({
        flakeCount: 15,
        viewportWidth: 1000,
        viewportHeight: 800,
        random: createSeededRandom(7),
      });
      model.seedInitialFlakes();

      const tracked = model.getFlakes().find((f) => f.y < 300) ?? model.getFlakes()[0];
      expect(tracked).toBeDefined();

      const dt = 1 / 60;
      const swayPhases: number[] = [tracked.swayPhase];
      const rotations: number[] = [tracked.rotation];
      const dxSamples: number[] = [];

      let prevX = tracked.x;
      for (let i = 0; i < 90; i++) {
        model.step(dt);
        swayPhases.push(tracked.swayPhase);
        rotations.push(tracked.rotation);
        dxSamples.push(tracked.x - prevX);
        prevX = tracked.x;
      }

      // Фаза покачивания и угол вращения меняются строго монотонно на каждом шаге (без замираний)
      for (let i = 1; i < swayPhases.length; i++) {
        const dPhase = swayPhases[i] - swayPhases[i - 1];
        expect(dPhase).toBeCloseTo(tracked.swayFrequency * dt, 6);
        expect(dPhase).toBeGreaterThan(0);

        const dRot = rotations[i] - rotations[i - 1];
        expect(dRot).toBeCloseTo(tracked.angularVelocity * dt, 6);
        expect(Math.abs(dRot)).toBeGreaterThan(0);
      }

      // Горизонтальное смещение между соседними кадрами меняется плавно (без скачков)
      for (let i = 1; i < dxSamples.length; i++) {
        expect(Math.abs(dxSamples[i] - dxSamples[i - 1])).toBeLessThan(2);
      }
    });

    it('плавно меняет общий ветер с порывами без мгновенных скачков', () => {
      const model = new SnowMotionModel({
        flakeCount: 10,
        viewportWidth: 1200,
        viewportHeight: 800,
        random: createSeededRandom(101),
      });

      const dt = 1 / 60;
      const windHistory: number[] = [];
      for (let i = 0; i < 600; i++) {
        model.step(dt);
        windHistory.push(model.getWindX());
      }

      const minWind = Math.min(...windHistory);
      const maxWind = Math.max(...windHistory);
      // Ветер действительно меняется во времени
      expect(maxWind - minWind).toBeGreaterThan(1);

      // Между соседними кадрами нет скачка
      for (let i = 1; i < windHistory.length; i++) {
        expect(Math.abs(windHistory[i] - windHistory[i - 1])).toBeLessThan(5);
      }
    });

    it('плавно проявляет снежинку сверху и гасит у нижней границы без изменения вертикальной скорости', () => {
      const model = new SnowMotionModel({
        flakeCount: 1,
        viewportWidth: 800,
        viewportHeight: 500,
        random: createSeededRandom(12),
      });
      model.seedInitialFlakes();
      const flake = model.getFlakes()[0];
      const baseSpeedY = flake.speedY;

      // Помещаем снежинку в середину экрана
      flake.y = 250;
      flake.impulseVy = 0;
      model.step(1 / 60);
      const midOpacity = flake.opacity;
      expect(midOpacity).toBeGreaterThan(0.1);

      // Помещаем снежинку в зону затухания у нижней границы (92% высоты)
      flake.y = 460;
      const yBeforeBottomStep = flake.y;
      const dt = 1 / 60;
      model.step(dt);
      const dyBottom = flake.y - yBeforeBottomStep;

      // Вертикальная скорость остаётся постоянной
      expect(dyBottom).toBeCloseTo(baseSpeedY * dt, 4);
      // Прозрачность у нижней границы ниже, чем в середине
      expect(flake.opacity).toBeLessThan(midOpacity);
    });
  });

  describe('стохастический спавн, интенсивность и лимиты', () => {
    it('создаёт неравномерные интервалы спавна и не превышает flakeCount', () => {
      const model = new SnowMotionModel({
        flakeCount: 25,
        viewportWidth: 1200,
        viewportHeight: 800,
        random: createSeededRandom(99),
      });

      const spawnTimes: number[] = [];
      let prevTotalSpawned = 0;
      let elapsed = 0;
      const dt = 0.02;

      for (let i = 0; i < 600; i++) {
        model.step(dt);
        elapsed += dt;
        const flakes = model.getFlakes();
        expect(flakes.length).toBeLessThanOrEqual(25);

        const maxId = flakes.reduce((acc, f) => Math.max(acc, f.id), prevTotalSpawned);
        if (maxId > prevTotalSpawned) {
          spawnTimes.push(elapsed);
          prevTotalSpawned = maxId;
        }
      }

      expect(spawnTimes.length).toBeGreaterThanOrEqual(6);
      const intervals: number[] = [];
      for (let i = 1; i < spawnTimes.length; i++) {
        intervals.push(Number((spawnTimes[i] - spawnTimes[i - 1]).toFixed(4)));
      }
      const uniqueIntervals = new Set(intervals);
      expect(uniqueIntervals.size).toBeGreaterThan(2);
    });

    it('поддерживает непрерывную случайную интенсивность с ненулевым минимумом и видимыми снежинками', () => {
      const model = new SnowMotionModel({
        flakeCount: 40,
        viewportWidth: 1200,
        viewportHeight: 700,
        random: createSeededRandom(314),
      });
      model.seedInitialFlakes();

      let minIntensity = Infinity;
      let maxIntensity = -Infinity;
      let minActiveFlakes = Infinity;

      // Симулируем 30 секунд шагами по 0.05 с
      for (let i = 0; i < 600; i++) {
        model.step(0.05);
        const intensity = model.getIntensity();
        minIntensity = Math.min(minIntensity, intensity);
        maxIntensity = Math.max(maxIntensity, intensity);
        minActiveFlakes = Math.min(minActiveFlakes, model.getFlakes().length);
      }

      expect(minIntensity).toBeGreaterThan(0);
      expect(maxIntensity).toBeGreaterThan(minIntensity);
      expect(minActiveFlakes).toBeGreaterThan(0);
    });

    it('защищает от пакетного навёрстывания после длинного dt', () => {
      const model = new SnowMotionModel({
        flakeCount: 60,
        viewportWidth: 1200,
        viewportHeight: 800,
        random: createSeededRandom(55),
      });

      // Имитируем длинный кадр (например, 10 секунд простоя)
      model.step(10);

      // После одного длинного кадра не должна появляться пачка снежинок
      expect(model.getFlakes().length).toBeLessThanOrEqual(1);
    });
  });

  describe('интерактивная реакция на курсор', () => {
    it('передаёт более сильный импульс ближнему слою, чем дальнему, и плавно демпфирует его', () => {
      const model = new SnowMotionModel({
        flakeCount: 60,
        viewportWidth: 1200,
        viewportHeight: 800,
        random: createSeededRandom(1234),
      });
      model.seedInitialFlakes();

      const findByLayer = (layer: SnowLayerId) =>
        model.getFlakes().find((f) => f.layer === layer);

      const farFlake = findByLayer('far');
      const nearFlake = findByLayer('near');
      expect(farFlake).toBeDefined();
      expect(nearFlake).toBeDefined();
      if (!farFlake || !nearFlake) {
        return;
      }

      // Ставим обе снежинки в одинаковую точку рядом с отрезком движения курсора
      farFlake.x = 400;
      farFlake.y = 320;
      farFlake.impulseVx = 0;
      farFlake.impulseVy = 0;

      nearFlake.x = 400;
      nearFlake.y = 320;
      nearFlake.impulseVx = 0;
      nearFlake.impulseVy = 0;

      // Проводим курсор горизонтально рядом со снежинками
      model.applyCursorSegment(340, 300, 460, 300, 1 / 60);

      const nearImpulseMag = Math.hypot(nearFlake.impulseVx, nearFlake.impulseVy);
      const farImpulseMag = Math.hypot(farFlake.impulseVx, farFlake.impulseVy);

      expect(nearImpulseMag).toBeGreaterThan(0);
      expect(nearImpulseMag).toBeGreaterThan(farImpulseMag);

      // После нескольких шагов импульс плавно затухает
      for (let i = 0; i < 30; i++) {
        model.step(1 / 60);
      }
      const dampedMag = Math.hypot(nearFlake.impulseVx, nearFlake.impulseVy);
      expect(dampedMag).toBeLessThan(nearImpulseMag);
    });

    it('запускает плавное таяние при прямом задевании ближней снежинки и удаляет её после растворения', () => {
      // Генератор, возвращающий малые значения (< 0.35), гарантирует срабатывание таяния
      const model = new SnowMotionModel({
        flakeCount: 30,
        viewportWidth: 1000,
        viewportHeight: 800,
        random: createSeededRandom(777),
      });
      model.seedInitialFlakes();

      const nearFlake = model.getFlakes().find((f) => f.layer === 'near');
      expect(nearFlake).toBeDefined();
      if (!nearFlake) {
        return;
      }

      nearFlake.x = 500;
      nearFlake.y = 300;
      const initialSize = nearFlake.size;

      // Несколько прямых проходов курсора по координатам снежинки
      for (let i = 0; i < 10 && !nearFlake.melting; i++) {
        model.applyCursorSegment(490, 300, 510, 300, 1 / 60);
      }

      expect(nearFlake.melting).toBe(true);

      // За несколько шагов размер и прозрачность уменьшаются
      model.step(0.05);
      model.step(0.05);
      expect(nearFlake.size).toBeLessThan(initialSize);
      expect(nearFlake.meltProgress).toBeGreaterThan(0);

      // К концу таяния снежинка полностью удаляется из активного списка
      for (let i = 0; i < 30; i++) {
        model.step(0.05);
      }
      expect(model.getFlakes().some((f) => f.id === nearFlake.id)).toBe(false);
    });

    it('распределяет начальные снежинки по всей высоте viewport при seedInitialFlakes', () => {
      const model = new SnowMotionModel({
        flakeCount: 60,
        viewportWidth: 1200,
        viewportHeight: 900,
        random: createSeededRandom(2026),
      });
      model.seedInitialFlakes();

      const flakes = model.getFlakes();
      const hasTop = flakes.some((f) => f.y < 300);
      const hasMid = flakes.some((f) => f.y >= 300 && f.y < 600);
      const hasBottom = flakes.some((f) => f.y >= 600);

      expect(hasTop).toBe(true);
      expect(hasMid).toBe(true);
      expect(hasBottom).toBe(true);
    });
  });
});
