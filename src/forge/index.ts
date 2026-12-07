/** Billet deformation: pure TypeScript, deterministic, no three, no DOM. */
import type { ForgeApi } from '../contracts/billet';
import { createMeshBuffers, writeMesh } from './mesh';
import { createStock, lengthM, summarize, volumeM3 } from './shape';
import { applyStrike } from './strike';

export const forge: ForgeApi = {
  createStock,
  applyStrike,
  summarize,
  volumeM3,
  lengthM,
  createMeshBuffers,
  writeMesh,
};
