import { describe, expect, it } from 'vitest';
import { parsePagination } from './pagination.js';

describe('parsePagination', () => {
  it('uses defaults', () => {
    expect(parsePagination({})).toEqual({ limit: 50, offset: 0 });
  });
  it('caps the limit', () => {
    expect(parsePagination({ limit: '5000' }).limit).toBe(100);
    expect(parsePagination({ limit: '5000' }, 50, 500).limit).toBe(500);
  });
  it('rejects junk with an error the API turns into 400', () => {
    expect(() => parsePagination({ limit: 'abc' })).toThrow();
    expect(() => parsePagination({ offset: '-1' })).toThrow();
    expect(() => parsePagination({ limit: '0' })).toThrow();
  });
});
