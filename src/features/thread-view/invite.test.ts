import { describe, expect, it } from "vitest";
import { attendeeFor, inviteReply, isOrganizer, parseInvite } from "./invite";

const google = [
  "BEGIN:VCALENDAR",
  "PRODID:-//Google Inc//Google Calendar 70.9054//EN",
  "VERSION:2.0",
  "METHOD:REQUEST",
  "BEGIN:VEVENT",
  "DTSTART;TZID=America/New_York:20261217T150000",
  "DTEND;TZID=America/New_York:20261217T160000",
  "DTSTAMP:20261201T120000Z",
  'ORGANIZER;CN="Maya Chen":mailto:maya@example.com',
  "UID:abc123@google.com",
  "ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;CN=Alex",
  "  Morgan;X-NUM-GUESTS=0:mailto:alex@example.com",
  "ATTENDEE;PARTSTAT=ACCEPTED;CN=Maya Chen:mailto:maya@example.com",
  "RRULE:FREQ=WEEKLY;BYDAY=TH",
  "SEQUENCE:2",
  "LOCATION:Room 4\\, second floor",
  "SUMMARY:Design crit",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("parseInvite", () => {
  it("reads a Google Calendar invite", () => {
    const invite = parseInvite(google)!;
    expect(invite.method).toBe("REQUEST");
    expect(invite.summary).toBe("Design crit");
    expect(invite.start).toBe(Date.UTC(2026, 11, 17, 20));
    expect(invite.end).toBe(Date.UTC(2026, 11, 17, 21));
    expect(invite.allDay).toBe(false);
    expect(invite.location).toBe("Room 4, second floor");
    expect(invite.organizer).toEqual({ name: "Maya Chen", email: "maya@example.com" });
    expect(invite.attendees[0]).toEqual({
      name: "Alex Morgan",
      email: "alex@example.com",
      status: "NEEDS-ACTION",
    });
    expect(invite.repeats).toBe("Repeats weekly");
    expect(invite.cancelled).toBe(false);
  });

  it("uses the VTIMEZONE offset for zone names the browser does not know", () => {
    const outlook = [
      "BEGIN:VCALENDAR",
      "METHOD:REQUEST",
      "BEGIN:VTIMEZONE",
      "TZID:India Standard Time",
      "BEGIN:STANDARD",
      "DTSTART:16010101T000000",
      "TZOFFSETFROM:+0530",
      "TZOFFSETTO:+0530",
      "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      "UID:outlook-1",
      "SUMMARY:Standup",
      "DTSTART;TZID=India Standard Time:20261218T100000",
      "DURATION:PT30M",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\n");
    const invite = parseInvite(outlook)!;
    expect(invite.start).toBe(Date.UTC(2026, 11, 18, 4, 30));
    expect(invite.end).toBe(Date.UTC(2026, 11, 18, 5));
  });

  it("reads all-day events and cancellations", () => {
    const invite = parseInvite(
      [
        "BEGIN:VCALENDAR",
        "METHOD:CANCEL",
        "BEGIN:VEVENT",
        "UID:offsite",
        "SUMMARY:Team offsite",
        "DTSTART;VALUE=DATE:20261224",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    )!;
    expect(invite.allDay).toBe(true);
    expect(invite.start).toBe(new Date(2026, 11, 24).getTime());
    expect(invite.end).toBe(invite.start + 86_400_000);
    expect(invite.cancelled).toBe(true);
  });

  it("ignores calendars without an event", () => {
    expect(parseInvite("BEGIN:VCALENDAR\r\nEND:VCALENDAR")).toBeNull();
  });
});

describe("inviteReply", () => {
  const invite = parseInvite(google)!;
  const alex = { name: "Alex", email: "Alex@example.com" };

  it("finds the account among the attendees and the organizer", () => {
    expect(attendeeFor(invite, alex)).toMatchObject({ name: "Alex Morgan" });
    expect(isOrganizer(invite, alex)).toBe(false);
    expect(isOrganizer(invite, { name: "Maya", email: "MAYA@example.com" })).toBe(true);
  });

  it("builds an iMIP reply for the organizer", () => {
    const me = attendeeFor(invite, alex);
    const reply = inviteReply(invite, me, "ACCEPTED", Date.UTC(2026, 11, 2, 9));
    expect(reply.subject).toBe("Accepted: Design crit");
    expect(reply.body).toBe("Alex Morgan has accepted this invitation.");
    const lines = reply.calendar.split("\r\n");
    expect(lines).toContain("METHOD:REPLY");
    expect(lines).toContain("UID:abc123@google.com");
    expect(lines).toContain("SEQUENCE:2");
    expect(lines).toContain("DTSTAMP:20261202T090000Z");
    expect(lines).toContain("DTSTART;TZID=America/New_York:20261217T150000");
    expect(lines).toContain('ORGANIZER;CN="Maya Chen":mailto:maya@example.com');
    expect(lines).toContain('ATTENDEE;PARTSTAT=ACCEPTED;CN="Alex Morgan":mailto:alex@example.com');
    expect(lines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  });

  it("folds long lines", () => {
    const long = { ...invite, summary: "A".repeat(200) };
    const lines = inviteReply(long, alex, "DECLINED").calendar.split("\r\n");
    const summary = lines.findIndex((line) => line.startsWith("SUMMARY:"));
    expect(lines[summary + 1].startsWith(" ")).toBe(true);
    expect(lines.every((line) => line.length <= 75)).toBe(true);
  });
});
