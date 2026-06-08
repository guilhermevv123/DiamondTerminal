import { invoke } from "@tauri-apps/api/core";

/** Wraps a path in quotes (with a trailing space) so spaces don't break it. */
export function quotePath(p: string): string {
  return `"${p.replace(/"/g, '\\"')}" `;
}

/** Reads a File/Blob as base64 (without the data: prefix). */
function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve((reader.result as string).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Saves a clipboard/blob image to a temp file and returns its absolute path. */
export async function saveImageBlob(file: Blob): Promise<string> {
  const base64 = await fileToBase64(file);
  let ext = (file.type.split("/")[1] || "png").toLowerCase();
  if (ext === "jpeg") ext = "jpg";
  return invoke<string>("save_image", { base64Data: base64, ext });
}
