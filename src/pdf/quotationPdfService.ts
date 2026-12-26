import React from "react";
import { pdf } from "@react-pdf/renderer";
import type { Cotizacion } from "../types";
import logoOne from "../logoONEtransparente.png";
import { QuotationPdfDocument } from "./QuotationPdfDocument";
import { registerQuotationPdfFonts } from "./quotationPdfFonts";
import {
  normalizeQuoteForPdf,
  type NormalizedPdfQuote,
  type PdfIssuerDefaults,
} from "./quotationPdfUtils";

export interface GeneratedQuotationPdf {
  blob: Blob;
  filename: string;
  baseFilename: string;
  normalized: NormalizedPdfQuote;
}

export interface PdfGenerationOptions {
  defaults?: Partial<PdfIssuerDefaults>;
  logoSrc?: string | Buffer;
}

/**
 * Generates a real A4 PDF Blob with selectable, searchable text directly from
 * a Cotizacion data object using @react-pdf/renderer (no HTML/canvas capture).
 */
export async function generateQuotationPdfBlob(
  quote: Cotizacion,
  options?: PdfGenerationOptions
): Promise<GeneratedQuotationPdf> {
  registerQuotationPdfFonts();

  const normalized = normalizeQuoteForPdf(quote, options?.defaults);
  if (!normalized.items.length) {
    throw new Error("EMPTY_ITEMS");
  }

  const resolvedLogo = options?.logoSrc !== undefined ? options.logoSrc : logoOne;
  const docElement = React.createElement(QuotationPdfDocument, {
    quote: normalized,
    logoSrc: resolvedLogo,
  });

  const blob = await pdf(docElement as React.ReactElement<any>).toBlob();

  return {
    blob,
    filename: normalized.pdfFilename,
    baseFilename: normalized.baseFilename,
    normalized,
  };
}

/**
 * Triggers a clean browser download for an already-generated PDF Blob.
 */
export function triggerPdfBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
    URL.revokeObjectURL(url);
  }, 4000);
}

/**
 * Unified PDF Download action (used from Editor, History, and WhatsApp sharing).
 */
export async function downloadQuotationPdf(
  quote: Cotizacion,
  options?: PdfGenerationOptions
): Promise<GeneratedQuotationPdf> {
  const generated = await generateQuotationPdfBlob(quote, options);
  triggerPdfBlobDownload(generated.blob, generated.filename);
  return generated;
}

/**
 * Prints an already-generated PDF Blob via an invisible iframe (avoiding popup blockers).
 */
export async function printPdfBlob(blob: Blob, title = "Cotización PDF"): Promise<void> {
  const blobUrl = URL.createObjectURL(blob);

  await new Promise<void>((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "1px";
    iframe.style.height = "1px";
    iframe.style.opacity = "0";
    iframe.style.pointerEvents = "none";
    iframe.style.border = "0";
    iframe.title = title;

    const cleanup = () => {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
        URL.revokeObjectURL(blobUrl);
      }, 60000);
    };

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          throw new Error("No se pudo acceder al visor de impresión PDF.");
        }
        win.focus();
        win.print();
        cleanup();
        resolve();
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    iframe.onerror = () => {
      cleanup();
      reject(new Error("No se pudo cargar el documento PDF para imprimir."));
    };

    iframe.src = blobUrl;
    document.body.appendChild(iframe);
  });
}

/**
 * Unified PDF Print action: generates the exact same @react-pdf/renderer PDF document
 * and prints it via an invisible iframe (avoiding window.open popups in iframes).
 */
export async function printQuotationPdf(
  quote: Cotizacion,
  options?: PdfGenerationOptions
): Promise<GeneratedQuotationPdf> {
  const generated = await generateQuotationPdfBlob(quote, options);
  await printPdfBlob(generated.blob, generated.baseFilename);
  return generated;
}
