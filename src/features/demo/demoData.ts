import { snippet } from "@/lib/format";
import type { Account, Attachment, Label, Person, Thread } from "@/types/mail";

export const demoAccount: Account = {
  id: "demo",
  name: "Alex Morgan",
  email: "alex@example.com",
  kind: { type: "gmail" },
  label: "",
  notify: true,
};

export const demoLabels: Label[] = [
  { id: "work", account: "demo", name: "Work", color: "blue" },
  { id: "team", account: "demo", name: "Team", color: "pink" },
  { id: "personal", account: "demo", name: "Personal", color: "green" },
  { id: "finance", account: "demo", name: "Finance", color: "yellow" },
  { id: "travel", account: "demo", name: "Travel", color: "orange" },
  { id: "newsletter", account: "demo", name: "Newsletter", color: "purple" },
  { id: "receipt", account: "demo", name: "Receipt", color: "brown" },
  { id: "calendar", account: "demo", name: "Calendar", color: "red" },
];

const people = {
  maya: { name: "Maya Chen", email: "maya@northwind.dev" },
  leo: { name: "Leo Okafor", email: "leo@northwind.dev" },
  priya: { name: "Priya Raman", email: "priya.raman@gmail.com" },
  sam: { name: "Sam Whitaker", email: "sam@lumenlabs.io" },
  ana: { name: "Ana Souza", email: "ana@northwind.dev" },
  jonas: { name: "Jonas Berg", email: "jonas.berg@fjord.studio" },
  mom: { name: "Mom", email: "mom.morgan@gmail.com" },
  ravi: { name: "Ravi Shah", email: "ravi.shah@gmail.com" },
  billing: { name: "Acme Cloud Billing", email: "billing@acmecloud.com" },
  weekly: { name: "The Frontend Weekly", email: "hello@frontendweekly.news" },
  digest: { name: "Design Digest", email: "digest@designdigest.co" },
  air: { name: "Skyline Air", email: "no-reply@skylineair.com" },
  stay: { name: "Harbor Stays", email: "reservations@harborstays.com" },
  bank: { name: "Meridian Bank", email: "alerts@meridianbank.com" },
  calendar: { name: "Calendar", email: "calendar-notification@example.com" },
  shop: { name: "Paperline Store", email: "orders@paperline.store" },
  git: { name: "Forge", email: "notifications@forge.dev" },
  prize: { name: "alerts@meridianbank.com", email: "winner@prize-claims.example" },
} satisfies Record<string, Person>;

const newsletterHtml = `
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto">
  <tr><td style="padding:8px 0 16px"><img src="https://frontendweekly.news/logo.png" alt="The Frontend Weekly" width="160"></td></tr>
  <tr><td style="background:#f4f1ff;border-radius:12px;padding:24px">
    <h1 style="margin:0 0 8px;font-size:24px;color:#2d1b69">Issue 214: The state of CSS in 2026</h1>
    <p style="margin:0;color:#4b3f72">Container queries everywhere, the end of the clearfix (finally), and a deep dive into anchor positioning.</p>
  </td></tr>
  <tr><td style="padding:20px 0">
    <h2 style="font-size:17px;margin:0 0 6px">Design tokens belong in CSS</h2>
    <p style="margin:0 0 16px;color:#555">Why your tokens should live in custom properties, not JSON.</p>
    <a href="https://frontendweekly.news/214" style="display:inline-block;background:#5b3cc4;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Read the full issue</a>
  </td></tr>
</table>`;

const prizeHtml = `
<p>Congratulations! You have won a $500 gift card from Meridian Bank.</p>
<p>Claim your reward now by confirming your card details within 24 hours:</p>
<p><a href="https://meridianbank.com.prize-claims.example/claim">meridianbank.com/rewards</a></p>`;

const invoiceHtml = `
<table width="680" cellpadding="0" cellspacing="0" style="border:1px solid #ddd;font-family:Arial,sans-serif">
  <tr><td style="background:#1f6feb;padding:28px 40px;color:#fff;font-size:28px;font-weight:bold">Acme Cloud invoice</td></tr>
  <tr><td style="padding:28px 40px;font-size:15px;color:#333">
    <p>Hi there,</p>
    <p>Your invoice for the period Dec 1 – Dec 31 is now available.</p>
    <table width="600" cellpadding="8" style="border-collapse:collapse;margin:16px 0">
      <tr><td style="border-bottom:1px solid #eee">Amount due</td><td align="right" style="border-bottom:1px solid #eee"><b>$48.20</b></td></tr>
      <tr><td style="border-bottom:1px solid #eee">Payment method</td><td align="right" style="border-bottom:1px solid #eee">Visa ending 4421</td></tr>
      <tr><td>Due date</td><td align="right">January 1</td></tr>
    </table>
    <p>No action is needed. We'll charge your card automatically.</p>
  </td></tr>
</table>`;

const HOUR = 60 * 60 * 1000;
const now = Date.now();
const ago = (hours: number) => now - hours * HOUR;

function nextThursday(hour: number) {
  const date = new Date(now);
  date.setDate(date.getDate() + ((11 - date.getDay()) % 7 || 7));
  date.setHours(hour, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(hour)}0000`;
}

const designCrit = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "METHOD:REQUEST",
  "BEGIN:VEVENT",
  "UID:design-crit@northwind.dev",
  `DTSTART:${nextThursday(15)}`,
  `DTEND:${nextThursday(16)}`,
  "SUMMARY:Design crit",
  "LOCATION:Room Atlas",
  "RRULE:FREQ=WEEKLY",
  "SEQUENCE:1",
  `ORGANIZER;CN=${people.ana.name}:mailto:${people.ana.email}`,
  `ATTENDEE;PARTSTAT=NEEDS-ACTION;CN=${demoAccount.name}:mailto:${demoAccount.email}`,
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

let threadCount = 0;
let messageCount = 0;

function thread(
  subject: string,
  messages: [Person, number, string, string?, Attachment[]?, string?][],
  options: Partial<Pick<Thread, "labels" | "folder" | "unread" | "starred">> & {
    cc?: Person[];
  } = {},
): Thread {
  return {
    id: `t${++threadCount}`,
    account: demoAccount.id,
    subject,
    labels: options.labels ?? [],
    folder: options.folder ?? "inbox",
    unread: options.unread ?? false,
    starred: options.starred ?? false,
    messages: messages.map(([from, hoursAgo, body, html, attachments, calendar]) => ({
      id: `m${++messageCount}`,
      from,
      to: [from.email === demoAccount.email ? people.maya : demoAccount],
      cc: (options.cc ?? []).filter((person) => person !== from),
      bcc: [],
      replyTo: [],
      date: ago(hoursAgo),
      snippet: snippet(body),
      hasAttachments: attachments !== undefined,
      draft: options.folder === "drafts",
      body: { text: body, html: html ?? null, attachments: attachments ?? [], calendar },
      unsubscribe: options.labels?.includes("newsletter")
        ? { url: "https://example.com/unsubscribe", oneClick: true }
        : undefined,
    })),
  };
}

export const demoThreads: Thread[] = [
  thread(
    "Q1 roadmap review — notes and next steps",
    [
      [
        people.maya,
        5,
        "Hi Alex,\n\nThanks for joining the roadmap review this morning. I've pulled together the notes and owners below so we can keep moving.\n\n1. Sync engine rewrite: Leo owns, target end of January.\n2. Mobile beta: you own, aiming for a TestFlight build in February.\n3. Pricing page refresh: Ana owns, first draft next week.\n\nCan you take a look and flag anything that feels off before Friday?\n\nMaya",
      ],
      [
        people.leo,
        3,
        "Looks good to me. One thing: the sync rewrite depends on the new storage layer landing first, so end of January is tight. I'd say mid-February is more realistic.\n\nLeo",
      ],
      [
        people.maya,
        0.6,
        "Fair point Leo. Let's move it to Feb 14 and revisit at the next check-in. Alex, does that change anything on the mobile side?",
      ],
    ],
    { labels: ["work", "team"], unread: true, starred: true, cc: [people.leo, people.ana] },
  ),
  thread(
    "Your invoice for December is ready",
    [
      [
        people.billing,
        1.5,
        "Hi there,\n\nYour invoice for the period Dec 1 – Dec 31 is now available.\n\nAmount due: $48.20\nPayment method: Visa ending 4421\nDue date: January 1\n\nNo action is needed. We'll charge your card automatically.\n\nThe Acme Cloud team",
        invoiceHtml,
        [
          {
            id: "invoice-pdf",
            filename: "Acme-invoice-December.pdf",
            mimeType: "application/pdf",
            size: 48210,
          },
        ],
      ],
    ],
    { labels: ["receipt", "finance"], unread: true },
  ),
  thread(
    "Design crit moved to Thursday 3pm",
    [
      [
        people.calendar,
        2,
        "Design crit has been updated.\n\nWhen: Thursday, 3:00 PM – 4:00 PM\nWhere: Room Atlas / video link in the invite\nOrganizer: Ana Souza",
        undefined,
        undefined,
        designCrit,
      ],
    ],
    { labels: ["calendar", "team"], unread: true },
  ),
  thread(
    "Dinner on Sunday?",
    [
      [
        people.mom,
        4,
        "Hey, are you free for dinner on Sunday? Ravi is coming too. I'm making pasta.\n\nLet me know by Friday so I can plan.",
      ],
      [demoAccount, 3.5, "Yes! I'll be there around 7. Should I bring anything?"],
      [people.mom, 2.5, "Just yourself. And maybe some dessert 🙂"],
    ],
    { labels: ["personal"], unread: false, starred: true },
  ),
  thread(
    "PR #482: Move thread cache to SQLite",
    [
      [
        people.git,
        6,
        "Leo Okafor requested your review on #482.\n\nMove thread cache to SQLite\n\n+812 −344 across 14 files\n\nThis replaces the JSON file cache with a SQLite store so we can query by label and date without loading everything into memory.",
      ],
    ],
    { labels: ["work"], unread: true },
  ),
  thread(
    "Issue 214: The state of CSS in 2026",
    [
      [
        people.weekly,
        9,
        "This week: container queries everywhere, the end of the clearfix (finally), and a deep dive into anchor positioning.\n\nPlus: why your design tokens should live in CSS, not JSON.\n\nRead the full issue online.",
        newsletterHtml,
      ],
    ],
    { labels: ["newsletter"] },
  ),
  thread(
    "Your trip to Lisbon: check-in is open",
    [
      [
        people.air,
        20,
        "Check-in is now open for your flight.\n\nFlight SA 2041\nBerlin (BER) → Lisbon (LIS)\nDeparts Friday 08:35, arrives 10:50\nSeat 14A\n\nCheck in now to choose your seat and download your boarding pass.",
      ],
    ],
    { labels: ["travel"], starred: true },
  ),
  thread(
    "Booking confirmed: Alfama loft, 3 nights",
    [
      [
        people.stay,
        22,
        "Your stay is confirmed.\n\nAlfama loft with river view\nCheck-in: Friday after 3:00 PM\nCheck-out: Monday before 11:00 AM\n\nTotal paid: €412.00\n\nYour host will message you the door code the day before arrival.",
      ],
    ],
    { labels: ["travel", "receipt"] },
  ),
  thread(
    "Contract for the illustration work",
    [
      [
        people.jonas,
        26,
        "Hey Alex,\n\nAttached is the contract for the onboarding illustrations. I kept the scope to the 6 scenes we discussed, two rounds of revisions each.\n\nLet me know if you'd like changes, otherwise I can start Monday.\n\nJonas",
      ],
      [
        demoAccount,
        25,
        "Thanks Jonas, looks good. Signed and attached. Excited to see the first sketches!",
      ],
    ],
    { labels: ["work"] },
  ),
  thread(
    "Unusual sign-in attempt blocked",
    [
      [
        people.bank,
        30,
        "We blocked a sign-in attempt to your account from a new device.\n\nLocation: Unknown\nTime: Yesterday 11:42 PM\n\nIf this was you, you can ignore this message. If not, we recommend changing your password.",
      ],
    ],
    { labels: ["finance"] },
  ),
  thread(
    "Can we pair on the composer tomorrow?",
    [
      [
        people.ana,
        28,
        "I'm stuck on slash commands in the composer: the caret keeps jumping to the start after converting a block. Would you have 30 minutes tomorrow to pair on it?",
      ],
    ],
    { labels: ["work", "team"], unread: true },
  ),
  thread(
    "Photos from the hike",
    [
      [
        people.priya,
        44,
        "Finally uploaded everything from Saturday. The one at the ridge came out so well. Shared album link is in the attachment.\n\nSame trail next month?",
        undefined,
        [{ id: "ridge-jpg", filename: "ridge.jpg", mimeType: "image/jpeg", size: 2412000 }],
      ],
    ],
    { labels: ["personal"] },
  ),
  thread(
    "Order #20931 has shipped",
    [
      [
        people.shop,
        50,
        "Good news, your order is on its way.\n\n1 × Dot grid notebook, A5\n2 × Fineliner pens, black\n\nEstimated delivery: Thursday.",
      ],
    ],
    { labels: ["receipt"] },
  ),
  thread(
    "Five layout patterns worth stealing",
    [
      [
        people.digest,
        60,
        "This week we look at five layout patterns from recent product launches, from bento grids to the return of the sidebar.",
      ],
    ],
    { labels: ["newsletter"] },
  ),
  thread(
    "Intro: Sam ↔ Alex",
    [
      [
        people.maya,
        75,
        "Sam, meet Alex. Alex is building our desktop and mobile apps and has been thinking a lot about offline sync. Alex, Sam runs infra at Lumen Labs and solved a very similar problem last year.\n\nI'll let you two take it from here!",
      ],
      [
        people.sam,
        70,
        "Thanks Maya! Alex, happy to chat. I'm free most afternoons next week, grab any slot that works.",
      ],
    ],
    { labels: ["work"] },
  ),
  thread(
    "Weekly team sync",
    [
      [
        people.calendar,
        96,
        "Weekly team sync\n\nEvery Monday, 10:00 AM – 10:30 AM\nOrganizer: Maya Chen\n\nGoing? Yes · No · Maybe",
      ],
    ],
    { labels: ["calendar", "team"] },
  ),
  thread(
    "Your statement is available",
    [[people.bank, 120, "Your monthly statement for November is now available in online banking."]],
    { labels: ["finance"] },
  ),
  thread(
    "Re: apartment paperwork",
    [
      [
        people.ravi,
        150,
        "Sent you the scans of the rental agreement. Can you check page 3, the deposit amount looks wrong to me.",
      ],
    ],
    { labels: ["personal"] },
  ),
  thread(
    "Issue 213: Shipping a desktop app in 2026",
    [
      [
        people.weekly,
        176,
        "Electron, Tauri, or native? We compare bundle size, memory and developer experience across the three.",
      ],
    ],
    { labels: ["newsletter"], folder: "archive" },
  ),
  thread(
    "Offline sync notes",
    [
      [
        demoAccount,
        8,
        "Hey Maya,\n\nHere are my notes on offline sync from the call with Sam. Short version: optimistic updates with a server-side operation log.",
      ],
    ],
    { labels: ["work"], folder: "sent" },
  ),
  thread(
    "Holiday plans",
    [[demoAccount, 12, "Thinking we could do a short trip over the holidays. Thoughts?"]],
    { labels: ["personal"], folder: "drafts" },
  ),
  thread(
    "You have won a $500 gift card",
    [
      [
        people.prize,
        30,
        "Claim your reward now by confirming your card details within 24 hours.",
        prizeHtml,
      ],
    ],
    { folder: "spam" },
  ),
  thread(
    "Limited offer: 50% off premium",
    [[people.digest, 200, "Upgrade today and save 50% on your first year."]],
    { folder: "trash" },
  ),
];
