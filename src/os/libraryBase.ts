import { createContext, useContext } from 'react';

/** Hash prefix of the exercise library screens: Club OS uses 'os/library', the studio its own. */
export const LibraryBase = createContext('os/library');
export const useLibraryBase = () => useContext(LibraryBase);
