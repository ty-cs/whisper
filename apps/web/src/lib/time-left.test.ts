import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeTimeLeft } from './time-left.js';

describe('describeTimeLeft', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const inSeconds = (seconds: number) =>
    describeTimeLeft(Math.floor(Date.now() / 1000) + seconds);

  it('returns null once expired', () => {
    expect(inSeconds(-1)).toBeNull();
    expect(inSeconds(0)).toBeNull();
  });

  it('uses the largest whole unit', () => {
    expect(inSeconds(45)).toBe('45 seconds');
    expect(inSeconds(5 * 60)).toBe('5 minutes');
    expect(inSeconds(24 * 3600 - 1)).toBe('23 hours');
    expect(inSeconds(30 * 24 * 3600)).toBe('30 days');
  });

  it('drops the plural for one', () => {
    expect(inSeconds(1)).toBe('1 second');
    expect(inSeconds(60)).toBe('1 minute');
    expect(inSeconds(3600)).toBe('1 hour');
    expect(inSeconds(24 * 3600)).toBe('1 day');
  });
});
