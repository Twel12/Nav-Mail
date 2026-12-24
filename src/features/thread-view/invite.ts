import type { Person } from "@/types/mail";

export type Answer = "ACCEPTED" | "TENTATIVE" | "DECLINED";

export interface Attendee extends Person {
  status: string;
}

export interface Invite {
  method: string;
  uid: string;
  summary: string;
  start: number;
  end: number;
  allDay: boolean;
  location: string;
  organizer: Person | null;
  attendees: Attendee[];
  repeats: string;
  cancelled: boolean;
  lines: Record<string, string>;
}

interface Line {
  name: string;
  params: Record<string, string>;
  value: string;
  raw: string;
}

const KEPT = ["DTSTART", "DTEND", "ORGANIZER", "RECURRENCE-ID", "SEQUENCE"];

const REPEATS: Record<string, string> = {
  DAILY: "Repeats daily",
  WEEKLY: "Repeats weekly",
  MONTHLY: "Repeats monthly",
  YEARLY: "Repeats yearly",
};

function unfold(ics: string) {
  return ics.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
}

function parseLine(raw: string): Line | null {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '"') quoted = !quoted;
    if (raw[i] === ":" && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const [name, ...rest] = raw.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const param of rest) {
    const [key, ...value] = param.split("=");
    params[key.toUpperCase()] = value.join("=").replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value: raw.slice(colon + 1), raw };
}

function unescape(text: string) {
  return text.replace(/\\([\\;,nN])/g, (_, c: string) => (c.toLowerCase() === "n" ? "\n" : c));
}

function escape(text: string) {
  return text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
}

function mailto(value: string) {
  return value.replace(/^mailto:/i, "");
}

function person(line: Line): Person {
  const email = mailto(line.value);
  return { name: line.params.CN ?? email, email };
}

function offsetMinutes(value: string) {
  const match = /^([+-])(\d{2})(\d{2})/.exec(value);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

function zoneOffset(utc: number, zone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(utc);
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  const wall = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return wall - utc;
}

function knownZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function parseTime(line: Line, zones: Record<string, number>) {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/.exec(line.value);
  if (!match) return null;
  const [, y, mo, d, h, mi, s, utc] = match;
  const fields = [Number(y), Number(mo) - 1, Number(d), Number(h ?? 0), Number(mi ?? 0)] as const;
  const seconds = Number(s ?? 0);
  const allDay = h === undefined;
  if (allDay) return { time: new Date(fields[0], fields[1], fields[2]).getTime(), allDay };
  const wall = Date.UTC(...fields, seconds);
  if (utc) return { time: wall, allDay };
  const zone = line.params.TZID;
  if (zone && knownZone(zone)) {
    const guess = wall - zoneOffset(wall, zone);
    return { time: wall - zoneOffset(guess, zone), allDay };
  }
  if (zone && zone in zones) return { time: wall - zones[zone] * 60_000, allDay };
  return { time: new Date(...fields, seconds).getTime(), allDay };
}

function duration(value: string) {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    value,
  );
  if (!match) return 0;
  const [, sign, w, d, h, m, s] = match.map((part) => part ?? "0");
  const ms =
    ((Number(w) * 7 + Number(d)) * 86400 + Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000;
  return sign === "-" ? -ms : ms;
}

function timezones(lines: Line[]) {
  const zones: Record<string, number> = {};
  let zone = "";
  let section = "";
  for (const line of lines) {
    if (line.name === "TZID") zone = line.value;
    if (line.name === "BEGIN") section = line.value;
    if (line.name === "TZOFFSETTO" && section === "STANDARD" && !(zone in zones)) {
      zones[zone] = offsetMinutes(line.value);
    }
  }
  return zones;
}

export function parseInvite(ics: string): Invite | null {
  const lines = unfold(ics)
    .map(parseLine)
    .filter((line): line is Line => line !== null);
  const begin = lines.findIndex((line) => line.name === "BEGIN" && line.value === "VEVENT");
  if (begin < 0) return null;
  const end = lines.findIndex(
    (line, i) => i > begin && line.name === "END" && line.value === "VEVENT",
  );
  const event = lines.slice(begin + 1, end < 0 ? undefined : end);
  const field = (name: string) => event.find((line) => line.name === name);
  const zones = timezones(lines);
  const startLine = field("DTSTART");
  const start = startLine && parseTime(startLine, zones);
  if (!start) return null;
  const endLine = field("DTEND");
  const durationLine = field("DURATION");
  const finish =
    (endLine && parseTime(endLine, zones)?.time) ??
    start.time + (durationLine ? duration(durationLine.value) : start.allDay ? 86_400_000 : 0);
  const organizer = field("ORGANIZER");
  const method = lines.find((line) => line.name === "METHOD")?.value.toUpperCase() ?? "PUBLISH";
  const frequency = /FREQ=(\w+)/.exec(field("RRULE")?.value ?? "")?.[1] ?? "";
  return {
    method,
    uid: field("UID")?.value ?? "",
    summary: unescape(field("SUMMARY")?.value ?? "") || "(no title)",
    start: start.time,
    end: finish,
    allDay: start.allDay,
    location: unescape(field("LOCATION")?.value ?? ""),
    organizer: organizer ? person(organizer) : null,
    attendees: event
      .filter((line) => line.name === "ATTENDEE")
      .map((line) => ({ ...person(line), status: line.params.PARTSTAT ?? "NEEDS-ACTION" })),
    repeats: REPEATS[frequency] ?? "",
    cancelled: method === "CANCEL" || field("STATUS")?.value.toUpperCase() === "CANCELLED",
    lines: Object.fromEntries(
      KEPT.flatMap((name) => {
        const line = field(name);
        return line ? [[name, line.raw]] : [];
      }),
    ),
  };
}

export function attendeeFor(invite: Invite, account: Person): Person {
  const email = account.email.toLowerCase();
  const listed = invite.attendees.find((attendee) => attendee.email.toLowerCase() === email);
  return listed ?? account;
}

export function isOrganizer(invite: Invite, account: Person) {
  return invite.organizer?.email.toLowerCase() === account.email.toLowerCase();
}

function fold(line: string) {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let chunk = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > (chunks.length ? 74 : 75)) {
      chunks.push(chunk);
      chunk = "";
      size = 0;
    }
    chunk += char;
    size += bytes;
  }
  chunks.push(chunk);
  return chunks.join("\r\n ");
}

function stamp(time: number) {
  return new Date(time)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

const VERBS: Record<Answer, [string, string]> = {
  ACCEPTED: ["Accepted", "accepted"],
  TENTATIVE: ["Tentative", "tentatively accepted"],
  DECLINED: ["Declined", "declined"],
};

export function inviteReply(invite: Invite, me: Person, answer: Answer, now = Date.now()) {
  const [title, verb] = VERBS[answer];
  const name = me.name || me.email;
  const attendee = `ATTENDEE;PARTSTAT=${answer};CN="${name.replace(/"/g, "'")}":mailto:${me.email}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "PRODID:-//Nav Mail//EN",
    "VERSION:2.0",
    "METHOD:REPLY",
    "BEGIN:VEVENT",
    `UID:${invite.uid}`,
    `DTSTAMP:${stamp(now)}`,
    ...KEPT.flatMap((key) => (invite.lines[key] ? [invite.lines[key]] : [])),
    `SUMMARY:${escape(invite.summary)}`,
    attendee,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return {
    subject: `${title}: ${invite.summary}`,
    body: `${name} has ${verb} this invitation.`,
    calendar: `${lines.map(fold).join("\r\n")}\r\n`,
  };
}
