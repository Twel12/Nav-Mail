import { Search, X } from "lucide-react";
import { IconButton } from "@/components/IconButton";
import "./Search.css";

interface Props {
  query: string;
  onEdit: () => void;
  onClose: () => void;
}

export function SearchBar({ query, onEdit, onClose }: Props) {
  return (
    <div className="search-bar">
      <button type="button" title="Change search (/)" onClick={onEdit}>
        <Search size={16} />
        <span>{query}</span>
      </button>
      <IconButton icon={X} iconSize={16} label="Close search (Esc)" onClick={onClose} />
    </div>
  );
}
