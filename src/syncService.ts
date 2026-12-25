import {
  ClientData,
  ClientTombstoneEntry,
  Cotizacion,
  DriveClientsPayload,
  LocalSafetySnapshot,
  PendingSyncOperation,
  SyncMetadata,
  SyncStatus,
  TombstoneEntry,
  TrashedClient,
  TrashedQuote,
} from "./types";
import {
  GoogleApiError,
  deleteQuoteFromDrive,
  findQuoteFilesInDrive,
  getClientsDirectoryFromDrive,
  getOrCreateDriveFolder,
  getQuoteFromDrive,
  getTombstonesFromDrive,
  getTrashedQuotesFromDrive,
  listQuotesFromDrive,
  saveClientsDirectoryToDrive,
  saveQuoteToDrive,
  saveTombstonesToDrive,
  saveTrashedQuotesToDrive,
} from "./googleDriveService";
import {
  deleteQuoteRowInSheet,
  getOrCreateIndexSpreadsheet,
  rebuildSheetIndexFromDrive,
  upsertQuoteRowInSheet,
} from "./googleSheetsService";

export const LOCAL_QUOTES_KEY = "one_hist_checkpoint1";
export const LOCAL_CLIENTS_KEY = "one_estudio_contactos";
export const LOCAL_TOMBSTONES_KEY = "one_deleted_tombstones_v1";
export const LOCAL_TRASH_QUOTES_KEY = "one_trash_cotizaciones_v1";
export const LOCAL_TRASH_CLIENTS_KEY = "one_trash_clientes_v1";
export const LOCAL_CLIENT_TOMBSTONES_KEY = "one_trash_clientes_tombstones_v1";
export const LOCAL_CLIENTS_DIRTY_KEY = "one_clients_sync_dirty_v1";
export const LOCAL_SAFETY_SNAPSHOT_KEY = "one_local_safety_snapshot_v1";
export const LOCAL_PENDING_KEY = "one_sync_pending_queue_v1";
export const LOCAL_SYNC_META_KEY = "one_sync_meta_v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  const mem = new Map<string, string>();
  return {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };
}

export function readLocalQuotes(storage: StorageLike = getDefaultStorage()): Cotizacion[] {
  try {
    const raw = storage.getItem(LOCAL_QUOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalQuotes(
  quotes: Cotizacion[],
  storage: StorageLike = getDefaultStorage()
): void {
  const sorted = [...quotes].sort((a, b) => {
    const dateA = parseTimestamp(a.createdAt || a.updatedAt);
    const dateB = parseTimestamp(b.createdAt || b.updatedAt);
    return dateB - dateA;
  });
  storage.setItem(LOCAL_QUOTES_KEY, JSON.stringify(sorted));
}

export function readLocalTombstones(
  storage: StorageLike = getDefaultStorage()
): Record<string, TombstoneEntry> {
  try {
    const raw = storage.getItem(LOCAL_TOMBSTONES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalTombstones(
  tombstones: Record<string, TombstoneEntry>,
  storage: StorageLike = getDefaultStorage()
): void {
  storage.setItem(LOCAL_TOMBSTONES_KEY, JSON.stringify(tombstones));
}

export function readPendingQueue(
  storage: StorageLike = getDefaultStorage()
): PendingSyncOperation[] {
  try {
    const raw = storage.getItem(LOCAL_PENDING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writePendingQueue(
  queue: PendingSyncOperation[],
  storage: StorageLike = getDefaultStorage()
): void {
  storage.setItem(LOCAL_PENDING_KEY, JSON.stringify(queue));
}

export function enqueuePendingOperation(
  op: PendingSyncOperation,
  storage: StorageLike = getDefaultStorage()
): PendingSyncOperation[] {
  const current = readPendingQueue(storage);
  const existingIdx = current.findIndex((item) => item.id === op.id);
  const updated = [...current];
  if (existingIdx > -1) {
    // Preserve earliest baseRemoteUpdatedAt when coalescing multiple offline edits
    const prevBase = updated[existingIdx].baseRemoteUpdatedAt;
    updated[existingIdx] = {
      ...op,
      baseRemoteUpdatedAt:
        op.action === "upsert" ? op.baseRemoteUpdatedAt ?? prevBase : undefined,
    };
  } else {
    updated.push(op);
  }
  writePendingQueue(updated, storage);
  return updated;
}

export function removePendingOperation(
  quoteId: string,
  storage: StorageLike = getDefaultStorage()
): PendingSyncOperation[] {
  const updated = readPendingQueue(storage).filter((item) => item.id !== quoteId);
  writePendingQueue(updated, storage);
  return updated;
}

export function readSyncMetadata(
  storage: StorageLike = getDefaultStorage()
): SyncMetadata {
  try {
    const raw = storage.getItem(LOCAL_SYNC_META_KEY);
    if (!raw) {
      return {
        lastSyncedAt: null,
        driveFolderId: null,
        driveFolderUrl: null,
        spreadsheetId: null,
        spreadsheetUrl: null,
        migratedAt: null,
      };
    }
    const parsed = JSON.parse(raw);
    return {
      lastSyncedAt: parsed.lastSyncedAt || null,
      driveFolderId: parsed.driveFolderId || null,
      driveFolderUrl: parsed.driveFolderUrl || null,
      spreadsheetId: parsed.spreadsheetId || null,
      spreadsheetUrl: parsed.spreadsheetUrl || null,
      migratedAt: parsed.migratedAt || null,
    };
  } catch {
    return {
      lastSyncedAt: null,
      driveFolderId: null,
      driveFolderUrl: null,
      spreadsheetId: null,
      spreadsheetUrl: null,
      migratedAt: null,
    };
  }
}

export function writeSyncMetadata(
  partial: Partial<SyncMetadata>,
  storage: StorageLike = getDefaultStorage()
): SyncMetadata {
  const merged: SyncMetadata = {
    ...readSyncMetadata(storage),
    ...partial,
  };
  storage.setItem(LOCAL_SYNC_META_KEY, JSON.stringify(merged));
  return merged;
}

// ============================================================================
// LOCAL PROTECTION SNAPSHOT, CLIENTS & TRASH STORAGE HELPERS
// ============================================================================

function normalizeKeyFragment(value?: string | null): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

/**
 * Generates a deterministic, stable ID for any ClientData entry (compatible with legacy one_estudio_contactos records).
 */
export function getClientStableId(client: ClientData): string {
  if (client.id && client.id.trim()) return client.id.trim();
  const cleanRuc = (client.ruc || "").replace(/\D/g, "");
  if (cleanRuc.length >= 8) return `cli_ruc_${cleanRuc}`;
  const cleanName = normalizeKeyFragment(client.nombre);
  return cleanName ? `cli_name_${cleanName}` : `cli_${Date.now()}`;
}

export function readLocalClients(
  storage: StorageLike = getDefaultStorage()
): ClientData[] {
  try {
    const raw = storage.getItem(LOCAL_CLIENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalClients(
  clients: ClientData[],
  storage: StorageLike = getDefaultStorage()
): void {
  storage.setItem(LOCAL_CLIENTS_KEY, JSON.stringify(clients));
}

export function readLocalTrashedQuotes(
  storage: StorageLike = getDefaultStorage()
): Record<string, TrashedQuote> {
  try {
    const raw = storage.getItem(LOCAL_TRASH_QUOTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalTrashedQuotes(
  trashed: Record<string, TrashedQuote>,
  storage: StorageLike = getDefaultStorage()
): void {
  storage.setItem(LOCAL_TRASH_QUOTES_KEY, JSON.stringify(trashed));
}

export function readLocalTrashedClients(
  storage: StorageLike = getDefaultStorage()
): Record<string, TrashedClient> {
  try {
    const raw = storage.getItem(LOCAL_TRASH_CLIENTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalTrashedClients(
  trashed: Record<string, TrashedClient>,
  storage: StorageLike = getDefaultStorage()
): void {
  storage.setItem(LOCAL_TRASH_CLIENTS_KEY, JSON.stringify(trashed));
}

export function readLocalClientTombstones(
  storage: StorageLike = getDefaultStorage()
): Record<string, ClientTombstoneEntry> {
  try {
    const raw = storage.getItem(LOCAL_CLIENT_TOMBSTONES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalClientTombstones(
  tombstones: Record<string, ClientTombstoneEntry>,
  storage: StorageLike = getDefaultStorage()
): void {
  storage.setItem(LOCAL_CLIENT_TOMBSTONES_KEY, JSON.stringify(tombstones));
}

export function isClientsSyncDirty(
  storage: StorageLike = getDefaultStorage()
): boolean {
  return storage.getItem(LOCAL_CLIENTS_DIRTY_KEY) === "1";
}

export function setClientsSyncDirty(
  dirty: boolean,
  storage: StorageLike = getDefaultStorage()
): void {
  if (dirty) storage.setItem(LOCAL_CLIENTS_DIRTY_KEY, "1");
  else storage.removeItem(LOCAL_CLIENTS_DIRTY_KEY);
}

/**
 * Reads the immutable verifiable local safety snapshot if created.
 */
export function readLocalSafetySnapshot(
  storage: StorageLike = getDefaultStorage()
): LocalSafetySnapshot | null {
  try {
    const raw = storage.getItem(LOCAL_SAFETY_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LocalSafetySnapshot;
  } catch {
    return null;
  }
}

/**
 * Creates a verifiable local backup snapshot of existing `one_hist_checkpoint1` and `one_estudio_contactos`
 * BEFORE any sync or migration modifies persistence. Never alters or deletes the original keys.
 */
export function ensureLocalSafetySnapshot(
  storage: StorageLike = getDefaultStorage()
): LocalSafetySnapshot | null {
  const existing = readLocalSafetySnapshot(storage);
  if (existing) return existing;

  const quotes = readLocalQuotes(storage);
  const clients = readLocalClients(storage);
  if (quotes.length === 0 && clients.length === 0) {
    return null;
  }

  const snapshot: LocalSafetySnapshot = {
    version: 1,
    createdAt: new Date().toISOString(),
    quotesCount: quotes.length,
    clientsCount: clients.length,
    quoteIds: quotes.map((q) => q.id).filter(Boolean),
    clientNames: clients.map((c) => c.nombre).filter(Boolean),
    quotes,
    clients,
  };
  try {
    storage.setItem(LOCAL_SAFETY_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage quota exceeded: keep original local keys untouched!
  }
  return snapshot;
}

export function parseTimestamp(value?: string | null): number {
  if (!value) return 0;
  const ts = Date.parse(value);
  return Number.isNaN(ts) ? 0 : ts;
}

export function getQuoteModTimestamp(quote: Cotizacion): number {
  return Math.max(
    parseTimestamp(quote.updatedAt),
    parseTimestamp(quote.createdAt)
  );
}

/**
 * Random ascending numbering (+1 to +3 above maximum registered number for the given prefix).
 * Checks both active quotes (local + cloud merged) and tombstoned IDs so deleted numbers are never reused.
 */
export function computeNextRandomQuoteNumber(
  prefix: string,
  quotes: Cotizacion[],
  tombstones: Record<string, TombstoneEntry> = {},
  randomFn: () => number = Math.random
): string {
  const numbers: number[] = [];

  for (const q of quotes) {
    if (!q) continue;
    if (q.prefix === prefix || (q.id && q.id.startsWith(prefix))) {
      const rawSuffix =
        q.numero || (q.id && q.id.startsWith(prefix) ? q.id.slice(prefix.length) : "");
      const parsed = parseInt(String(rawSuffix).replace(/[^0-9].*$/, ""), 10);
      if (!Number.isNaN(parsed) && parsed > 0) {
        numbers.push(parsed);
      }
    }
  }

  for (const id of Object.keys(tombstones || {})) {
    if (id.startsWith(prefix)) {
      const rawSuffix = id.slice(prefix.length);
      const parsed = parseInt(String(rawSuffix).replace(/[^0-9].*$/, ""), 10);
      if (!Number.isNaN(parsed) && parsed > 0) {
        numbers.push(parsed);
      }
    }
  }

  if (numbers.length === 0) {
    return "00001";
  }

  const maxNum = Math.max(...numbers);
  const increment = Math.floor(randomFn() * 3) + 1; // Always 1, 2, or 3
  return String(maxNum + increment).padStart(5, "0");
}

export interface SyncConflict {
  quoteId: string;
  localQuote: Cotizacion;
  remoteQuote: Cotizacion;
}

export interface ReconcileResult {
  mergedQuotes: Cotizacion[];
  mergedTombstones: Record<string, TombstoneEntry>;
  toUploadToDrive: Cotizacion[];
  toDeleteFromDrive: { id: string; deletedAt: string; driveFileId?: string; permanent?: boolean }[];
  conflicts: SyncConflict[];
  tombstonesChanged: boolean;
}

/**
 * Pure reconciliation engine between local state and remote Google Drive state.
 * - Preserves original createdAt
 * - Respects tombstones so deleted quotes never reappear
 * - Detects concurrent edits from another device (conflicts)
 * - Never deletes local quotes that were not tombstoned
 */
export function reconcileQuotesAndTombstones(params: {
  localQuotes: Cotizacion[];
  remoteQuotes: Cotizacion[];
  localTombstones: Record<string, TombstoneEntry>;
  remoteTombstones: Record<string, TombstoneEntry>;
  pendingQueue: PendingSyncOperation[];
}): ReconcileResult {
  const {
    localQuotes,
    remoteQuotes,
    localTombstones,
    remoteTombstones,
    pendingQueue,
  } = params;

  // 1. Merge tombstones keeping latest event timestamp (max of deletedAt/restoredAt) per ID
  const mergedTombstones: Record<string, TombstoneEntry> = { ...remoteTombstones };
  let tombstonesChanged = false;

  const tombstoneLatestTs = (t?: TombstoneEntry): number => {
    if (!t) return 0;
    return Math.max(parseTimestamp(t.deletedAt), parseTimestamp(t.restoredAt));
  };

  for (const [id, localTomb] of Object.entries(localTombstones)) {
    const remoteTomb = mergedTombstones[id];
    const localTs = tombstoneLatestTs(localTomb);
    const remoteTs = tombstoneLatestTs(remoteTomb);
    if (
      !remoteTomb ||
      localTs > remoteTs ||
      (localTs === remoteTs && localTomb.permanent && !remoteTomb.permanent)
    ) {
      mergedTombstones[id] = localTomb;
      tombstonesChanged = true;
    }
  }

  const localMap = new Map<string, Cotizacion>();
  for (const q of localQuotes) {
    if (q?.id) localMap.set(q.id, q);
  }

  const remoteMap = new Map<string, Cotizacion>();
  for (const q of remoteQuotes) {
    if (q?.id) remoteMap.set(q.id, q);
  }

  const pendingMap = new Map<string, PendingSyncOperation>();
  for (const op of pendingQueue) {
    pendingMap.set(op.id, op);
  }

  const allIds = new Set<string>([
    ...localMap.keys(),
    ...remoteMap.keys(),
    ...pendingMap.keys(),
  ]);

  const mergedQuotes: Cotizacion[] = [];
  const toUploadToDrive: Cotizacion[] = [];
  const toDeleteFromDrive: { id: string; deletedAt: string; driveFileId?: string; permanent?: boolean }[] = [];
  const conflicts: SyncConflict[] = [];

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);
    const pending = pendingMap.get(id);
    const tomb = mergedTombstones[id];
    const tombDeletedTs = tomb ? parseTimestamp(tomb.deletedAt) : 0;
    const tombRestoredTs = tomb ? parseTimestamp(tomb.restoredAt) : 0;
    // A tombstone is actively suppressing only if not superseded by a newer restore
    const effectiveTombTs = tombRestoredTs > tombDeletedTs ? 0 : tombDeletedTs;

    // Pending delete / trash / purge queued locally while offline
    if (
      pending?.action === "delete" ||
      pending?.action === "trash" ||
      pending?.action === "purge"
    ) {
      const delTs = parseTimestamp(pending.timestamp);
      const remoteTs = remote ? getQuoteModTimestamp(remote) : 0;
      const isPermanent = pending.action === "purge";
      if (!remote || delTs >= remoteTs) {
        if (remote) {
          toDeleteFromDrive.push({
            id,
            deletedAt: pending.timestamp,
            driveFileId: remote.driveFileId,
            permanent: isPermanent,
          });
        }
        if (
          !remoteTombstones[id] ||
          delTs > parseTimestamp(remoteTombstones[id].deletedAt) ||
          (isPermanent && !remoteTombstones[id].permanent)
        ) {
          mergedTombstones[id] = {
            id,
            deletedAt: pending.timestamp,
            driveFileId: remote?.driveFileId,
            permanent: isPermanent,
          };
          tombstonesChanged = true;
        }
        continue;
      }
      // Remote was edited/restored AFTER this device's offline delete -> keep newer remote
      if (remote) {
        mergedQuotes.push({ ...remote, syncState: "synced" });
        continue;
      }
    }

    const localTs = local ? getQuoteModTimestamp(local) : 0;
    const remoteTs = remote ? getQuoteModTimestamp(remote) : 0;

    const localSuppressedByTombstone = Boolean(local && effectiveTombTs > 0 && effectiveTombTs >= localTs);
    const remoteSuppressedByTombstone = Boolean(remote && effectiveTombTs > 0 && effectiveTombTs >= remoteTs);

    const effectiveLocal = localSuppressedByTombstone ? undefined : local;
    const effectiveRemote = remoteSuppressedByTombstone ? undefined : remote;

    if (!effectiveLocal && !effectiveRemote) {
      // If a stray file still exists in Drive even though tombstone is newer, clean it up
      if (remote && remoteSuppressedByTombstone && tomb) {
        toDeleteFromDrive.push({
          id,
          deletedAt: tomb.deletedAt,
          driveFileId: remote.driveFileId,
          permanent: tomb.permanent,
        });
      }
      continue;
    }

    if (effectiveLocal && !effectiveRemote) {
      // Exists only locally (e.g., created offline or before first sync) -> upload to Drive
      const normalized: Cotizacion = {
        ...effectiveLocal,
        createdAt: effectiveLocal.createdAt || effectiveLocal.updatedAt || new Date().toISOString(),
        updatedAt: effectiveLocal.updatedAt || effectiveLocal.createdAt || new Date().toISOString(),
      };
      toUploadToDrive.push(normalized);
      mergedQuotes.push(normalized);
      continue;
    }

    if (!effectiveLocal && effectiveRemote) {
      // Exists only remotely -> pull down to local device
      mergedQuotes.push({
        ...effectiveRemote,
        syncState: "synced",
      });
      continue;
    }

    // Both local and remote exist
    const loc = effectiveLocal!;
    const rem = effectiveRemote!;

    // Preserve earliest non-empty createdAt
    const earliestCreatedAt =
      parseTimestamp(loc.createdAt) > 0 && parseTimestamp(rem.createdAt) > 0
        ? parseTimestamp(loc.createdAt) <= parseTimestamp(rem.createdAt)
          ? loc.createdAt
          : rem.createdAt
        : rem.createdAt || loc.createdAt;

    // Detect concurrent modification from another device
    if (pending?.action === "upsert" && pending.baseRemoteUpdatedAt) {
      const baseTs = parseTimestamp(pending.baseRemoteUpdatedAt);
      if (remoteTs > baseTs && remoteTs !== localTs) {
        conflicts.push({
          quoteId: id,
          localQuote: { ...loc, createdAt: earliestCreatedAt, driveFileId: rem.driveFileId || loc.driveFileId },
          remoteQuote: { ...rem, createdAt: earliestCreatedAt },
        });
        // Keep local visible in list until user resolves conflict, without overwriting remote
        mergedQuotes.push({
          ...loc,
          createdAt: earliestCreatedAt,
          driveFileId: rem.driveFileId || loc.driveFileId,
          syncState: "pending",
        });
        continue;
      }
    }

    if (pending?.action === "upsert" || pending?.action === "restore" || localTs > remoteTs) {
      const winningLocal: Cotizacion = {
        ...loc,
        createdAt: earliestCreatedAt,
        driveFileId: rem.driveFileId || loc.driveFileId,
        driveWebViewLink: rem.driveWebViewLink || loc.driveWebViewLink,
      };
      toUploadToDrive.push(winningLocal);
      mergedQuotes.push(winningLocal);
    } else {
      mergedQuotes.push({
        ...rem,
        createdAt: earliestCreatedAt,
        syncState: "synced",
      });
    }
  }

  mergedQuotes.sort((a, b) => {
    const dateA = parseTimestamp(a.createdAt || a.updatedAt);
    const dateB = parseTimestamp(b.createdAt || b.updatedAt);
    return dateB - dateA;
  });

  return {
    mergedQuotes,
    mergedTombstones,
    toUploadToDrive,
    toDeleteFromDrive,
    conflicts,
    tombstonesChanged,
  };
}

export interface SaveQuoteSyncResult {
  status: SyncStatus | "conflict";
  savedQuote: Cotizacion;
  mergedQuotes: Cotizacion[];
  remoteConflictQuote?: Cotizacion;
  sheetsWarning?: string;
  errorMessage?: string;
  authRequired?: boolean;
  meta: SyncMetadata;
}

/**
 * Saves a quotation locally first (never loses data), then syncs to Google Drive (primary)
 * and Google Sheets (index). Detects remote conflicts before overwriting.
 */
export async function saveQuoteWithSync(
  quoteInput: Cotizacion,
  options: {
    accessToken: string | null;
    baseRemoteUpdatedAt?: string | null;
    forceOverwrite?: boolean;
    storage?: StorageLike;
    isOnline?: boolean;
  }
): Promise<SaveQuoteSyncResult> {
  const storage = options.storage || getDefaultStorage();
  const isOnline =
    options.isOnline !== undefined
      ? options.isOnline
      : typeof navigator === "undefined"
        ? true
        : navigator.onLine;

  const existingLocal = readLocalQuotes(storage);
  const existingRecord = existingLocal.find((q) => q.id === quoteInput.id);
  const nowIso = new Date().toISOString();

  // Preserve original createdAt, update independent updatedAt
  const originalCreatedAt =
    existingRecord?.createdAt || quoteInput.createdAt || nowIso;

  const quoteToSave: Cotizacion = {
    ...quoteInput,
    createdAt: originalCreatedAt,
    updatedAt: nowIso,
    driveFileId: quoteInput.driveFileId || existingRecord?.driveFileId,
    driveWebViewLink:
      quoteInput.driveWebViewLink || existingRecord?.driveWebViewLink,
    syncState: "pending",
  };

  // Clear tombstone if the user is explicitly recreating this ID
  const localTombstones = readLocalTombstones(storage);
  if (localTombstones[quoteToSave.id]) {
    delete localTombstones[quoteToSave.id];
    writeLocalTombstones(localTombstones, storage);
  }

  // Persist locally immediately
  const updatedLocal = [...existingLocal];
  const localIdx = updatedLocal.findIndex((q) => q.id === quoteToSave.id);
  if (localIdx > -1) {
    updatedLocal[localIdx] = quoteToSave;
  } else {
    updatedLocal.unshift(quoteToSave);
  }
  writeLocalQuotes(updatedLocal, storage);

  const effectiveBaseUpdatedAt =
    options.baseRemoteUpdatedAt ??
    existingRecord?.updatedAt ??
    existingRecord?.createdAt ??
    undefined;

  enqueuePendingOperation(
    {
      id: quoteToSave.id,
      action: "upsert",
      timestamp: nowIso,
      baseRemoteUpdatedAt: effectiveBaseUpdatedAt,
    },
    storage
  );

  let meta = readSyncMetadata(storage);

  if (!isOnline || !options.accessToken) {
    return {
      status: "pending",
      savedQuote: quoteToSave,
      mergedQuotes: updatedLocal,
      authRequired: !options.accessToken && isOnline,
      errorMessage: !isOnline
        ? "Sin conexión: cotización guardada localmente y en cola para sincronizar."
        : "Inicia sesión en Google para subir a Drive y Sheets. Copia guardada localmente.",
      meta,
    };
  }

  try {
    // 1. Ensure single canonical Google Drive folder
    const folder = await getOrCreateDriveFolder(
      options.accessToken,
      meta.driveFolderId
    );
    meta = writeSyncMetadata(
      {
        driveFolderId: folder.id,
        driveFolderUrl:
          folder.webViewLink ||
          `https://drive.google.com/drive/folders/${folder.id}`,
      },
      storage
    );

    // 2. Conflict check before overwriting an existing quote in Drive
    if (!options.forceOverwrite && effectiveBaseUpdatedAt) {
      const existingDriveFiles = await findQuoteFilesInDrive(
        options.accessToken,
        folder.id,
        quoteToSave.id,
        quoteToSave.driveFileId
      );
      if (existingDriveFiles.length > 0) {
        const remoteQuote = await getQuoteFromDrive(
          options.accessToken,
          existingDriveFiles[0].id
        );
        if (remoteQuote) {
          const remoteTs = getQuoteModTimestamp(remoteQuote);
          const baseTs = parseTimestamp(effectiveBaseUpdatedAt);
          if (remoteTs > baseTs) {
            return {
              status: "conflict",
              savedQuote: quoteToSave,
              mergedQuotes: updatedLocal,
              remoteConflictQuote: remoteQuote,
              errorMessage:
                "Esta cotización fue modificada desde otro dispositivo más recientemente.",
              meta,
            };
          }
        }
      }
    }

    // 3. Save complete JSON to Google Drive (PRIMARY)
    const driveFile = await saveQuoteToDrive(
      options.accessToken,
      folder.id,
      quoteToSave
    );

    const syncedAt = new Date().toISOString();
    const syncedQuote: Cotizacion = {
      ...quoteToSave,
      driveFileId: driveFile.id,
      driveWebViewLink: driveFile.webViewLink || quoteToSave.driveWebViewLink,
      syncState: "synced",
      lastSyncedAt: syncedAt,
    };

    // Update local cache with confirmed Drive metadata & remove from pending queue
    const confirmedLocal = readLocalQuotes(storage);
    const cIdx = confirmedLocal.findIndex((q) => q.id === syncedQuote.id);
    if (cIdx > -1) confirmedLocal[cIdx] = syncedQuote;
    else confirmedLocal.unshift(syncedQuote);
    writeLocalQuotes(confirmedLocal, storage);
    removePendingOperation(syncedQuote.id, storage);

    meta = writeSyncMetadata({ lastSyncedAt: syncedAt }, storage);

    // 4. Update Google Sheets index (SECONDARY — never fails the Drive save!)
    let sheetsWarning: string | undefined;
    try {
      const sheetInfo = await getOrCreateIndexSpreadsheet(
        options.accessToken,
        folder.id,
        meta.spreadsheetId
      );
      meta = writeSyncMetadata(
        {
          spreadsheetId: sheetInfo.spreadsheetId,
          spreadsheetUrl: sheetInfo.webViewLink,
        },
        storage
      );
      await upsertQuoteRowInSheet(
        sheetInfo.spreadsheetId,
        options.accessToken,
        syncedQuote,
        { sheetName: sheetInfo.sheetName, sheetId: sheetInfo.sheetId }
      );
    } catch (sheetErr: any) {
      sheetsWarning = `Guardada en Google Drive correctamente, pero falló la actualización del índice en Sheets: ${sheetErr?.message || "Error desconocido"}`;
    }

    return {
      status: readPendingQueue(storage).length > 0 ? "pending" : "synced",
      savedQuote: syncedQuote,
      mergedQuotes: confirmedLocal,
      sheetsWarning,
      meta,
    };
  } catch (err: any) {
    const isAuthError = err instanceof GoogleApiError && err.isAuthError;
    const isNetError = err instanceof GoogleApiError && err.isNetworkError;

    return {
      status: isNetError ? "pending" : "error",
      savedQuote: quoteToSave,
      mergedQuotes: updatedLocal,
      authRequired: isAuthError,
      errorMessage:
        err?.message ||
        "No se pudo guardar en Google Drive. La cotización quedó respaldada localmente como pendiente.",
      meta,
    };
  }
}

export interface DeleteQuoteSyncResult {
  status: SyncStatus;
  mergedQuotes: Cotizacion[];
  trashedQuotes: Record<string, TrashedQuote>;
  sheetsWarning?: string;
  errorMessage?: string;
  authRequired?: boolean;
  meta: SyncMetadata;
}

/**
 * Reconciles trashed quotations between local and remote Drive manifests.
 * - Any quote present in activeQuotes is excluded from Trash (it was restored or edited later).
 * - Any quote with a permanent tombstone (not superseded by a newer restore) is excluded from Trash.
 * - All remaining soft-deleted quotes are preserved indefinitely in Trash.
 */
export function mergeTrashedQuotes(params: {
  localTrashed: Record<string, TrashedQuote>;
  remoteTrashed: Record<string, TrashedQuote>;
  activeQuotes: Cotizacion[];
  tombstones: Record<string, TombstoneEntry>;
}): { merged: Record<string, TrashedQuote>; changed: boolean } {
  const activeIds = new Set(params.activeQuotes.map((q) => q.id));
  const merged: Record<string, TrashedQuote> = {};
  const allTrashIds = new Set<string>([
    ...Object.keys(params.localTrashed || {}),
    ...Object.keys(params.remoteTrashed || {}),
  ]);

  for (const id of allTrashIds) {
    if (activeIds.has(id)) continue;
    const tomb = params.tombstones[id];
    const tombDelTs = tomb ? parseTimestamp(tomb.deletedAt) : 0;
    const tombResTs = tomb ? parseTimestamp(tomb.restoredAt) : 0;
    if (tomb?.permanent && tombDelTs >= tombResTs) continue;

    const loc = params.localTrashed[id];
    const rem = params.remoteTrashed[id];
    if (loc && rem) {
      merged[id] =
        parseTimestamp(loc.deletedAt) >= parseTimestamp(rem.deletedAt) ? loc : rem;
    } else if (loc) {
      merged[id] = loc;
    } else if (rem) {
      merged[id] = rem;
    }
  }

  const remoteKeys = Object.keys(params.remoteTrashed || {}).sort();
  const mergedKeys = Object.keys(merged).sort();
  const changed =
    remoteKeys.length !== mergedKeys.length ||
    mergedKeys.some(
      (k, idx) =>
        k !== remoteKeys[idx] ||
        merged[k]?.deletedAt !== params.remoteTrashed[k]?.deletedAt
    );

  return { merged, changed };
}

/**
 * Deletes a quotation (soft-delete to Trash by default; permanent purge when `permanent: true`).
 * Always records a tombstone so deleted quotes never reappear on stale devices.
 */
export async function deleteQuoteWithSync(
  quoteId: string,
  options: {
    accessToken: string | null;
    knownDriveFileId?: string | null;
    quoteSnapshot?: Cotizacion | null;
    permanent?: boolean;
    storage?: StorageLike;
    isOnline?: boolean;
  }
): Promise<DeleteQuoteSyncResult> {
  const storage = options.storage || getDefaultStorage();
  const isOnline =
    options.isOnline !== undefined
      ? options.isOnline
      : typeof navigator === "undefined"
        ? true
        : navigator.onLine;
  const permanent = Boolean(options.permanent);

  const existingLocal = readLocalQuotes(storage);
  const existingRecord =
    existingLocal.find((q) => q.id === quoteId) || options.quoteSnapshot || null;
  const trashedMap = readLocalTrashedQuotes(storage);
  const tombstones = readLocalTombstones(storage);
  const prevTomb = tombstones[quoteId];
  const minDeleteMs = Math.max(
    Date.now(),
    parseTimestamp(existingRecord?.updatedAt) + 1,
    parseTimestamp(trashedMap[quoteId]?.deletedAt) + 1,
    parseTimestamp(prevTomb?.deletedAt) + 1,
    parseTimestamp(prevTomb?.restoredAt) + 1
  );
  const deletedAt = new Date(minDeleteMs).toISOString();
  const driveFileId =
    options.knownDriveFileId ||
    existingRecord?.driveFileId ||
    trashedMap[quoteId]?.quote?.driveFileId;

  // 1. Remove from active list
  const filteredLocal = existingLocal.filter((q) => q.id !== quoteId);
  writeLocalQuotes(filteredLocal, storage);

  // 2. Move into Trash (soft delete) OR remove from Trash (permanent purge)
  if (!permanent && existingRecord) {
    trashedMap[quoteId] = {
      id: quoteId,
      quote: { ...existingRecord },
      deletedAt,
    };
  } else if (permanent) {
    delete trashedMap[quoteId];
  }
  writeLocalTrashedQuotes(trashedMap, storage);

  // 3. Record tombstone + pending op
  tombstones[quoteId] = {
    id: quoteId,
    deletedAt,
    driveFileId,
    permanent,
  };
  writeLocalTombstones(tombstones, storage);

  enqueuePendingOperation(
    {
      id: quoteId,
      action: permanent ? "purge" : "trash",
      timestamp: deletedAt,
    },
    storage
  );

  let meta = readSyncMetadata(storage);

  if (!isOnline || !options.accessToken) {
    return {
      status: "pending",
      mergedQuotes: filteredLocal,
      trashedQuotes: trashedMap,
      authRequired: !options.accessToken && isOnline,
      errorMessage: !isOnline
        ? permanent
          ? "Eliminada definitivamente en local. Se sincronizará con Drive al recuperar conexión."
          : "Enviada a la papelera localmente. Se sincronizará con Drive al recuperar conexión."
        : "Cambio guardado en local. Conecta con Google para sincronizar con Drive.",
      meta,
    };
  }

  try {
    const folder = await getOrCreateDriveFolder(
      options.accessToken,
      meta.driveFolderId
    );
    meta = writeSyncMetadata(
      {
        driveFolderId: folder.id,
        driveFolderUrl:
          folder.webViewLink ||
          `https://drive.google.com/drive/folders/${folder.id}`,
      },
      storage
    );

    // 4. Delete active file in Drive + record tombstone
    await deleteQuoteFromDrive(
      options.accessToken,
      folder.id,
      quoteId,
      driveFileId,
      deletedAt,
      permanent
    );

    // 5. Update Drive Trash manifest (_papelera_cotizaciones.json)
    const remoteTrashRes = await getTrashedQuotesFromDrive(
      options.accessToken,
      folder.id
    );
    const mergedTrash = { ...remoteTrashRes.trashedQuotes };
    if (!permanent && existingRecord) {
      mergedTrash[quoteId] = {
        id: quoteId,
        quote: { ...existingRecord },
        deletedAt,
      };
    } else if (permanent) {
      delete mergedTrash[quoteId];
    }
    await saveTrashedQuotesToDrive(
      options.accessToken,
      folder.id,
      mergedTrash,
      remoteTrashRes.fileId
    );
    writeLocalTrashedQuotes(mergedTrash, storage);

    removePendingOperation(quoteId, storage);
    meta = writeSyncMetadata({ lastSyncedAt: new Date().toISOString() }, storage);

    // 6. Remove row from Google Sheets index (non-fatal)
    let sheetsWarning: string | undefined;
    try {
      const sheetInfo = await getOrCreateIndexSpreadsheet(
        options.accessToken,
        folder.id,
        meta.spreadsheetId
      );
      meta = writeSyncMetadata(
        {
          spreadsheetId: sheetInfo.spreadsheetId,
          spreadsheetUrl: sheetInfo.webViewLink,
        },
        storage
      );
      await deleteQuoteRowInSheet(
        sheetInfo.spreadsheetId,
        options.accessToken,
        quoteId,
        { sheetName: sheetInfo.sheetName, sheetId: sheetInfo.sheetId }
      );
    } catch (sheetErr: any) {
      sheetsWarning = `Actualizada en Drive, pero no se pudo actualizar Google Sheets: ${sheetErr?.message || "Error"}`;
    }

    return {
      status: readPendingQueue(storage).length > 0 ? "pending" : "synced",
      mergedQuotes: filteredLocal,
      trashedQuotes: mergedTrash,
      sheetsWarning,
      meta,
    };
  } catch (err: any) {
    const isAuthError = err instanceof GoogleApiError && err.isAuthError;
    const isNetError = err instanceof GoogleApiError && err.isNetworkError;
    return {
      status: isNetError ? "pending" : "error",
      mergedQuotes: filteredLocal,
      trashedQuotes: trashedMap,
      authRequired: isAuthError,
      errorMessage:
        err?.message ||
        "No se pudo completar la operación en Google Drive. Quedó pendiente para el próximo intento.",
      meta,
    };
  }
}

/**
 * Restores a quotation from Trash with all its original data, updating `updatedAt` so stale devices
 * also restore it and never re-delete it.
 */
export async function restoreQuoteFromTrashWithSync(
  quoteId: string,
  options: {
    accessToken: string | null;
    storage?: StorageLike;
    isOnline?: boolean;
  }
): Promise<DeleteQuoteSyncResult & { restoredQuote: Cotizacion | null }> {
  const storage = options.storage || getDefaultStorage();
  const isOnline =
    options.isOnline !== undefined
      ? options.isOnline
      : typeof navigator === "undefined"
        ? true
        : navigator.onLine;

  const trashedMap = readLocalTrashedQuotes(storage);
  const entry = trashedMap[quoteId];
  let meta = readSyncMetadata(storage);

  if (!entry) {
    return {
      status: "error",
      mergedQuotes: readLocalQuotes(storage),
      trashedQuotes: trashedMap,
      restoredQuote: null,
      errorMessage: "No se encontró la cotización en la papelera.",
      meta,
    };
  }

  // Ensure restoredAt is strictly greater than deletedAt so reconciliation ALWAYS lets restore win
  const minRestoreMs = Math.max(Date.now(), parseTimestamp(entry.deletedAt) + 1);
  const restoredAt = new Date(minRestoreMs).toISOString();

  const restoredQuote: Cotizacion = {
    ...entry.quote,
    createdAt: entry.quote.createdAt || entry.quote.updatedAt || restoredAt,
    updatedAt: restoredAt,
    driveFileId: undefined, // Will receive fresh Drive fileId upon upload
    syncState: "pending",
  };

  // 1. Remove from Trash & re-insert into active local history
  delete trashedMap[quoteId];
  writeLocalTrashedQuotes(trashedMap, storage);

  const currentLocal = readLocalQuotes(storage).filter((q) => q.id !== quoteId);
  const updatedLocal = [restoredQuote, ...currentLocal];
  writeLocalQuotes(updatedLocal, storage);

  // 2. Mark tombstone as restored so stale devices don't re-delete it
  const tombstones = readLocalTombstones(storage);
  tombstones[quoteId] = {
    id: quoteId,
    deletedAt: entry.deletedAt,
    restoredAt,
    permanent: false,
  };
  writeLocalTombstones(tombstones, storage);

  enqueuePendingOperation(
    {
      id: quoteId,
      action: "restore",
      timestamp: restoredAt,
    },
    storage
  );

  if (!isOnline || !options.accessToken) {
    return {
      status: "pending",
      mergedQuotes: updatedLocal,
      trashedQuotes: trashedMap,
      restoredQuote,
      authRequired: !options.accessToken && isOnline,
      errorMessage: !isOnline
        ? "Restaurada localmente. Se subirá a Google Drive y Sheets al recuperar conexión."
        : "Restaurada localmente. Conecta con Google para sincronizar con Drive.",
      meta,
    };
  }

  try {
    const folder = await getOrCreateDriveFolder(
      options.accessToken,
      meta.driveFolderId
    );
    meta = writeSyncMetadata(
      {
        driveFolderId: folder.id,
        driveFolderUrl:
          folder.webViewLink ||
          `https://drive.google.com/drive/folders/${folder.id}`,
      },
      storage
    );

    // 3. Re-upload full quote JSON to Drive
    const driveFile = await saveQuoteToDrive(
      options.accessToken,
      folder.id,
      restoredQuote
    );
    const confirmedQuote: Cotizacion = {
      ...restoredQuote,
      driveFileId: driveFile.id,
      driveWebViewLink: driveFile.webViewLink,
      syncState: "synced",
      lastSyncedAt: new Date().toISOString(),
    };

    const confirmedList = readLocalQuotes(storage).map((q) =>
      q.id === quoteId ? confirmedQuote : q
    );
    writeLocalQuotes(confirmedList, storage);

    // 4. Remove from Drive Trash manifest + update Drive tombstone with restoredAt
    const [remoteTrashRes, remoteTombRes] = await Promise.all([
      getTrashedQuotesFromDrive(options.accessToken, folder.id),
      getTombstonesFromDrive(options.accessToken, folder.id),
    ]);
    const nextRemoteTrash = { ...remoteTrashRes.trashedQuotes };
    delete nextRemoteTrash[quoteId];
    await saveTrashedQuotesToDrive(
      options.accessToken,
      folder.id,
      nextRemoteTrash,
      remoteTrashRes.fileId
    );
    writeLocalTrashedQuotes(nextRemoteTrash, storage);

    const nextRemoteTombs: Record<string, TombstoneEntry> = {
      ...remoteTombRes.tombstones,
      [quoteId]: {
        id: quoteId,
        deletedAt: entry.deletedAt,
        restoredAt,
        driveFileId: driveFile.id,
        permanent: false,
      },
    };
    await saveTombstonesToDrive(
      options.accessToken,
      folder.id,
      nextRemoteTombs,
      remoteTombRes.fileId
    );
    writeLocalTombstones(nextRemoteTombs, storage);

    removePendingOperation(quoteId, storage);
    meta = writeSyncMetadata({ lastSyncedAt: new Date().toISOString() }, storage);

    // 5. Re-insert row into Google Sheets (non-fatal)
    let sheetsWarning: string | undefined;
    try {
      const sheetInfo = await getOrCreateIndexSpreadsheet(
        options.accessToken,
        folder.id,
        meta.spreadsheetId
      );
      meta = writeSyncMetadata(
        {
          spreadsheetId: sheetInfo.spreadsheetId,
          spreadsheetUrl: sheetInfo.webViewLink,
        },
        storage
      );
      await upsertQuoteRowInSheet(
        sheetInfo.spreadsheetId,
        options.accessToken,
        confirmedQuote,
        { sheetName: sheetInfo.sheetName, sheetId: sheetInfo.sheetId }
      );
    } catch (sheetErr: any) {
      sheetsWarning = `Restaurada en Drive, pero no se pudo actualizar Sheets: ${sheetErr?.message || "Error"}`;
    }

    return {
      status: readPendingQueue(storage).length > 0 ? "pending" : "synced",
      mergedQuotes: confirmedList,
      trashedQuotes: nextRemoteTrash,
      restoredQuote: confirmedQuote,
      sheetsWarning,
      meta,
    };
  } catch (err: any) {
    const isAuthError = err instanceof GoogleApiError && err.isAuthError;
    const isNetError = err instanceof GoogleApiError && err.isNetworkError;
    return {
      status: isNetError ? "pending" : "error",
      mergedQuotes: updatedLocal,
      trashedQuotes: trashedMap,
      restoredQuote,
      authRequired: isAuthError,
      errorMessage:
        err?.message ||
        "Restaurada localmente, pero falló la subida a Drive. Quedó pendiente.",
      meta,
    };
  }
}

export async function permanentlyDeleteQuoteFromTrashWithSync(
  quoteId: string,
  options: {
    accessToken: string | null;
    storage?: StorageLike;
    isOnline?: boolean;
  }
): Promise<DeleteQuoteSyncResult> {
  return deleteQuoteWithSync(quoteId, {
    ...options,
    permanent: true,
  });
}

// ============================================================================
// CLIENT DIRECTORY + CLIENT TRASH RECONCILIATION & SYNC
// ============================================================================

export function reconcileClientsDirectory(params: {
  localClients: ClientData[];
  remoteClients: ClientData[];
  localTrashed: Record<string, TrashedClient>;
  remoteTrashed: Record<string, TrashedClient>;
  localTombstones: Record<string, ClientTombstoneEntry>;
  remoteTombstones: Record<string, ClientTombstoneEntry>;
}): {
  clients: ClientData[];
  trashedClients: Record<string, TrashedClient>;
  tombstones: Record<string, ClientTombstoneEntry>;
  changedRemote: boolean;
} {
  const tombLatestTs = (t?: ClientTombstoneEntry) =>
    t ? Math.max(parseTimestamp(t.deletedAt), parseTimestamp(t.restoredAt)) : 0;

  // 1. Merge client tombstones
  const mergedTombs: Record<string, ClientTombstoneEntry> = {
    ...(params.remoteTombstones || {}),
  };
  for (const [id, locT] of Object.entries(params.localTombstones || {})) {
    const remT = mergedTombs[id];
    const lTs = tombLatestTs(locT);
    const rTs = tombLatestTs(remT);
    if (!remT || lTs > rTs || (lTs === rTs && locT.permanent && !remT.permanent)) {
      mergedTombs[id] = locT;
    }
  }

  // 2. Index active clients by stable ID (preserving existing data without overwriting newer entries)
  const localMap = new Map<string, ClientData>();
  for (const c of params.localClients || []) {
    if (!c?.nombre?.trim()) continue;
    const id = getClientStableId(c);
    localMap.set(id, { ...c, id });
  }
  const remoteMap = new Map<string, ClientData>();
  for (const c of params.remoteClients || []) {
    if (!c?.nombre?.trim()) continue;
    const id = getClientStableId(c);
    remoteMap.set(id, { ...c, id });
  }

  const allIds = new Set<string>([
    ...localMap.keys(),
    ...remoteMap.keys(),
    ...Object.keys(params.localTrashed || {}),
    ...Object.keys(params.remoteTrashed || {}),
    ...Object.keys(mergedTombs),
  ]);

  const mergedClients: ClientData[] = [];
  const mergedTrashed: Record<string, TrashedClient> = {};

  for (const id of allIds) {
    const loc = localMap.get(id);
    const rem = remoteMap.get(id);
    const locTrash = params.localTrashed?.[id];
    const remTrash = params.remoteTrashed?.[id];
    const tomb = mergedTombs[id];

    const locTs = loc ? Math.max(parseTimestamp(loc.updatedAt), parseTimestamp(loc.createdAt)) : 0;
    const remTs = rem ? Math.max(parseTimestamp(rem.updatedAt), parseTimestamp(rem.createdAt)) : 0;
    const activeWinner =
      loc && rem ? (locTs >= remTs ? loc : rem) : loc || rem || null;
    const activeTs = activeWinner
      ? Math.max(parseTimestamp(activeWinner.updatedAt), parseTimestamp(activeWinner.createdAt))
      : 0;

    const tombDelTs = tomb ? parseTimestamp(tomb.deletedAt) : 0;
    const tombResTs = tomb ? parseTimestamp(tomb.restoredAt) : 0;
    const isActivelyDeleted = Boolean(tomb && tombDelTs > tombResTs && tombDelTs >= activeTs);

    if (isActivelyDeleted) {
      if (tomb?.permanent) {
        // Permanently purged -> absent from both active and trash
        continue;
      }
      // Soft-deleted -> keep in Trash indefinitely
      const chosenTrash =
        locTrash && remTrash
          ? parseTimestamp(locTrash.deletedAt) >= parseTimestamp(remTrash.deletedAt)
            ? locTrash
            : remTrash
          : locTrash ||
            remTrash ||
            (activeWinner
              ? { id, client: activeWinner, deletedAt: tomb!.deletedAt }
              : null);
      if (chosenTrash) {
        mergedTrashed[id] = chosenTrash;
      }
      continue;
    }

    if (activeWinner) {
      mergedClients.push(activeWinner);
    } else if (!tomb?.permanent) {
      const chosenTrash =
        locTrash && remTrash
          ? parseTimestamp(locTrash.deletedAt) >= parseTimestamp(remTrash.deletedAt)
            ? locTrash
            : remTrash
          : locTrash || remTrash;
      if (chosenTrash) {
        mergedTrashed[id] = chosenTrash;
      }
    }
  }

  // Sort active clients alphabetically by nombre for clean, scannable presentation
  mergedClients.sort((a, b) =>
    (a.nombre || "").localeCompare(b.nombre || "", "es", { sensitivity: "base" })
  );

  const remoteSig = JSON.stringify({
    c: (params.remoteClients || []).map((c) => [getClientStableId(c), c.nombre, c.ruc, c.contacto, c.telefono, c.updatedAt || ""]).sort(),
    t: Object.keys(params.remoteTrashed || {}).sort(),
    m: Object.keys(params.remoteTombstones || {}).sort().map((k) => [k, params.remoteTombstones[k].deletedAt, params.remoteTombstones[k].permanent, params.remoteTombstones[k].restoredAt]),
  });
  const mergedSig = JSON.stringify({
    c: mergedClients.map((c) => [getClientStableId(c), c.nombre, c.ruc, c.contacto, c.telefono, c.updatedAt || ""]).sort(),
    t: Object.keys(mergedTrashed).sort(),
    m: Object.keys(mergedTombs).sort().map((k) => [k, mergedTombs[k].deletedAt, mergedTombs[k].permanent, mergedTombs[k].restoredAt]),
  });

  return {
    clients: mergedClients,
    trashedClients: mergedTrashed,
    tombstones: mergedTombs,
    changedRemote: remoteSig !== mergedSig,
  };
}

export interface ClientSyncResult {
  status: SyncStatus;
  clients: ClientData[];
  trashedClients: Record<string, TrashedClient>;
  authRequired?: boolean;
  errorMessage?: string;
  meta: SyncMetadata;
}

async function syncClientsStateToDrive(options: {
  accessToken: string | null;
  storage: StorageLike;
  isOnline: boolean;
}): Promise<ClientSyncResult> {
  const { storage, isOnline, accessToken } = options;
  const localClients = readLocalClients(storage);
  const localTrashed = readLocalTrashedClients(storage);
  const localTombs = readLocalClientTombstones(storage);
  let meta = readSyncMetadata(storage);

  if (!isOnline || !accessToken) {
    setClientsSyncDirty(true, storage);
    return {
      status: "pending",
      clients: localClients,
      trashedClients: localTrashed,
      authRequired: !accessToken && isOnline,
      meta,
    };
  }

  try {
    const folder = await getOrCreateDriveFolder(accessToken, meta.driveFolderId);
    meta = writeSyncMetadata(
      {
        driveFolderId: folder.id,
        driveFolderUrl:
          folder.webViewLink ||
          `https://drive.google.com/drive/folders/${folder.id}`,
      },
      storage
    );

    const remoteRes = await getClientsDirectoryFromDrive(accessToken, folder.id);
    const reconciled = reconcileClientsDirectory({
      localClients,
      remoteClients: remoteRes.payload?.clients || [],
      localTrashed,
      remoteTrashed: remoteRes.payload?.trashedClients || {},
      localTombstones: localTombs,
      remoteTombstones: remoteRes.payload?.tombstones || {},
    });

    const payload: DriveClientsPayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      clients: reconciled.clients,
      trashedClients: reconciled.trashedClients,
      tombstones: reconciled.tombstones,
    };

    if (reconciled.changedRemote || !remoteRes.fileId || isClientsSyncDirty(storage)) {
      await saveClientsDirectoryToDrive(
        accessToken,
        folder.id,
        payload,
        remoteRes.fileId
      );
    }

    writeLocalClients(reconciled.clients, storage);
    writeLocalTrashedClients(reconciled.trashedClients, storage);
    writeLocalClientTombstones(reconciled.tombstones, storage);
    setClientsSyncDirty(false, storage);

    return {
      status: readPendingQueue(storage).length > 0 ? "pending" : "synced",
      clients: reconciled.clients,
      trashedClients: reconciled.trashedClients,
      meta,
    };
  } catch (err: any) {
    setClientsSyncDirty(true, storage);
    const isAuthError = err instanceof GoogleApiError && err.isAuthError;
    const isNetError = err instanceof GoogleApiError && err.isNetworkError;
    return {
      status: isNetError ? "pending" : "error",
      clients: localClients,
      trashedClients: localTrashed,
      authRequired: isAuthError,
      errorMessage: err?.message || "No se pudo sincronizar el directorio de clientes con Drive.",
      meta,
    };
  }
}

/**
 * Adds or updates a client in `one_estudio_contactos` and syncs to Google Drive.
 */
export async function upsertClientWithSync(
  client: ClientData,
  options: {
    previousClient?: ClientData | null;
    accessToken: string | null;
    storage?: StorageLike;
    isOnline?: boolean;
  }
): Promise<ClientSyncResult> {
  const storage = options.storage || getDefaultStorage();
  const isOnline =
    options.isOnline !== undefined
      ? options.isOnline
      : typeof navigator === "undefined"
        ? true
        : navigator.onLine;

  const nowIso = new Date().toISOString();
  const prevId = options.previousClient ? getClientStableId(options.previousClient) : null;
  const stableId = prevId || getClientStableId(client);

  const normalized: ClientData = {
    id: stableId,
    nombre: client.nombre.trim(),
    ruc: (client.ruc || "").trim(),
    contacto: (client.contacto || "").trim(),
    telefono: (client.telefono || "").trim(),
    createdAt: options.previousClient?.createdAt || client.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const current = readLocalClients(storage);
  const existingIdx = current.findIndex(
    (c) =>
      getClientStableId(c) === stableId ||
      c.nombre.toLowerCase().trim() === normalized.nombre.toLowerCase()
  );
  const updated = [...current];
  if (existingIdx > -1) {
    updated[existingIdx] = normalized;
  } else {
    updated.unshift(normalized);
  }
  writeLocalClients(updated, storage);

  // If this client was previously in Trash, remove from Trash and mark restored
  const trashed = readLocalTrashedClients(storage);
  if (trashed[stableId]) {
    delete trashed[stableId];
    writeLocalTrashedClients(trashed, storage);
  }
  const tombs = readLocalClientTombstones(storage);
  if (tombs[stableId]) {
    tombs[stableId] = { ...tombs[stableId], restoredAt: nowIso, permanent: false };
    writeLocalClientTombstones(tombs, storage);
  }
  setClientsSyncDirty(true, storage);

  return syncClientsStateToDrive({ accessToken: options.accessToken, storage, isOnline });
}

/**
 * Soft-deletes one or multiple clients (also used by "Vaciar directorio de clientes") into Trash.
 * NEVER touches or modifies historical quotations (`one_hist_checkpoint1`).
 */
export async function moveClientsToTrashWithSync(
  clientsToTrash: ClientData[],
  options: {
    accessToken: string | null;
    storage?: StorageLike;
    isOnline?: boolean;
  }
): Promise<ClientSyncResult> {
  const storage = options.storage || getDefaultStorage();
  const isOnline =
    options.isOnline !== undefined
      ? options.isOnline
      : typeof navigator === "undefined"
        ? true
        : navigator.onLine;

  const idsToRemove = new Set<string>();
  const trashed = readLocalTrashedClients(storage);
  const tombs = readLocalClientTombstones(storage);

  for (const c of clientsToTrash) {
    if (!c?.nombre?.trim()) continue;
    const id = getClientStableId(c);
    const prevTomb = tombs[id];
    const minDelMs = Math.max(
      Date.now(),
      parseTimestamp(c.updatedAt) + 1,
      parseTimestamp(prevTomb?.deletedAt) + 1,
      parseTimestamp(prevTomb?.restoredAt) + 1
    );
    const deletedAt = new Date(minDelMs).toISOString();
    idsToRemove.add(id);
    trashed[id] = {
      id,
      client: { ...c, id },
      deletedAt,
    };
    tombs[id] = {
      id,
      deletedAt,
      permanent: false,
    };
  }

  const remaining = readLocalClients(storage).filter(
    (c) => !idsToRemove.has(getClientStableId(c))
  );
  writeLocalClients(remaining, storage);
  writeLocalTrashedClients(trashed, storage);
  writeLocalClientTombstones(tombs, storage);
  setClientsSyncDirty(true, storage);

  return syncClientsStateToDrive({ accessToken: options.accessToken, storage, isOnline });
}

/**
 * Restores a single client from Trash back into `one_estudio_contactos` with all original fields.
 */
export async function restoreClientFromTrashWithSync(
  clientId: string,
  options: {
    accessToken: string | null;
    storage?: StorageLike;
    isOnline?: boolean;
  }
): Promise<ClientSyncResult & { restoredClient: ClientData | null }> {
  const storage = options.storage || getDefaultStorage();
  const isOnline =
    options.isOnline !== undefined
      ? options.isOnline
      : typeof navigator === "undefined"
        ? true
        : navigator.onLine;

  const trashed = readLocalTrashedClients(storage);
  const entry = trashed[clientId];
  if (!entry) {
    return {
      status: "error",
      clients: readLocalClients(storage),
      trashedClients: trashed,
      restoredClient: null,
      errorMessage: "No se encontró el cliente en la papelera.",
      meta: readSyncMetadata(storage),
    };
  }

  const minRestoreMs = Math.max(Date.now(), parseTimestamp(entry.deletedAt) + 1);
  const restoredAt = new Date(minRestoreMs).toISOString();
  const restoredClient: ClientData = {
    ...entry.client,
    id: clientId,
    updatedAt: restoredAt,
  };

  delete trashed[clientId];
  writeLocalTrashedClients(trashed, storage);

  const current = readLocalClients(storage).filter(
    (c) => getClientStableId(c) !== clientId
  );
  writeLocalClients([restoredClient, ...current], storage);

  const tombs = readLocalClientTombstones(storage);
  tombs[clientId] = {
    id: clientId,
    deletedAt: entry.deletedAt,
    restoredAt,
    permanent: false,
  };
  writeLocalClientTombstones(tombs, storage);
  setClientsSyncDirty(true, storage);

  const synced = await syncClientsStateToDrive({
    accessToken: options.accessToken,
    storage,
    isOnline,
  });
  return { ...synced, restoredClient };
}

/**
 * Permanently deletes a single client from Trash with a permanent tombstone so it never reappears.
 */
export async function permanentlyDeleteClientFromTrashWithSync(
  clientId: string,
  options: {
    accessToken: string | null;
    storage?: StorageLike;
    isOnline?: boolean;
  }
): Promise<ClientSyncResult> {
  const storage = options.storage || getDefaultStorage();
  const isOnline =
    options.isOnline !== undefined
      ? options.isOnline
      : typeof navigator === "undefined"
        ? true
        : navigator.onLine;

  const trashed = readLocalTrashedClients(storage);
  const tombs = readLocalClientTombstones(storage);
  const prevTomb = tombs[clientId];
  const minPurgeMs = Math.max(
    Date.now(),
    parseTimestamp(trashed[clientId]?.deletedAt) + 1,
    parseTimestamp(prevTomb?.deletedAt) + 1,
    parseTimestamp(prevTomb?.restoredAt) + 1
  );
  const purgedAt = new Date(minPurgeMs).toISOString();
  delete trashed[clientId];
  writeLocalTrashedClients(trashed, storage);

  tombs[clientId] = {
    id: clientId,
    deletedAt: purgedAt,
    permanent: true,
  };
  writeLocalClientTombstones(tombs, storage);
  setClientsSyncDirty(true, storage);

  return syncClientsStateToDrive({ accessToken: options.accessToken, storage, isOnline });
}

/**
 * Permanently empties the entire Trash (both quotations and clients, or a single category)
 * and synchronizes permanent tombstones so purged items never reappear on other devices.
 */
export async function emptyTrashWithSync(options: {
  scope?: "all" | "quotes" | "clients";
  accessToken: string | null;
  storage?: StorageLike;
  isOnline?: boolean;
}): Promise<{
  status: SyncStatus;
  purgedQuotesCount: number;
  purgedClientsCount: number;
  trashedQuotes: Record<string, TrashedQuote>;
  trashedClients: Record<string, TrashedClient>;
  authRequired?: boolean;
  errorMessage?: string;
  meta: SyncMetadata;
}> {
  const storage = options.storage || getDefaultStorage();
  const isOnline =
    options.isOnline !== undefined
      ? options.isOnline
      : typeof navigator === "undefined"
        ? true
        : navigator.onLine;
  const scope = options.scope || "all";
  let trashedQuotes = readLocalTrashedQuotes(storage);
  let trashedClients = readLocalTrashedClients(storage);
  const quoteIds = scope === "clients" ? [] : Object.keys(trashedQuotes);
  const clientIds = scope === "quotes" ? [] : Object.keys(trashedClients);

  // Compute monotonic purgedAt strictly above all trashed / tombstone timestamps
  const existingQuoteTombs = readLocalTombstones(storage);
  const existingClientTombs = readLocalClientTombstones(storage);
  let maxPrevMs = Date.now();
  for (const id of quoteIds) {
    maxPrevMs = Math.max(
      maxPrevMs,
      parseTimestamp(trashedQuotes[id]?.deletedAt) + 1,
      parseTimestamp(trashedQuotes[id]?.quote?.updatedAt) + 1,
      parseTimestamp(existingQuoteTombs[id]?.deletedAt) + 1,
      parseTimestamp(existingQuoteTombs[id]?.restoredAt) + 1
    );
  }
  for (const id of clientIds) {
    maxPrevMs = Math.max(
      maxPrevMs,
      parseTimestamp(trashedClients[id]?.deletedAt) + 1,
      parseTimestamp(trashedClients[id]?.client?.updatedAt) + 1,
      parseTimestamp(existingClientTombs[id]?.deletedAt) + 1,
      parseTimestamp(existingClientTombs[id]?.restoredAt) + 1
    );
  }
  const purgedAt = new Date(maxPrevMs).toISOString();

  // 1. Purge quotes locally + set permanent tombstones
  if (quoteIds.length > 0) {
    const tombs = { ...existingQuoteTombs };
    for (const id of quoteIds) {
      tombs[id] = {
        id,
        deletedAt: purgedAt,
        driveFileId: trashedQuotes[id]?.quote?.driveFileId,
        permanent: true,
      };
      enqueuePendingOperation({ id, action: "purge", timestamp: purgedAt }, storage);
    }
    trashedQuotes = {};
    writeLocalTrashedQuotes(trashedQuotes, storage);
    writeLocalTombstones(tombs, storage);
  }

  // 2. Purge clients locally + set permanent tombstones
  if (clientIds.length > 0) {
    const cTombs = { ...existingClientTombs };
    for (const id of clientIds) {
      cTombs[id] = {
        id,
        deletedAt: purgedAt,
        permanent: true,
      };
    }
    trashedClients = {};
    writeLocalTrashedClients(trashedClients, storage);
    writeLocalClientTombstones(cTombs, storage);
    setClientsSyncDirty(true, storage);
  }

  let meta = readSyncMetadata(storage);

  if (!isOnline || !options.accessToken) {
    return {
      status: "pending",
      purgedQuotesCount: quoteIds.length,
      purgedClientsCount: clientIds.length,
      trashedQuotes,
      trashedClients,
      authRequired: !options.accessToken && isOnline,
      meta,
    };
  }

  try {
    const folder = await getOrCreateDriveFolder(
      options.accessToken,
      meta.driveFolderId
    );
    meta = writeSyncMetadata(
      {
        driveFolderId: folder.id,
        driveFolderUrl:
          folder.webViewLink ||
          `https://drive.google.com/drive/folders/${folder.id}`,
      },
      storage
    );

    if (quoteIds.length > 0) {
      const [remoteTrashRes, remoteTombRes] = await Promise.all([
        getTrashedQuotesFromDrive(options.accessToken, folder.id),
        getTombstonesFromDrive(options.accessToken, folder.id),
      ]);
      const nextTrash = { ...remoteTrashRes.trashedQuotes };
      const nextTombs = { ...remoteTombRes.tombstones };
      for (const id of quoteIds) {
        delete nextTrash[id];
        nextTombs[id] = { id, deletedAt: purgedAt, permanent: true };
        removePendingOperation(id, storage);
      }
      await saveTrashedQuotesToDrive(
        options.accessToken,
        folder.id,
        nextTrash,
        remoteTrashRes.fileId
      );
      await saveTombstonesToDrive(
        options.accessToken,
        folder.id,
        nextTombs,
        remoteTombRes.fileId
      );
      trashedQuotes = nextTrash;
      writeLocalTrashedQuotes(nextTrash, storage);
      writeLocalTombstones(nextTombs, storage);
    }

    if (clientIds.length > 0) {
      const cRes = await syncClientsStateToDrive({
        accessToken: options.accessToken,
        storage,
        isOnline,
      });
      trashedClients = cRes.trashedClients;
    }

    meta = writeSyncMetadata({ lastSyncedAt: new Date().toISOString() }, storage);

    return {
      status: readPendingQueue(storage).length > 0 ? "pending" : "synced",
      purgedQuotesCount: quoteIds.length,
      purgedClientsCount: clientIds.length,
      trashedQuotes,
      trashedClients,
      meta,
    };
  } catch (err: any) {
    const isAuthError = err instanceof GoogleApiError && err.isAuthError;
    const isNetError = err instanceof GoogleApiError && err.isNetworkError;
    return {
      status: isNetError ? "pending" : "error",
      purgedQuotesCount: quoteIds.length,
      purgedClientsCount: clientIds.length,
      trashedQuotes,
      trashedClients,
      authRequired: isAuthError,
      errorMessage: err?.message || "No se pudo vaciar la papelera en Google Drive.",
      meta,
    };
  }
}

export interface FullSyncResult {
  status: SyncStatus;
  mergedQuotes: Cotizacion[];
  trashedQuotes: Record<string, TrashedQuote>;
  clients: ClientData[];
  trashedClients: Record<string, TrashedClient>;
  uploaded: number;
  downloaded: number;
  deleted: number;
  conflicts: SyncConflict[];
  sheetsWarning?: string;
  errorMessage?: string;
  authRequired?: boolean;
  meta: SyncMetadata;
}

/**
 * Full bidirectional synchronization between local cache/queue and Google Drive (primary) + Google Sheets (index).
 * Never erases local quotes when a download or network call fails.
 */
export async function syncAllWithCloud(options: {
  accessToken: string | null;
  storage?: StorageLike;
  isOnline?: boolean;
}): Promise<FullSyncResult> {
  const storage = options.storage || getDefaultStorage();
  const isOnline =
    options.isOnline !== undefined
      ? options.isOnline
      : typeof navigator === "undefined"
        ? true
        : navigator.onLine;

  const localQuotes = readLocalQuotes(storage);
  const localTombstones = readLocalTombstones(storage);
  const localTrashedQuotes = readLocalTrashedQuotes(storage);
  const localClients = readLocalClients(storage);
  const localTrashedClients = readLocalTrashedClients(storage);
  const localClientTombstones = readLocalClientTombstones(storage);
  const pendingQueue = readPendingQueue(storage);
  const clientsDirty = isClientsSyncDirty(storage);
  let meta = readSyncMetadata(storage);

  if (!isOnline) {
    return {
      status: pendingQueue.length > 0 || clientsDirty ? "pending" : "error",
      mergedQuotes: localQuotes,
      trashedQuotes: localTrashedQuotes,
      clients: localClients,
      trashedClients: localTrashedClients,
      uploaded: 0,
      downloaded: 0,
      deleted: 0,
      conflicts: [],
      errorMessage: "Sin conexión a internet. Trabajando con la copia local.",
      meta,
    };
  }

  if (!options.accessToken) {
    return {
      status: pendingQueue.length > 0 || clientsDirty ? "pending" : "error",
      mergedQuotes: localQuotes,
      trashedQuotes: localTrashedQuotes,
      clients: localClients,
      trashedClients: localTrashedClients,
      uploaded: 0,
      downloaded: 0,
      deleted: 0,
      conflicts: [],
      authRequired: true,
      errorMessage:
        "Autorización de Google requerida para sincronizar con Drive y Sheets.",
      meta,
    };
  }

  try {
    // 1. Ensure canonical Drive folder
    const folder = await getOrCreateDriveFolder(
      options.accessToken,
      meta.driveFolderId
    );
    meta = writeSyncMetadata(
      {
        driveFolderId: folder.id,
        driveFolderUrl:
          folder.webViewLink ||
          `https://drive.google.com/drive/folders/${folder.id}`,
      },
      storage
    );

    // 2. Download all remote quotes, tombstones, trashed quotes & clients directory (paginated >100)
    // If this throws, we exit to catch WITHOUT touching localQuotes or localClients!
    const {
      quotes: remoteQuotes,
      tombstones: remoteTombstones,
      trashedQuotes: remoteTrashedQuotes,
      clientsDirectory: remoteClientsDir,
      failedFiles,
    } = await listQuotesFromDrive(options.accessToken, folder.id);

    // 3. Reconcile local + remote + pending queue + tombstones
    const reconciled = reconcileQuotesAndTombstones({
      localQuotes,
      remoteQuotes,
      localTombstones,
      remoteTombstones,
      pendingQueue,
    });

    const remoteIds = new Set(remoteQuotes.map((q) => q.id));
    const localIds = new Set(localQuotes.map((q) => q.id));

    let uploaded = 0;
    let deleted = 0;
    const syncedQuotesMap = new Map<string, Cotizacion>(
      reconciled.mergedQuotes.map((q) => [q.id, q])
    );
    const conflictIds = new Set(reconciled.conflicts.map((c) => c.quoteId));

    // 4. Push pending deletes / purges to Drive
    const succeededPendingIds = new Set<string>();
    for (const del of reconciled.toDeleteFromDrive) {
      await deleteQuoteFromDrive(
        options.accessToken,
        folder.id,
        del.id,
        del.driveFileId,
        del.deletedAt,
        del.permanent
      );
      deleted++;
      succeededPendingIds.add(del.id);
    }

    // 5. Push local-only or newer local quotes (including restored quotes) to Drive
    const uploadedQuotes: Cotizacion[] = [];
    for (const quoteToUpload of reconciled.toUploadToDrive) {
      const savedFile = await saveQuoteToDrive(
        options.accessToken,
        folder.id,
        quoteToUpload
      );
      const syncedAt = new Date().toISOString();
      const confirmed: Cotizacion = {
        ...quoteToUpload,
        driveFileId: savedFile.id,
        driveWebViewLink:
          savedFile.webViewLink || quoteToUpload.driveWebViewLink,
        syncState: "synced",
        lastSyncedAt: syncedAt,
      };
      syncedQuotesMap.set(confirmed.id, confirmed);
      uploadedQuotes.push(confirmed);
      uploaded++;
      succeededPendingIds.add(confirmed.id);
    }

    // 6. Persist merged tombstones to Drive if local had newer tombstones or restores
    if (reconciled.tombstonesChanged) {
      await saveTombstonesToDrive(
        options.accessToken,
        folder.id,
        reconciled.mergedTombstones
      );
    }

    // Count newly downloaded remote quotes
    let downloaded = 0;
    for (const q of syncedQuotesMap.values()) {
      if (remoteIds.has(q.id) && !localIds.has(q.id)) {
        downloaded++;
      }
    }

    // 7. Reconcile trashed quotations (Trash persists indefinitely until permanently purged)
    const finalMerged = Array.from(syncedQuotesMap.values()).sort((a, b) => {
      const dateA = parseTimestamp(a.createdAt || a.updatedAt);
      const dateB = parseTimestamp(b.createdAt || b.updatedAt);
      return dateB - dateA;
    });

    const mergedTrashRes = mergeTrashedQuotes({
      localTrashed: localTrashedQuotes,
      remoteTrashed: remoteTrashedQuotes,
      activeQuotes: finalMerged,
      tombstones: reconciled.mergedTombstones,
    });

    if (mergedTrashRes.changed) {
      await saveTrashedQuotesToDrive(
        options.accessToken,
        folder.id,
        mergedTrashRes.merged
      );
    }

    // 8. Reconcile client directory + client trash + client tombstones (never alters historical quotes!)
    const reconciledClients = reconcileClientsDirectory({
      localClients,
      remoteClients: remoteClientsDir?.clients || [],
      localTrashed: localTrashedClients,
      remoteTrashed: remoteClientsDir?.trashedClients || {},
      localTombstones: localClientTombstones,
      remoteTombstones: remoteClientsDir?.tombstones || {},
    });

    const hasAnyClientData =
      reconciledClients.clients.length > 0 ||
      Object.keys(reconciledClients.trashedClients).length > 0 ||
      Object.keys(reconciledClients.tombstones).length > 0;

    if (
      reconciledClients.changedRemote ||
      clientsDirty ||
      (!remoteClientsDir && hasAnyClientData)
    ) {
      const clientsPayload: DriveClientsPayload = {
        version: 1,
        updatedAt: new Date().toISOString(),
        clients: reconciledClients.clients,
        trashedClients: reconciledClients.trashedClients,
        tombstones: reconciledClients.tombstones,
      };
      await saveClientsDirectoryToDrive(
        options.accessToken,
        folder.id,
        clientsPayload
      );
    }

    // 9. Persist reconciled state locally
    writeLocalQuotes(finalMerged, storage);
    writeLocalTombstones(reconciled.mergedTombstones, storage);
    writeLocalTrashedQuotes(mergedTrashRes.merged, storage);
    writeLocalClients(reconciledClients.clients, storage);
    writeLocalTrashedClients(reconciledClients.trashedClients, storage);
    writeLocalClientTombstones(reconciledClients.tombstones, storage);
    setClientsSyncDirty(false, storage);

    // Clear all non-conflicting pending operations that succeeded
    const remainingPending = pendingQueue.filter((op) => {
      if (conflictIds.has(op.id)) return true;
      if (succeededPendingIds.has(op.id)) return false;
      return false;
    });
    writePendingQueue(remainingPending, storage);

    const syncedAt = new Date().toISOString();
    meta = writeSyncMetadata({ lastSyncedAt: syncedAt }, storage);

    // 10. Keep Google Sheets index coherent (SECONDARY — non-fatal if Sheets fails)
    let sheetsWarning: string | undefined;
    try {
      const sheetInfo = await getOrCreateIndexSpreadsheet(
        options.accessToken,
        folder.id,
        meta.spreadsheetId
      );
      meta = writeSyncMetadata(
        {
          spreadsheetId: sheetInfo.spreadsheetId,
          spreadsheetUrl: sheetInfo.webViewLink,
        },
        storage
      );

      for (const del of reconciled.toDeleteFromDrive) {
        await deleteQuoteRowInSheet(
          sheetInfo.spreadsheetId,
          options.accessToken,
          del.id,
          { sheetName: sheetInfo.sheetName, sheetId: sheetInfo.sheetId }
        );
      }
      for (const up of uploadedQuotes) {
        await upsertQuoteRowInSheet(
          sheetInfo.spreadsheetId,
          options.accessToken,
          up,
          { sheetName: sheetInfo.sheetName, sheetId: sheetInfo.sheetId }
        );
      }
    } catch (sheetErr: any) {
      sheetsWarning = `Drive sincronizado correctamente, pero el índice de Sheets dio aviso: ${sheetErr?.message || "Error de Sheets"}`;
    }

    const finalStatus: SyncStatus =
      reconciled.conflicts.length > 0 || remainingPending.length > 0
        ? "pending"
        : failedFiles.length > 0
          ? "error"
          : "synced";

    return {
      status: finalStatus,
      mergedQuotes: finalMerged,
      trashedQuotes: mergedTrashRes.merged,
      clients: reconciledClients.clients,
      trashedClients: reconciledClients.trashedClients,
      uploaded,
      downloaded,
      deleted,
      conflicts: reconciled.conflicts,
      sheetsWarning,
      errorMessage:
        failedFiles.length > 0
          ? `No se pudieron descargar ${failedFiles.length} archivo(s) de Drive: ${failedFiles.slice(0, 3).join(", ")}`
          : undefined,
      meta,
    };
  } catch (err: any) {
    // CRITICAL: Local quotes and local clients are NEVER deleted or cleared on failure!
    const isAuthError = err instanceof GoogleApiError && err.isAuthError;
    const isNetError = err instanceof GoogleApiError && err.isNetworkError;
    return {
      status: isNetError && (pendingQueue.length > 0 || clientsDirty) ? "pending" : "error",
      mergedQuotes: localQuotes,
      trashedQuotes: localTrashedQuotes,
      clients: localClients,
      trashedClients: localTrashedClients,
      uploaded: 0,
      downloaded: 0,
      deleted: 0,
      conflicts: [],
      authRequired: isAuthError,
      errorMessage:
        err?.message || "Error al sincronizar con Google Drive.",
      meta,
    };
  }
}

/**
 * Rebuilds the entire Google Sheets index from the canonical Google Drive files.
 */
export async function rebuildSheetsFromDrive(
  accessToken: string,
  storage: StorageLike = getDefaultStorage()
): Promise<{ rowCount: number; spreadsheetUrl: string; meta: SyncMetadata }> {
  let meta = readSyncMetadata(storage);
  const folder = await getOrCreateDriveFolder(accessToken, meta.driveFolderId);
  const { quotes } = await listQuotesFromDrive(accessToken, folder.id);
  const sheetInfo = await getOrCreateIndexSpreadsheet(
    accessToken,
    folder.id,
    meta.spreadsheetId
  );

  const { rowCount } = await rebuildSheetIndexFromDrive(
    sheetInfo.spreadsheetId,
    accessToken,
    quotes,
    sheetInfo.sheetName
  );

  meta = writeSyncMetadata(
    {
      driveFolderId: folder.id,
      driveFolderUrl:
        folder.webViewLink ||
        `https://drive.google.com/drive/folders/${folder.id}`,
      spreadsheetId: sheetInfo.spreadsheetId,
      spreadsheetUrl: sheetInfo.webViewLink,
      lastSyncedAt: new Date().toISOString(),
    },
    storage
  );

  return {
    rowCount,
    spreadsheetUrl: sheetInfo.webViewLink,
    meta,
  };
}

// ============================================================================
// SAFE MIGRATION ENGINE (Firestore + Local + Server -> Google Drive + Sheets)
// ============================================================================

export type MigrationSourceName = "local" | "firestore" | "server" | "drive";

export interface MigrationDifference {
  id: string;
  sources: MigrationSourceName[];
  winnerSource: MigrationSourceName;
  summary: string;
}

export interface MigrationAnalysis {
  counts: Record<MigrationSourceName, number>;
  duplicateIds: string[];
  differences: MigrationDifference[];
  toImportToDrive: Cotizacion[];
  skippedOlderThanDrive: number;
  expectedFinalQuotes: Cotizacion[];
  expectedTotalIds: string[];
  rawSources: Record<MigrationSourceName, Cotizacion[]>;
  // Client directory migration summary (non-destructive)
  clientCounts: {
    local: number;
    firestore: number;
    drive: number;
  };
  clientDuplicateIds: string[];
  expectedFinalClients: ClientData[];
  expectedClientIds: string[];
  clientsToImportCount: number;
  rawClientSources: {
    local: ClientData[];
    firestore: ClientData[];
    drive: ClientData[];
  };
}

function quoteContentSignature(q: Cotizacion): string {
  return JSON.stringify({
    cliente: q.cliente?.nombre || "",
    ruc: q.cliente?.ruc || "",
    proyecto: q.proyecto || "",
    total: Number((q.total || 0).toFixed(2)),
    itemsCount: (q.items || []).length,
    status: q.status || "pendiente",
    observaciones: q.observaciones || "",
  });
}

function clientCompletenessScore(c: ClientData): number {
  let score = 0;
  if (c.nombre?.trim()) score += 1;
  if (c.ruc?.trim()) score += 2;
  if (c.contacto?.trim()) score += 1;
  if (c.telefono?.trim()) score += 1;
  return score;
}

/**
 * Analyzes all existing data sources (quotations AND clients) prior to migrating to Google Drive + Sheets.
 * Identifies duplicates and content differences, and picks the newest/most-complete record per ID
 * without ever overwriting newer information in Drive or dropping any local record.
 */
export function analyzeMigrationSources(sources: {
  localQuotes: Cotizacion[];
  firestoreQuotes: Cotizacion[];
  serverQuotes: Cotizacion[];
  driveQuotes: Cotizacion[];
  tombstones?: Record<string, TombstoneEntry>;
  localClients?: ClientData[];
  firestoreClients?: ClientData[];
  driveClients?: ClientData[];
  clientTombstones?: Record<string, ClientTombstoneEntry>;
}): MigrationAnalysis {
  const tombstones = sources.tombstones || {};
  const entriesById = new Map<
    string,
    Array<{ source: MigrationSourceName; quote: Cotizacion }>
  >();

  const register = (source: MigrationSourceName, list: Cotizacion[]) => {
    for (const q of list) {
      if (!q?.id) continue;
      const arr = entriesById.get(q.id) || [];
      arr.push({ source, quote: q });
      entriesById.set(q.id, arr);
    }
  };

  register("drive", sources.driveQuotes);
  register("firestore", sources.firestoreQuotes);
  register("local", sources.localQuotes);
  register("server", sources.serverQuotes);

  const duplicateIds: string[] = [];
  const differences: MigrationDifference[] = [];
  const toImportToDrive: Cotizacion[] = [];
  const expectedFinalQuotes: Cotizacion[] = [];
  let skippedOlderThanDrive = 0;

  for (const [id, candidates] of entriesById.entries()) {
    const tomb = tombstones[id];
    const tombDelTs = tomb ? parseTimestamp(tomb.deletedAt) : 0;
    const tombResTs = tomb ? parseTimestamp(tomb.restoredAt) : 0;
    const tombActive = Boolean(tomb && tombDelTs > tombResTs);

    if (candidates.length > 1) {
      duplicateIds.push(id);
    }

    // Choose winner with highest modification timestamp (prefer Drive on exact tie)
    let winner = candidates[0];
    let earliestCreatedAt = winner.quote.createdAt;
    const driveCandidate = candidates.find((c) => c.source === "drive");

    for (const c of candidates) {
      if (
        c.quote.createdAt &&
        (!earliestCreatedAt ||
          parseTimestamp(c.quote.createdAt) < parseTimestamp(earliestCreatedAt))
      ) {
        earliestCreatedAt = c.quote.createdAt;
      }

      const cTs = getQuoteModTimestamp(c.quote);
      const wTs = getQuoteModTimestamp(winner.quote);
      if (cTs > wTs) {
        winner = c;
      }
    }

    // Skip if suppressed by a newer active tombstone
    if (tombActive && tombDelTs >= getQuoteModTimestamp(winner.quote)) {
      continue;
    }

    // Detect content differences across duplicate sources
    if (candidates.length > 1) {
      const signatures = new Set(
        candidates.map((c) => quoteContentSignature(c.quote))
      );
      if (signatures.size > 1) {
        differences.push({
          id,
          sources: candidates.map((c) => c.source),
          winnerSource: winner.source,
          summary: `Diferencias en contenido entre ${candidates.map((c) => c.source).join(", ")}. Se conserva versión más reciente (${winner.source}).`,
        });
      }
    }

    const normalizedWinner: Cotizacion = {
      ...winner.quote,
      createdAt:
        earliestCreatedAt ||
        winner.quote.createdAt ||
        winner.quote.updatedAt ||
        new Date().toISOString(),
      updatedAt:
        winner.quote.updatedAt ||
        winner.quote.createdAt ||
        new Date().toISOString(),
      driveFileId: driveCandidate?.quote.driveFileId || winner.quote.driveFileId,
      driveWebViewLink:
        driveCandidate?.quote.driveWebViewLink || winner.quote.driveWebViewLink,
    };

    expectedFinalQuotes.push(normalizedWinner);

    if (!driveCandidate) {
      toImportToDrive.push(normalizedWinner);
    } else {
      const driveTs = getQuoteModTimestamp(driveCandidate.quote);
      const winnerTs = getQuoteModTimestamp(normalizedWinner);
      const sameSig =
        quoteContentSignature(driveCandidate.quote) ===
        quoteContentSignature(normalizedWinner);

      if (winner.source !== "drive" && winnerTs > driveTs && !sameSig) {
        toImportToDrive.push(normalizedWinner);
      } else {
        skippedOlderThanDrive++;
      }
    }
  }

  expectedFinalQuotes.sort((a, b) => {
    return (
      parseTimestamp(b.createdAt || b.updatedAt) -
      parseTimestamp(a.createdAt || a.updatedAt)
    );
  });

  // --- Analyze Client Directory sources (non-destructive merge) ---
  const localClients = sources.localClients || [];
  const firestoreClients = sources.firestoreClients || [];
  const driveClients = sources.driveClients || [];
  const clientTombstones = sources.clientTombstones || {};

  const clientEntriesById = new Map<
    string,
    Array<{ source: "local" | "firestore" | "drive"; client: ClientData }>
  >();

  const registerClients = (
    source: "local" | "firestore" | "drive",
    list: ClientData[]
  ) => {
    for (const c of list) {
      if (!c?.nombre?.trim()) continue;
      const id = getClientStableId(c);
      const arr = clientEntriesById.get(id) || [];
      arr.push({ source, client: { ...c, id } });
      clientEntriesById.set(id, arr);
    }
  };

  registerClients("drive", driveClients);
  registerClients("firestore", firestoreClients);
  registerClients("local", localClients);

  const clientDuplicateIds: string[] = [];
  const expectedFinalClients: ClientData[] = [];
  let clientsToImportCount = 0;

  for (const [id, candidates] of clientEntriesById.entries()) {
    if (candidates.length > 1) {
      clientDuplicateIds.push(id);
    }

    // Pick winner by newest timestamp, falling back to highest field completeness so no info is lost
    let winner = candidates[0];
    const driveCand = candidates.find((c) => c.source === "drive");

    for (const c of candidates) {
      const cTs = Math.max(parseTimestamp(c.client.updatedAt), parseTimestamp(c.client.createdAt));
      const wTs = Math.max(parseTimestamp(winner.client.updatedAt), parseTimestamp(winner.client.createdAt));
      if (cTs > wTs) {
        winner = c;
      } else if (cTs === wTs && clientCompletenessScore(c.client) > clientCompletenessScore(winner.client)) {
        winner = c;
      }
    }

    const cTomb = clientTombstones[id];
    const cTombDelTs = cTomb ? parseTimestamp(cTomb.deletedAt) : 0;
    const cTombResTs = cTomb ? parseTimestamp(cTomb.restoredAt) : 0;
    const winnerTs = Math.max(parseTimestamp(winner.client.updatedAt), parseTimestamp(winner.client.createdAt));
    if (cTomb && cTombDelTs > cTombResTs && cTombDelTs >= winnerTs) {
      continue;
    }

    // Merge non-empty fallback fields from other candidates without losing newer winner values
    const mergedClient: ClientData = {
      id,
      nombre: winner.client.nombre,
      ruc: winner.client.ruc || candidates.find((c) => c.client.ruc)?.client.ruc || "",
      contacto:
        winner.client.contacto || candidates.find((c) => c.client.contacto)?.client.contacto || "",
      telefono:
        winner.client.telefono || candidates.find((c) => c.client.telefono)?.client.telefono || "",
      createdAt:
        winner.client.createdAt ||
        candidates.find((c) => c.client.createdAt)?.client.createdAt ||
        new Date().toISOString(),
      updatedAt: winner.client.updatedAt || new Date().toISOString(),
    };

    expectedFinalClients.push(mergedClient);

    if (!driveCand) {
      clientsToImportCount++;
    } else {
      const changedVsDrive =
        driveCand.client.nombre !== mergedClient.nombre ||
        driveCand.client.ruc !== mergedClient.ruc ||
        driveCand.client.contacto !== mergedClient.contacto ||
        driveCand.client.telefono !== mergedClient.telefono;
      if (changedVsDrive) {
        clientsToImportCount++;
      }
    }
  }

  expectedFinalClients.sort((a, b) =>
    (a.nombre || "").localeCompare(b.nombre || "", "es", { sensitivity: "base" })
  );

  return {
    counts: {
      local: sources.localQuotes.length,
      firestore: sources.firestoreQuotes.length,
      server: sources.serverQuotes.length,
      drive: sources.driveQuotes.length,
    },
    duplicateIds,
    differences,
    toImportToDrive,
    skippedOlderThanDrive,
    expectedFinalQuotes,
    expectedTotalIds: expectedFinalQuotes.map((q) => q.id).sort(),
    rawSources: {
      local: sources.localQuotes,
      firestore: sources.firestoreQuotes,
      server: sources.serverQuotes,
      drive: sources.driveQuotes,
    },
    clientCounts: {
      local: localClients.length,
      firestore: firestoreClients.length,
      drive: driveClients.length,
    },
    clientDuplicateIds,
    expectedFinalClients,
    expectedClientIds: expectedFinalClients.map((c) => getClientStableId(c)).sort(),
    clientsToImportCount,
    rawClientSources: {
      local: localClients,
      firestore: firestoreClients,
      drive: driveClients,
    },
  };
}

export interface MigrationExecutionResult {
  importedCount: number;
  validated: boolean;
  expectedCount: number;
  actualDriveCount: number;
  missingIds: string[];
  // Client directory verification
  importedClientsCount: number;
  clientsValidated: boolean;
  expectedClientsCount: number;
  actualDriveClientsCount: number;
  missingClientIds: string[];
  finalClients: ClientData[];
  safetySnapshotCreatedAt?: string;
  sheetsRowCount: number;
  sheetsWarning?: string;
  driveFolderUrl: string;
  spreadsheetUrl?: string;
  finalQuotes: Cotizacion[];
  meta: SyncMetadata;
}

/**
 * Executes a non-destructive migration of BOTH quotations and client directory to Google Drive + Sheets
 * and validates record counts & IDs afterward.
 * Creates/verifies a local safety snapshot first. Legacy sources (Firestore / Server) are NEVER modified or deleted.
 */
export async function executeMigrationToDrive(params: {
  accessToken: string;
  analysis: MigrationAnalysis;
  storage?: StorageLike;
  onProgress?: (current: number, total: number, quoteId: string) => void;
}): Promise<MigrationExecutionResult> {
  const storage = params.storage || getDefaultStorage();
  let meta = readSyncMetadata(storage);

  // 0. Guarantee a verifiable local safety snapshot before touching persistence
  const snapshot = ensureLocalSafetySnapshot(storage);

  const folder = await getOrCreateDriveFolder(
    params.accessToken,
    meta.driveFolderId
  );
  const driveFolderUrl =
    folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;

  // 1. Upload only missing or strictly newer quotes to Drive
  let importedCount = 0;
  const total = params.analysis.toImportToDrive.length;
  for (let i = 0; i < total; i++) {
    const q = params.analysis.toImportToDrive[i];
    if (params.onProgress) params.onProgress(i + 1, total, q.id);
    await saveQuoteToDrive(params.accessToken, folder.id, q);
    importedCount++;
  }

  // 2. Upload merged client directory to Drive (non-destructive; preserves trashed clients & tombstones)
  let importedClientsCount = 0;
  if (params.analysis.expectedFinalClients.length > 0) {
    const remoteClientsRes = await getClientsDirectoryFromDrive(
      params.accessToken,
      folder.id
    );
    const localTrashedClients = readLocalTrashedClients(storage);
    const localClientTombs = readLocalClientTombstones(storage);
    const reconciledClients = reconcileClientsDirectory({
      localClients: params.analysis.expectedFinalClients,
      remoteClients: remoteClientsRes.payload?.clients || [],
      localTrashed: localTrashedClients,
      remoteTrashed: remoteClientsRes.payload?.trashedClients || {},
      localTombstones: localClientTombs,
      remoteTombstones: remoteClientsRes.payload?.tombstones || {},
    });

    const clientsPayload: DriveClientsPayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      clients: reconciledClients.clients,
      trashedClients: reconciledClients.trashedClients,
      tombstones: reconciledClients.tombstones,
    };

    await saveClientsDirectoryToDrive(
      params.accessToken,
      folder.id,
      clientsPayload,
      remoteClientsRes.fileId
    );
    importedClientsCount = params.analysis.clientsToImportCount;
  }

  // 3. Post-migration integrity verification: read back BOTH quotes AND clients from Drive
  const { quotes: verifiedDriveQuotes, clientsDirectory: verifiedClientsDir } =
    await listQuotesFromDrive(params.accessToken, folder.id);

  const actualIds = new Set(verifiedDriveQuotes.map((q) => q.id));
  const missingIds = params.analysis.expectedTotalIds.filter(
    (id) => !actualIds.has(id)
  );
  const validated = missingIds.length === 0;

  const verifiedDriveClients = verifiedClientsDir?.clients || [];
  const actualClientIds = new Set(
    verifiedDriveClients.map((c) => getClientStableId(c))
  );
  const missingClientIds = params.analysis.expectedClientIds.filter(
    (id) => !actualClientIds.has(id)
  );
  const clientsValidated = missingClientIds.length === 0;

  // Update local cache only with verified non-destructive union (preserving any local entries if Drive missed any)
  const syncedQuotesMap = new Map<string, Cotizacion>();
  for (const q of readLocalQuotes(storage)) {
    syncedQuotesMap.set(q.id, q);
  }
  for (const q of verifiedDriveQuotes) {
    syncedQuotesMap.set(q.id, {
      ...q,
      syncState: "synced" as SyncStatus,
      lastSyncedAt: new Date().toISOString(),
    });
  }
  const syncedQuotes = Array.from(syncedQuotesMap.values()).sort((a, b) => {
    return (
      parseTimestamp(b.createdAt || b.updatedAt) -
      parseTimestamp(a.createdAt || a.updatedAt)
    );
  });
  writeLocalQuotes(syncedQuotes, storage);

  const finalClientsMap = new Map<string, ClientData>();
  for (const c of readLocalClients(storage)) {
    if (c?.nombre?.trim()) {
      const id = getClientStableId(c);
      finalClientsMap.set(id, { ...c, id });
    }
  }
  for (const c of verifiedDriveClients) {
    if (c?.nombre?.trim()) {
      const id = getClientStableId(c);
      finalClientsMap.set(id, { ...c, id });
    }
  }
  const finalClients = Array.from(finalClientsMap.values()).sort((a, b) =>
    (a.nombre || "").localeCompare(b.nombre || "", "es", { sensitivity: "base" })
  );
  writeLocalClients(finalClients, storage);
  setClientsSyncDirty(false, storage);

  // 4. Rebuild Google Sheets index from verified Drive records (non-fatal if Sheets fails)
  let sheetsRowCount = 0;
  let spreadsheetUrl: string | undefined;
  let sheetsWarning: string | undefined;

  try {
    const sheetInfo = await getOrCreateIndexSpreadsheet(
      params.accessToken,
      folder.id,
      meta.spreadsheetId
    );
    spreadsheetUrl = sheetInfo.webViewLink;
    const rebuilt = await rebuildSheetIndexFromDrive(
      sheetInfo.spreadsheetId,
      params.accessToken,
      syncedQuotes,
      sheetInfo.sheetName
    );
    sheetsRowCount = rebuilt.rowCount;
    meta = writeSyncMetadata(
      {
        driveFolderId: folder.id,
        driveFolderUrl,
        spreadsheetId: sheetInfo.spreadsheetId,
        spreadsheetUrl: sheetInfo.webViewLink,
        lastSyncedAt: new Date().toISOString(),
        migratedAt:
          validated && clientsValidated ? new Date().toISOString() : meta.migratedAt,
      },
      storage
    );
  } catch (sheetErr: any) {
    sheetsWarning = `Migración en Drive completada, pero Sheets no pudo reconstruirse: ${sheetErr?.message || "Error"}`;
    meta = writeSyncMetadata(
      {
        driveFolderId: folder.id,
        driveFolderUrl,
        lastSyncedAt: new Date().toISOString(),
        migratedAt:
          validated && clientsValidated ? new Date().toISOString() : meta.migratedAt,
      },
      storage
    );
  }

  return {
    importedCount,
    validated,
    expectedCount: params.analysis.expectedTotalIds.length,
    actualDriveCount: verifiedDriveQuotes.length,
    missingIds,
    importedClientsCount,
    clientsValidated,
    expectedClientsCount: params.analysis.expectedClientIds.length,
    actualDriveClientsCount: verifiedDriveClients.length,
    missingClientIds,
    finalClients,
    safetySnapshotCreatedAt: snapshot?.createdAt,
    sheetsRowCount,
    sheetsWarning,
    driveFolderUrl,
    spreadsheetUrl,
    finalQuotes: syncedQuotes,
    meta,
  };
}
