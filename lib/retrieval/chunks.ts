import { tableText } from '../extract/blocks';
import type { PageStatus } from '../extract/types';

/** The part of an extracted file that search and answers need. */
export type SourceFile = {
  id: string;
  name: string;
  unit: 'page' | 'part';
  pages: { n: number; status: PageStatus; blocks: SourceBlock[] }[];
};
type SourceBlock = { type: 'h' | 'p'; text: string } | { type: 't'; text: string; rows: string[][] };

/** A passage. It never crosses a page, so a reference to it always has one page number. */
export type Chunk = { file: string; page: number; head: string; text: string };

const SIZE = 1400;

export function makeChunks(file: SourceFile): Chunk[] {
  const out: Chunk[] = [];
  let head = '';
  for (const page of file.pages) {
    if (page.status !== 'ok') continue;
    let c: Chunk | null = null;
    const start = () => {
      out.push((c = { file: file.id, page: page.n, head, text: '' }));
      return c;
    };
    const add = (text: string, isParagraph: boolean) => {
      let to = c ?? start();
      if (to.text && to.text.length + text.length > SIZE) {
        // Repeat the last sentence, so a thought split over two passages can still be found
        const last = isParagraph ? (/[^.!?\n]+[.!?]\s*$/.exec(to.text)?.[0].trim() ?? '') : '';
        to = start();
        if (last.length < 240) to.text = last;
      }
      to.text += (to.text ? '\n' : '') + text;
    };

    for (const b of page.blocks) {
      if (b.type === 'h') {
        head = b.text;
        let to: Chunk = c ?? start();
        if (to.text.length > 200) to = start();
        to.head = head;
        to.text += (to.text ? '\n' : '') + b.text;
      } else if (b.type === 't') {
        for (const t of splitTable(b.rows)) add(t, false);
      } else {
        for (const t of splitText(b.text)) add(t, true);
      }
    }
  }
  return out.filter((c) => c.text.trim());
}

/** Keeps a table whole, or repeats its header row in each piece. */
function splitTable([header, ...rows]: string[][]): string[] {
  if (!header) return [];
  const out: string[] = [];
  let part: string[][] = [];
  for (const r of rows) {
    if (part.length && tableText([header, ...part, r]).length > SIZE) {
      out.push(tableText([header, ...part]));
      part = [];
    }
    part.push(r);
  }
  return [...out, tableText([header, ...part])];
}

function splitText(text: string): string[] {
  if (text.length <= SIZE) return [text];
  const out: string[] = [];
  let s = '';
  for (const sentence of text.match(/[^.!?]+[.!?]*\s*|[.!?]+/g) ?? []) {
    if (s && s.length + sentence.length > SIZE * 0.8) {
      out.push(s.trim());
      s = '';
    }
    s += sentence;
  }
  return [...out, s.trim()].filter(Boolean);
}
