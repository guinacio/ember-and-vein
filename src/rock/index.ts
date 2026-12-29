/** The rock core the game runs. R replaces the stand-in with the real one; nothing else changes (docs/19, track R). */
import type { CreateRockCore } from '../contracts/rock';
import { createFakeRock } from './fake';

export const createRockCore: CreateRockCore = createFakeRock;
