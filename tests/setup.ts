// Node has no <img> decoder; image format checks in loadImage still run on the bytes.
if (!('Image' in globalThis)) {
  (globalThis as Record<string, unknown>).Image = class { src = ''; decode() { return Promise.resolve(); } };
} else {
  HTMLImageElement.prototype.decode = () => Promise.resolve();
}
if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:test';
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => {};
