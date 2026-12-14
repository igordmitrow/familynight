// 11:00 in Kyiv on December 19, 2026 (UTC+02:00).
export const RIDDLE_UNLOCK_AT = new Date('2026-12-14:00:00+02:00');

export function isRiddleReleased(now = Date.now()) {
  return now >= RIDDLE_UNLOCK_AT.getTime();
}

export function areWebsiteOrdersOpen(now = Date.now()) {
  return now >= RIDDLE_UNLOCK_AT.getTime();
}
