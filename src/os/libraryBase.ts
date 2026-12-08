import { createContext, useContext } from 'react';
import type { DiagramSport } from './pitch/model';

/** Hash prefix of the exercise library screens: Club OS uses 'os/library', the studio its own. */
export const LibraryBase = createContext('os/library');
export const useLibraryBase = () => useContext(LibraryBase);

/** The sport of the library (studio: the coach's sport). Club OS is football. */
export const LibrarySport = createContext<DiagramSport>('football');
export const useLibrarySport = () => useContext(LibrarySport);
