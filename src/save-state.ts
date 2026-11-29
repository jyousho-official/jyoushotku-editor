// 'unconfirmed' means ZIPs were generated but the member has not confirmed that both were saved.
export type SaveState = 'clean' | 'dirty' | 'unconfirmed';
export type SaveEvent = 'edit' | 'exported' | 'confirmed' | 'reset';

export function nextSaveState(state: SaveState, event: SaveEvent): SaveState {
  switch (event) {
    case 'edit': return 'dirty';
    case 'exported': return 'unconfirmed';
    case 'confirmed': return state === 'unconfirmed' ? 'clean' : state;
    case 'reset': return 'clean';
  }
}

export const needsWarning = (state: SaveState) => state !== 'clean';

export function closeMessage(state: SaveState): string {
  return state === 'unconfirmed'
    ? '書き出したZIPを2つとも保存したことが確認されていません。現在の記事を閉じますか？'
    : 'まだ書き出していない変更があります。現在の記事を閉じますか？';
}
