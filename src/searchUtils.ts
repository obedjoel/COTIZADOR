import { ClientData, Cotizacion, TrashedClient, TrashedQuote } from "./types";

const SPANISH_MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const SPANISH_MONTH_ABBR = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

export type HistoryStatusFilter = "todas" | "pendiente" | "aprobada" | "rechazada";

export interface HistorySearchFilters {
  query: string;
  status?: HistoryStatusFilter;
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD
}

/**
 * Normalizes text for accent-insensitive, case-insensitive partial searches.
 */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return "";
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits a search query into normalized tokens (all tokens must match across the record's fields).
 */
export function tokenizeSearchQuery(query: string): string[] {
  const norm = normalizeSearchText(query);
  if (!norm) return [];
  return norm.split(" ").filter(Boolean);
}

/**
 * Parses a quotation's emission date (`DD/MM/YYYY`, `YYYY-MM-DD`, Spanish month text, or ISO fallback)
 * into a local calendar Date (at 12:00:00 to avoid UTC timezone day-shift bugs).
 */
export function parseQuoteDate(
  fecha?: string,
  fallbackIso?: string
): Date | null {
  if (fecha && typeof fecha === "string") {
    const clean = fecha.trim();

    // Match DD/MM/YYYY or D/M/YYYY or DD-MM-YYYY
    const dmy = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
      const day = Number(dmy[1]);
      const month = Number(dmy[2]);
      const year = Number(dmy[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return new Date(year, month - 1, day, 12, 0, 0, 0);
      }
    }

    // Match YYYY-MM-DD or YYYY/MM/DD
    const ymd = clean.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (ymd) {
      const year = Number(ymd[1]);
      const month = Number(ymd[2]);
      const day = Number(ymd[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return new Date(year, month - 1, day, 12, 0, 0, 0);
      }
    }

    // Match Spanish textual date e.g. "15 de marzo de 2026"
    const norm = normalizeSearchText(clean);
    const esMatch = norm.match(
      /(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+|del\s+)?(\d{4})/
    );
    if (esMatch) {
      const day = Number(esMatch[1]);
      const monthWord = esMatch[2];
      const year = Number(esMatch[3]);
      const monthIdx = SPANISH_MONTHS.findIndex(
        (m, i) => m === monthWord || SPANISH_MONTH_ABBR[i] === monthWord.slice(0, 3)
      );
      if (monthIdx >= 0 && day >= 1 && day <= 31) {
        return new Date(year, monthIdx, day, 12, 0, 0, 0);
      }
    }
  }

  if (fallbackIso) {
    const parsed = new Date(fallbackIso);
    if (!Number.isNaN(parsed.getTime())) {
      return new Date(
        parsed.getFullYear(),
        parsed.getMonth(),
        parsed.getDate(),
        12,
        0,
        0,
        0
      );
    }
  }

  return null;
}

/**
 * Formats a Date into YYYY-MM-DD for reliable date range comparisons.
 */
export function toIsoDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Generates searchable representations of an emission date so users can search by
 * day ("15", "05"), month ("03", "marzo", "mar"), year ("2026"), or full/partial dates ("03/2026", "2026-03-15").
 */
export function buildDateSearchText(
  fecha?: string,
  fallbackIso?: string
): string {
  const parts: string[] = [];
  if (fecha) parts.push(fecha);

  const parsed = parseQuoteDate(fecha, fallbackIso);
  if (parsed) {
    const day = parsed.getDate();
    const dayPad = String(day).padStart(2, "0");
    const monthNum = parsed.getMonth() + 1;
    const monthPad = String(monthNum).padStart(2, "0");
    const year = String(parsed.getFullYear());
    const monthName = SPANISH_MONTHS[parsed.getMonth()];
    const monthAbbr = SPANISH_MONTH_ABBR[parsed.getMonth()];

    parts.push(
      `${dayPad}/${monthPad}/${year}`,
      `${day}/${monthNum}/${year}`,
      `${year}-${monthPad}-${dayPad}`,
      `${dayPad}-${monthPad}-${year}`,
      `${monthPad}/${year}`,
      `${year}-${monthPad}`,
      `${dayPad} ${monthName} ${year}`,
      `${day} de ${monthName} de ${year}`,
      `${monthName} ${year}`,
      `${monthAbbr} ${year}`,
      monthName,
      monthAbbr,
      dayPad,
      monthPad,
      year
    );
  }

  return normalizeSearchText(parts.join(" "));
}

/**
 * Builds the unified searchable haystack for a quotation covering all required fields:
 * emission date (day/month/year), client name/razón social, RUC, contact, project,
 * quotation number/ID, and every product/service inside items[].producto.
 */
export function buildQuotationSearchHaystack(q: Cotizacion): string {
  const dateText = buildDateSearchText(q.fecha, q.createdAt || q.updatedAt);
  const itemsText = Array.isArray(q.items)
    ? q.items.map((item) => item?.producto || "").join(" ")
    : "";
  const fullNumber = `${q.prefix || ""}${q.numero || ""}`;

  return normalizeSearchText(
    [
      dateText,
      q.id || "",
      q.numero || "",
      fullNumber,
      q.cliente?.nombre || "",
      q.cliente?.ruc || "",
      q.cliente?.contacto || "",
      q.cliente?.telefono || "",
      q.proyecto || "",
      itemsText,
    ].join(" ")
  );
}

/**
 * Returns the first matching `items[].producto` line if the search query matched a product/service,
 * so the History row can subtly highlight why a quotation matched.
 */
export function getMatchingItemSnippet(
  q: Cotizacion,
  query: string
): string | null {
  const tokens = tokenizeSearchQuery(query);
  if (tokens.length === 0 || !Array.isArray(q.items) || q.items.length === 0) {
    return null;
  }

  // Only show item match snippet if the token matches an item description
  for (const item of q.items) {
    const normProd = normalizeSearchText(item?.producto || "");
    if (!normProd) continue;
    if (tokens.some((tok) => tok.length >= 2 && normProd.includes(tok))) {
      const cleaned = item.producto.replace(/\s+/g, " ").trim();
      return cleaned.length > 96 ? `${cleaned.slice(0, 93)}...` : cleaned;
    }
  }
  return null;
}

/**
 * Computes a sortable timestamp for ordering quotations newest-first by emission date,
 * tie-breaking by createdAt / updatedAt descending.
 */
export function getQuotationSortTimestamp(q: Cotizacion): number {
  const parsedDate = parseQuoteDate(q.fecha, q.createdAt || q.updatedAt);
  const dateMs = parsedDate ? parsedDate.getTime() : 0;
  const createdMs = q.createdAt ? new Date(q.createdAt).getTime() : 0;
  const updatedMs = q.updatedAt ? new Date(q.updatedAt).getTime() : 0;
  const tieBreaker = Number.isFinite(createdMs) && createdMs > 0
    ? createdMs
    : Number.isFinite(updatedMs)
      ? updatedMs
      : 0;

  // Primary: emission calendar day; Secondary: exact timestamp
  if (dateMs > 0) {
    // Combine calendar day (in days) with time-of-day tie-breaker
    const dayBucket = Math.floor(dateMs / 86400000) * 86400000;
    const intraDay = tieBreaker > 0 ? tieBreaker % 86400000 : 0;
    return dayBucket + intraDay;
  }
  return tieBreaker;
}

/**
 * Filters and sorts quotations without ever mutating the source array.
 * Supports real-time accent-insensitive partial matching across all fields,
 * combinable with date range (dateFrom/dateTo) and commercial status.
 */
export function filterAndSortQuotations(
  quotes: Cotizacion[],
  filters: HistorySearchFilters
): Cotizacion[] {
  const tokens = tokenizeSearchQuery(filters.query || "");
  const statusFilter = filters.status || "todas";
  const dateFrom = (filters.dateFrom || "").trim();
  const dateTo = (filters.dateTo || "").trim();

  const filtered = quotes.filter((q) => {
    if (!q) return false;

    // 1. Commercial status filter
    if (statusFilter !== "todas") {
      const qStatus = q.status || "pendiente";
      if (qStatus !== statusFilter) return false;
    }

    // 2. Date range filter (inclusive YYYY-MM-DD)
    if (dateFrom || dateTo) {
      const parsed = parseQuoteDate(q.fecha, q.createdAt || q.updatedAt);
      if (!parsed) return false;
      const isoDay = toIsoDateKey(parsed);
      if (dateFrom && isoDay < dateFrom) return false;
      if (dateTo && isoDay > dateTo) return false;
    }

    // 3. Global multi-attribute search (AND across tokens)
    if (tokens.length > 0) {
      const haystack = buildQuotationSearchHaystack(q);
      for (const token of tokens) {
        if (!haystack.includes(token)) return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    const diff = getQuotationSortTimestamp(b) - getQuotationSortTimestamp(a);
    if (diff !== 0) return diff;
    return (b.id || "").localeCompare(a.id || "");
  });
}

/**
 * Filters and sorts the Client Directory by razón social, RUC, contacto, or teléfono.
 * Never mutates the source array.
 */
export function filterClients(
  clients: ClientData[],
  query: string
): ClientData[] {
  const tokens = tokenizeSearchQuery(query || "");
  const filtered = clients.filter((c) => {
    if (!c) return false;
    if (tokens.length === 0) return true;
    const haystack = normalizeSearchText(
      [c.nombre || "", c.ruc || "", c.contacto || "", c.telefono || ""].join(" ")
    );
    return tokens.every((tok) => haystack.includes(tok));
  });

  return [...filtered].sort((a, b) =>
    (a.nombre || "").localeCompare(b.nombre || "", "es", { sensitivity: "base" })
  );
}

/**
 * Filters and sorts trashed quotations (most recently deleted first) by name, RUC, quote number, project, or items.
 */
export function filterTrashedQuotes(
  trashedMap: Record<string, TrashedQuote>,
  query: string
): TrashedQuote[] {
  const tokens = tokenizeSearchQuery(query || "");
  const items = Object.values(trashedMap || {}).filter((entry) => {
    if (!entry?.quote) return false;
    if (tokens.length === 0) return true;
    const haystack = normalizeSearchText(
      [
        buildQuotationSearchHaystack(entry.quote),
        formatDeletionDate(entry.deletedAt),
      ].join(" ")
    );
    return tokens.every((tok) => haystack.includes(tok));
  });

  return items.sort(
    (a, b) =>
      new Date(b.deletedAt || 0).getTime() - new Date(a.deletedAt || 0).getTime()
  );
}

/**
 * Filters and sorts trashed clients (most recently deleted first) by razón social, RUC, contacto, or teléfono.
 */
export function filterTrashedClients(
  trashedMap: Record<string, TrashedClient>,
  query: string
): TrashedClient[] {
  const tokens = tokenizeSearchQuery(query || "");
  const items = Object.values(trashedMap || {}).filter((entry) => {
    if (!entry?.client) return false;
    if (tokens.length === 0) return true;
    const haystack = normalizeSearchText(
      [
        entry.client.nombre || "",
        entry.client.ruc || "",
        entry.client.contacto || "",
        entry.client.telefono || "",
        formatDeletionDate(entry.deletedAt),
      ].join(" ")
    );
    return tokens.every((tok) => haystack.includes(tok));
  });

  return items.sort(
    (a, b) =>
      new Date(b.deletedAt || 0).getTime() - new Date(a.deletedAt || 0).getTime()
  );
}

/**
 * Formats an ISO deletion timestamp cleanly in es-PE format (DD/MM/YYYY · HH:mm).
 */
export function formatDeletionDate(iso?: string): string {
  if (!iso) return "Fecha no registrada";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} · ${hours}:${mins}`;
}
