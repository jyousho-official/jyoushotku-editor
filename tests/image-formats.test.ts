// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectImageFormat, loadImage, rasterImageName } from '../src/article';
import { png } from './helpers';

const jpeg = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]);
const heic = new Uint8Array([
  0, 0, 0, 24,
  0x66, 0x74, 0x79, 0x70,
  0x68, 0x65, 0x69, 0x63,
  0, 0, 0, 0,
  0x6d, 0x69, 0x66, 0x31,
]);

afterEach(() => {
  vi.restoreAllMocks();
  HTMLImageElement.prototype.decode = () => Promise.resolve();
  delete (HTMLImageElement.prototype as { naturalWidth?: number }).naturalWidth;
  delete (HTMLImageElement.prototype as { naturalHeight?: number }).naturalHeight;
});

describe('image format detection for Mac/iPad files', () => {
  it('detects raster magic before a misleading HEIC name', () => {
    expect(detectImageFormat(jpeg, 'IMG_0001.HEIC', 'image/heic')).toBe('image/jpeg');
    expect(detectImageFormat(png, 'photo.HEIC')).toBe('image/png');
  });

  it('detects HEIC from ftyp, extension, or MIME', () => {
    expect(detectImageFormat(heic)).toBe('image/heic');
    expect(detectImageFormat(new Uint8Array(), 'IMG_0001.heif')).toBe('image/heic');
    expect(detectImageFormat(new Uint8Array(), 'image', 'image/heic')).toBe('image/heic');
  });

  it('builds an NFC JPEG name from an NFD HEIC name', () => {
    expect(rasterImageName('が.HEIC'.normalize('NFD'), 'image/jpeg')).toBe('が.jpg');
    expect(rasterImageName('IMG_0001', 'image/jpeg')).toBe('IMG_0001.jpg');
  });

  it('aligns a transcoded JPEG that kept a HEIC name when converting', async () => {
    const loaded = await loadImage('IMG_0001.HEIC', new Blob([jpeg], { type: 'image/heic' }), { convertHeic: true });
    expect(loaded.name).toBe('IMG_0001.jpg');
    expect(loaded.blob.type).toBe('image/jpeg');
  });

  it('keeps the original name and rejects a HEIC extension on import', async () => {
    await expect(loadImage('IMG_0001.HEIC', new Blob([jpeg]))).rejects.toThrow(/拡張子と実際の画像形式/);
    await expect(loadImage('IMG_0001.HEIC', new Blob([heic]))).rejects.toThrow(/HEIC\/HEIF/);
  });

  it('converts a decodable HEIC pick to JPEG', async () => {
    const jpegBlob = new Blob([jpeg], { type: 'image/jpeg' });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage() {},
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
      callback(jpegBlob);
    });
    Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 2 });
    Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', { configurable: true, get: () => 2 });
    const loaded = await loadImage('写真.HEIC'.normalize('NFD'), new File([heic], '写真.HEIC', { type: 'image/heic' }),
      { convertHeic: true });
    expect(loaded.name).toBe('写真.jpg');
    expect(loaded.blob.type).toBe('image/jpeg');
    expect(new Uint8Array(await loaded.blob.slice(0, 3).arrayBuffer())).toEqual(jpeg.slice(0, 3));
  });

  it('explains when the browser cannot decode a HEIC pick', async () => {
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error('decode'));
    await expect(loadImage('IMG_0001.HEIC', new Blob([heic], { type: 'image/heic' }), { convertHeic: true }))
      .rejects.toThrow(/JPEG または PNG に書き出して/);
  });
});
