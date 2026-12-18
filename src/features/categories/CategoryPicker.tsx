import { Check } from "lucide-react";
import { Modal } from "@/components/Modal";
import { accountOf, correspondent } from "@/features/mailbox/selectors";
import { categoryOf } from "@/features/mailbox/threads";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Category, Thread } from "@/types/mail";
import "./CategoryPicker.css";

interface Props {
  thread: Thread;
  onClose: () => void;
}

export function CategoryPicker({ thread, onClose }: Props) {
  const { accounts, categories, categorize } = useMailbox();
  const sender = correspondent(thread, accountOf(accounts, thread).email)!;
  const current = categoryOf(thread, categories);
  const title = `Put mail from ${sender.name || sender.email} in…`;

  const pick = (category: Category) => {
    categorize(thread.account, sender.email, category);
    onClose();
  };

  return (
    <Modal label={title} className="category-picker" onClose={onClose}>
      <header className="category-picker__header">{title}</header>
      <div className="category-picker__options">
        {categories.map((category, i) => (
          <button
            key={category.id}
            type="button"
            className="category-picker__option"
            autoFocus={i === 0}
            onClick={() => pick(category)}
          >
            {category.icon}
            <span className="category-picker__name">{category.name}</span>
            {category === current && <Check size={15} className="category-picker__current" />}
          </button>
        ))}
      </div>
    </Modal>
  );
}
