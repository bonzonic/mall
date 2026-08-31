import { getSupabase } from './supabase'

/**
 * Enter a room's password. On success the database records a grant against your
 * user id, so access survives reloads and follows a real account across devices.
 *
 * Store nothing locally. The grant in `room_access` is the only source of truth;
 * a client-side "unlocked" flag would just be a second one that can disagree.
 *
 * @returns true if the password was right, false if it was wrong (or no such room).
 * @throws if you are not signed in, or are rate limited.
 */
export async function unlockRoom(zoneId: string, password: string): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('unlock_room', {
    p_zone: zoneId,
    p_password: password,
  })
  if (error) throw error
  return data as boolean
}

/**
 * Set or rotate a room's password. Owner only — enforced in SQL, not here.
 *
 * Rotating revokes everyone else's access, because a shared secret cannot be
 * revoked per person. The owner always keeps access: they qualify as `owner`,
 * never via a grant, so a forgotten password can't lock them out of their own room.
 */
export async function setRoomPassword(zoneId: string, password: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_room_password', {
    p_zone: zoneId,
    p_password: password,
  })
  if (error) throw error
}

/**
 * Rooms you currently hold a grant for. The "see your own grants" policy means
 * this returns only yours.
 *
 * For greying out a toolbar only — never gate a write on this and assume the
 * write is therefore safe. The database remains the authority.
 */
export async function myUnlockedRooms(): Promise<string[]> {
  const { data, error } = await getSupabase().from('room_access').select('zone_id')
  if (error) throw error
  return data.map((r) => r.zone_id as string)
}
