import { createContext, useContext } from 'react';

/**
 * Where the coach screens live: 'studio/coach' for the coach's own business, or
 * 'studio/club/<id>' for a club where the coach is on the staff. Live check-in, the
 * training report and training mode link back through it.
 */
export const CoachBase = createContext('studio/coach');
export const useCoachBase = () => useContext(CoachBase);
export const isClubBase = (base: string) => base.startsWith('studio/club/');
