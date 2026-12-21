import { X } from "lucide-react";
import { IconButton } from "@/components/IconButton";
import { Modal } from "@/components/Modal";
import { keyLabel } from "@/lib/keys";
import "./ShortcutSheet.css";

const groups: { title: string; keys: [string[], string][] }[] = [
  {
    title: "Move around",
    keys: [
      [["J", "↓"], "Next conversation"],
      [["K", "↑"], "Previous conversation"],
      [[keyLabel("enter"), "O"], "Open"],
      [["Esc"], "Close or clear selection"],
      [["/"], "Search"],
      [[keyLabel("mod+k")], "Command palette"],
      [[keyLabel("shift+u")], "Show unread only"],
    ],
  },
  {
    title: "Act on mail",
    keys: [
      [["E"], "Archive"],
      [["H"], "Snooze"],
      [["M"], "Mute"],
      [["S"], "Star"],
      [["U"], "Mark read or unread"],
      [["!"], "Report spam"],
      [["#"], "Delete"],
      [["X"], "Select"],
      [[keyLabel("mod+a")], "Select all"],
      [["Z"], "Undo"],
    ],
  },
  {
    title: "Write",
    keys: [
      [["C"], "New message"],
      [["R"], "Reply"],
      [["A"], "Reply all"],
      [["F"], "Forward"],
      [[keyLabel("mod+enter")], "Send"],
    ],
  },
  {
    title: "App",
    keys: [
      [[keyLabel("mod+p")], "Print or save as PDF"],
      [[keyLabel("mod+,")], "Settings"],
      [["?"], "Keyboard shortcuts"],
    ],
  },
];

export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  return (
    <Modal label="Keyboard shortcuts" className="shortcut-sheet" onClose={onClose}>
      <header className="shortcut-sheet__header">
        <h1>Keyboard shortcuts</h1>
        <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
      </header>
      <div className="shortcut-sheet__groups">
        {groups.map((group) => (
          <section key={group.title} className="shortcut-sheet__group">
            <h2>{group.title}</h2>
            {group.keys.map(([keys, description]) => (
              <div key={description} className="shortcut-sheet__row">
                <span>{description}</span>
                <span className="shortcut-sheet__keys">
                  {keys.map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </span>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  );
}
