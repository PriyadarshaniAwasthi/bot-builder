'use client';
// Test page for phases 1 and 2: choose a file, ask about it, and see the text a bot reads. Phase 3 replaces it with My bots.
import { useRef, useState } from 'react';
import { ACCEPT, ReadError, readFile, type Block, type Extracted, type Page } from '@/lib/extract';
import { Questions } from './questions';

type State =
  | { is: 'empty' }
  | { is: 'reading'; name: string; done?: string }
  | { is: 'failed'; message: string }
  | { is: 'ready'; id: number; name: string; file: Extracted };

export default function TestPage() {
  const [state, setState] = useState<State>({ is: 'empty' });
  const latest = useRef(0);

  async function open(file?: File) {
    if (!file) return;
    const id = ++latest.current;
    const show = (s: State) => id === latest.current && setState(s);
    show({ is: 'reading', name: file.name });
    try {
      const out = await readFile(file, (n, total) => show({ is: 'reading', name: file.name, done: `page ${n} of ${total}` }));
      show({ is: 'ready', id, name: file.name, file: out });
    } catch (e) {
      console.warn(e);
      show({ is: 'failed', message: e instanceof ReadError ? e.message : `${file.name} couldn’t be read. Try again.` });
    }
  }

  return (
    <main>
      <h1>Ask a file</h1>
      <p>
        <label>
          PDF, Word, text or Markdown{' '}
          <input type="file" accept={ACCEPT} onChange={(e) => { open(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </p>
      <div role="status">
        {state.is === 'reading' && <p>Reading {state.name}{state.done && `, ${state.done}`}</p>}
        {state.is === 'failed' && <p className="error">{state.message}</p>}
        {state.is === 'ready' && <p><strong>{state.name}</strong>: {summary(state.file)}</p>}
      </div>
      {state.is === 'ready' && <Questions key={state.id} file={forQuestions(state.name, state.file)} />}
      {state.is === 'ready' && state.file.pages.map((p) => <PageText key={p.n} page={p} unit={state.file.unit} />)}
    </main>
  );
}

/** Leaves out the line positions, which only the page view needs. */
const forQuestions = (name: string, { unit, pages }: Extracted) => ({
  id: name,
  name,
  unit,
  pages: pages.map(({ n, status, blocks }) => ({
    n,
    status,
    blocks: blocks.map((b) => (b.type === 't' ? { type: b.type, text: b.text, rows: b.rows } : { type: b.type, text: b.text })),
  })),
});

function summary({ pages, unit }: Extracted) {
  const skipped = pages.filter((p) => p.status !== 'ok').length;
  const count = `${pages.length} ${unit}${pages.length === 1 ? '' : 's'}`;
  return skipped ? `${count}, ${skipped} couldn’t be read as text` : count;
}

const NOTE = { ok: '', scan: 'No text found. This page may be a scan or blank.', garbled: 'The text on this page looks garbled.' };

function PageText({ page, unit }: { page: Page; unit: string }) {
  return (
    <section className="page" id={`${unit}-${page.n}`}>
      <h2>{unit === 'page' ? 'Page' : 'Part'} {page.n}</h2>
      {page.cols === 2 && <p className="muted">Read as two columns</p>}
      {NOTE[page.status] && <p className="error">{NOTE[page.status]}</p>}
      {page.blocks.map((b, i) => <BlockText key={i} block={b} />)}
    </section>
  );
}

function BlockText({ block }: { block: Block }) {
  if (block.type !== 't') return block.type === 'h' ? <h3>{block.text}</h3> : <p>{block.text}</p>;
  return (
    <div className="scroll">
      <table>
        <tbody>{block.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
