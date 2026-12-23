import type mammoth from 'mammoth';
import { paginate, tableText } from './blocks';
import type { Block, Extracted } from './types';

type Input = Parameters<typeof mammoth.convertToHtml>[0];
type ParseHtml = (html: string) => Document;
const parseInBrowser: ParseHtml = (html) => new DOMParser().parseFromString(html, 'text/html');
const clean = (s: string | null) => (s ?? '').trim().replace(/\s+/g, ' ');

/** Reads a Word file. Pictures are skipped. */
export async function readDocx(input: Input, parse: ParseHtml = parseInBrowser): Promise<Extracted> {
  const { default: word } = await import('mammoth');
  const convertImage = word.images.imgElement(async () => ({ src: '' }));
  const { value } = await word.convertToHtml(input, { convertImage });

  const blocks: Block[] = [];
  for (const e of parse(`<!doctype html><html><body>${value}</body></html>`).body.children) {
    if (e.tagName === 'TABLE') {
      const rows = [...e.querySelectorAll('tr')].map((r) => [...r.children].map((c) => clean(c.textContent)));
      const width = Math.max(0, ...rows.map((r) => r.length));
      if (!width) continue;
      for (const r of rows) while (r.length < width) r.push('');
      blocks.push({ type: 't', rows, text: tableText(rows) });
    } else if (/^[OU]L$/.test(e.tagName)) {
      for (const li of e.children) blocks.push({ type: 'p', text: '• ' + (li.textContent ?? '').trim() });
    } else if (e.textContent?.trim()) {
      blocks.push({ type: /^H\d/.test(e.tagName) ? 'h' : 'p', text: e.textContent.trim() });
    }
  }
  return { unit: 'part', pages: paginate(blocks) };
}
