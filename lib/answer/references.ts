/**
 * The model marks where each claim came from as [2 | words copied from source 2].
 * Only references whose copied words really are in a source we sent are kept.
 */
export type Source = { file: string; page: number; head?: string; text: string };
export type Reference = { file: string; page: number; quote: string };
export type AnswerPart = { text: string } | { ref: Reference };

const REFERENCE = /[ \t]*\[(\d+)\s*\|\s*([^[\]]*)\]/g;
const NOT_FOUND = /^\s*\[not found\]\s*/i;

/** Letters and digits only, so spacing, line breaks and table bars don't matter. */
export const squash = (t: string) => (t.toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}\p{N}]/gu) ?? []).join('');

/** What to show while the answer is still arriving: no references, finished or half-written. */
export const visibleText = (raw: string) =>
  raw.replace(NOT_FOUND, '').replace(REFERENCE, '').replace(/[ \t]*\[[^\]]*$/, '');

export function readAnswer(raw: string, sources: Source[]): { found: boolean; parts: AnswerPart[] } {
  const found = !NOT_FOUND.test(raw);
  const text = raw.replace(NOT_FOUND, '').trim();
  if (!found) return { found, parts: [{ text: text.replace(REFERENCE, '') }] };

  const squashed = sources.map((s) => squash(s.text));
  const check = (n: number, quote: string): Reference | null => {
    const q = squash(quote);
    if (q.length < 6) return null;
    // A right quote with a wrong number still points at a passage we sent
    const i = squashed[n - 1]?.includes(q) ? n - 1 : squashed.findIndex((s) => s.includes(q));
    return i < 0 ? null : { file: sources[i].file, page: sources[i].page, quote: quote.trim() };
  };

  const parts: AnswerPart[] = [];
  const addText = (t: string) => t && parts.push({ text: t });
  let at = 0;
  for (const m of text.matchAll(REFERENCE)) {
    addText(text.slice(at, m.index));
    at = m.index + m[0].length;
    const ref = check(Number(m[1]), m[2]);
    if (ref) parts.push({ ref });
  }
  addText(text.slice(at));
  return { found, parts };
}
