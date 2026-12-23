import type { Block, Page } from './types';

const row = (r: string[]) => '| ' + r.map((c) => c.replace(/\|/g, '/')).join(' | ') + ' |';
/** A table as Markdown, which is how the AI model will see it. */
export const tableText = (rows: string[][]) =>
  [row(rows[0]), '|' + rows[0].map(() => '---').join('|') + '|', ...rows.slice(1).map(row)].join('\n');

/** Cuts a file without real pages into numbered parts, preferring to break at a heading. */
export function paginate(blocks: Block[]): Page[] {
  const pages: Page[] = [];
  let length = 0;
  for (const b of blocks) {
    if (!pages.length || length > 2600 || (b.type === 'h' && length > 1500)) {
      pages.push({ n: pages.length + 1, blocks: [], cols: 1, status: 'ok' });
      length = 0;
    }
    pages[pages.length - 1].blocks.push(b);
    length += b.text.length;
  }
  return pages;
}
