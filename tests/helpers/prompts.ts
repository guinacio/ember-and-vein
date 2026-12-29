/** What a prompt offers, whatever the player has learnt. */
import type { Prompt } from '../../src/contracts/presentation';
import { SEP } from '../../src/game/lessons';

export const offered = (prompt: Prompt): string => (typeof prompt === 'string' ? prompt : (prompt ?? []).map((hint) => hint.words).join(SEP));
