import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { AIError, type AI, type AIErrorCode, type AIRequest } from './types';

/** The client finds its own credentials: ANTHROPIC_API_KEY, or the sign-in from `ant auth login`. */
export function claude(model: string, client = new Anthropic()): AI {
  const body = (r: AIRequest) => ({
    model,
    max_tokens: r.maxTokens,
    system: r.system,
    messages: [{ role: 'user' as const, content: r.prompt }],
  });
  const effort = (r: AIRequest) => (r.effort === 'quick' ? ('low' as const) : ('medium' as const));

  return {
    async stream(r, onText) {
      try {
        const stream = client.messages.stream({ ...body(r), output_config: { effort: effort(r) } }, { signal: r.signal });
        if (onText) stream.on('text', onText);
        const message = await stream.finalMessage();
        checkStop(message.stop_reason);
        const text = message.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
        if (!text.trim()) throw new AIError('failed');
        return { text, cut: message.stop_reason === 'max_tokens' };
      } catch (e) {
        throw translate(e);
      }
    },

    async json(r, schema) {
      try {
        const message = await client.messages.parse(
          { ...body(r), output_config: { effort: effort(r), format: zodOutputFormat(schema) } },
          { signal: r.signal },
        );
        checkStop(message.stop_reason);
        if (message.parsed_output == null) throw new AIError('invalid');
        return message.parsed_output;
      } catch (e) {
        throw translate(e, 'invalid');
      }
    },
  };
}

function checkStop(reason: string | null) {
  if (reason === 'refusal') throw new AIError('refused');
  if (reason === 'model_context_window_exceeded') throw new AIError('too_long');
  if (reason === 'schema_enforcement_failed') throw new AIError('invalid');
}

/** other: what an SDK error that didn't come from the API means, such as JSON that can't be parsed. */
function translate(e: unknown, other: AIErrorCode = 'failed'): unknown {
  if (e instanceof AIError || e instanceof Anthropic.APIUserAbortError) return e;
  const as = (code: AIErrorCode) => new AIError(code, { cause: e });
  if (e instanceof Anthropic.APIError) {
    if (e.status === 401 || e.status === 403) return as('setup');
    if (e.status === 402 || /credit balance/i.test(e.message)) return as('credit');
    if (e.status === 413 || /prompt is too long/i.test(e.message)) return as('too_long');
    if (e.status === 429 || (e.status ?? 0) >= 500) return as('busy');
    return as('failed');
  }
  if (e instanceof Anthropic.CredentialsError || /authentication method|api.?key/i.test((e as Error)?.message ?? '')) return as('setup');
  return e instanceof Anthropic.AnthropicError ? as(other) : as('failed');
}
