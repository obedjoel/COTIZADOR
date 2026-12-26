import React from "react";
import { Document, Page, View, Text, Image, StyleSheet } from "@react-pdf/renderer";
import {
  formatPdfCurrency,
  formatPdfQuantity,
  type NormalizedPdfQuote,
} from "./quotationPdfUtils";

export interface QuotationPdfDocumentProps {
  quote: NormalizedPdfQuote;
  logoSrc?: string | Buffer;
}

// Mandatory ONE Estudio Gráfico corporate palette
const NAVY = "#10273F";
const CYAN = "#22C2DC";
const WHITE = "#FFFFFF";
const LIGHT_SURFACE = "#F3F8FA";

// Auxiliary neutral tones harmonized with the corporate navy/cyan palette
const TEXT_SECONDARY = "#3E556B";
const TEXT_MUTED = "#5C7388";
const BORDER_SUBTLE = "#D7E6EC";
const DISCOUNT_ACCENT = "#BE123C";
const DISCOUNT_BG = "#FFF1F2";

const styles = StyleSheet.create({
  page: {
    fontFamily: "Poppins",
    fontSize: 9,
    color: NAVY,
    backgroundColor: WHITE,
    // Safe vertical bands for fixed header (y >= 744pt) and fixed footer (y <= 82pt)
    paddingTop: 112,
    paddingBottom: 94,
    paddingHorizontal: 34,
  },

  /* ---------------- 1. FIXED CORPORATE HEADER (PRESERVED) ---------------- */
  fixedHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: NAVY,
    borderBottomWidth: 2,
    borderBottomColor: CYAN,
    paddingTop: 20,
    paddingBottom: 14,
    paddingHorizontal: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logoContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  // Original PNG aspect ratio: 343x245 (1.4:1)
  logoImage: {
    width: 84,
    height: 60,
    objectFit: "contain",
  },
  logoFallbackTitle: {
    fontSize: 15,
    fontWeight: 700,
    color: CYAN,
    letterSpacing: 0.4,
  },
  issuerBlock: {
    alignItems: "flex-end",
    justifyContent: "center",
  },
  issuerName: {
    fontSize: 10,
    fontWeight: 700,
    color: CYAN,
    marginBottom: 1.5,
    letterSpacing: 0.3,
  },
  issuerRuc: {
    fontSize: 8.2,
    fontWeight: 600,
    color: CYAN,
    marginBottom: 1.5,
  },
  issuerLine: {
    fontSize: 7.8,
    fontWeight: 400,
    color: CYAN,
    lineHeight: 1.35,
  },

  /* ---------------- 2. FIXED CORPORATE FOOTER ---------------- */
  fixedFooter: {
    position: "absolute",
    bottom: 20,
    left: 34,
    right: 34,
    borderTopWidth: 2,
    borderTopColor: CYAN,
    paddingTop: 8,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  footerBanks: {
    flex: 1,
    paddingRight: 18,
  },
  footerBankLine: {
    fontSize: 7.5,
    color: TEXT_SECONDARY,
    lineHeight: 1.48,
    marginBottom: 1,
  },
  footerBankLabel: {
    fontWeight: 700,
    color: NAVY,
  },
  footerContact: {
    width: 155,
    alignItems: "flex-end",
  },
  footerIssuerName: {
    fontSize: 8.2,
    fontWeight: 700,
    color: NAVY,
    marginBottom: 1,
    letterSpacing: 0.2,
  },
  footerSocial: {
    fontSize: 7.6,
    fontWeight: 600,
    color: CYAN,
    marginBottom: 1,
  },
  footerPhone: {
    fontSize: 7.5,
    color: TEXT_SECONDARY,
    marginBottom: 3,
  },
  footerPageNumber: {
    fontSize: 7.2,
    fontWeight: 600,
    color: TEXT_MUTED,
  },

  /* ---------------- 3. DATE & QUOTATION NUMBER BAND ---------------- */
  metaBand: {
    backgroundColor: WHITE,
    borderBottomWidth: 2,
    borderBottomColor: CYAN,
    paddingBottom: 8,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  metaDateBlock: {
    flexDirection: "row",
    alignItems: "center",
  },
  metaDateAccentBar: {
    width: 3,
    height: 22,
    backgroundColor: CYAN,
    borderRadius: 1,
    marginRight: 8,
  },
  metaDateLabel: {
    fontSize: 7.2,
    fontWeight: 600,
    color: CYAN,
    letterSpacing: 0.75,
    marginBottom: 1.5,
  },
  metaDateValue: {
    fontSize: 9.5,
    fontWeight: 500,
    color: NAVY,
  },
  metaQuoteBlock: {
    alignItems: "flex-end",
  },
  metaQuoteTagRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 1,
  },
  metaQuoteTag: {
    fontSize: 7.2,
    fontWeight: 600,
    color: CYAN,
    letterSpacing: 1,
  },
  metaQuoteNumberRow: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  metaQuotePrefixSymbol: {
    fontSize: 9.5,
    fontWeight: 600,
    color: CYAN,
    marginRight: 3.5,
  },
  metaQuoteNumber: {
    fontSize: 14,
    fontWeight: 700,
    color: NAVY,
    letterSpacing: -0.2,
  },

  /* ---------------- SHARED SECTION HEADINGS ---------------- */
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  sectionTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
  },
  sectionAccentBar: {
    width: 3.5,
    height: 11.5,
    backgroundColor: CYAN,
    borderRadius: 1,
    marginRight: 6.5,
  },
  sectionTitle: {
    fontSize: 9,
    fontWeight: 700,
    color: NAVY,
    letterSpacing: 0.6,
  },
  sectionMetaPill: {
    fontSize: 7.6,
    fontWeight: 500,
    color: TEXT_MUTED,
  },
  sectionMetaAccent: {
    fontWeight: 600,
    color: CYAN,
  },

  /* ---------------- 4. CLIENT INFORMATION SECTION ---------------- */
  clientSection: {
    marginBottom: 11,
  },
  clientBody: {
    paddingLeft: 0,
  },
  clientRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 6.5,
  },
  clientRowLast: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  clientColLeft: {
    width: "56%",
    paddingRight: 16,
  },
  clientColRight: {
    width: "44%",
    paddingLeft: 8,
  },
  clientLabel: {
    fontSize: 7.2,
    fontWeight: 600,
    color: CYAN,
    letterSpacing: 0.65,
    marginBottom: 1.5,
  },
  clientCompanyName: {
    fontSize: 10.5,
    fontWeight: 600,
    color: NAVY,
    lineHeight: 1.3,
  },
  clientValue: {
    fontSize: 9.2,
    fontWeight: 500,
    color: NAVY,
    lineHeight: 1.32,
  },
  clientValueEmpty: {
    fontSize: 9,
    fontWeight: 400,
    color: TEXT_MUTED,
  },
  projectHighlight: {
    marginTop: 6,
    backgroundColor: LIGHT_SURFACE,
    borderLeftWidth: 3.5,
    borderLeftColor: CYAN,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
  },
  projectLabel: {
    fontSize: 7.2,
    fontWeight: 600,
    color: CYAN,
    letterSpacing: 0.75,
    marginBottom: 1,
  },
  projectValue: {
    fontSize: 9.5,
    fontWeight: 600,
    color: NAVY,
    lineHeight: 1.38,
  },

  /* ---------------- 5. PRODUCTS & PRICING TABLE ---------------- */
  tableSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  tableContainer: {
    marginBottom: 12,
    borderBottomWidth: 1.5,
    borderBottomColor: NAVY,
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: NAVY,
    borderBottomWidth: 2.5,
    borderBottomColor: CYAN,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  thText: {
    fontSize: 7.6,
    fontWeight: 600,
    color: WHITE,
    letterSpacing: 0.5,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 7.5,
    paddingHorizontal: 10,
    backgroundColor: WHITE,
    borderBottomWidth: 0.75,
    borderBottomColor: BORDER_SUBTLE,
  },
  tableRowAlt: {
    backgroundColor: LIGHT_SURFACE,
  },
  colNum: {
    width: "6%",
    textAlign: "center",
    paddingRight: 2,
  },
  colDesc: {
    width: "43%",
    paddingRight: 10,
  },
  colQty: {
    width: "8%",
    textAlign: "center",
    paddingRight: 2,
  },
  colUnit: {
    width: "12%",
    textAlign: "center",
    paddingRight: 4,
  },
  colPrice: {
    width: "15%",
    textAlign: "right",
    paddingRight: 6,
  },
  colSubtotal: {
    width: "16%",
    textAlign: "right",
  },
  tdNum: {
    fontSize: 8.8,
    fontWeight: 600,
    color: CYAN,
    textAlign: "center",
  },
  tdDesc: {
    fontSize: 9.3,
    fontWeight: 400,
    color: NAVY,
    lineHeight: 1.48,
  },
  tdQty: {
    fontSize: 8.8,
    fontWeight: 500,
    color: NAVY,
    textAlign: "center",
  },
  tdUnit: {
    fontSize: 8.4,
    fontWeight: 400,
    color: TEXT_SECONDARY,
    textAlign: "center",
  },
  tdPrice: {
    fontSize: 8.9,
    fontWeight: 500,
    color: NAVY,
    textAlign: "right",
  },
  tdSubtotal: {
    fontSize: 9.3,
    fontWeight: 600,
    color: CYAN,
    textAlign: "right",
  },

  /* ---------------- 6 & 7. BOTTOM SPLIT: OBSERVATIONS + TOTALS ---------------- */
  bottomSplitRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginTop: 4,
  },
  observationsColSplit: {
    width: "53%",
    paddingRight: 16,
  },
  totalsColSplit: {
    width: "45%",
  },
  totalsRowStandalone: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 16,
    marginTop: 2,
  },
  totalsCardStandalone: {
    width: "47%",
  },

  /* ---------------- 6. OBSERVATIONS & CONDITIONS ---------------- */
  obsSection: {
    width: "100%",
  },
  obsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  obsAccentBar: {
    width: 3.5,
    height: 11.5,
    backgroundColor: CYAN,
    borderRadius: 1,
    marginRight: 6.5,
  },
  obsTitle: {
    fontSize: 9,
    fontWeight: 600,
    color: NAVY,
    letterSpacing: 0.55,
  },
  obsCard: {
    backgroundColor: LIGHT_SURFACE,
    borderLeftWidth: 3.5,
    borderLeftColor: CYAN,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
  },
  obsParagraph: {
    fontSize: 8.5,
    fontWeight: 400,
    color: NAVY,
    lineHeight: 1.52,
    marginBottom: 3.5,
  },
  obsEmpty: {
    fontSize: 8.2,
    color: TEXT_MUTED,
  },

  /* ---------------- 7. FINANCIAL SUMMARY ---------------- */
  totalsWrapper: {
    width: "100%",
  },
  totalsUpperBox: {
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER_SUBTLE,
    borderBottomWidth: 0,
    paddingHorizontal: 13,
    paddingTop: 8.5,
    paddingBottom: 7.5,
  },
  totalsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4.5,
  },
  totalsRowLast: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 0,
  },
  totalsLabel: {
    fontSize: 8.6,
    fontWeight: 400,
    color: TEXT_SECONDARY,
  },
  totalsValue: {
    fontSize: 9.1,
    fontWeight: 500,
    color: NAVY,
    textAlign: "right",
  },
  totalsDiscountRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: DISCOUNT_BG,
    paddingHorizontal: 6,
    paddingVertical: 3,
    marginHorizontal: -6,
    marginBottom: 4.5,
    borderLeftWidth: 2,
    borderLeftColor: DISCOUNT_ACCENT,
  },
  totalsDiscountLabel: {
    fontSize: 8.5,
    fontWeight: 500,
    color: DISCOUNT_ACCENT,
  },
  totalsDiscountValue: {
    fontSize: 9,
    fontWeight: 600,
    color: DISCOUNT_ACCENT,
    textAlign: "right",
  },
  totalsCyanSeparator: {
    height: 2.5,
    backgroundColor: CYAN,
    width: "100%",
  },
  totalsFinalBand: {
    backgroundColor: NAVY,
    paddingHorizontal: 13,
    paddingVertical: 8.5,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  totalsFinalLabel: {
    fontSize: 9,
    fontWeight: 600,
    color: WHITE,
    letterSpacing: 0.65,
  },
  totalsFinalValue: {
    fontSize: 13,
    fontWeight: 700,
    color: CYAN,
    letterSpacing: -0.2,
    textAlign: "right",
  },
  igvNote: {
    fontSize: 7.2,
    fontWeight: 400,
    color: TEXT_MUTED,
    marginTop: 4.5,
    textAlign: "right",
  },
});

export const QuotationPdfDocument: React.FC<QuotationPdfDocumentProps> = ({
  quote,
  logoSrc,
}) => {
  const renderTotalsCard = () => (
    <View style={styles.totalsWrapper} wrap={false}>
      <View style={styles.totalsUpperBox}>
        <View style={styles.totalsRow}>
          <Text style={styles.totalsLabel}>Subtotal</Text>
          <Text style={styles.totalsValue}>
            {formatPdfCurrency(quote.subtotal, quote.moneda)}
          </Text>
        </View>

        {quote.discountPercentage > 0 && (
          <>
            <View style={styles.totalsDiscountRow}>
              <Text style={styles.totalsDiscountLabel}>
                Descuento ({quote.discountPercentage}%)
              </Text>
              <Text style={styles.totalsDiscountValue}>
                -{formatPdfCurrency(quote.discountAmount, quote.moneda)}
              </Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={styles.totalsLabel}>Base imponible</Text>
              <Text style={styles.totalsValue}>
                {formatPdfCurrency(quote.taxableBase, quote.moneda)}
              </Text>
            </View>
          </>
        )}

        <View style={styles.totalsRowLast}>
          <Text style={styles.totalsLabel}>
            {quote.igvActivo ? `IGV (${quote.taxRate}%)` : "IGV"}
          </Text>
          <Text style={styles.totalsValue}>
            {quote.igvActivo
              ? formatPdfCurrency(quote.igv, quote.moneda)
              : "No incluido"}
          </Text>
        </View>
      </View>

      {/* Separador cian obligatorio antes del Total Final */}
      <View style={styles.totalsCyanSeparator} />

      {/* Franja TOTAL FINAL: fondo azul oscuro #10273F, etiqueta blanca, importe grande en cian #22C2DC */}
      <View style={styles.totalsFinalBand}>
        <Text style={styles.totalsFinalLabel}>TOTAL FINAL</Text>
        <Text style={styles.totalsFinalValue}>
          {formatPdfCurrency(quote.total, quote.moneda)}
        </Text>
      </View>

      <Text style={styles.igvNote}>
        {quote.igvActivo
          ? `Importe total expresado en ${quote.moneda} (incluye IGV ${quote.taxRate}%)`
          : `Importe total expresado en ${quote.moneda} (no incluye IGV)`}
      </Text>
    </View>
  );

  const renderObservationsContent = () => {
    if (!quote.observationParagraphs.length) {
      return (
        <View style={styles.obsSection} wrap={false}>
          <View style={styles.obsHeaderRow}>
            <View style={styles.obsAccentBar} />
            <Text style={styles.obsTitle}>OBSERVACIONES Y CONDICIONES</Text>
          </View>
          <View style={styles.obsCard}>
            <Text style={styles.obsEmpty}>Sin observaciones adicionales.</Text>
          </View>
        </View>
      );
    }

    return (
      <View style={styles.obsSection}>
        <View style={styles.obsHeaderRow} minPresenceAhead={28}>
          <View style={styles.obsAccentBar} />
          <Text style={styles.obsTitle}>OBSERVACIONES Y CONDICIONES</Text>
        </View>
        <View style={styles.obsCard}>
          {quote.observationParagraphs.map((line, idx) => (
            <Text
              key={`obs-${idx}`}
              style={
                idx === quote.observationParagraphs.length - 1
                  ? [styles.obsParagraph, { marginBottom: 0 }]
                  : styles.obsParagraph
              }
            >
              {line.trim() === "" ? " " : line}
            </Text>
          ))}
        </View>
      </View>
    );
  };

  return (
    <Document
      title={quote.baseFilename}
      author={`${quote.issuer.brandName} - ${quote.issuer.emisorNombre}`}
      subject={`Cotización comercial ${quote.code}`}
      keywords={`cotizacion,${quote.code},${quote.cliente.nombre || "cliente"},ONE Estudio Grafico`}
      creator="ONE Estudio Gráfico - Cotizador"
    >
      <Page size="A4" style={styles.page}>
        {/* 1. ENCABEZADO CORPORATIVO FIJO EN TODAS LAS PÁGINAS (CONSERVADO) */}
        <View style={styles.fixedHeader} fixed>
          <View style={styles.logoContainer}>
            {logoSrc ? (
              <Image src={logoSrc} style={styles.logoImage} />
            ) : (
              <Text style={styles.logoFallbackTitle}>{quote.issuer.brandName}</Text>
            )}
          </View>

          <View style={styles.issuerBlock}>
            <Text style={styles.issuerName}>{quote.issuer.emisorNombre}</Text>
            {quote.issuer.emisorRuc ? (
              <Text style={styles.issuerRuc}>RUC {quote.issuer.emisorRuc}</Text>
            ) : null}
            {quote.issuer.emisorTelefono ? (
              <Text style={styles.issuerLine}>WhatsApp: {quote.issuer.emisorTelefono}</Text>
            ) : null}
            {quote.issuer.emisorEmail ? (
              <Text style={styles.issuerLine}>{quote.issuer.emisorEmail}</Text>
            ) : null}
            {quote.issuer.emisorDireccion ? (
              <Text style={styles.issuerLine}>{quote.issuer.emisorDireccion}</Text>
            ) : null}
          </View>
        </View>

        {/* 2. PIE DE PÁGINA CORPORATIVO FIJO EN TODAS LAS PÁGINAS */}
        <View style={styles.fixedFooter} fixed>
          <View style={styles.footerBanks}>
            {quote.issuer.bancoSoles ? (
              <Text style={styles.footerBankLine}>
                <Text style={styles.footerBankLabel}>BCP Soles: </Text>
                {quote.issuer.bancoSoles}
                {quote.issuer.cciSoles ? (
                  <>
                    {"  ·  "}
                    <Text style={styles.footerBankLabel}>CCI: </Text>
                    {quote.issuer.cciSoles}
                  </>
                ) : null}
              </Text>
            ) : null}

            {quote.issuer.bancoDolares ? (
              <Text style={styles.footerBankLine}>
                <Text style={styles.footerBankLabel}>Scotiabank Dólares: </Text>
                {quote.issuer.bancoDolares}
                {quote.issuer.cciDolares ? (
                  <>
                    {"  ·  "}
                    <Text style={styles.footerBankLabel}>CCI: </Text>
                    {quote.issuer.cciDolares}
                  </>
                ) : null}
              </Text>
            ) : null}

            {quote.issuer.detracciones ? (
              <Text style={styles.footerBankLine}>
                <Text style={styles.footerBankLabel}>Detracciones BN: </Text>
                {quote.issuer.detracciones}
              </Text>
            ) : null}
          </View>

          <View style={styles.footerContact}>
            <Text style={styles.footerIssuerName}>{quote.issuer.emisorNombre}</Text>
            <Text style={styles.footerSocial}>{quote.issuer.instagramHandle}</Text>
            {quote.issuer.emisorTelefono ? (
              <Text style={styles.footerPhone}>{quote.issuer.emisorTelefono}</Text>
            ) : null}
            <Text
              style={styles.footerPageNumber}
              render={({ pageNumber, totalPages }) =>
                `Página ${pageNumber} de ${totalPages}`
              }
            />
          </View>
        </View>

        {/* 3. FECHA DE EMISIÓN Y NÚMERO DE COTIZACIÓN (LIMPIO, FONDO BLANCO, LÍNEA CIAN) */}
        <View style={styles.metaBand} wrap={false}>
          <View style={styles.metaDateBlock}>
            <View style={styles.metaDateAccentBar} />
            <View>
              <Text style={styles.metaDateLabel}>FECHA DE EMISIÓN</Text>
              <Text style={styles.metaDateValue}>{quote.fecha}</Text>
            </View>
          </View>

          <View style={styles.metaQuoteBlock}>
            <View style={styles.metaQuoteTagRow}>
              <Text style={styles.metaQuoteTag}>COTIZACIÓN COMERCIAL</Text>
            </View>
            <View style={styles.metaQuoteNumberRow}>
              <Text style={styles.metaQuotePrefixSymbol}>N.°</Text>
              <Text style={styles.metaQuoteNumber}>{quote.code}</Text>
            </View>
          </View>
        </View>

        {/* 4. INFORMACIÓN DEL CLIENTE (REDISEÑO EDITORIAL EN DOS COLUMNAS) */}
        <View style={styles.clientSection} wrap={false}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleGroup}>
              <View style={styles.sectionAccentBar} />
              <Text style={styles.sectionTitle}>INFORMACIÓN DEL CLIENTE</Text>
            </View>
            <Text style={styles.sectionMetaPill}>
              Moneda: <Text style={styles.sectionMetaAccent}>{quote.moneda}</Text>
            </Text>
          </View>

          <View style={styles.clientBody}>
            <View style={styles.clientRow}>
              <View style={styles.clientColLeft}>
                <Text style={styles.clientLabel}>RAZÓN SOCIAL / CLIENTE</Text>
                <Text
                  style={
                    quote.cliente.nombre
                      ? styles.clientCompanyName
                      : styles.clientValueEmpty
                  }
                >
                  {quote.cliente.nombre || "—"}
                </Text>
              </View>

              <View style={styles.clientColRight}>
                <Text style={styles.clientLabel}>RUC / DNI</Text>
                <Text
                  style={
                    quote.cliente.ruc
                      ? styles.clientValue
                      : styles.clientValueEmpty
                  }
                >
                  {quote.cliente.ruc || "—"}
                </Text>
              </View>
            </View>

            <View style={styles.clientRowLast}>
              <View style={styles.clientColLeft}>
                <Text style={styles.clientLabel}>CONTACTO</Text>
                <Text
                  style={
                    quote.cliente.contacto
                      ? styles.clientValue
                      : styles.clientValueEmpty
                  }
                >
                  {quote.cliente.contacto || "—"}
                </Text>
              </View>

              <View style={styles.clientColRight}>
                <Text style={styles.clientLabel}>TELÉFONO / WHATSAPP</Text>
                <Text
                  style={
                    quote.cliente.telefono
                      ? styles.clientValue
                      : styles.clientValueEmpty
                  }
                >
                  {quote.cliente.telefono || "—"}
                </Text>
              </View>
            </View>

            {quote.proyecto ? (
              <View style={styles.projectHighlight}>
                <Text style={styles.projectLabel}>PROYECTO / REFERENCIA</Text>
                <Text style={styles.projectValue}>{quote.proyecto}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* 5. TABLA DE PRODUCTOS Y PRECIOS */}
        <View style={styles.tableSectionHeader} minPresenceAhead={52}>
          <View style={styles.sectionTitleGroup}>
            <View style={styles.sectionAccentBar} />
            <Text style={styles.sectionTitle}>DETALLE DE PRODUCTOS Y SERVICIOS</Text>
          </View>
          <Text style={styles.sectionMetaPill}>
            <Text style={styles.sectionMetaAccent}>{quote.items.length}</Text>{" "}
            {quote.items.length === 1 ? "ítem" : "ítems"}
          </Text>
        </View>

        <View style={styles.tableContainer}>
          {/* Encabezado de tabla azul oscuro #10273F con línea inferior cian #22C2DC */}
          <View style={styles.tableHeader} wrap={false} minPresenceAhead={36}>
            <Text style={[styles.thText, styles.colNum]}>N.°</Text>
            <Text style={[styles.thText, styles.colDesc]}>DESCRIPCIÓN</Text>
            <Text style={[styles.thText, styles.colQty]}>CANT.</Text>
            <Text style={[styles.thText, styles.colUnit]}>UNIDAD</Text>
            <Text style={[styles.thText, styles.colPrice]}>P. UNIT.</Text>
            <Text style={[styles.thText, styles.colSubtotal]}>SUBTOTAL</Text>
          </View>

          {/* Filas alternadas en blanco #FFFFFF y gris muy claro #F3F8FA */}
          {quote.items.map((item, idx) => (
            <View
              key={item.id}
              style={
                idx % 2 === 1
                  ? [styles.tableRow, styles.tableRowAlt]
                  : styles.tableRow
              }
              wrap={item.isLongDescription}
            >
              <Text style={[styles.tdNum, styles.colNum]}>
                {String(item.index).padStart(2, "0")}
              </Text>
              <View style={styles.colDesc}>
                <Text style={styles.tdDesc}>{item.producto}</Text>
              </View>
              <Text style={[styles.tdQty, styles.colQty]}>
                {formatPdfQuantity(item.cantidad)}
              </Text>
              <Text style={[styles.tdUnit, styles.colUnit]}>{item.unidad}</Text>
              <Text style={[styles.tdPrice, styles.colPrice]}>
                {formatPdfCurrency(item.valorUnitario, quote.moneda)}
              </Text>
              <Text style={[styles.tdSubtotal, styles.colSubtotal]}>
                {formatPdfCurrency(item.subtotal, quote.moneda)}
              </Text>
            </View>
          ))}
        </View>

        {/* 6 & 7. OBSERVACIONES / CONDICIONES + RESUMEN ECONÓMICO */}
        {quote.hasExtensiveObservations ? (
          <>
            <View style={styles.totalsRowStandalone} wrap={false}>
              <View style={styles.totalsCardStandalone}>{renderTotalsCard()}</View>
            </View>
            <View>{renderObservationsContent()}</View>
          </>
        ) : (
          <View style={styles.bottomSplitRow} wrap={false}>
            <View style={styles.observationsColSplit}>
              {renderObservationsContent()}
            </View>
            <View style={styles.totalsColSplit}>{renderTotalsCard()}</View>
          </View>
        )}
      </Page>
    </Document>
  );
};
