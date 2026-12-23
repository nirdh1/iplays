/**
 * Parent carpools for trainings and matches (incl. IFA league games).
 * Every write is a database function that checks the caller: only team
 * members see rides, only a child's parent can seat them or ask for a ride.
 */
import { supabase } from './supabase';
import type { EventKind } from './matchApi';
import { tx } from '../i18n';

export type RideDirection = 'to' | 'from' | 'both';

export const directionLabel: Record<RideDirection, string> = {
  to: tx('lib.rideApi.0'),
  from: tx('lib.rideApi.1'),
  both: tx('lib.rideApi.2'),
};

export interface RidePassenger {
  player_id: string;
  first_name: string;
  added_by: string | null;
}

export interface Ride {
  id: string;
  driver_id: string;
  driver_name: string;
  driver_phone: string | null;
  direction: RideDirection;
  seats: number;
  leaves_at: string | null;
  meet_point: string;
  note: string;
  passengers: RidePassenger[];
}

export interface RideNeed {
  player_id: string;
  first_name: string;
  direction: RideDirection;
  note: string;
}

export interface EventRides {
  rides: Ride[];
  needs: RideNeed[];
}

export interface RideSummary {
  kind: EventKind;
  event_id: string;
  drivers: number;
  free_seats: number;
  needs: number;
}

function db() {
  if (!supabase) throw new Error('backend not configured');
  return supabase;
}

/** Before the rides SQL is run, the functions don't exist yet. */
export function ridesMissing(e: unknown): boolean {
  const x = e as { code?: string; message?: string };
  return x?.code === 'PGRST202' || x?.code === '42883' || /event_rides|rides_summary|could not find the function/i.test(x?.message ?? '');
}

export function rideError(e: unknown): string | null {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (ridesMissing(e)) return tx('lib.rideApi.3');
  if (msg.includes('ride is full')) return tx('lib.rideApi.4');
  if (msg.includes('already has a ride')) return tx('lib.rideApi.5');
  if (msg.includes('more children are already seated')) return tx('lib.rideApi.6');
  if (msg.includes("child's parent")) return tx('lib.rideApi.7');
  if (msg.includes('not in this team')) return tx('lib.rideApi.8');
  if (msg.includes('only the driver')) return tx('lib.rideApi.9');
  if (msg.includes('only team members')) return tx('lib.rideApi.10');
  if (msg.includes('event not found')) return tx('lib.rideApi.11');
  if (msg.includes('not allowed')) return tx('lib.rideApi.12');
  return null;
}

export async function getEventRides(kind: EventKind, eventId: string): Promise<EventRides> {
  const { data, error } = await db().rpc('event_rides', { p_kind: kind, p_event: eventId });
  if (error) throw error;
  const d = (data ?? {}) as Partial<EventRides>;
  return { rides: d.rides ?? [], needs: d.needs ?? [] };
}

/** Upcoming-event summaries of one team; empty if rides aren't set up yet. */
export async function getRidesSummary(teamId: string): Promise<RideSummary[]> {
  const { data, error } = await db().rpc('rides_summary', { p_team: teamId });
  if (error) {
    if (ridesMissing(error)) return [];
    throw error;
  }
  return (data ?? []) as RideSummary[];
}

export async function offerRide(
  kind: EventKind,
  eventId: string,
  r: { direction: RideDirection; seats: number; leavesAt: string | null; meetPoint: string; note: string },
): Promise<string> {
  const { data, error } = await db().rpc('offer_ride', {
    p_kind: kind,
    p_event: eventId,
    p_direction: r.direction,
    p_seats: r.seats,
    p_leaves_at: r.leavesAt || null,
    p_meet_point: r.meetPoint,
    p_note: r.note,
  });
  if (error) throw error;
  return data as string;
}

export async function cancelRide(rideId: string) {
  const { error } = await db().rpc('cancel_ride', { p_ride: rideId });
  if (error) throw error;
}

export async function joinRide(rideId: string, playerId: string) {
  const { error } = await db().rpc('join_ride', { p_ride: rideId, p_player: playerId });
  if (error) throw error;
}

export async function leaveRide(rideId: string, playerId: string) {
  const { error } = await db().rpc('leave_ride', { p_ride: rideId, p_player: playerId });
  if (error) throw error;
}

/** Mark that my child needs a ride (direction), or clear it (null). */
export async function setRideNeed(kind: EventKind, eventId: string, playerId: string, direction: RideDirection | null, note = '') {
  const { error } = await db().rpc('set_ride_need', { p_kind: kind, p_event: eventId, p_player: playerId, p_direction: direction, p_note: note });
  if (error) throw error;
}

/** "2 נהגים · 3 מקומות פנויים · 1 צריך הסעה" */
export function summaryLabel(s: Pick<RideSummary, 'drivers' | 'free_seats' | 'needs'> | undefined): string | null {
  if (!s || (!s.drivers && !s.needs)) return null;
  const parts: string[] = [];
  if (s.drivers) parts.push(s.drivers === 1 ? tx('lib.rideApi.13') : tx('lib.rideApi.14', { v0: s.drivers }));
  if (s.drivers) parts.push(s.free_seats === 0 ? tx('lib.rideApi.15') : s.free_seats === 1 ? tx('lib.rideApi.16') : tx('lib.rideApi.17', { v0: s.free_seats }));
  if (s.needs) parts.push(s.needs === 1 ? tx('lib.rideApi.18') : tx('lib.rideApi.19', { v0: s.needs }));
  return parts.join(' · ');
}
