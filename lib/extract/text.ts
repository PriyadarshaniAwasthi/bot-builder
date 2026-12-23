import { paginate, tableText } from './blocks';
import type { Block, Extracted } from './types';

const LONGEST = 2400;

/** Reads plain text or Markdown: headings, tables and paragraphs. */
export function textBlocks(text: string): Block[] {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n|\n(?=#{1,6} )/)
    .filter((x) => x.trim())
    .flatMap((raw): Block[] => {
      const x = raw.trim();
      const lines = x.split('\n');
      const heading = /^#{1,6} (.+)/.exec(lines[0]);
      if (heading) return [{ type: 'h', text: heading[1] }, ...textBlocks(lines.slice(1).join('\n'))];
      if (lines.length > 1 && lines.every((l) => /^\s*\|.*\|\s*$/.test(l))) {
        const rows = lines
          .filter((l) => !/^[\s|:-]+$/.test(l))
          .map((l) => l.trim().slice(1, -1).split('|').map((c) => c.trim()));
        if (rows.length) return [{ type: 't', rows, text: tableText(rows) }];
      }
      return Array.from({ length: Math.ceil(x.length / LONGEST) }, (_, i) => ({
        type: 'p' as const,
        text: x.slice(i * LONGEST, (i + 1) * LONGEST),
      }));
    });
}

export const readText = (text: string): Extracted => ({ unit: 'part', pages: paginate(textBlocks(text)) });
