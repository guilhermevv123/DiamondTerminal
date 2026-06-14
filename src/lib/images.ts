import { invoke } from "@tauri-apps/api/core";
import { readImage } from "@tauri-apps/plugin-clipboard-manager";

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

/**
 * Reads an image from the native clipboard (screenshots, copied images),
 * encodes it as PNG, saves it to a temp file, and returns the path.
 * Throws if the clipboard has no image.
 */
export async function clipboardImageToPath(): Promise<string> {
  const image = await readImage(); // throws if no image on clipboard
  const rgba = await image.rgba();
  const { width, height } = await image.size();

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas indisponível");
  const data = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(data, 0, 0);

  const base64 = canvas.toDataURL("image/png").split(",")[1] ?? "";
  if (!base64) throw new Error("imagem vazia");
  return invoke<string>("save_image", { base64Data: base64, ext: "png" });
}
