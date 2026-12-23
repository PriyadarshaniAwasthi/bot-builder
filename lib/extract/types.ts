/** A rectangle on a PDF page: left, top, right, bottom, in page units. */
export type Box = [number, number, number, number];
export type Line = { t: string; box: Box };

type Placed = { box?: Box; lines?: Line[] };
/** A heading, a paragraph or a table, in reading order. PDFs also record where it sits on the page. */
export type Block =
  | ({ type: 'h' | 'p'; text: string } & Placed)
  | ({ type: 't'; text: string; rows: string[][] } & Placed);

/** ok: readable. scan: no usable text. garbled: the PDF's fonts don't map to real letters. */
export type PageStatus = 'ok' | 'scan' | 'garbled';
export type Page = { n: number; blocks: Block[]; cols: 1 | 2; status: PageStatus; w?: number; h?: number };

/** PDFs have real pages. Word and text files are cut into numbered parts. */
export type Extracted = { unit: 'page' | 'part'; pages: Page[] };
export type Progress = (done: number, total: number) => void;
