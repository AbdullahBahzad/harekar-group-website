import sharp from "sharp";
import type { LogoColor } from "@/lib/report-design";

/**
 * The Harekar logo in one colour for the PDF (a design's "White logo" /
 * "Black logo"). A logo with a see-through background keeps its shape and
 * every visible pixel takes the colour. A logo with no see-through parts (a
 * JPEG on white) is read by its darkness instead: dark parts take the colour
 * and the light background drops out, so the result has no box around it.
 */
export async function recolorLogo(logo: Buffer, color: LogoColor): Promise<Buffer> {
  if (color === "original") return logo;
  const value = color === "white" ? 255 : 0;
  try {
    const { data, info } = await sharp(logo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const transparent = hasTransparency(data);
    for (let i = 0; i < data.length; i += 4) {
      if (!transparent) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        data[i + 3] = Math.round(((255 - lum) * data[i + 3]) / 255);
      }
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
    }
    return await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  } catch {
    // An unreadable picture prints as it is rather than not at all.
    return logo;
  }
}

/** Whether a noticeable share of the picture is see-through (RGBA bytes). */
function hasTransparency(rgba: Buffer): boolean {
  let clear = 0;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 200) clear++;
  return clear > rgba.length / 4 / 50;
}
