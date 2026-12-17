export function blockDefaultContextMenu(doc: Document) {
  doc.addEventListener("contextmenu", (event) => {
    const editable = (event.target as Element).closest("input, textarea, [contenteditable]");
    if (editable || doc.getSelection()?.toString()) return;
    event.preventDefault();
  });
}
