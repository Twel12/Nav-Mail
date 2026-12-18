export interface SnoozeOption {
  label: string;
  until: number;
}

const MORNING = 8;

function daysFrom(now: Date, days: number, hour: number) {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.getTime();
}

export function snoozeOptions(now: Date): SnoozeOption[] {
  const options: SnoozeOption[] = [];
  const later = new Date(now);
  later.setHours(later.getHours() + 3, 0, 0, 0);
  if (later.getDate() === now.getDate()) {
    options.push({ label: "Later today", until: later.getTime() });
  }
  options.push({ label: "Tomorrow", until: daysFrom(now, 1, MORNING) });
  const weekday = now.getDay();
  if (weekday >= 1 && weekday <= 4) {
    options.push({ label: "This weekend", until: daysFrom(now, 6 - weekday, MORNING) });
  }
  options.push({ label: "Next week", until: daysFrom(now, (8 - weekday) % 7 || 7, MORNING) });
  return options;
}
