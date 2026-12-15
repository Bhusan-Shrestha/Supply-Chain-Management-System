import { describe, expect, it, vi } from 'vitest';
import { nepalToday } from '../utils/nepal-time.js';

vi.mock('../db/postgres.js', () => ({ pool: {} }));
vi.mock('../services/notify.service.js', () => ({ notifyOrg: vi.fn() }));

const { advanceOf, toPaisa } = await import('./payment.model.js');

describe('credit money rules', () => {
  it('splits an odd total so the halves add up', () => {
    const total = toPaisa('1001.01');
    expect(advanceOf(total) + (total - advanceOf(total))).toBe(total);
    expect(advanceOf(100_101)).toBe(50_051);
  });

  it('counts the day in Nepal, which is ahead of UTC', () => {
    // 20:00 UTC on the 19th is already 01:45 on the 20th in Nepal.
    expect(nepalToday(new Date('2026-12-19T20:00:00Z'))).toBe('2026-12-20');
    expect(nepalToday(new Date('2026-12-19T17:00:00Z'))).toBe('2026-12-19');
  });
});
