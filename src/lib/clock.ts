// Turning a saved time ("HH:MM", 24-hour) into what the time wheel shows
// (hour 1–12, minutes in 5-minute steps, AM/PM) and back. No server-only
// code, so npm run check:push can test it for free.

export const WHEEL_HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
export const WHEEL_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;

export type WheelTime = { hour: number; minute: number; pm: boolean }; // hour 1–12

// "20:05" → { hour: 8, minute: 5, pm: true }; "00:00" → 12 AM.
// A minute between steps (only possible for times saved before the 5-minute
// rule) shows the step just before it.
export function toWheel(time: string): WheelTime {
  const [hours, minutes] = time.split(":").map(Number);
  return { hour: hours % 12 || 12, minute: Math.floor(minutes / 5) * 5, pm: hours >= 12 };
}

// { hour: 8, minute: 5, pm: true } → "20:05"; 12 AM → "00:00"; 12 PM → "12:00".
export function fromWheel({ hour, minute, pm }: WheelTime): string {
  const hours = (hour % 12) + (pm ? 12 : 0);
  return `${String(hours).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

// "08:05" → "8:05 AM", "00:00" → "12:00 AM", "13:30" → "1:30 PM".
export function formatClock(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}
