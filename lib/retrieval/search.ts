/** Word search (BM25): rare words count more, and long passages don't win just by being long. */
import type { Chunk } from './chunks';

const STOP = new Set(
  'a an the of to in on for and or is are was were be been do does did what which who whom when where how why i my me you your it its this that these those with as at by from can could should would will if there have has had not any about tell please document file'.split(' '),
);
const stem = (w: string) =>
  w.length > 4 ? w.replace(/(ations?|ings?|ed|es|s|e)$/, '') || w : w.replace(/s$/, '') || w;

/** \p{M} keeps the vowel signs of Hindi and similar scripts inside their word. */
export const words = (t: string) =>
  (t.toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => !STOP.has(w)).map(stem);

type Doc = { chunk: Chunk; counts: Map<string, number>; length: number };
export type Index = { docs: Doc[]; docsWith: Map<string, number>; average: number };

export function makeIndex(chunks: Chunk[]): Index {
  const docsWith = new Map<string, number>();
  const docs = chunks.map((chunk) => {
    const all = [...words(chunk.text), ...words(chunk.head)];
    const counts = new Map<string, number>();
    for (const w of all) counts.set(w, (counts.get(w) ?? 0) + 1);
    for (const w of counts.keys()) docsWith.set(w, (docsWith.get(w) ?? 0) + 1);
    return { chunk, counts, length: all.length };
  });
  return { docs, docsWith, average: docs.reduce((a, d) => a + d.length, 0) / (docs.length || 1) };
}

/** terms are synonyms the question didn't use. They count half as much as its own words. */
export function search({ docs, docsWith, average }: Index, question: string, terms: string[] = [], limit = 8): Chunk[] {
  // With this few passages there is nothing to choose between, and leaving some out could lose the answer
  if (docs.length <= limit) return docs.map((d) => d.chunk);

  const weights = new Map(words(question).map((w) => [w, 1]));
  for (const w of terms.flatMap(words)) if (!weights.has(w)) weights.set(w, 0.5);

  const score = (d: Doc) => {
    let s = 0;
    for (const [w, weight] of weights) {
      const f = d.counts.get(w);
      if (!f) continue;
      const n = docsWith.get(w)!;
      const rarity = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      s += (weight * rarity * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * d.length) / average));
    }
    return s;
  };
  return docs
    .map((d) => ({ chunk: d.chunk, s: score(d) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.chunk);
}
