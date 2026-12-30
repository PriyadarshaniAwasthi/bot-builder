import type { AskEvent, AskInput } from './index';

/** Asks the server and reports each event as it arrives. */
export async function sendQuestion(input: AskInput, onEvent: (e: AskEvent) => void, signal: AbortSignal) {
  const response = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  if (!response.ok || !response.body) throw new Error(`Asking failed: ${response.status}`);

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  let last: AskEvent | undefined;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (rest + value).split('\n');
    rest = lines.pop()!;
    for (const line of lines) onEvent((last = JSON.parse(line)));
  }
  if (last?.type !== 'answer' && last?.type !== 'error') throw new Error('The connection ended early');
}
