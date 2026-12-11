import { describe, expect, it } from 'vitest';
import { rupees } from './money.js';

describe('rupees', () => {
  it('drops the decimals of a whole amount', () => {
    expect(rupees('460.00')).toBe('460');
    expect(rupees(460)).toBe('460');
    expect(rupees('0.00')).toBe('0');
  });
  it('keeps paisa when there are any', () => {
    expect(rupees('610.20')).toBe('610.20');
    expect(rupees('0.5')).toBe('0.50');
  });
  it('never returns NaN for bad input', () => {
    expect(rupees(undefined)).toBe('0');
    expect(rupees('abc')).toBe('0');
  });
});
