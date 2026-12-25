import { describe, expect, it } from 'vitest';
import { FeedbackSystem, type FloatingPop } from '../src/game/feel/FeedbackSystem';

describe('FeedbackSystem', () => {
  it('applies tiered feedback intensities (small < medium < large) and emits pops/bursts', () => {
    let now = 1000;
    const fs = new FeedbackSystem(() => now);
    const pops: FloatingPop[] = [];
    const bursts: string[] = [];
    const unsubPop = fs.subscribePops((p) => pops.push(p));
    const unsubBurst = fs.subscribeBursts((tier) => bursts.push(tier));

    fs.feedback('small', { nowMs: now });
    const smallTrauma = fs.getTrauma();
    expect(smallTrauma).toBeCloseTo(0.12, 4);
    expect(fs.getTimeScale(now)).toBe(1.0);
    expect(bursts).toEqual([]);

    fs.reset();
    fs.feedback('medium', { nowMs: now });
    const medTrauma = fs.getTrauma();
    expect(medTrauma).toBeGreaterThan(smallTrauma);
    expect(medTrauma).toBeCloseTo(0.28, 4);
    expect(fs.getTimeScale(now)).toBe(1.0);
    expect(bursts).toEqual(['medium']);

    fs.reset();
    fs.feedback('large', {
      nowMs: now,
      popKey: 'DrinkMug',
      floatingPop: { xPct: 50, yPct: 45, text: '+18', subtext: 'EXCELLENT!', kind: 'reward' },
    });
    const largeTrauma = fs.getTrauma();
    expect(largeTrauma).toBeGreaterThan(medTrauma);
    expect(largeTrauma).toBeCloseTo(0.55, 4);
    expect(fs.getTimeScale(now)).toBeCloseTo(0.15, 4);
    expect(fs.isHitStopActive(now)).toBe(true);
    expect(bursts).toEqual(['medium', 'large']);
    expect(pops).toHaveLength(1);
    expect(pops[0].text).toBe('+18');
    expect(pops[0].kind).toBe('reward');

    unsubPop();
    unsubBurst();
    fs.emitPop({ xPct: 20, yPct: 20, text: 'ignored', kind: 'info' }, now);
    expect(pops).toHaveLength(1);
  });

  it('decays trauma cleanly to exact 0 on unscaled real time even while timeScale < 1', () => {
    let now = 10_000;
    const fs = new FeedbackSystem(() => now);
    fs.updateSettings({ shakeStrength: 1.0, reducedMotion: false });

    // Trigger long slow-mo hit-stop AND trauma simultaneously
    fs.triggerHitStop(2000, 0.1, now);
    fs.addTrauma(0.5, now);
    expect(fs.getTimeScale(now)).toBeCloseTo(0.1, 4);

    // Step forward in 50ms unscaled increments while hit-stop is still active
    let sawNonZeroShake = false;
    for (let i = 0; i < 20; i++) {
      now += 50;
      expect(fs.getTimeScale(now)).toBeCloseTo(0.1, 4); // Still in hit-stop!
      const s = fs.sampleShake(now);
      if (Math.abs(s.x) > 0 || Math.abs(s.y) > 0 || Math.abs(s.roll) > 0) {
        sawNonZeroShake = true;
      }
    }
    expect(sawNonZeroShake).toBe(true);
    // After 1000ms at 1.65/s decay, 0.5 trauma must have decayed to exact 0
    expect(fs.getTrauma()).toBe(0);
    expect(fs.sampleShake(now + 50)).toEqual({ x: 0, y: 0, roll: 0, zoom: 0 });
  });

  it('suppresses shake when shakeStrength is 0 and suppresses all motion under reducedMotion', () => {
    let now = 2000;
    const fs = new FeedbackSystem(() => now);

    // shakeStrength: 0 -> positional/roll shake must be exact 0
    fs.updateSettings({ shakeStrength: 0, reducedMotion: false });
    fs.feedback('large', { nowMs: now });
    now += 30;
    const zeroShake = fs.sampleShake(now);
    expect(zeroShake.x).toBe(0);
    expect(zeroShake.y).toBe(0);
    expect(zeroShake.roll).toBe(0);

    // reducedMotion: true -> suppresses shake, zoom, hit-stop, and squash-and-stretch
    fs.reset();
    fs.updateSettings({ shakeStrength: 1.0, reducedMotion: true });
    fs.feedback('large', { nowMs: now, popKey: 'DrinkMug' });
    expect(fs.getTimeScale(now)).toBe(1.0);
    expect(fs.isHitStopActive(now)).toBe(false);
    now += 30;
    expect(fs.sampleShake(now)).toEqual({ x: 0, y: 0, roll: 0, zoom: 0 });
    expect(fs.sampleScale('DrinkMug', now)).toEqual({ x: 1, y: 1, z: 1 });
  });

  it('handles overlapping hit-stops without getting stuck and restores 1.0 cleanly', () => {
    let now = 5000;
    const fs = new FeedbackSystem(() => now);

    // First hit-stop: 70ms at 0.20x (expires at 5070)
    fs.triggerHitStop(70, 0.2, now);
    expect(fs.getTimeScale(now)).toBeCloseTo(0.2, 4);

    // Overlapping second hit-stop at +40ms: 80ms at 0.10x (extends deadline to 5120, keeps slowest 0.10)
    now = 5040;
    fs.triggerHitStop(80, 0.1, now);
    expect(fs.getTimeScale(now)).toBeCloseTo(0.1, 4);

    // Past first deadline (5080): must still be slowed at 0.10
    now = 5080;
    expect(fs.getTimeScale(now)).toBeCloseTo(0.1, 4);
    expect(fs.isHitStopActive(now)).toBe(true);

    // Overlapping shorter third hit-stop (deadline 5100 < 5120): must NOT shorten deadline
    fs.triggerHitStop(20, 0.4, now);
    now = 5110;
    expect(fs.getTimeScale(now)).toBeCloseTo(0.1, 4);

    // At/past final deadline (5120): cleanly restores exact 1.0
    now = 5120;
    expect(fs.getTimeScale(now)).toBe(1.0);
    expect(fs.isHitStopActive(now)).toBe(false);

    // reset() also restores 1.0 immediately during active hit-stop
    fs.triggerHitStop(500, 0.05, now);
    expect(fs.getTimeScale(now)).toBeCloseTo(0.05, 4);
    fs.reset();
    expect(fs.getTimeScale(now)).toBe(1.0);
  });

  it('animates squash-and-stretch and returns exact rest scale (1, 1, 1) once settled', () => {
    let now = 3000;
    const fs = new FeedbackSystem(() => now);
    fs.updateSettings({ reducedMotion: false });

    fs.popObject('BrewLever', 0.3, now, 240);

    // Immediately after trigger (t=0): squashed wide & short
    const startScale = fs.sampleScale('BrewLever', now);
    expect(startScale.x).toBeGreaterThan(1.05);
    expect(startScale.y).toBeLessThan(0.95);
    expect(startScale.z).toBeGreaterThan(1.05);

    // Mid-animation: still animated
    const midScale = fs.sampleScale('BrewLever', now + 100);
    expect(midScale.x).not.toBe(1);

    // At and after duration: exact rest scale (1, 1, 1)
    expect(fs.sampleScale('BrewLever', now + 240)).toEqual({ x: 1, y: 1, z: 1 });
    expect(fs.sampleScale('BrewLever', now + 500)).toEqual({ x: 1, y: 1, z: 1 });
  });
});
