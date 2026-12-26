import type { Cotizacion, CotizacionItem } from "../types";

export interface PdfIssuerDefaults {
  brandName: string;
  emisorNombre: string;
  emisorRuc: string;
  emisorTelefono: string;
  emisorEmail: string;
  emisorDireccion: string;
  instagramHandle: string;
  themeColor: string;
  bancoSoles: string;
  cciSoles: string;
  bancoDolares: string;
  cciDolares: string;
  detracciones: string;
}

export const DEFAULT_PDF_ISSUER: PdfIssuerDefaults = {
  brandName: "ONE ESTUDIO GRÁFICO",
  emisorNombre: "OBED GUEVARA",
  emisorRuc: "10417585350",
  emisorTelefono: "+51 991 820 589",
  emisorEmail: "obedjoel@gmail.com",
  emisorDireccion: "Leoncio Prado V7, Paucarpata",
  instagramHandle: "@one.estudiografico",
  themeColor: "#2CB1C9",
  bancoSoles: "21579762413089",
  cciSoles: "00221517976241308924",
  bancoDolares: "4320300629",
  cciDolares: "00943220432030062969",
  detracciones: "00101821358",
};

export interface NormalizedPdfItem {
  id: string;
  index: number;
  producto: string;
  cantidad: number;
  unidad: string;
  valorUnitario: number;
  subtotal: number;
  isLongDescription: boolean;
}

export interface NormalizedPdfQuote {
  id: string;
  code: string;
  prefix: string;
  numero: string;
  baseFilename: string;
  pdfFilename: string;
  fecha: string;
  cliente: {
    nombre: string;
    ruc: string;
    contacto: string;
    telefono: string;
  };
  proyecto: string;
  observaciones: string;
  observationParagraphs: string[];
  hasExtensiveObservations: boolean;
  items: NormalizedPdfItem[];
  moneda: string;
  igvActivo: boolean;
  taxRate: number;
  subtotal: number;
  discountPercentage: number;
  discountAmount: number;
  taxableBase: number;
  igv: number;
  total: number;
  status: "pendiente" | "aprobada" | "rechazada";
  issuer: PdfIssuerDefaults;
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * Returns canonical quotation code `YYYY-MM-XXXXX` without duplicate prefixes.
 */
export function getQuotationCode(prefix?: string, numero?: string, fallbackId?: string): string {
  const now = new Date();
  const fallbackPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-`;
  const effectivePrefix = (prefix || "").trim() || fallbackPrefix;
  let cleanNum = String(numero || "").trim();

  if (!cleanNum && fallbackId) {
    const trimmedId = fallbackId.trim();
    if (/^\d{4}-\d{2}-/.test(trimmedId)) {
      return trimmedId;
    }
    cleanNum = trimmedId;
  }

  if (cleanNum.startsWith(effectivePrefix)) {
    cleanNum = cleanNum.slice(effectivePrefix.length);
  }
  cleanNum = cleanNum.replace(/^[ -]+/, "").trim() || "00001";
  return `${effectivePrefix}${cleanNum}`;
}

/**
 * Normalizes a client/company name for safe cross-platform PDF filenames:
 * - Uppercase (preserving Spanish letters and accents)
 * - Removes illegal filename characters (/ \ : * ? " < > |)
 * - Preserves readable single spaces between words
 * - Falls back to `SIN CLIENTE` when empty
 */
export function sanitizePdfClientName(clientName?: string | null): string {
  const raw = typeof clientName === "string" ? clientName : "";
  const cleaned = raw
    .replace(/[/\\:]+/g, " ")
    .replace(/[*?"<>|\u0000-\u001F]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleUpperCase("es-PE");
  return cleaned || "SIN CLIENTE";
}

/**
 * Returns the official base filename without extension:
 * `COTIZACION AAAA-MM-XXXXX NOMBRE DE LA EMPRESA`
 */
export function getQuotationBaseFilename(
  prefix?: string,
  numero?: string,
  fallbackId?: string,
  clientName?: string | null
): string {
  const code = getQuotationCode(prefix, numero, fallbackId)
    .replace(/[/\\:*?"<>|\u0000-\u001F]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const safeClient = sanitizePdfClientName(clientName);
  return `COTIZACION ${code} ${safeClient}`;
}

/**
 * Returns the official PDF filename:
 * `COTIZACION AAAA-MM-XXXXX NOMBRE DE LA EMPRESA.pdf`
 */
export function getQuotationPdfFilename(
  quote: Pick<Cotizacion, "id" | "prefix" | "numero"> & {
    cliente?: Partial<Pick<Cotizacion["cliente"], "nombre">> | null;
  }
): string {
  return `${getQuotationBaseFilename(
    quote.prefix,
    quote.numero,
    quote.id,
    quote.cliente?.nombre
  )}.pdf`;
}

/**
 * Deterministic currency formatting (thousands commas + 2 decimals + regular space)
 * so PDF text is 100% consistent and searchable across every PDF viewer and OS.
 */
export function formatPdfCurrency(amount: number, moneda: string = "S/"): string {
  const safeVal = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const isNegative = safeVal < 0;
  const absFixed = Math.abs(safeVal).toFixed(2);
  const [intPart, decPart] = absFixed.split(".");
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const symbol = (moneda || "S/").trim();
  return `${isNegative ? "-" : ""}${symbol} ${groupedInt}.${decPart}`;
}

export function formatPdfQuantity(qty: number): string {
  const safeQty = Number.isFinite(Number(qty)) ? Number(qty) : 0;
  if (Number.isInteger(safeQty)) {
    return safeQty.toLocaleString("en-US");
  }
  return safeQty.toFixed(2).replace(/\.?0+$/, "");
}

function estimateWrappedLines(text: string, charsPerLine: number): number {
  const lines = text.split(/\r?\n/);
  return lines.reduce((acc, line) => {
    const trimmedLen = line.length;
    return acc + Math.max(1, Math.ceil(trimmedLen / charsPerLine));
  }, 0);
}

/**
 * Normalizes any Cotizacion record (from the live editor, history, Drive, or legacy localStorage)
 * into a fully computed, self-consistent PDF data model.
 */
export function normalizeQuoteForPdf(
  quote: Cotizacion,
  fallbackDefaults?: Partial<PdfIssuerDefaults>
): NormalizedPdfQuote {
  const mergedDefaults: PdfIssuerDefaults = {
    ...DEFAULT_PDF_ISSUER,
    ...(fallbackDefaults || {}),
  };

  const code = getQuotationCode(quote.prefix, quote.numero, quote.id);
  const lastDash = code.lastIndexOf("-");
  const prefix = lastDash >= 0 ? code.slice(0, lastDash + 1) : quote.prefix || "";
  const numero = lastDash >= 0 ? code.slice(lastDash + 1) : quote.numero || "00001";
  const baseFilename = getQuotationBaseFilename(
    quote.prefix,
    quote.numero,
    quote.id,
    quote.cliente?.nombre
  );
  const pdfFilename = getQuotationPdfFilename(quote);

  const rawItems: CotizacionItem[] = Array.isArray(quote.items) ? quote.items : [];
  const validItems: NormalizedPdfItem[] = rawItems
    .filter((item) => item && typeof item.producto === "string" && item.producto.trim() !== "")
    .map((item, idx) => {
      const cantidad = Number(item.cantidad) || 0;
      const valorUnitario = Number(item.valorUnitario) || 0;
      const rowSubtotal = round2(cantidad * valorUnitario);
      const producto = item.producto.trim();
      const estimatedLines = estimateWrappedLines(producto, 42);
      return {
        id: item.id || `item-${idx + 1}`,
        index: idx + 1,
        producto,
        cantidad,
        unidad: (item.unidad || "Unidad").trim(),
        valorUnitario,
        subtotal: rowSubtotal,
        // Allow rows with very long descriptions (>12 lines) to break across pages naturally
        isLongDescription: estimatedLines > 12,
      };
    });

  const subtotal = round2(validItems.reduce((acc, item) => acc + item.subtotal, 0));
  const rawDiscountPct = Number(quote.discountPercentage) || 0;
  const discountPercentage = Math.max(0, Math.min(100, rawDiscountPct));
  const discountAmount = round2(subtotal * (discountPercentage / 100));
  const taxableBase = round2(Math.max(0, subtotal - discountAmount));

  const igvActivo = quote.igvActivo !== false;
  const taxRate =
    quote.taxRate !== undefined && Number.isFinite(Number(quote.taxRate))
      ? Number(quote.taxRate)
      : 18;
  const igv = igvActivo ? round2(taxableBase * (taxRate / 100)) : 0;
  const total = round2(taxableBase + igv);

  const observaciones = (quote.observaciones || "").trim();
  const observationParagraphs = observaciones
    ? observaciones.split(/\r?\n/).map((line) => line.trimEnd())
    : [];
  const estimatedObsLines = observaciones ? estimateWrappedLines(observaciones, 52) : 0;
  const hasExtensiveObservations =
    observaciones.length > 420 || estimatedObsLines > 7 || observationParagraphs.length > 7;

  const issuer: PdfIssuerDefaults = {
    brandName: (quote.brandName || mergedDefaults.brandName).trim(),
    emisorNombre: (quote.emisorNombre || mergedDefaults.emisorNombre).trim(),
    emisorRuc: (quote.emisorRuc || mergedDefaults.emisorRuc).trim(),
    emisorTelefono: (quote.emisorTelefono || mergedDefaults.emisorTelefono).trim(),
    emisorEmail: (quote.emisorEmail || mergedDefaults.emisorEmail).trim(),
    emisorDireccion: (quote.emisorDireccion || mergedDefaults.emisorDireccion).trim(),
    instagramHandle: mergedDefaults.instagramHandle,
    themeColor: (quote.themeColor || mergedDefaults.themeColor).trim() || "#2CB1C9",
    bancoSoles:
      quote.bancoSoles !== undefined ? quote.bancoSoles.trim() : mergedDefaults.bancoSoles,
    cciSoles: quote.cciSoles !== undefined ? quote.cciSoles.trim() : mergedDefaults.cciSoles,
    bancoDolares:
      quote.bancoDolares !== undefined ? quote.bancoDolares.trim() : mergedDefaults.bancoDolares,
    cciDolares:
      quote.cciDolares !== undefined ? quote.cciDolares.trim() : mergedDefaults.cciDolares,
    detracciones:
      quote.detracciones !== undefined ? quote.detracciones.trim() : mergedDefaults.detracciones,
  };

  const rawFecha = (quote.fecha || "").trim();
  const fecha =
    rawFecha ||
    new Date().toLocaleDateString("es-PE", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });

  return {
    id: quote.id || code,
    code,
    prefix,
    numero,
    baseFilename,
    pdfFilename,
    fecha,
    cliente: {
      nombre: (quote.cliente?.nombre || "").trim(),
      ruc: (quote.cliente?.ruc || "").trim(),
      contacto: (quote.cliente?.contacto || "").trim(),
      telefono: (quote.cliente?.telefono || "").trim(),
    },
    proyecto: (quote.proyecto || "").trim(),
    observaciones,
    observationParagraphs,
    hasExtensiveObservations,
    items: validItems,
    moneda: (quote.moneda || "S/").trim() || "S/",
    igvActivo,
    taxRate,
    subtotal,
    discountPercentage,
    discountAmount,
    taxableBase,
    igv,
    total,
    status: quote.status || "pendiente",
    issuer,
  };
}
