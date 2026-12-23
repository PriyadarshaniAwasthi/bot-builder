import { parseHTML } from 'linkedom';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { ReadError, readFile } from '@/lib/extract';
import { readDocx } from '@/lib/extract/docx';
import { pageStatus } from '@/lib/extract/layout';
import { readPdf } from '@/lib/extract/pdf';
import { readText, textBlocks } from '@/lib/extract/text';
import { makeDocx, makePdf, para, table, type Put } from './samples';

const open = async (pages: Put[][]) => {
  const task = getDocument({ data: makePdf(pages), useSystemFonts: true });
  try {
    return await readPdf(await task.promise);
  } finally {
    await task.destroy();
  }
};

describe('PDF', () => {
  it('finds headings and joins wrapped lines, including split words', async () => {
    const { unit, pages } = await open([[
      { t: 'Photosynthesis', x: 60, y: 80, size: 20 },
      { t: 'Green plants make their own food. The process is called photo-', x: 60, y: 120 },
      { t: 'synthesis and it needs light.', x: 60, y: 134 },
    ]]);
    expect(unit).toBe('page');
    expect(pages[0].status).toBe('ok');
    expect(pages[0].blocks.map((b) => [b.type, b.text])).toEqual([
      ['h', 'Photosynthesis'],
      ['p', 'Green plants make their own food. The process is called photosynthesis and it needs light.'],
    ]);
  });

  it('keeps the position of each line inside the page', async () => {
    const { pages } = await open([[{ t: 'The light is absorbed by chlorophyll in leaves.', x: 60, y: 200 }]]);
    const [line] = pages[0].blocks[0].lines!;
    expect(line.t).toBe('The light is absorbed by chlorophyll in leaves.');
    expect(line.box[0]).toBeCloseTo(60, 0);
    expect(line.box[1]).toBeLessThan(200);
    expect(line.box[3]).toBeGreaterThan(200);
  });

  it('reads the left column before the right one', async () => {
    const column = (name: string, x: number) =>
      Array.from({ length: 8 }, (_, i) => ({ t: `${name} column has a line number ${i + 1} here`, x, y: 120 + i * 14 }));
    const { pages } = await open([[
      { t: 'A title that runs across the whole width of this page', x: 60, y: 80, size: 18 },
      ...column('Left', 50),
      ...column('Right', 320),
    ]]);
    const text = pages[0].blocks.map((b) => b.text).join('\n');
    expect(pages[0].cols).toBe(2);
    expect(text.indexOf('A title')).toBe(0);
    expect(text.indexOf('Left column has a line number 8')).toBeLessThan(text.indexOf('Right column has a line number 1'));
  });

  it('keeps table rows and columns together', async () => {
    const rows = [['Part', 'Job'], ['Root', 'Takes in water'], ['Leaf', 'Makes food'], ['Stem', 'Carries water']];
    const { pages } = await open([rows.flatMap((r, i) => r.map((t, j) => ({ t, x: 60 + j * 200, y: 100 + i * 18 })))]);
    expect(pages[0].blocks).toHaveLength(1);
    expect(pages[0].blocks[0]).toMatchObject({ type: 't', rows });
  });

  it('marks a page without text, and still reads the others', async () => {
    const { pages } = await open([[], [{ t: 'This second page has ordinary readable text on it.', x: 60, y: 100 }]]);
    expect(pages.map((p) => [p.n, p.status])).toEqual([[1, 'scan'], [2, 'ok']]);
  });

  it('marks garbled letters', () => {
    expect(pageStatus([{ type: 'p', text: '\uE001\uE002 '.repeat(30) }])).toBe('garbled');
  });
});

describe('Word', () => {
  it('reads headings, paragraphs and tables', async () => {
    const buffer = await makeDocx(
      para('The cell', 'Heading1') + para('Cells are the smallest unit of life.') + table([['Part', 'Job'], ['Nucleus', 'Controls the cell']]),
    );
    const parse = (html: string) => parseHTML(html).document as unknown as Document;
    const { unit, pages } = await readDocx({ buffer }, parse);
    expect(unit).toBe('part');
    expect(pages[0].blocks).toMatchObject([
      { type: 'h', text: 'The cell' },
      { type: 'p', text: 'Cells are the smallest unit of life.' },
      { type: 't', rows: [['Part', 'Job'], ['Nucleus', 'Controls the cell']] },
    ]);
  });
});

describe('text', () => {
  it('reads Markdown headings and tables', () => {
    expect(textBlocks('# Plants\nThey grow.\n\n| A | B |\n|---|---|\n| 1 | 2 |')).toMatchObject([
      { type: 'h', text: 'Plants' },
      { type: 'p', text: 'They grow.' },
      { type: 't', rows: [['A', 'B'], ['1', '2']] },
    ]);
  });

  it('cuts long text into numbered parts without losing any', () => {
    const paragraphs = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} ` + 'word '.repeat(120).trim());
    const { pages } = readText(paragraphs.join('\r\n\r\n'));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.map((p) => p.n)).toEqual(pages.map((_, i) => i + 1));
    expect(pages.flatMap((p) => p.blocks.map((b) => b.text))).toEqual(paragraphs);
  });
});

describe('files that can’t be used', () => {
  const failure = (name: string, body: string) =>
    readFile(new File([body], name)).then(() => null, (e) => e);

  it.each([
    ['photo.png', 'x', /can’t be used/],
    ['empty.txt', ' \n ', /has no text/],
    ['broken.docx', 'not a Word file', /couldn’t be opened/],
  ])('%s gives a clear message', async (name, body, message) => {
    const e = await failure(name, body);
    expect(e).toBeInstanceOf(ReadError);
    expect(e.message).toMatch(message);
  });
});
