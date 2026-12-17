import { File, FileArchive, FileImage, FileText } from "lucide-react";

export function FileIcon({ mimeType }: { mimeType: string }) {
  const props = { size: 16, className: "attachment__icon" };
  if (mimeType.startsWith("image/")) return <FileImage {...props} />;
  if (mimeType === "application/pdf" || mimeType.startsWith("text/"))
    return <FileText {...props} />;
  if (/zip|compressed|tar|rar|7z/.test(mimeType)) return <FileArchive {...props} />;
  return <File {...props} />;
}
