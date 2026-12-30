'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Answer, AskEvent } from '@/lib/answer';
import { sendQuestion } from '@/lib/answer/client';
import { visibleText } from '@/lib/answer/references';
import type { SourceFile } from '@/lib/retrieval/chunks';

type Asked = { id: number; question: string; status?: string; raw: string; answer?: Answer; error?: string };

export function Questions({ file }: { file: SourceFile }) {
  const [asked, setAsked] = useState<Asked[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<AbortController | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const question = text.trim();
    if (!question || busy) return;
    const control = new AbortController();
    running.current = control;
    setBusy(control);
    setText('');

    const id = asked.length;
    const history = asked.flatMap((a) => (a.answer ? [{ question: a.question, answer: plain(a.answer) }] : [])).slice(-3);
    const update = (change: (a: Asked) => Partial<Asked>) =>
      setAsked((all) => all.map((a) => (a.id === id ? { ...a, ...change(a) } : a)));
    setAsked((all) => [...all, { id, question, raw: '', status: 'Sending' }]);

    const onEvent = (e: AskEvent) => {
      if (e.type === 'status') update(() => ({ status: e.text }));
      else if (e.type === 'text') update((a) => ({ raw: a.raw + e.piece }));
      else if (e.type === 'answer') update(() => ({ status: undefined, answer: e.answer }));
      else update(() => ({ status: undefined, raw: '', error: e.text }));
    };
    try {
      await sendQuestion({ files: [file], question, history }, onEvent, control.signal);
    } catch (e) {
      if (!control.signal.aborted) console.warn(e);
      const error = control.signal.aborted ? 'Stopped.' : 'The connection was lost. Try again.';
      update(() => ({ status: undefined, error }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section>
      <h2>Ask about this file</h2>
      <form onSubmit={submit} className="ask">
        <input aria-label="Question" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
        {busy ? <button type="button" onClick={() => busy.abort()}>Stop</button> : <button>Ask</button>}
      </form>
      <div aria-live="polite">
        {[...asked].reverse().map((a) => (
          <article key={a.id}>
            <h3>{a.question}</h3>
            {a.answer ? <AnswerText answer={a.answer} unit={file.unit} /> : a.raw && <p className="answer">{tidy(visibleText(a.raw))}</p>}
            {a.status && <p className="muted">{a.status}</p>}
            {a.error && <p className="error">{a.error}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

const tidy = (t: string) => t.replace(/\*\*/g, '');
const plain = (a: Answer) => tidy(a.parts.map((p) => ('text' in p ? p.text : '')).join(''));

function AnswerText({ answer, unit }: { answer: Answer; unit: string }) {
  const hasReference = answer.parts.some((p) => 'ref' in p);
  return (
    <>
      {!answer.found && <p><strong>This isn’t in the file.</strong></p>}
      <p className="answer">
        {answer.parts.map((p, i) =>
          'text' in p ? tidy(p.text) : <a key={i} href={`#${unit}-${p.ref.page}`} title={p.ref.quote}> ({unit} {p.ref.page}: “{p.ref.quote}”)</a>,
        )}
      </p>
      {answer.found && !hasReference && <p className="error">No reference could be confirmed for this answer. Check it against the file.</p>}
      {answer.cut && <p className="muted">This answer was too long and stops early.</p>}
      {answer.skippedPages > 0 && <p className="muted">Some pages couldn’t be read, so something may be missing.</p>}
    </>
  );
}
