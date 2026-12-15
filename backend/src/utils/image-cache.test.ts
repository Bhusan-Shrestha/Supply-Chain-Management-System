import { describe, expect, it, vi } from 'vitest';
import { cachedImage } from './image-cache.js';

const MB = 1024 * 1024;

describe('cachedImage', () => {
  it('loads once, then answers from memory until it is pushed out', async () => {
    const load = vi.fn(() => Promise.resolve(Buffer.alloc(12 * MB)));
    await cachedImage('a', load);
    await cachedImage('a', load);
    expect(load).toHaveBeenCalledTimes(1);
    await cachedImage('b', load);
    await cachedImage('a', load); // 'a' is now newer than 'b'
    await cachedImage('c', load); // 36 MB is over the limit, so 'b' goes
    await cachedImage('a', load);
    expect(load).toHaveBeenCalledTimes(3);
    await cachedImage('b', load);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('does not remember a failure', async () => {
    await expect(cachedImage('x', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    expect(await cachedImage('x', () => Promise.resolve(Buffer.from('ok')))).toEqual(Buffer.from('ok'));
  });
});
