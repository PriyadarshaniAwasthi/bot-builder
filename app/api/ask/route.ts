// Phase 1 and 2 test page only: it has no sign-in, so it stays off outside development.
// The chat route with access checks and limits replaces it.
import { z } from 'zod';
import { getAI } from '@/lib/ai';
import { ask, type AskEvent } from '@/lib/answer';
import { errorText } from '@/lib/answer/errors';

const Block = z.union([
  z.object({ type: z.literal('t'), text: z.string(), rows: z.array(z.array(z.string())) }),
  z.object({ type: z.enum(['h', 'p']), text: z.string() }),
]);
const Body = z.object({
  question: z.string().trim().min(1).max(2000),
  history: z.array(z.object({ question: z.string(), answer: z.string() })).max(20),
  whole: z.boolean().optional(),
  files: z.array(z.object({
    id: z.string(),
    name: z.string(),
    unit: z.enum(['page', 'part']),
    pages: z.array(z.object({ n: z.number().int(), status: z.enum(['ok', 'scan', 'garbled']), blocks: z.array(Block) })),
  })).min(1),
});

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development') return new Response(null, { status: 404 });
  // Another website can't send this type without the browser asking us first
  if (!request.headers.get('content-type')?.startsWith('application/json')) return new Response(null, { status: 415 });
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'The question couldn’t be read.' }, { status: 400 });

  const stop = new AbortController();
  const signal = AbortSignal.any([request.signal, stop.signal]);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: AskEvent) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'));
      };
      try {
        emit({ type: 'answer', answer: await ask(getAI(), body.data, emit, signal) });
      } catch (e) {
        if (!signal.aborted) {
          console.error(e);
          emit({ type: 'error', text: errorText(e) });
        }
      } finally {
        if (!stop.signal.aborted) controller.close();
      }
    },
    cancel: () => stop.abort(),
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } });
}
