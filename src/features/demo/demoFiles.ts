import type { Attachment } from "@/types/mail";

function pdf(lines: string[]): ArrayBuffer {
  const text = lines
    .map((line, i) => `BT /F1 14 Tf 72 ${720 - i * 24} Td (${line}) Tj ET`)
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out).buffer as ArrayBuffer;
}

function landscape(): Promise<ArrayBuffer> {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 800;
  const context = canvas.getContext("2d")!;
  const sky = context.createLinearGradient(0, 0, 0, 800);
  sky.addColorStop(0, "#f6c28b");
  sky.addColorStop(1, "#7aa5c9");
  context.fillStyle = sky;
  context.fillRect(0, 0, 1200, 800);
  for (const [color, peaks] of [
    ["#5b6f86", [0, 520, 260, 300, 520, 460, 760, 260, 1200, 480]],
    ["#34475a", [0, 640, 340, 470, 640, 600, 920, 430, 1200, 620]],
  ] as const) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, 800);
    for (let i = 0; i < peaks.length; i += 2) context.lineTo(peaks[i], peaks[i + 1]);
    context.lineTo(1200, 800);
    context.fill();
  }
  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(blob!.arrayBuffer()), "image/jpeg", 0.9),
  );
}

export async function demoFile(attachment: Attachment): Promise<ArrayBuffer> {
  if (attachment.mimeType.startsWith("image/")) return landscape();
  return pdf([
    "Acme Cloud invoice",
    "Period: Dec 1 - Dec 31",
    "Amount due: $48.20",
    "Payment method: Visa ending 4421",
    "Due date: January 1",
  ]);
}
