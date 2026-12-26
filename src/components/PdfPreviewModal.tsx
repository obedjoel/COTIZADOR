import React, { useCallback, useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Maximize2,
  Printer,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Cotizacion } from "../types";
import {
  generateQuotationPdfBlob,
  printPdfBlob,
  triggerPdfBlobDownload,
  type GeneratedQuotationPdf,
} from "../pdf/quotationPdfService";
import type { PdfIssuerDefaults } from "../pdf/quotationPdfUtils";

// Configure PDF.js worker once using Vite's static asset URL
if (typeof window !== "undefined" && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface PdfPreviewModalProps {
  isOpen: boolean;
  quote: Cotizacion | null;
  issuerDefaults?: Partial<PdfIssuerDefaults>;
  sourceLabel?: "Editor" | "Historial";
  onClose: () => void;
  onNotify?: (message: string, type?: "success" | "info" | "error") => void;
}

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  totalPages: number;
  scale: number;
  registerPageRef: (pageNum: number, el: HTMLDivElement | null) => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.25;
const ZOOM_STEP = 0.15;
const A4_DEFAULT_WIDTH_PT = 595.28;

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  totalPages,
  scale,
  registerPageRef,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: Math.round(A4_DEFAULT_WIDTH_PT * scale),
    height: Math.round(841.89 * scale),
  });
  const [rendering, setRendering] = useState(true);

  const setCombinedRef = useCallback(
    (el: HTMLDivElement | null) => {
      wrapperRef.current = el;
      registerPageRef(pageNumber, el);
    },
    [pageNumber, registerPageRef]
  );

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;
    let textLayerInstance: pdfjsLib.TextLayer | null = null;

    const renderPage = async () => {
      setRendering(true);
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const cssWidth = Math.floor(viewport.width);
        const cssHeight = Math.floor(viewport.height);
        setDimensions({ width: cssWidth, height: cssHeight });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${cssHeight}px`;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssWidth, cssHeight);

        renderTask = page.render({
          canvasContext: ctx,
          canvas,
          viewport,
        });
        await renderTask.promise;
        if (cancelled) return;

        // Render selectable real PDF text layer aligned over the canvas
        const textContainer = textLayerRef.current;
        if (textContainer && !cancelled) {
          textContainer.innerHTML = "";
          textContainer.style.setProperty("--total-scale-factor", String(scale));
          const textContent = await page.getTextContent();
          if (cancelled) return;

          textLayerInstance = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textContainer,
            viewport,
          });
          await textLayerInstance.render();
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== "RenderingCancelledException") {
          console.error(`Error renderizando página ${pageNumber} del PDF:`, err);
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore cancel error
      }
      try {
        textLayerInstance?.cancel();
      } catch {
        // ignore cancel error
      }
    };
  }, [pdfDoc, pageNumber, scale]);

  return (
    <div
      ref={setCombinedRef}
      data-page-number={pageNumber}
      className="flex flex-col items-center shrink-0"
    >
      <div
        className="relative bg-white shadow-[0_14px_40px_rgba(0,0,0,0.45)] ring-1 ring-white/15 rounded-[2px] overflow-hidden select-text"
        style={{
          width: `${dimensions.width}px`,
          height: `${dimensions.height}px`,
        }}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />
        <div
          ref={textLayerRef}
          className="pdf-text-layer"
          aria-label={`Texto seleccionable de la página ${pageNumber}`}
        />
        {rendering && (
          <div className="absolute inset-0 bg-white/60 flex items-center justify-center pointer-events-none">
            <Loader2 className="w-6 h-6 text-[#22C2DC] animate-spin" />
          </div>
        )}
      </div>
      {totalPages > 1 && (
        <span className="mt-2 text-[11px] font-semibold text-[#22C2DC]/80 tracking-wide tabular-nums select-none">
          Página {pageNumber} de {totalPages}
        </span>
      )}
    </div>
  );
};

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  isOpen,
  quote,
  issuerDefaults,
  sourceLabel = "Editor",
  onClose,
  onNotify,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const [generatedPdf, setGeneratedPdf] = useState<GeneratedQuotationPdf | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [basePageWidth, setBasePageWidth] = useState<number>(A4_DEFAULT_WIDTH_PT);

  const [zoomMode, setZoomMode] = useState<"fitWidth" | "custom">("fitWidth");
  const [customScale, setCustomScale] = useState<number>(1.0);
  const [fitWidthScale, setFitWidthScale] = useState<number>(1.1);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeScale = zoomMode === "fitWidth" ? fitWidthScale : customScale;

  const registerPageRef = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) {
      pageRefs.current.set(pageNum, el);
    } else {
      pageRefs.current.delete(pageNum);
    }
  }, []);

  // Measure scroll viewport width so "Ajustar al ancho" adapts smoothly to desktop & mobile
  useEffect(() => {
    if (!isOpen) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const computeFitScale = () => {
      const availableWidth = container.clientWidth - (window.innerWidth < 640 ? 24 : 64);
      if (availableWidth <= 0) return;
      const targetWidth = Math.min(availableWidth, 880);
      const next = Math.max(MIN_ZOOM, Math.min(1.65, targetWidth / basePageWidth));
      setFitWidthScale(Number(next.toFixed(3)));
    };

    computeFitScale();
    const observer = new ResizeObserver(computeFitScale);
    observer.observe(container);
    return () => observer.disconnect();
  }, [isOpen, basePageWidth]);

  // Generate the exact @react-pdf/renderer PDF blob and load it into PDF.js
  useEffect(() => {
    if (!isOpen || !quote) {
      return;
    }

    let cancelled = false;
    let activeLoadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let activePdfDoc: pdfjsLib.PDFDocumentProxy | null = null;

    const buildAndLoadPdf = async () => {
      setIsLoading(true);
      setErrorMsg(null);
      setGeneratedPdf(null);
      setPdfDoc(null);
      setNumPages(0);
      setCurrentPage(1);
      setZoomMode("fitWidth");

      try {
        const generated = await generateQuotationPdfBlob(quote, {
          defaults: issuerDefaults,
        });
        if (cancelled) return;

        setGeneratedPdf(generated);

        const buffer = await generated.blob.arrayBuffer();
        if (cancelled) return;

        activeLoadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const doc = await activeLoadingTask.promise;
        if (cancelled) {
          await doc.cleanup().catch(() => {});
          await activeLoadingTask.destroy().catch(() => {});
          return;
        }

        activePdfDoc = doc;
        const firstPage = await doc.getPage(1);
        if (cancelled) {
          await doc.cleanup().catch(() => {});
          await activeLoadingTask.destroy().catch(() => {});
          return;
        }
        const baseViewport = firstPage.getViewport({ scale: 1 });
        setBasePageWidth(baseViewport.width || A4_DEFAULT_WIDTH_PT);
        setNumPages(doc.numPages);
        setPdfDoc(doc);
      } catch (err: any) {
        if (!cancelled) {
          console.error("Error generando vista previa PDF:", err);
          if (err?.message === "EMPTY_ITEMS") {
            setErrorMsg("Agrega al menos un ítem con descripción para previsualizar el PDF.");
          } else {
            setErrorMsg("No se pudo generar la vista previa del PDF. Inténtalo nuevamente.");
          }
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    buildAndLoadPdf();

    return () => {
      cancelled = true;
      pageRefs.current.clear();
      if (activePdfDoc) {
        activePdfDoc.cleanup().catch(() => {});
      }
      if (activeLoadingTask) {
        activeLoadingTask.destroy().catch(() => {});
      }
      setPdfDoc(null);
      setGeneratedPdf(null);
    };
    // Intentionally keyed on isOpen + quote reference so preview reflects exact quote snapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, quote]);

  // Track visible page while scrolling multi-page PDFs
  useEffect(() => {
    if (!isOpen || !pdfDoc || numPages <= 1) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestPage = currentPage;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const p = Number(entry.target.getAttribute("data-page-number"));
            if (!Number.isNaN(p) && p > 0) {
              bestRatio = entry.intersectionRatio;
              bestPage = p;
            }
          }
        }
        if (bestRatio > 0) {
          setCurrentPage(bestPage);
        }
      },
      {
        root: container,
        threshold: [0.25, 0.5, 0.75],
      }
    );

    pageRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [isOpen, pdfDoc, numPages, activeScale, currentPage]);

  const scrollToPage = useCallback(
    (targetPage: number) => {
      const clamped = Math.max(1, Math.min(numPages || 1, targetPage));
      setCurrentPage(clamped);
      const el = pageRefs.current.get(clamped);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [numPages]
  );

  const handleZoomIn = useCallback(() => {
    setZoomMode("custom");
    setCustomScale((prev) => {
      const base = zoomMode === "fitWidth" ? fitWidthScale : prev;
      return Math.min(MAX_ZOOM, Number((base + ZOOM_STEP).toFixed(2)));
    });
  }, [zoomMode, fitWidthScale]);

  const handleZoomOut = useCallback(() => {
    setZoomMode("custom");
    setCustomScale((prev) => {
      const base = zoomMode === "fitWidth" ? fitWidthScale : prev;
      return Math.max(MIN_ZOOM, Number((base - ZOOM_STEP).toFixed(2)));
    });
  }, [zoomMode, fitWidthScale]);

  const handleFitWidth = useCallback(() => {
    setZoomMode("fitWidth");
  }, []);

  const handleDownload = useCallback(() => {
    if (!generatedPdf) return;
    triggerPdfBlobDownload(generatedPdf.blob, generatedPdf.filename);
    onNotify?.(`Archivo "${generatedPdf.filename}" descargado correctamente.`, "success");
  }, [generatedPdf, onNotify]);

  const handlePrint = useCallback(async () => {
    if (!generatedPdf || isPrinting) return;
    setIsPrinting(true);
    try {
      await printPdfBlob(generatedPdf.blob, generatedPdf.baseFilename);
    } catch (err) {
      console.error("Error imprimiendo PDF desde vista previa:", err);
      onNotify?.("No se pudo abrir la impresión directa del PDF.", "error");
    } finally {
      setIsPrinting(false);
    }
  }, [generatedPdf, isPrinting, onNotify]);

  // Keyboard shortcuts (Escape to close, +/- zoom, PageUp/PageDown)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if ((e.key === "+" || e.key === "=") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === "-" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === "PageDown") {
        e.preventDefault();
        scrollToPage(currentPage + 1);
      } else if (e.key === "PageUp") {
        e.preventDefault();
        scrollToPage(currentPage - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose, handleZoomIn, handleZoomOut, scrollToPage, currentPage]);

  if (!isOpen || !quote) return null;

  const quoteCode =
    generatedPdf?.normalized.code ||
    quote.id ||
    `${quote.prefix || ""}${quote.numero || ""}`;
  const zoomPercent = Math.round(activeScale * 100);
  const pagesArray = Array.from({ length: numPages }, (_, i) => i + 1);

  return (
    <div
      className="no-print print:hidden fixed inset-0 z-[80] bg-[#10273F]/92 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-preview-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[1160px] h-[94vh] bg-[#10273F] rounded-2xl border border-[#22C2DC]/35 shadow-2xl flex flex-col overflow-hidden">
        {/* Barra superior compacta de navegación y herramientas */}
        <header className="bg-[#0B1C2E] border-b border-[#22C2DC]/30 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0 select-none">
          {/* Izquierda: Identificador de cotización y conteo de páginas */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#22C2DC]/15 border border-[#22C2DC]/35 text-[#22C2DC] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="pdf-preview-modal-title"
                  className="text-xs sm:text-sm font-extrabold text-[#22C2DC] tracking-wide uppercase tabular-nums truncate"
                >
                  Cotización {quoteCode}
                </h2>
                {numPages > 0 && (
                  <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#10273F] text-[#22C2DC] border border-[#22C2DC]/40 tabular-nums whitespace-nowrap">
                    {numPages} {numPages === 1 ? "página" : "páginas"}
                  </span>
                )}
                <span className="hidden md:inline-flex text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-slate-300">
                  {sourceLabel}
                </span>
              </div>
              {quote.cliente?.nombre && (
                <p className="text-[11px] text-slate-300/80 truncate max-w-[220px] sm:max-w-[300px]">
                  {quote.cliente.nombre}
                </p>
              )}
            </div>
          </div>

          {/* Centro: Navegación de páginas y controles de zoom */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {/* Navegación entre páginas */}
            <div
              className="inline-flex items-center bg-[#10273F] border border-[#22C2DC]/30 rounded-lg p-0.5"
              role="group"
              aria-label="Navegación entre páginas"
            >
              <button
                type="button"
                onClick={() => scrollToPage(currentPage - 1)}
                disabled={!pdfDoc || currentPage <= 1}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#22C2DC] hover:bg-[#22C2DC]/15 disabled:opacity-30 transition-colors cursor-pointer"
                title="Página anterior"
                aria-label="Página anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-[11px] font-bold text-white tabular-nums whitespace-nowrap">
                {numPages > 0 ? `${currentPage} / ${numPages}` : "—"}
              </span>
              <button
                type="button"
                onClick={() => scrollToPage(currentPage + 1)}
                disabled={!pdfDoc || currentPage >= numPages}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#22C2DC] hover:bg-[#22C2DC]/15 disabled:opacity-30 transition-colors cursor-pointer"
                title="Página siguiente"
                aria-label="Página siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Controles de zoom */}
            <div
              className="inline-flex items-center bg-[#10273F] border border-[#22C2DC]/30 rounded-lg p-0.5"
              role="group"
              aria-label="Controles de zoom"
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={!pdfDoc || activeScale <= MIN_ZOOM}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#22C2DC] hover:bg-[#22C2DC]/15 disabled:opacity-30 transition-colors cursor-pointer"
                title="Reducir zoom"
                aria-label="Reducir zoom"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-[11px] font-bold text-white tabular-nums min-w-[44px] text-center">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={!pdfDoc || activeScale >= MAX_ZOOM}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#22C2DC] hover:bg-[#22C2DC]/15 disabled:opacity-30 transition-colors cursor-pointer"
                title="Ampliar zoom"
                aria-label="Ampliar zoom"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <div className="w-px h-4 bg-[#22C2DC]/25 mx-0.5" aria-hidden="true" />
              <button
                type="button"
                onClick={handleFitWidth}
                disabled={!pdfDoc}
                className={`h-7 px-2 inline-flex items-center gap-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-30 ${
                  zoomMode === "fitWidth"
                    ? "bg-[#22C2DC] text-[#10273F]"
                    : "text-[#22C2DC] hover:bg-[#22C2DC]/15"
                }`}
                title="Ajustar documento al ancho disponible"
              >
                <Maximize2 className="w-3 h-3" />
                <span className="hidden sm:inline">Ajustar ancho</span>
              </button>
            </div>
          </div>

          {/* Derecha: Descargar PDF, Imprimir y Cerrar */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!generatedPdf || isLoading}
              className="h-8 px-3 rounded-lg bg-[#22C2DC] hover:bg-[#1cb0c8] text-[#10273F] text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer shadow-sm"
              title={
                generatedPdf
                  ? `Descargar ${generatedPdf.filename}`
                  : "Descargar documento PDF"
              }
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Descargar PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={!generatedPdf || isLoading || isPrinting}
              className="h-8 px-3 rounded-lg bg-[#10273F] hover:bg-[#163454] text-[#22C2DC] border border-[#22C2DC]/45 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer"
              title="Imprimir documento PDF"
            >
              {isPrinting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">Imprimir</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="ml-0.5 h-9 w-9 rounded-full bg-white/10 hover:bg-[#22C2DC] text-white hover:text-[#10273F] border border-[#22C2DC]/40 inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              title="Cerrar vista previa (Esc)"
              aria-label="Cerrar vista previa del PDF"
            >
              <X className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        </header>

        {/* Área principal de visualización A4 sobre fondo azul oscuro #10273F */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-auto bg-[#10273F] px-3 sm:px-6 py-5 sm:py-7"
        >
          {isLoading ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-9 h-9 text-[#22C2DC] animate-spin" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">
                  Generando vista previa real del PDF...
                </p>
                <p className="text-xs text-[#22C2DC]/80">
                  Maquetando documento A4 con texto seleccionable
                </p>
              </div>
            </div>
          ) : errorMsg ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-center max-w-md mx-auto">
              <div className="h-12 w-12 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-white">{errorMsg}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-1 h-9 px-4 rounded-lg bg-[#22C2DC] hover:bg-[#1cb0c8] text-[#10273F] text-xs font-extrabold uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Volver</span>
              </button>
            </div>
          ) : pdfDoc && pagesArray.length > 0 ? (
            <div className="min-w-fit flex flex-col items-center gap-6 pb-4">
              {pagesArray.map((pageNum) => (
                <PdfPageCanvas
                  key={`pdf-page-${pageNum}`}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNum}
                  totalPages={numPages}
                  scale={activeScale}
                  registerPageRef={registerPageRef}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
