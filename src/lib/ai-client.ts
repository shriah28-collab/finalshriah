import { prepareUpload } from "@/lib/compress-upload";

/** Shrinks a photo and returns a data URL small enough to send to the AI. */
export async function fileToAiDataUrl(file: File): Promise<string> {
  const small = await prepareUpload(file);
  const blob: Blob = small.type.startsWith("image/") ? small : file;
  return await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error("Could not read the photo"));
    r.readAsDataURL(blob);
  });
}
