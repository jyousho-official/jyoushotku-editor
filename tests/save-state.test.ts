import { describe, expect, it } from 'vitest';
import { closeMessage, needsWarning, nextSaveState, type SaveEvent, type SaveState } from '../src/save-state';

const run = (events: SaveEvent[], start: SaveState = 'clean') => events.reduce(nextSaveState, start);

describe('unsaved warning after export', () => {
  it('keeps warning right after a successful export', () => {
    const state = run(['edit', 'exported']);
    expect(state).toBe('unconfirmed');
    expect(needsWarning(state)).toBe(true);
    expect(closeMessage(state)).toMatch(/保存したことが確認されていません/);
  });

  it('clears the warning only after the member confirms both ZIPs were saved', () => {
    expect(needsWarning(run(['edit', 'exported', 'confirmed']))).toBe(false);
  });

  it('confirming without an export does not clear unsaved edits', () => {
    expect(run(['edit', 'confirmed'])).toBe('dirty');
  });

  it('editing after export makes the article dirty again', () => {
    expect(run(['edit', 'exported', 'edit'])).toBe('dirty');
    expect(run(['edit', 'exported', 'confirmed', 'edit'])).toBe('dirty');
  });

  it('opening or creating another article resets the state', () => {
    expect(run(['edit', 'exported', 'reset'])).toBe('clean');
  });
});
