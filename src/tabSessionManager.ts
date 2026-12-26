import type { ClientData, Cotizacion, CotizacionItem, TombstoneEntry, TrashedQuote } from "./types";
import {
  computeNextRandomQuoteNumber,
  readLocalQuotes,
  readLocalTombstones,
  readLocalTrashedQuotes,
  type StorageLike,
} from "./syncService";

export interface IterableStorageLike extends StorageLike {
  readonly length?: number;
  key?(index: number): string | null;
}

export const LEGACY_AUTOSAVE_KEY = "one_estudio_autosave_checkpoint1";
export const TAB_SESSION_ID_KEY = "one_tab_draft_id";
export const TAB_SESSION_SNAPSHOT_KEY = "one_tab_draft_snapshot_v1";
export const DRAFT_STORAGE_PREFIX = "one_estudio_draft_";
export const ACTIVE_TAB_NUMBERS_KEY = "one_active_tab_numbers_v1";

const ACTIVE_TAB_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const STALE_DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface TabDraftPayload {
  cliente: ClientData;
  proyecto: string;
  prefix?: string;
  numero: string;
  observaciones: string;
  igvActivo: boolean;
  items: CotizacionItem[];
  status?: "pendiente" | "aprobada" | "rechazada";
  editingQuoteId?: string | null;
  editingQuoteCreatedAt?: string | null;
  editingQuoteBaseUpdatedAt?: string | null;
  editingQuoteDriveFileId?: string | null;
  moneda: string;
  discountPercentage: number;
  themeColor: string;
  bancoSoles: string;
  cciSoles: string;
  bancoDolares: string;
  cciDolares: string;
  detracciones: string;
  brandName: string;
  brandSubtitle: string;
  emisorNombre: string;
  emisorRuc: string;
  emisorTelefono: string;
  emisorEmail: string;
  emisorDireccion: string;
  taxRate: number;
  updatedAt?: string;
}

export interface SharedIssuerConfig {
  moneda?: string;
  themeColor?: string;
  bancoSoles?: string;
  cciSoles?: string;
  bancoDolares?: string;
  cciDolares?: string;
  detracciones?: string;
  brandName?: string;
  brandSubtitle?: string;
  emisorNombre?: string;
  emisorRuc?: string;
  emisorTelefono?: string;
  emisorEmail?: string;
  emisorDireccion?: string;
  taxRate?: number;
}

export interface ActiveTabNumberEntry {
  tabId: string;
  prefix: string;
  numero: string;
  fullId: string;
  editingQuoteId?: string | null;
  updatedAt: number;
}

export interface ResolvedTabSession {
  tabId: string;
  isNewTabIntent: boolean;
  cleanUrl: string | null;
}

function getDefaultLocalStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function getDefaultSessionStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function createUniqueDraftId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `draft_${Date.now().toString(36)}_${rand}`;
}

/**
 * Builds the URL to open a completely fresh quotation in a new browser tab.
 */
export function buildNewQuoteTabUrl(currentHref?: string): string {
  const href =
    currentHref ||
    (typeof window !== "undefined" ? window.location.href : "http://localhost:3000/");
  const url = new URL(href);
  const draftId = createUniqueDraftId();
  url.searchParams.set("draft", draftId);
  url.searchParams.set("new", "1");
  return url.toString();
}

/**
 * Resolves the independent draft/session identifier for the current browser tab.
 * - New tabs opened via «Nueva cotización» arrive with `?draft=<id>&new=1`.
 * - After boot, `&new=1` is stripped via `replaceState` (keeping `?draft=<id>`)
 *   so reloading that tab recovers its own unsaved draft without affecting other tabs.
 * - The original tab (no `?draft=` param) keeps `"primary"` in sessionStorage so
 *   existing user drafts are seamlessly preserved.
 */
export function resolveTabSession(
  currentHref?: string,
  sessionStore: StorageLike | null = getDefaultSessionStorage()
): ResolvedTabSession {
  const href =
    currentHref ||
    (typeof window !== "undefined" ? window.location.href : "http://localhost:3000/");

  let url: URL | null = null;
  try {
    url = new URL(href);
  } catch {
    url = null;
  }

  const urlDraftId = url?.searchParams.get("draft")?.trim() || "";
  const urlIsNew = url?.searchParams.get("new") === "1";

  if (urlDraftId) {
    try {
      sessionStore?.setItem(TAB_SESSION_ID_KEY, urlDraftId);
    } catch {
      // ignore storage errors
    }

    let cleanUrl: string | null = null;
    if (url && urlIsNew) {
      url.searchParams.delete("new");
      cleanUrl = url.toString();
    }

    return {
      tabId: urlDraftId,
      isNewTabIntent: urlIsNew,
      cleanUrl,
    };
  }

  let existingTabId = "";
  try {
    existingTabId = sessionStore?.getItem(TAB_SESSION_ID_KEY) || "";
  } catch {
    existingTabId = "";
  }

  if (existingTabId) {
    return {
      tabId: existingTabId,
      isNewTabIntent: false,
      cleanUrl: null,
    };
  }

  const primaryId = "primary";
  try {
    sessionStore?.setItem(TAB_SESSION_ID_KEY, primaryId);
  } catch {
    // ignore
  }

  return {
    tabId: primaryId,
    isNewTabIntent: false,
    cleanUrl: null,
  };
}

export function getTabDraftStorageKey(tabId: string): string {
  return `${DRAFT_STORAGE_PREFIX}${tabId}`;
}

export function readTabDraft(
  tabId: string,
  storage: StorageLike | null = getDefaultLocalStorage(),
  sessionStore: StorageLike | null = getDefaultSessionStorage()
): Partial<TabDraftPayload> | null {
  const key = getTabDraftStorageKey(tabId);
  const candidates: Array<string | null> = [];

  try {
    candidates.push(storage?.getItem(key) ?? null);
  } catch {
    // ignore
  }
  try {
    candidates.push(sessionStore?.getItem(TAB_SESSION_SNAPSHOT_KEY) ?? null);
  } catch {
    // ignore
  }
  if (tabId === "primary") {
    try {
      candidates.push(storage?.getItem(LEGACY_AUTOSAVE_KEY) ?? null);
    } catch {
      // ignore
    }
  }

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed as Partial<TabDraftPayload>;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function writeTabDraft(
  tabId: string,
  draft: TabDraftPayload,
  storage: StorageLike | null = getDefaultLocalStorage(),
  sessionStore: StorageLike | null = getDefaultSessionStorage()
): void {
  const enriched: TabDraftPayload = {
    ...draft,
    updatedAt: new Date().toISOString(),
  };
  const serialized = JSON.stringify(enriched);
  const key = getTabDraftStorageKey(tabId);

  try {
    storage?.setItem(key, serialized);
  } catch {
    // quota exceeded: fall back to sessionStorage
  }

  try {
    sessionStore?.setItem(TAB_SESSION_SNAPSHOT_KEY, serialized);
  } catch {
    // ignore
  }

  // Keep legacy key synchronized ONLY for the primary tab (backward compatibility for JSON backups)
  if (tabId === "primary") {
    try {
      storage?.setItem(LEGACY_AUTOSAVE_KEY, serialized);
    } catch {
      // ignore
    }
  }
}

export function clearTabDraft(
  tabId: string,
  storage: StorageLike | null = getDefaultLocalStorage(),
  sessionStore: StorageLike | null = getDefaultSessionStorage()
): void {
  const key = getTabDraftStorageKey(tabId);
  try {
    storage?.removeItem(key);
  } catch {
    // ignore
  }
  try {
    sessionStore?.removeItem(TAB_SESSION_SNAPSHOT_KEY);
  } catch {
    // ignore
  }
  if (tabId === "primary") {
    try {
      storage?.removeItem(LEGACY_AUTOSAVE_KEY);
    } catch {
      // ignore
    }
  }
}

/**
 * Reads shared studio/issuer configuration (bank details, theme color, tax rate, etc.)
 * so a brand-new blank tab inherits studio preferences without copying client/item data.
 */
export function readSharedIssuerConfig(
  storage: StorageLike | null = getDefaultLocalStorage()
): SharedIssuerConfig {
  const sources = [
    getTabDraftStorageKey("primary"),
    LEGACY_AUTOSAVE_KEY,
  ];
  for (const key of sources) {
    try {
      const raw = storage?.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return {
          moneda: parsed.moneda,
          themeColor: parsed.themeColor,
          bancoSoles: parsed.bancoSoles,
          cciSoles: parsed.cciSoles,
          bancoDolares: parsed.bancoDolares,
          cciDolares: parsed.cciDolares,
          detracciones: parsed.detracciones,
          brandName:
            parsed.brandName === "ONE ESPACIO CREATIVO"
              ? "ONE ESTUDIO GRÁFICO"
              : parsed.brandName,
          brandSubtitle: parsed.brandSubtitle,
          emisorNombre: parsed.emisorNombre,
          emisorRuc: parsed.emisorRuc,
          emisorTelefono: parsed.emisorTelefono,
          emisorEmail: parsed.emisorEmail,
          emisorDireccion: parsed.emisorDireccion,
          taxRate: parsed.taxRate,
        };
      }
    } catch {
      // ignore
    }
  }
  return {};
}

export function readActiveTabNumbers(
  storage: StorageLike | null = getDefaultLocalStorage(),
  now: number = Date.now()
): Record<string, ActiveTabNumberEntry> {
  try {
    const raw = storage?.getItem(ACTIVE_TAB_NUMBERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};

    const fresh: Record<string, ActiveTabNumberEntry> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const entry = v as ActiveTabNumberEntry;
      if (
        entry &&
        typeof entry.fullId === "string" &&
        typeof entry.updatedAt === "number" &&
        now - entry.updatedAt <= ACTIVE_TAB_TTL_MS
      ) {
        fresh[k] = entry;
      }
    }
    return fresh;
  } catch {
    return {};
  }
}

export function registerActiveTabNumber(
  tabId: string,
  prefix: string,
  numero: string,
  editingQuoteId?: string | null,
  storage: StorageLike | null = getDefaultLocalStorage(),
  now: number = Date.now()
): void {
  if (!tabId || !prefix || !numero) return;
  const current = readActiveTabNumbers(storage, now);
  current[tabId] = {
    tabId,
    prefix,
    numero,
    fullId: `${prefix}${numero}`,
    editingQuoteId: editingQuoteId || null,
    updatedAt: now,
  };
  try {
    storage?.setItem(ACTIVE_TAB_NUMBERS_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

export function unregisterActiveTabNumber(
  tabId: string,
  storage: StorageLike | null = getDefaultLocalStorage()
): void {
  if (!tabId) return;
  const current = readActiveTabNumbers(storage);
  if (!(tabId in current)) return;
  delete current[tabId];
  try {
    storage?.setItem(ACTIVE_TAB_NUMBERS_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

export function getOtherActiveTabNumbers(
  currentTabId: string,
  storage: StorageLike | null = getDefaultLocalStorage(),
  now: number = Date.now()
): ActiveTabNumberEntry[] {
  const all = readActiveTabNumbers(storage, now);
  return Object.values(all).filter((entry) => entry.tabId !== currentTabId);
}

/**
 * Computes the next available quote number using the existing random ascending increment (+1..+3),
 * considering:
 * 1. Saved quotes (local + cloud),
 * 2. Trashed quotes,
 * 3. Tombstones (permanently deleted IDs),
 * 4. Active quote numbers currently open in OTHER live tabs.
 */
export function computeNextQuoteNumberAcrossTabs(
  currentTabId: string,
  prefix: string,
  quotes: Cotizacion[],
  tombstones: Record<string, TombstoneEntry> = {},
  trashedQuotes: Record<string, TrashedQuote> = {},
  storage: StorageLike | null = getDefaultLocalStorage(),
  randomFn: () => number = Math.random
): string {
  const unwrappedTrashed: Cotizacion[] = Object.values(trashedQuotes || {})
    .map((entry) => entry?.quote)
    .filter((q): q is Cotizacion => Boolean(q && q.id));

  const combinedQuotes: Cotizacion[] = [
    ...quotes,
    ...unwrappedTrashed,
  ];

  // Include numbers currently reserved in other open tabs so two tabs never collide
  const otherTabs = getOtherActiveTabNumbers(currentTabId, storage);
  for (const entry of otherTabs) {
    if (entry.prefix === prefix || entry.fullId.startsWith(prefix)) {
      combinedQuotes.push({
        id: entry.fullId,
        prefix: entry.prefix,
        numero: entry.numero,
        fecha: "",
        cliente: { nombre: "", ruc: "", contacto: "", telefono: "" },
        proyecto: "",
        items: [],
        subtotal: 0,
        igv: 0,
        total: 0,
        igvActivo: true,
        observaciones: "",
      });
    }
  }

  return computeNextRandomQuoteNumber(prefix, combinedQuotes, tombstones, randomFn);
}

export interface PreSaveNumberCheckResult {
  numero: string;
  fullId: string;
  reassigned: boolean;
  previousId: string;
}

/**
 * Checks right before saving a NEW quotation whether another tab has already saved
 * or reserved the same quotation ID, preventing accidental duplicate IDs or overwrites.
 */
export function ensureAvailableQuoteNumberBeforeSave(params: {
  tabId: string;
  prefix: string;
  numero: string;
  isEditingExisting: boolean;
  knownQuotes: Cotizacion[];
  storage?: StorageLike | null;
  randomFn?: () => number;
}): PreSaveNumberCheckResult {
  const storage = params.storage !== undefined ? params.storage : getDefaultLocalStorage();
  const previousId = `${params.prefix}${params.numero}`;

  if (params.isEditingExisting) {
    return {
      numero: params.numero,
      fullId: previousId,
      reassigned: false,
      previousId,
    };
  }

  const freshLocalQuotes = storage ? readLocalQuotes(storage) : [];
  const freshTrashedQuotes = storage ? readLocalTrashedQuotes(storage) : {};
  const freshTombstones = storage ? readLocalTombstones(storage) : {};

  // Merge in-memory known quotes with the freshest localStorage state
  const byId = new Map<string, Cotizacion>();
  for (const q of params.knownQuotes || []) {
    if (q?.id) byId.set(q.id, q);
  }
  for (const q of freshLocalQuotes) {
    if (q?.id) byId.set(q.id, q);
  }

  const alreadyExistsInSaved = byId.has(previousId);
  const alreadyExistsInTrash = Boolean(freshTrashedQuotes[previousId]);
  const alreadyExistsInTombstones = Boolean(freshTombstones[previousId]);

  if (!alreadyExistsInSaved && !alreadyExistsInTrash && !alreadyExistsInTombstones) {
    return {
      numero: params.numero,
      fullId: previousId,
      reassigned: false,
      previousId,
    };
  }

  const freshNumero = computeNextQuoteNumberAcrossTabs(
    params.tabId,
    params.prefix,
    Array.from(byId.values()),
    freshTombstones,
    freshTrashedQuotes,
    storage,
    params.randomFn
  );

  return {
    numero: freshNumero,
    fullId: `${params.prefix}${freshNumero}`,
    reassigned: true,
    previousId,
  };
}

/**
 * Cleans up very old secondary tab drafts (> 30 days) without ever touching
 * primary drafts, contacts, or quotation history.
 */
export function pruneStaleTabDrafts(
  storage: IterableStorageLike | null = getDefaultLocalStorage(),
  now: number = Date.now()
): void {
  if (!storage || typeof storage.length !== "number" || typeof storage.key !== "function") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k || !k.startsWith(DRAFT_STORAGE_PREFIX)) continue;
      if (k === getTabDraftStorageKey("primary")) continue;
      const raw = storage.getItem(k);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        const ts = parsed?.updatedAt ? Date.parse(parsed.updatedAt) : 0;
        if (ts > 0 && now - ts > STALE_DRAFT_TTL_MS) {
          keysToRemove.push(k);
        }
      } catch {
        // leave unparseable entries untouched
      }
    }
    keysToRemove.forEach((k) => storage.removeItem(k));
  } catch {
    // ignore
  }
}
