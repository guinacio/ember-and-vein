/** Fully synthesised Web Audio: no sample files. */
import { createAudioWith, type ForgeAudio } from './engine';

export type { ForgeAudio } from './engine';
export const createAudio = (): ForgeAudio => createAudioWith({ createContext: () => new AudioContext(), page: document });
