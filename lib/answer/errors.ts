import { AIError, type AIErrorCode } from '../ai/types';

const TEXT: Record<AIErrorCode, string> = {
  setup: 'The AI model isn’t set up, or its sign-in has ended.',
  credit: 'The AI account has no credit left.',
  busy: 'The AI model is busy. Try again in a minute.',
  refused: 'The AI model declined to answer this question.',
  too_long: 'That was too much text for one question. Ask about something more specific.',
  invalid: 'The answer couldn’t be read. Try again.',
  failed: 'Something went wrong while answering. Try again.',
};
export const errorText = (e: unknown) => TEXT[e instanceof AIError ? e.code : 'failed'];
