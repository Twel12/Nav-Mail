export function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

const previewableImages = /^image\/(png|jpe?g|gif|webp|bmp|heic|svg\+xml)$/;

export function canPreview(mimeType: string) {
  return mimeType === "application/pdf" || previewableImages.test(mimeType);
}
