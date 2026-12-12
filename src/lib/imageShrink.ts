/**
 * Reads a picture file and returns it as a JPEG data URL no bigger than `max`
 * pixels on its long side. Chart screenshots are stored with the trade, so a
 * full-size phone or 4K capture would make every save slow.
 */
export function shrinkImage(file: File, max = 1600, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('That file is not a picture.')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
      const ctx = c.getContext('2d');
      URL.revokeObjectURL(url);
      if (!ctx) { reject(new Error('This browser could not read the picture.')); return; }
      // Screenshots with a see-through background would turn black as JPEG
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture could not be opened.')); };
    img.src = url;
  });
}

/**
 * Makes a saved picture small enough to send to the coach: a JPEG data URL no
 * bigger than `max` pixels on its long side. Older charts were saved full size.
 * Resolves with null when the picture cannot be read.
 */
export function shrinkDataUrl(src: string, max = 1568, quality = 0.85): Promise<string | null> {
  return new Promise(resolve => {
    const img = new Image();
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
        const ctx = c.getContext('2d');
        if (!ctx) { resolve(null); return; }
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', quality));
      } catch { resolve(null); } // a picture from another site that does not allow reading
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
