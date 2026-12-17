import { List, ListOrdered } from "lucide-react";
import type { RefObject } from "react";
import { IconButton } from "@/components/IconButton";
import type { BlockEditorHandle } from "./BlockEditor";

export function ListButtons({ editor }: { editor: RefObject<BlockEditorHandle | null> }) {
  return (
    <>
      <IconButton
        icon={List}
        label="Bulleted list"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.current?.toggle("bullet")}
      />
      <IconButton
        icon={ListOrdered}
        label="Numbered list"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.current?.toggle("numbered")}
      />
    </>
  );
}
