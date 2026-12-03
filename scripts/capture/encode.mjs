// WebP encoding through Chromium's canvas, so the capture scripts need no image
// tooling beyond Playwright.

/**
 * Scales a PNG to at most `width` pixels wide and encodes it as WebP.
 * @param {import('playwright').Browser} browser
 * @param {Buffer} png
 * @param {{ width?: number, quality?: number }} options
 * @returns {Promise<Buffer>}
 */
export async function encodeWebp(browser, png, { width = 1600, quality = 0.86 } = {}) {
   const page = await browser.newPage();
   try {
      const dataUrl = await page.evaluate(
         async ({ src, width, quality }) => {
            const img = new Image();
            img.src = src;
            await img.decode();
            const scale = Math.min(1, width / img.naturalWidth);
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.naturalWidth * scale);
            canvas.height = Math.round(img.naturalHeight * scale);
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/webp', quality);
         },
         { src: `data:image/png;base64,${png.toString('base64')}`, width, quality }
      );
      return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
   } finally {
      await page.close();
   }
}
