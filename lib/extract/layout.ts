/** Turns the loose pieces of text on a PDF page into headings, paragraphs and tables in reading order. */
import { tableText } from './blocks';
import type { Block, Box, PageStatus } from './types';

export type Item = { s: string; x: number; y: number; w: number; h: number };
type Segment = { x: number; x2: number; t: string };
type TextLine = { y: number; h: number; x: number; x2: number; segs: Segment[] };

const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
const textLength = (l: TextLine) => l.segs.reduce((s, q) => s + q.t.length, 0);

export function toLines(items: Item[]): TextLine[] {
  const groups: { y: number; h: number; items: Item[] }[] = [];
  for (const it of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const g = groups.at(-1);
    if (g && Math.abs(g.y - it.y) < 0.5 * Math.min(g.h, it.h)) {
      g.items.push(it);
      g.h = Math.max(g.h, it.h);
    } else groups.push({ y: it.y, h: it.h, items: [it] });
  }
  return groups.map(({ y, h, items }) => {
    let segs: Segment[] = [];
    for (const it of items.sort((a, b) => a.x - b.x)) {
      const s = segs.at(-1);
      const gap = s ? it.x - s.x2 : 0;
      if (s && gap < 1.2 * h) {
        const space = gap > 0.12 * h && !/\s$/.test(s.t) && !/^\s/.test(it.s);
        s.t += (space ? ' ' : '') + it.s;
        s.x2 = Math.max(s.x2, it.x + it.w);
      } else segs.push({ x: it.x, x2: it.x + it.w, t: it.s });
    }
    // "1.   text" and bullets are list items, not table rows
    if (segs.length === 2 && /^\s*(\(?[\da-zA-Z]{1,3}[.)]|[•◦▪●\-–*])\s*$/.test(segs[0].t))
      segs = [{ x: segs[0].x, x2: segs[1].x2, t: segs[0].t.trim() + ' ' + segs[1].t }];
    return { y, h, segs, x: segs[0].x, x2: Math.max(...segs.map((s) => s.x2)) };
  });
}

/** Finds a two-column page and reads the left column before the right one. */
export function readingOrder(items: Item[], width: number): { groups: TextLine[][]; cols: 1 | 2 } {
  const one = () => ({ groups: [toLines(items)], cols: 1 as const });
  const crosses = (i: Item, g: number) => i.x < g - 1 && i.x + i.w > g + 1;

  let best: { g: number; c: number; d: number } | null = null;
  for (let g = width * 0.35; g <= width * 0.65; g += 3) {
    const c = items.filter((i) => crosses(i, g)).length;
    const d = Math.abs(g - width / 2);
    if (!best || c < best.c || (c === best.c && d < best.d)) best = { g, c, d };
  }
  if (!best || best.c > items.length * 0.12) return one();

  const { g } = best;
  const cross: Item[] = [], left: Item[] = [], right: Item[] = [];
  for (const i of items) (crosses(i, g) ? cross : i.x < g ? left : right).push(i);
  const A = toLines(left), B = toLines(right);
  if (Math.max(A.length, B.length) < 6 || Math.min(A.length, B.length) < 2) return one();

  // Both sides must look like running text, or this is a table or a form
  const isColumn = (lines: TextLine[]) => {
    const span = Math.max(...lines.map((l) => l.x2)) - Math.min(...lines.map((l) => l.x));
    const fill = median(lines.map((l) => l.segs.reduce((s, q) => s + q.x2 - q.x, 0) / span));
    return median(lines.map(textLength)) >= 20 && fill > 0.6 && span > width * 0.22;
  };
  if (!isColumn(A) || !isColumn(B)) return one();

  // Full-width lines, such as a title, split the columns into bands
  const groups: TextLine[][] = [];
  let y = -Infinity;
  for (const c of [...toLines(cross), null]) {
    const end = c ? c.y : Infinity;
    for (const side of [A, B]) {
      const band = side.filter((l) => l.y > y && l.y <= end);
      if (band.length) groups.push(band);
    }
    if (c) groups.push([c]);
    y = end;
  }
  return { groups, cols: 2 };
}

export function toBlocks(groups: TextLine[][], bodySize: number): Block[] {
  const out: Block[] = [];
  const place = (b: Block, l: TextLine) => {
    const q: Box = [l.x, l.y - l.h, l.x2, l.y + l.h * 0.3];
    const p = b.box;
    b.box = p ? [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])] : q;
    (b.lines ??= []).push({ t: l.segs.map((s) => s.t.trim()).join(' '), box: q });
  };

  for (const L of groups) {
    let cur: Block | null = null;
    let prev: TextLine | null = null;
    for (let i = 0; i < L.length; i++) {
      // Three or more lines with several segments form a table. A single segment between them is a wrapped cell.
      let j = i, n = 0;
      while (
        j < L.length &&
        (L[j].segs.length > 1 ||
          (n > 0 && L[j + 1]?.segs.length > 1 && L[j].x > L[i].x + 5 && L[j].y - L[j - 1].y < 2 * L[j].h))
      ) {
        if (L[j].segs.length > 1) n++;
        j++;
      }
      if (n >= 3) {
        out.push(toTable(L.slice(i, j), place));
        cur = prev = null;
        i = j - 1;
        continue;
      }

      const l = L[i];
      const t = l.segs.map((s) => s.t.trim()).join('   ').trim();
      if (!t) continue;
      const numbered = t.length < 80 && /^\d+(\.\d+)*\.?\s+[A-Z]/.test(t) && !/[.,;]$/.test(t);
      const head = t.length < 120 && (l.h >= bodySize * 1.15 || numbered);
      const bullet = /^([•◦▪●–*-]|\(?\d{1,2}[.)])\s/.test(t);
      const joins =
        cur && prev && !bullet && (cur.type === 'h') === head &&
        l.y - prev.y < 1.75 * Math.max(l.h, prev.h) && Math.abs(l.h - prev.h) < 0.2 * l.h;
      if (cur && joins) {
        const hyphen = /[a-z]-$/.test(cur.text) && /^[a-z]/.test(t);
        cur.text = hyphen ? cur.text.slice(0, -1) + t : cur.text + ' ' + t;
      } else out.push((cur = { type: head ? 'h' : 'p', text: t }));
      place(cur, l);
      prev = l;
    }
  }
  return out;
}

function toTable(run: TextLine[], place: (b: Block, l: TextLine) => void): Block {
  const cols = run.reduce((a, b) => (b.segs.length > a.segs.length ? b : a)).segs;
  const rows: string[][] = [];
  const block: Block = { type: 't', rows, text: '' };
  for (const l of run) {
    place(block, l);
    if (l.segs.length > 1 || !rows.length) rows.push(cols.map(() => ''));
    const row = rows[rows.length - 1];
    for (const s of l.segs) {
      let k = 0, most = -Infinity;
      cols.forEach((c, q) => {
        const overlap = Math.min(c.x2, s.x2) - Math.max(c.x, s.x);
        if (overlap > most) (most = overlap), (k = q);
      });
      row[k] = (row[k] + ' ' + s.t.trim()).trim();
    }
  }
  block.text = tableText(rows);
  return block;
}

export function pageStatus(blocks: Block[]): PageStatus {
  const t = blocks.map((b) => b.text).join('');
  if (t.replace(/\s/g, '').length < 30) return 'scan';
  const odd = (t.match(/[\uFFFD\uE000-\uF8FF\u0000-\u0008]/g) ?? []).length;
  return odd > t.length * 0.05 ? 'garbled' : 'ok';
}
