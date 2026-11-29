import { describe, expect, it, vi } from 'vitest';
import { exportArchives } from '../src/archive';
import { work } from './helpers';

const drift = vi.hoisted(() => ({ on: false }));
vi.mock('../src/markdown', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/markdown')>();
  return {
    ...original,
    deserialize: (...args: Parameters<typeof original.deserialize>) => {
      const article = original.deserialize(...args);
      if (drift.on) article.title += '（変化）';
      return article;
    },
  };
});

describe('export round-trip check', () => {
  it('stops when the re-read document would serialize differently', async () => {
    drift.on = true;
    await expect(exportArchives(work(['p.png']))).rejects.toThrow(/一致しない/);
  });
  it('exports normally when the document is stable', async () => {
    drift.on = false;
    await expect(exportArchives(work(['p.png']))).resolves.toHaveLength(2);
  });
});
