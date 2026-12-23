import type { PDFDocumentProxy } from 'pdfjs-dist';
import { pageStatus, readingOrder, toBlocks, type Item } from './layout';
import type { Extracted, Page, Progress } from './types';

/** Reads every page of an open PDF. The caller opens it, since browsers and tests load pdf.js differently. */
export async function readPdf(pdf: PDFDocumentProxy, onProgress?: Progress): Promise<Extracted> {
  const pages: Page[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const view = page.getViewport({ scale: 1 });
    const [a, b, c, d, e, f] = view.transform;
    const { items } = await page.getTextContent();
    const placed: Item[] = [];
    for (const i of items) {
      if (!('str' in i) || !i.str.trim()) continue;
      const [, , i2, i3, x, y] = i.transform;
      placed.push({
        s: i.str,
        x: a * x + c * y + e,
        y: b * x + d * y + f,
        w: i.width,
        h: Math.hypot(a * i2 + c * i3, b * i2 + d * i3) || 10,
      });
    }

    // The size used for most of the letters is the body text
    const sizes = new Map<number, number>();
    for (const i of placed) {
      const k = Math.round(i.h * 2) / 2;
      sizes.set(k, (sizes.get(k) ?? 0) + i.s.length);
    }
    const body = [...sizes].sort((p, q) => q[1] - p[1])[0]?.[0] ?? 10;

    const { groups, cols } = readingOrder(placed, view.width);
    const blocks = toBlocks(groups, body);
    pages.push({ n, blocks, cols, status: pageStatus(blocks), w: view.width, h: view.height });
    page.cleanup();
    onProgress?.(n, pdf.numPages);
  }
  return { unit: 'page', pages };
}
