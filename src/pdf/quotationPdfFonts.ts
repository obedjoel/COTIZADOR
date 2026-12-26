import { Font } from "@react-pdf/renderer";

let registered = false;

/**
 * Registers embedded TrueType Poppins fonts (400, 500, 600, 700) for @react-pdf/renderer
 * and disables English hyphenation so Spanish text, accents, currency symbols (€, S/, $),
 * and RUC/quotation codes render cleanly and remain 100% selectable and searchable.
 *
 * Works seamlessly both in the browser (fetching self-hosted `/fonts/Poppins-*.ttf`)
 * and in Node.js verification scripts (passing the filesystem directory path).
 */
export function registerQuotationPdfFonts(fontBaseDir?: string): void {
  if (registered) return;

  let base: string;
  if (fontBaseDir) {
    base = fontBaseDir.replace(/\/+$/, "");
  } else if (typeof window !== "undefined" && window.location?.origin) {
    const rawBase =
      (typeof import.meta !== "undefined" &&
        (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
      "/";
    const normalizedPath = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
    base = `${window.location.origin}${normalizedPath}fonts`;
  } else {
    base = "/fonts";
  }

  Font.register({
    family: "Poppins",
    fonts: [
      { src: `${base}/Poppins-Regular.ttf`, fontWeight: 400 },
      { src: `${base}/Poppins-Medium.ttf`, fontWeight: 500 },
      { src: `${base}/Poppins-SemiBold.ttf`, fontWeight: 600 },
      { src: `${base}/Poppins-Bold.ttf`, fontWeight: 700 },
    ],
  });

  // Disable automatic English hyphenation so Spanish words and codes never split awkwardly
  Font.registerHyphenationCallback((word: string) => [word]);

  registered = true;
}
