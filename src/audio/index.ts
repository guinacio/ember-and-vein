/** Fully synthesised Web Audio: no sample files. */
import type { CreateAudio } from '../contracts/presentation';
import { createAudioWith } from './engine';

export const createAudio: CreateAudio = () => createAudioWith({ createContext: () => new AudioContext(), page: document });
