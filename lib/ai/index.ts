import { claude } from './claude';
import type { AI } from './types';

export { AIError, type AI } from './types';

let ai: AI | undefined;
export const getAI = (): AI => (ai ??= claude(process.env.AI_MODEL || 'claude-haiku-5-5'));
