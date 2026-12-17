import { initials } from "@/lib/format";
import type { LabelColor, Person } from "@/types/mail";
import "./Avatar.css";

const colors: LabelColor[] = [
  "blue",
  "green",
  "orange",
  "purple",
  "pink",
  "yellow",
  "red",
  "brown",
];

function colorFor(email: string) {
  let hash = 0;
  for (const char of email) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return colors[Math.abs(hash) % colors.length];
}

export function Avatar({ person, size = 28 }: { person: Person; size?: number }) {
  return (
    <span
      className="avatar"
      data-color={colorFor(person.email)}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {initials(person.name)}
    </span>
  );
}
