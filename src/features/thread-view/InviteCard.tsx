import { CalendarDays, MapPin, Repeat } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/Button";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { openExternal } from "@/lib/openExternal";
import type { Account } from "@/types/mail";
import {
  type Answer,
  attendeeFor,
  type Invite,
  inviteReply,
  isOrganizer,
  parseInvite,
} from "./invite";
import "./InviteCard.css";

const ANSWERS: [Answer, string][] = [
  ["ACCEPTED", "Yes"],
  ["TENTATIVE", "Maybe"],
  ["DECLINED", "No"],
];

const STATUS: Record<string, string> = {
  ACCEPTED: "accepted",
  TENTATIVE: "tentatively accepted",
  DECLINED: "declined",
};

const DAY = 86_400_000;

function when(invite: Invite) {
  if (invite.allDay) {
    const format = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });
    return invite.end - invite.start > DAY
      ? format.formatRange(invite.start, invite.end - DAY)
      : format.format(invite.start);
  }
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).formatRange(invite.start, Math.max(invite.start, invite.end));
}

const storageKey = (invite: Invite) => `invite-answer:${invite.uid}`;

function storedAnswer(invite: Invite, account: Account) {
  const stored = localStorage.getItem(storageKey(invite));
  const listed = invite.attendees.find(
    (attendee) => attendee.email.toLowerCase() === account.email.toLowerCase(),
  )?.status;
  const answer = stored ?? listed;
  return ANSWERS.some(([value]) => value === answer) ? (answer as Answer) : null;
}

export function InviteCard({ calendar, account }: { calendar: string; account: Account }) {
  const { respondToInvite } = useMailbox();
  const invite = useMemo(() => parseInvite(calendar), [calendar]);
  const [answer, setAnswer] = useState(() => invite && storedAnswer(invite, account));
  const [sending, setSending] = useState(false);
  if (!invite) return null;

  const canRespond =
    invite.method === "REQUEST" &&
    !invite.cancelled &&
    invite.organizer !== null &&
    !isOrganizer(invite, account);
  const replied = invite.method === "REPLY" ? invite.attendees[0] : undefined;

  const respond = (value: Answer) => {
    const reply = inviteReply(invite, attendeeFor(invite, account), value);
    const previous = answer;
    setAnswer(value);
    setSending(true);
    respondToInvite(account.id, {
      to: invite.organizer!.email,
      cc: "",
      bcc: "",
      subject: reply.subject,
      body: reply.body,
      html: "",
      attachments: [],
      calendar: reply.calendar,
    })
      .then(
        () => localStorage.setItem(storageKey(invite), value),
        () => setAnswer(previous),
      )
      .finally(() => setSending(false));
  };

  return (
    <div className="invite">
      <CalendarDays className="invite__icon" size={18} strokeWidth={1.75} aria-hidden />
      <div className="invite__main">
        <div className="invite__title">
          <span className={invite.cancelled ? "invite__summary--cancelled" : undefined}>
            {invite.summary}
          </span>
          {invite.cancelled && <span className="invite__tag">Cancelled</span>}
        </div>
        <div className="invite__detail">{when(invite)}</div>
        {invite.repeats && (
          <div className="invite__detail">
            <Repeat size={13} aria-hidden /> {invite.repeats}
          </div>
        )}
        {invite.location && (
          <div className="invite__detail">
            <MapPin size={13} aria-hidden />{" "}
            {/^https?:\/\//.test(invite.location) ? (
              <a
                href={invite.location}
                onClick={(event) => {
                  event.preventDefault();
                  openExternal(invite.location);
                }}
              >
                {invite.location}
              </a>
            ) : (
              invite.location
            )}
          </div>
        )}
        {invite.organizer && !replied && (
          <div className="invite__detail">Organized by {invite.organizer.name}</div>
        )}
        {replied && (
          <div className="invite__detail">
            {replied.name} {STATUS[replied.status] ?? "replied"}
          </div>
        )}
        {canRespond && (
          <div className="invite__rsvp">
            <span>Going?</span>
            {ANSWERS.map(([value, label]) => (
              <Button
                key={value}
                variant={answer === value ? "primary" : "ghost"}
                aria-pressed={answer === value}
                disabled={sending}
                onClick={() => respond(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
