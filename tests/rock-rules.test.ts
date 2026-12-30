/** The rock the game runs keeps the promises the mine is built on. */
import { createRockCore } from '../src/rock';
import { rockRules } from './helpers/rockRules';

rockRules('the rock in the game', createRockCore);
