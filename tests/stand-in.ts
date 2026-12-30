/**
 * A free stand-in for the Claude API: same requests and replies, no AI.
 * To use the app with it:
 *   node tests/stand-in.ts
 *   ANTHROPIC_BASE_URL=http://127.0.0.1:4010 ANTHROPIC_API_KEY=stand-in npm run dev
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export type Sent = {
  model: string;
  system: string;
  stream?: boolean;
  messages: { content: string }[];
  output_config: { effort: string; format?: unknown };
};
export type Reply = { text?: string; stop?: string; status?: number; error?: string; wait?: number };

export function standIn(reply: (sent: Sent) => Reply): Server {
  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    for await (const piece of req) body += piece;
    const sent: Sent = JSON.parse(body);
    const { text = '', stop = 'end_turn', status = 200, error, wait = 0 } = reply(sent);

    if (status !== 200) {
      res.writeHead(status, { 'content-type': 'application/json', 'x-should-retry': 'false' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'error', message: error ?? 'stand-in error' } }));
    }
    const usage = { input_tokens: 1, output_tokens: 1 };
    const message = { id: 'msg_1', type: 'message', role: 'assistant', model: sent.model, content: [] as unknown[], stop_reason: null as string | null, stop_sequence: null, usage };
    if (!sent.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ...message, content: [{ type: 'text', text }], stop_reason: stop }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send('message_start', { message });
    send('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
    send('content_block_stop', { index: 0 });
    send('content_block_start', { index: 1, content_block: { type: 'text', text: '' } });
    for (const piece of text.match(/[^]{1,7}/g) ?? []) {
      if (res.destroyed) return;
      send('content_block_delta', { index: 1, delta: { type: 'text_delta', text: piece } });
      if (wait) await new Promise((r) => setTimeout(r, wait));
    }
    send('content_block_stop', { index: 1 });
    send('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage });
    send('message_stop', {});
    res.end();
  });
}

/** Answers with the source sentence that shares most words with the question. */
function pretend(sent: Sent): Reply {
  const prompt = sent.messages[0].content;
  const question = prompt.slice(prompt.lastIndexOf('Question: ') + 10);
  if (sent.output_config.format) return { text: JSON.stringify({ route: /summar/i.test(question) ? 'whole' : 'specific', question, terms: [] }) };

  const asked = new Set(question.toLowerCase().match(/\p{L}{4,}/gu) ?? []);
  let best = { n: '', text: '', score: 1 };
  let n = '';
  for (const line of prompt.slice(0, prompt.lastIndexOf('Question: ')).split('\n')) {
    const label = /^\[(\d+)\] /.exec(line);
    if (label) n = label[1];
    else
      for (const text of line.match(/[^.!?]+/g) ?? []) {
        const score = (text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => asked.has(w)).length;
        if (score > best.score) best = { n, text: text.trim(), score };
      }
  }
  if (!best.n) return { text: '[not found] The files don’t mention this.', wait: 40 };
  const quote = best.text.split(/\s+/).slice(0, 8).join(' ');
  return { text: `**Stand-in answer:** ${best.text} [${best.n} | ${quote}]. This made-up reference should disappear [${best.n} | words that are not in it].`, wait: 40 };
}

if (process.argv[1] === import.meta.filename) standIn(pretend).listen(4010, '127.0.0.1', () => console.log('Stand-in for Claude on http://127.0.0.1:4010'));
