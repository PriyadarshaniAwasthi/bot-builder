import type { z } from 'zod';

export type AIRequest = {
  system: string;
  prompt: string;
  /** Includes any thinking the model does before it answers. */
  maxTokens: number;
  /** quick: small, simple jobs. normal: answers. */
  effort: 'quick' | 'normal';
  signal?: AbortSignal;
};

/** All the app knows about an AI provider. Each one plugs in behind this. */
export interface AI {
  /** Calls onText with each new piece. cut is true if the answer hit maxTokens. */
  stream(request: AIRequest, onText?: (piece: string) => void): Promise<{ text: string; cut: boolean }>;
  /** Throws AIError 'invalid' if the reply doesn't match the schema. */
  json<T>(request: AIRequest, schema: z.ZodType<T>): Promise<T>;
}

export type AIErrorCode = 'setup' | 'credit' | 'busy' | 'refused' | 'too_long' | 'invalid' | 'failed';

export class AIError extends Error {
  constructor(readonly code: AIErrorCode, options?: ErrorOptions) {
    super(`AI request: ${code}`, options);
  }
}
