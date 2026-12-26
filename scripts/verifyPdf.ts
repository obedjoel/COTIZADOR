import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { QuotationPdfDocument } from "../src/pdf/QuotationPdfDocument";
import { registerQuotationPdfFonts } from "../src/pdf/quotationPdfFonts";
import {
  formatPdfCurrency,
  getQuotationPdfFilename,
  normalizeQuoteForPdf,
} from "../src/pdf/quotationPdfUtils";
import type { Cotizacion } from "../src/types";

interface ParsedPageInfo {
  pageNumber: number;
  width: number;
  height: number;
  text: string;
  itemCount: number;
  headerOverlapCount: number;
  footerOverlapCount: number;
}

interface ParsedPdfResult {
  numPages: number;
  fullText: string;
  pages: ParsedPageInfo[];
  byteLength: number;
}

const LOGO_PATH = path.resolve(process.cwd(), "src/logoONEtransparente.png");
const FONTS_DIR = path.resolve(process.cwd(), "public/fonts");

registerQuotationPdfFonts(FONTS_DIR);
const logoBuffer = fs.readFileSync(LOGO_PATH);

async function renderAndParseQuote(quote: Cotizacion): Promise<{
  normalized: ReturnType<typeof normalizeQuoteForPdf>;
  parsed: ParsedPdfResult;
}> {
  const normalized = normalizeQuoteForPdf(quote);
  const element = React.createElement(QuotationPdfDocument, {
    quote: normalized,
    logoSrc: logoBuffer,
  });

  const buffer = await renderToBuffer(element as React.ReactElement<any>);
  assert.ok(buffer.length > 5000, "Generated PDF buffer is unexpectedly small");
  assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-", "Missing %PDF- header");

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: false,
    disableFontFace: true,
  });
  const pdfDoc = await loadingTask.promise;

  const pages: ParsedPageInfo[] = [];
  const allTexts: string[] = [];

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const items = textContent.items.filter(
      (it): it is Extract<(typeof textContent.items)[number], { str: string }> =>
        "str" in it && typeof it.str === "string"
    );

    const pageText = items
      .map((it) => it.str)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    // Check PDF Y coordinates (origin bottom-left on A4 height = 841.89pt):
    // Fixed header sits in y >= 740pt (top 22..102pt from top).
    // Fixed footer sits in y <= 84pt (bottom 20..84pt from bottom).
    // Body paddingTop=112pt => body y <= 730pt; paddingBottom=94pt => body y >= 94pt.
    // Check that NO body text intrudes into the forbidden guard gaps (733..741 or 85..91).
    let headerOverlapCount = 0;
    let footerOverlapCount = 0;
    for (const it of items) {
      if (!it.str.trim()) continue;
      const y = it.transform[5];
      if (y > 733 && y < 741) headerOverlapCount++;
      if (y > 85 && y < 91) footerOverlapCount++;
    }

    pages.push({
      pageNumber: p,
      width: Math.round(viewport.width * 100) / 100,
      height: Math.round(viewport.height * 100) / 100,
      text: pageText,
      itemCount: items.filter((it) => it.str.trim().length > 0).length,
      headerOverlapCount,
      footerOverlapCount,
    });
    allTexts.push(pageText);
  }

  await loadingTask.destroy();

  return {
    normalized,
    parsed: {
      numPages: pages.length,
      fullText: allTexts.join("\n"),
      pages,
      byteLength: buffer.length,
    },
  };
}

function assertCommonA4Invariants(parsed: ParsedPdfResult, label: string) {
  assert.ok(parsed.numPages >= 1, `${label}: debe tener al menos 1 página`);
  for (const page of parsed.pages) {
    assert.ok(
      Math.abs(page.width - 595.28) < 1.5 && Math.abs(page.height - 841.89) < 1.5,
      `${label} Pág ${page.pageNumber}: tamaño esperado A4 (595.28x841.89), obtenido ${page.width}x${page.height}`
    );
    assert.ok(
      page.itemCount > 10,
      `${label} Pág ${page.pageNumber}: página vacía o casi vacía (${page.itemCount} fragmentos de texto)`
    );
    assert.equal(
      page.headerOverlapCount,
      0,
      `${label} Pág ${page.pageNumber}: texto invadiendo banda de seguridad del encabezado`
    );
    assert.equal(
      page.footerOverlapCount,
      0,
      `${label} Pág ${page.pageNumber}: texto invadiendo banda de seguridad del pie de página`
    );
    // Every page must include the fixed corporate header & footer with page number
    assert.ok(
      page.text.includes("OBED GUEVARA"),
      `${label} Pág ${page.pageNumber}: falta emisor en encabezado/pie`
    );
    assert.ok(
      page.text.includes(`Página ${page.pageNumber} de ${parsed.numPages}`),
      `${label} Pág ${page.pageNumber}: falta numeración 'Página ${page.pageNumber} de ${parsed.numPages}'`
    );
  }
}

async function runTests() {
  console.log("Ejecutando pruebas de validación PDF (@react-pdf/renderer + pdfjs-dist):\n");

  // -------------------------------------------------------------------------
  // CASO 1: Un solo producto, Soles (S/), IGV 18%, tildes y caracteres especiales
  // -------------------------------------------------------------------------
  const quote1: Cotizacion = {
    id: "2026-12-00001",
    prefix: "2026-12-",
    numero: "00001",
    fecha: "24 de diciembre de 2026",
    cliente: {
      nombre: "Constructora San José & Compañía S.A.C.",
      ruc: "20601234567",
      contacto: "María Núñez Peña",
      telefono: "+51 987 654 321",
    },
    proyecto: "Señalización Corporativa — Sede Arequipa",
    observaciones:
      "• Validez de la oferta: 15 días calendario.\n• Forma de pago: 50% adelanto y 50% contra entrega.\n• Tiempo de entrega: 3 días hábiles tras aprobación del arte.",
    igvActivo: true,
    taxRate: 18,
    moneda: "S/",
    discountPercentage: 0,
    items: [
      {
        id: "i1",
        producto: "Impresión fotográfica en vinil laminado mate de 1.20 x 0.80 m con instalación",
        cantidad: 4,
        unidad: "Unidad",
        valorUnitario: 125.5,
        confirmed: true,
      },
    ],
    subtotal: 502,
    igv: 90.36,
    total: 592.36,
  };

  const res1 = await renderAndParseQuote(quote1);
  assertCommonA4Invariants(res1.parsed, "Caso 1");
  assert.equal(
    res1.normalized.pdfFilename,
    "COTIZACION 2026-12-00001 CONSTRUCTORA SAN JOSÉ & COMPAÑÍA S.A.C..pdf"
  );
  assert.equal(res1.parsed.numPages, 1, "Caso 1 debe caber en 1 página A4");
  assert.ok(res1.parsed.fullText.includes("2026-12-00001"));
  assert.ok(res1.parsed.fullText.includes("Constructora San José & Compañía S.A.C."));
  assert.ok(res1.parsed.fullText.includes("María Núñez Peña"));
  assert.ok(res1.parsed.fullText.includes("Señalización Corporativa"));
  assert.ok(res1.parsed.fullText.includes("Impresión fotográfica en vinil laminado mate"));
  assert.ok(res1.parsed.fullText.includes("S/ 502.00"));
  assert.ok(res1.parsed.fullText.includes("S/ 90.36"));
  assert.ok(res1.parsed.fullText.includes("S/ 592.36"));
  assert.ok(res1.parsed.fullText.includes("BCP Soles:"));
  assert.ok(res1.parsed.fullText.includes("Scotiabank Dólares:"));
  assert.ok(res1.parsed.fullText.includes("Detracciones BN:"));
  console.log(
    `  ✓ Caso 1 (1 ítem, S/, IGV 18%, tildes): ${res1.parsed.numPages} pág. A4, ${(res1.parsed.byteLength / 1024).toFixed(1)} KB, texto seleccionable y exacto.`
  );

  // -------------------------------------------------------------------------
  // CASO 2: Varios productos (5 ítems), descuento 15%, Dólares ($), IGV 18%
  // -------------------------------------------------------------------------
  const quote2: Cotizacion = {
    id: "2026-12-00002",
    prefix: "2026-12-",
    numero: "00002",
    fecha: "24 de diciembre de 2026",
    cliente: {
      nombre: "Corporación Minera del Sur S.A.",
      ruc: "20100123456",
      contacto: "Ing. Carlos Paredes",
      telefono: "958 111 222",
    },
    proyecto: "Kit Institucional y Merchandising 2027",
    observaciones: "Precios expresados en dólares americanos. Incluye entrega en oficina central.",
    igvActivo: true,
    taxRate: 18,
    moneda: "$",
    discountPercentage: 15,
    items: [
      { id: "a1", producto: "Folders corporativos en cartulina C14 plastificado mate", cantidad: 500, unidad: "Unidad", valorUnitario: 1.4, confirmed: true },
      { id: "a2", producto: "Fotochecks en PVC térmico doble cara", cantidad: 120, unidad: "Unidad", valorUnitario: 2.5, confirmed: true },
      { id: "a3", producto: "Cintas lanyard sublimadas 20mm con gancho metálico", cantidad: 120, unidad: "Unidad", valorUnitario: 1.5, confirmed: true },
      { id: "a4", producto: "Banners roll-up en lona 12 oz con estructura aluminio", cantidad: 6, unidad: "Unidad", valorUnitario: 45, confirmed: true },
      { id: "a5", producto: "Trifoliados en couché 150g tiro y retiro", cantidad: 2, unidad: "Millar", valorUnitario: 180, confirmed: true },
    ],
    subtotal: 0,
    igv: 0,
    total: 0,
  };
  // Subtotal = 700 + 300 + 180 + 270 + 360 = 1810.00
  // Descuento 15% = 271.50 => Base = 1538.50 => IGV 18% = 276.93 => Total = 1815.43
  const res2 = await renderAndParseQuote(quote2);
  assertCommonA4Invariants(res2.parsed, "Caso 2");
  assert.equal(res2.normalized.subtotal, 1810);
  assert.equal(res2.normalized.discountAmount, 271.5);
  assert.equal(res2.normalized.taxableBase, 1538.5);
  assert.equal(res2.normalized.igv, 276.93);
  assert.equal(res2.normalized.total, 1815.43);
  assert.ok(res2.parsed.fullText.includes("$ 1,810.00"));
  assert.ok(res2.parsed.fullText.includes("Descuento (15%)"));
  assert.ok(res2.parsed.fullText.includes("-$ 271.50"));
  assert.ok(res2.parsed.fullText.includes("$ 1,538.50"));
  assert.ok(res2.parsed.fullText.includes("$ 276.93"));
  assert.ok(res2.parsed.fullText.includes("$ 1,815.43"));
  console.log(
    `  ✓ Caso 2 (5 ítems, descuento 15%, moneda $): ${res2.parsed.numPages} pág. A4, cálculos verificados ($ 1,815.43).`
  );

  // -------------------------------------------------------------------------
  // CASO 3: Moneda Euros (€) y Sin IGV (igvActivo = false)
  // -------------------------------------------------------------------------
  const quote3: Cotizacion = {
    id: "2026-12-00003",
    prefix: "2026-12-",
    numero: "00003",
    fecha: "24 de diciembre de 2026",
    cliente: {
      nombre: "Estudio Ibérico de Diseño S.L.",
      ruc: "B87654321",
      contacto: "Sofía Álvarez",
      telefono: "+34 600 123 456",
    },
    proyecto: "Identidad Visual & Manual de Marca",
    observaciones: "Servicio de exportación exonerado de IGV según normativa vigente.",
    igvActivo: false,
    moneda: "€",
    discountPercentage: 0,
    items: [
      { id: "e1", producto: "Diseño de logotipo principal, variantes y sistema cromático", cantidad: 1, unidad: "Servicio", valorUnitario: 950, confirmed: true },
      { id: "e2", producto: "Manual normativo de identidad corporativa en formato digital", cantidad: 1, unidad: "Servicio", valorUnitario: 500, confirmed: true },
    ],
    subtotal: 1450,
    igv: 0,
    total: 1450,
  };

  const res3 = await renderAndParseQuote(quote3);
  assertCommonA4Invariants(res3.parsed, "Caso 3");
  assert.ok(res3.parsed.fullText.includes("€ 1,450.00"), "El símbolo € debe aparecer seleccionable");
  assert.ok(res3.parsed.fullText.includes("No incluido"));
  assert.ok(res3.parsed.fullText.includes("no incluye IGV"));
  console.log(
    `  ✓ Caso 3 (moneda €, sin IGV): ${res3.parsed.numPages} pág. A4, símbolo € y estado sin IGV verificados.`
  );

  // -------------------------------------------------------------------------
  // CASO 4: Cotización extensa con 28 ítems -> paginación automática multipágina
  // -------------------------------------------------------------------------
  const manyItems = Array.from({ length: 28 }, (_, idx) => ({
    id: `m-${idx + 1}`,
    producto: `Servicio gráfico corporativo #${String(idx + 1).padStart(2, "0")} — Impresión offset full color en papel couché 150g con acabado barniz UV y corte preciso`,
    cantidad: (idx % 5) + 1,
    unidad: idx % 2 === 0 ? "Millar" : "Ciento",
    valorUnitario: 85 + idx * 5,
    confirmed: true,
  }));

  const quote4: Cotizacion = {
    id: "2026-12-00004",
    prefix: "2026-12-",
    numero: "00004",
    fecha: "24 de diciembre de 2026",
    cliente: {
      nombre: "Cadena Comercial del Pacífico S.A.C.",
      ruc: "20554433221",
      contacto: "Lucía Fernández",
      telefono: "999 888 777",
    },
    proyecto: "Campaña Nacional de Fin de Año — 28 Piezas Publicitarias",
    observaciones: "Entregas parciales coordinadas por tienda según cronograma aprobado.",
    igvActivo: true,
    taxRate: 18,
    moneda: "S/",
    discountPercentage: 5,
    items: manyItems,
    subtotal: 0,
    igv: 0,
    total: 0,
  };

  const res4 = await renderAndParseQuote(quote4);
  assertCommonA4Invariants(res4.parsed, "Caso 4");
  assert.ok(res4.parsed.numPages >= 2, `Caso 4 con 28 ítems debe generar >=2 páginas, obtuvo ${res4.parsed.numPages}`);
  for (let i = 1; i <= 28; i++) {
    const marker = `#${String(i).padStart(2, "0")}`;
    assert.ok(
      res4.parsed.fullText.includes(marker),
      `Caso 4: falta el ítem ${marker} en el PDF multipágina`
    );
  }
  const expectedTotal4 = formatPdfCurrency(res4.normalized.total, "S/");
  assert.ok(
    res4.parsed.pages[res4.parsed.numPages - 1].text.includes(expectedTotal4),
    `Caso 4: Total final (${expectedTotal4}) debe aparecer en la última página`
  );
  console.log(
    `  ✓ Caso 4 (28 ítems, multipágina): ${res4.parsed.numPages} págs. A4, 28/28 ítems íntegros, sin superposiciones ni páginas vacías, total ${expectedTotal4}.`
  );

  // -------------------------------------------------------------------------
  // CASO 5: Descripciones muy largas + Observaciones y condiciones muy extensas
  // -------------------------------------------------------------------------
  const longDescription = [
    "Producción integral de catálogo institucional de 64 páginas + carátula dura:",
    "- Formato cerrado: 21 x 29.7 cm (A4 vertical), formato abierto: 42 x 29.7 cm.",
    "- Carátula: cartón prensado de 2.5 mm forrado en papel couché de 170 g impreso 4/0 tintas.",
    "- Acabado exterior: plastificado mate soft-touch + sectorizado UV brillante en logotipo.",
    "- Guardas delanteras y posteriores en cartulina fina color negro 180 g sin impresión.",
    "- Interiores: 64 páginas en papel couché mate de 150 g, impresión offset HD 4/4 tintas.",
    "- Encuadernación: cosido al hilo francés con lomo cuadrado y cabezada textil cian.",
    "- Pruebas de color certificadas Fogra 39 antes de entrar a prensa.",
    "- Revisión ortotipográfica básica y verificación de perfiles CMYK a 300 dpi.",
    "- Embalaje en cajas corrugadas reforzadas de 25 ejemplares por caja con rotulado.",
    "- Garantía de reposición ante defectos de impresión o encuadernación.",
    "- Incluye entrega en almacén principal de Lima o envío embalado a provincia.",
    "- Plazo de producción estimado: 10 días hábiles posteriores al visto bueno final.",
    "- Nota técnica final: se conserva la matriz digital para reimpresiones futuras.",
  ].join("\n");

  const longObservations = Array.from(
    { length: 22 },
    (_, i) =>
      `${i + 1}. Cláusula comercial N.° ${i + 1}: Las especificaciones de color, sustrato y acabados se rigen por la muestra aprobada por el cliente antes del pase a prensa; cualquier modificación posterior podrá ajustar los plazos y costos unitarios.`
  ).join("\n");

  const quote5: Cotizacion = {
    id: "2026-12-00005",
    prefix: "2026-12-",
    numero: "00005",
    fecha: "24 de diciembre de 2026",
    cliente: {
      nombre: "Universidad Tecnológica Andina",
      ruc: "20409876543",
      contacto: "Dr. Roberto Quispe",
      telefono: "951 234 567",
    },
    proyecto: "Memoria Anual Institucional y Condiciones Generales de Contratación",
    observaciones: longObservations,
    igvActivo: true,
    taxRate: 18,
    moneda: "S/",
    discountPercentage: 0,
    items: [
      { id: "ld1", producto: longDescription, cantidad: 500, unidad: "Unidad", valorUnitario: 32, confirmed: true },
      { id: "ld2", producto: "Estuche rígido individual con imán oculto", cantidad: 500, unidad: "Unidad", valorUnitario: 14.5, confirmed: true },
    ],
    subtotal: 0,
    igv: 0,
    total: 0,
  };

  const res5 = await renderAndParseQuote(quote5);
  assertCommonA4Invariants(res5.parsed, "Caso 5");
  assert.ok(res5.normalized.items[0].isLongDescription, "Caso 5 debe detectar descripción extensa");
  assert.ok(res5.normalized.hasExtensiveObservations, "Caso 5 debe detectar observaciones extensas");
  assert.ok(res5.parsed.numPages >= 2, `Caso 5 debe paginar limpiamente en >=2 páginas, obtuvo ${res5.parsed.numPages}`);
  assert.ok(res5.parsed.fullText.includes("Producción integral de catálogo institucional"));
  assert.ok(res5.parsed.fullText.includes("se conserva la matriz digital para reimpresiones futuras"));
  assert.ok(res5.parsed.fullText.includes("Cláusula comercial N.° 1:"));
  assert.ok(res5.parsed.fullText.includes("Cláusula comercial N.° 22:"));
  assert.ok(res5.parsed.fullText.includes(formatPdfCurrency(res5.normalized.total, "S/")));
  console.log(
    `  ✓ Caso 5 (descripción larga + 22 cláusulas): ${res5.parsed.numPages} págs. A4, inicio y fin íntegros sin cortes ni solapamientos.`
  );

  // -------------------------------------------------------------------------
  // CASO 6: Registro del Historial (exportación directa sin editor + prefijo heredado)
  // -------------------------------------------------------------------------
  const historicalQuote: Cotizacion = {
    id: "2025-11-00042",
    prefix: "2025-11-",
    numero: "2025-11-00042", // Simula registro antiguo donde numero incluía prefijo
    fecha: "15 de noviembre de 2025",
    cliente: {
      nombre: "Clínica Dental Sonrisas E.I.R.L.",
      ruc: "20609988776",
      contacto: "Dra. Elena Torres",
      telefono: "944 333 222",
    },
    proyecto: "Papelería Clínica 2025",
    observaciones: "Registro histórico sin campos bancarios explícitos.",
    igvActivo: true,
    items: [
      { id: "h1", producto: "Recetarios médicos tamaño A5 block x 100 hojas", cantidad: 20, unidad: "Paquete", valorUnitario: 18, confirmed: true },
    ],
    subtotal: 360,
    igv: 64.8,
    total: 424.8,
  };

  const res6 = await renderAndParseQuote(historicalQuote);
  assertCommonA4Invariants(res6.parsed, "Caso 6");
  assert.equal(
    getQuotationPdfFilename(historicalQuote),
    "COTIZACION 2025-11-00042 CLÍNICA DENTAL SONRISAS E.I.R.L..pdf"
  );
  assert.equal(res6.normalized.code, "2025-11-00042");
  assert.ok(res6.parsed.fullText.includes("2025-11-00042"));
  assert.ok(!res6.parsed.fullText.includes("2025-11-2025-11-"), "No debe duplicar el prefijo");
  assert.ok(res6.parsed.fullText.includes("S/ 424.80"));
  assert.ok(res6.parsed.fullText.includes("21579762413089"), "Debe aplicar cuentas bancarias corporativas por defecto");
  console.log(
    `  ✓ Caso 6 (historial directo + prefijo normalizado): "${res6.normalized.pdfFilename}", ${res6.parsed.numPages} pág. A4, datos íntegros.`
  );

  // -------------------------------------------------------------------------
  // CASO 7: Nomenclatura PDF centralizada (mayúsculas, caracteres inválidos y SIN CLIENTE)
  // -------------------------------------------------------------------------
  assert.equal(
    getQuotationPdfFilename({
      id: "2026-11-00248",
      prefix: "2026-11-",
      numero: "00248",
      cliente: { nombre: "Total Energies" },
    }),
    "COTIZACION 2026-11-00248 TOTAL ENERGIES.pdf"
  );
  assert.equal(
    getQuotationPdfFilename({
      id: "2026-11-00248",
      prefix: "2026-11-",
      numero: "00248",
      cliente: { nombre: '  Total / Energies: "Perú" * <Sur> | ? \\  ' },
    }),
    "COTIZACION 2026-11-00248 TOTAL ENERGIES PERÚ SUR.pdf"
  );
  assert.equal(
    getQuotationPdfFilename({
      id: "2026-11-00248",
      prefix: "2026-11-",
      numero: "00248",
      cliente: { nombre: "   " },
    }),
    "COTIZACION 2026-11-00248 SIN CLIENTE.pdf"
  );
  assert.equal(
    getQuotationPdfFilename({
      id: "2026-11-00248",
      prefix: "2026-11-",
      numero: "2026-11-00248",
      cliente: undefined,
    }),
    "COTIZACION 2026-11-00248 SIN CLIENTE.pdf"
  );
  console.log(
    '  ✓ Caso 7 (nomenclatura PDF): "COTIZACION 2026-11-00248 TOTAL ENERGIES.pdf", sanitización de caracteres y "SIN CLIENTE" verificados.'
  );

  console.log("\n✅ TODAS LAS PRUEBAS DE GENERACIÓN PDF PASARON EXITOSAMENTE (7/7).");
}

runTests().catch((err) => {
  console.error("\n❌ ERROR EN PRUEBAS PDF:", err);
  process.exit(1);
});
