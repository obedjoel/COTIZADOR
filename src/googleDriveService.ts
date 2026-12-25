import {
  Cotizacion,
  DriveClientsPayload,
  TombstoneEntry,
  TrashedQuote,
} from "./types";

export const DRIVE_FOLDER_NAME = "ONE Estudio Gráfico - Cotizaciones";
export const TOMBSTONES_FILENAME = "_deleted_cotizaciones.json";
export const TRASH_QUOTES_FILENAME = "_papelera_cotizaciones.json";
export const CLIENTS_DIRECTORY_FILENAME = "_clientes_directorio.json";
const DEFAULT_TIMEOUT_MS = 15000;

export class GoogleApiError extends Error {
  status: number;
  isAuthError: boolean;
  isNetworkError: boolean;

  constructor(
    message: string,
    status: number = 0,
    options?: { isNetworkError?: boolean }
  ) {
    super(message);
    this.name = "GoogleApiError";
    this.status = status;
    this.isAuthError = status === 401;
    this.isNetworkError = Boolean(options?.isNetworkError) || status === 0;
  }
}

export interface GoogleDriveFolder {
  id: string;
  name: string;
  webViewLink?: string;
}

export interface GoogleDriveFile {
  id: string;
  name: string;
  webViewLink?: string;
  createdTime?: string;
  modifiedTime?: string;
  appProperties?: Record<string, string>;
}

export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export function getQuoteFileName(quoteId: string): string {
  const safeId = quoteId.trim().replace(/[\\/:*?"<>|]/g, "_");
  return `cotizacion_${safeId}.json`;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    return response;
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new GoogleApiError(
        "Tiempo de espera agotado al conectar con Google.",
        0,
        { isNetworkError: true }
      );
    }
    throw new GoogleApiError(
      err?.message || "Error de red al conectar con Google.",
      0,
      { isNetworkError: true }
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function parseGoogleError(
  response: Response,
  fallbackMessage: string
): Promise<GoogleApiError> {
  let detail = fallbackMessage;
  try {
    const body = await response.json();
    if (body?.error?.message) {
      detail = body.error.message;
    }
  } catch {
    // ignore JSON parse failure
  }
  if (response.status === 401) {
    return new GoogleApiError(
      "Tu autorización de Google caducó. Vuelve a iniciar sesión para sincronizar.",
      401
    );
  }
  if (response.status === 403) {
    return new GoogleApiError(
      `Permisos insuficientes en Google (${detail}). Reautoriza el acceso a Drive y Sheets.`,
      403
    );
  }
  return new GoogleApiError(detail, response.status);
}

// In-flight deduplication locks to guarantee no duplicate folders or concurrent file races
let folderLookupInFlight: Promise<GoogleDriveFolder> | null = null;
const fileWriteInFlight = new Map<string, Promise<GoogleDriveFile>>();

/**
 * Resets internal in-flight locks (useful for testing or after logout).
 */
export function resetDriveServiceLocks(): void {
  folderLookupInFlight = null;
  fileWriteInFlight.clear();
}

/**
 * Verifies if a known folder ID still exists and is not trashed.
 */
async function verifyFolderById(
  accessToken: string,
  folderId: string
): Promise<GoogleDriveFolder | null> {
  const res = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed,webViewLink`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401) {
    throw await parseGoogleError(res, "Token de Google expirado");
  }
  if (!res.ok) return null;
  const data = await res.json();
  if (
    data &&
    !data.trashed &&
    data.mimeType === "application/vnd.google-apps.folder"
  ) {
    return {
      id: data.id,
      name: data.name,
      webViewLink: data.webViewLink,
    };
  }
  return null;
}

/**
 * Searches for or creates the single canonical folder "ONE Estudio Gráfico - Cotizaciones" in Google Drive.
 * Uses an in-flight lock so concurrent calls never create duplicate folders.
 */
export async function getOrCreateDriveFolder(
  accessToken: string,
  cachedFolderId?: string | null
): Promise<GoogleDriveFolder> {
  if (folderLookupInFlight) {
    return folderLookupInFlight;
  }

  const run = (async (): Promise<GoogleDriveFolder> => {
    if (cachedFolderId) {
      const verified = await verifyFolderById(accessToken, cachedFolderId);
      if (verified) return verified;
    }

    const escapedName = escapeDriveQueryValue(DRIVE_FOLDER_NAME);
    const query = encodeURIComponent(
      `mimeType = 'application/vnd.google-apps.folder' and name = '${escapedName}' and trashed = false`
    );

    const searchRes = await fetchWithTimeout(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink,createdTime)&orderBy=createdTime asc&spaces=drive&pageSize=10`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!searchRes.ok) {
      throw await parseGoogleError(
        searchRes,
        "No se pudo buscar la carpeta en Google Drive"
      );
    }

    const searchData = await searchRes.json();
    if (Array.isArray(searchData.files) && searchData.files.length > 0) {
      const canonical = searchData.files[0];
      return {
        id: canonical.id,
        name: canonical.name,
        webViewLink: canonical.webViewLink,
      };
    }

    // Create the canonical folder
    const createRes = await fetchWithTimeout(
      "https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: DRIVE_FOLDER_NAME,
          mimeType: "application/vnd.google-apps.folder",
          description:
            "Carpeta oficial de cotizaciones y archivos del sistema ONE estudio gráfico",
          appProperties: {
            app: "one_cotizador",
            type: "root_folder",
          },
        }),
      }
    );

    if (!createRes.ok) {
      throw await parseGoogleError(
        createRes,
        "No se pudo crear la carpeta en Google Drive"
      );
    }

    const created = await createRes.json();
    return {
      id: created.id,
      name: created.name,
      webViewLink: created.webViewLink,
    };
  })();

  folderLookupInFlight = run;
  try {
    return await run;
  } finally {
    if (folderLookupInFlight === run) {
      folderLookupInFlight = null;
    }
  }
}

/**
 * Finds existing Drive file(s) for a specific quotation ID inside the folder.
 */
export async function findQuoteFilesInDrive(
  accessToken: string,
  folderId: string,
  quoteId: string,
  knownFileId?: string | null
): Promise<GoogleDriveFile[]> {
  const results: GoogleDriveFile[] = [];
  const seenIds = new Set<string>();

  if (knownFileId) {
    const verifyRes = await fetchWithTimeout(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(knownFileId)}?fields=id,name,webViewLink,modifiedTime,trashed,appProperties`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (verifyRes.status === 401) {
      throw await parseGoogleError(verifyRes, "Token de Google expirado");
    }
    if (verifyRes.ok) {
      const f = await verifyRes.json();
      if (f && !f.trashed) {
        results.push(f);
        seenIds.add(f.id);
      }
    }
  }

  const fileName = getQuoteFileName(quoteId);
  const escapedId = escapeDriveQueryValue(quoteId);
  const escapedName = escapeDriveQueryValue(fileName);
  const escapedFolder = escapeDriveQueryValue(folderId);

  const query = encodeURIComponent(
    `'${escapedFolder}' in parents and trashed = false and (appProperties has { key='cotizacionId' and value='${escapedId}' } or name = '${escapedName}')`
  );

  const searchRes = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink,createdTime,modifiedTime,appProperties)&orderBy=modifiedTime desc&spaces=drive&pageSize=20`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!searchRes.ok) {
    throw await parseGoogleError(
      searchRes,
      `No se pudo verificar si la cotización ${quoteId} existe en Drive`
    );
  }

  const data = await searchRes.json();
  for (const file of data.files || []) {
    if (!seenIds.has(file.id)) {
      results.push(file);
      seenIds.add(file.id);
    }
  }

  return results;
}

/**
 * Low-level multipart JSON upload/update helper for Drive files.
 */
async function uploadJsonFileToDrive(
  accessToken: string,
  options: {
    existingFileId?: string | null;
    folderId: string;
    fileName: string;
    description: string;
    appProperties: Record<string, string>;
    payload: unknown;
  }
): Promise<GoogleDriveFile> {
  const jsonContent = JSON.stringify(options.payload, null, 2);
  const boundary = "-------one_cotizador_boundary_987654321";
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadata: Record<string, unknown> = options.existingFileId
    ? {
        name: options.fileName,
        mimeType: "application/json",
        description: options.description,
        appProperties: options.appProperties,
      }
    : {
        name: options.fileName,
        mimeType: "application/json",
        parents: [options.folderId],
        description: options.description,
        appProperties: options.appProperties,
      };

  const multipartRequestBody =
    delimiter +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    JSON.stringify(metadata) +
    delimiter +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    jsonContent +
    closeDelimiter;

  const url = options.existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(options.existingFileId)}?uploadType=multipart&fields=id,name,webViewLink,createdTime,modifiedTime,appProperties`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,createdTime,modifiedTime,appProperties";

  const method = options.existingFileId ? "PATCH" : "POST";

  const uploadRes = await fetchWithTimeout(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body: multipartRequestBody,
  });

  if (!uploadRes.ok) {
    throw await parseGoogleError(
      uploadRes,
      `Error al guardar "${options.fileName}" en Google Drive`
    );
  }

  return await uploadRes.json();
}

/**
 * Downloads the JSON content of a single Drive file by its fileId.
 */
export async function getQuoteFromDrive(
  accessToken: string,
  fileId: string
): Promise<Cotizacion | null> {
  const res = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw await parseGoogleError(
      res,
      "Error al descargar el archivo de cotización desde Drive"
    );
  }
  const quoteObj = (await res.json()) as Cotizacion;
  return {
    ...quoteObj,
    driveFileId: fileId,
  };
}

/**
 * Creates or updates a single quotation JSON file in Google Drive.
 * Guarantees no duplicate files for the same quote ID.
 */
export async function saveQuoteToDrive(
  accessToken: string,
  folderId: string,
  quote: Cotizacion
): Promise<GoogleDriveFile> {
  const lockKey = quote.id;
  const previous = fileWriteInFlight.get(lockKey);

  const run = (async (): Promise<GoogleDriveFile> => {
    if (previous) {
      await previous.catch(() => {});
    }

    const existingMatches = await findQuoteFilesInDrive(
      accessToken,
      folderId,
      quote.id,
      quote.driveFileId
    );
    const canonicalFileId = existingMatches.length > 0 ? existingMatches[0].id : null;
    const fileName = getQuoteFileName(quote.id);

    // Strip transient local-only sync status noise while keeping all quote data intact
    const cleanPayload: Cotizacion = {
      ...quote,
      driveFileId: canonicalFileId || quote.driveFileId,
      updatedAt: quote.updatedAt || quote.createdAt || new Date().toISOString(),
      createdAt: quote.createdAt || quote.updatedAt || new Date().toISOString(),
    };

    const saved = await uploadJsonFileToDrive(accessToken, {
      existingFileId: canonicalFileId,
      folderId,
      fileName,
      description: `Cotización ${quote.id} - ${quote.cliente?.nombre || "Sin cliente"} - ONE estudio gráfico`,
      appProperties: {
        app: "one_cotizador",
        type: "cotizacion",
        cotizacionId: quote.id,
      },
      payload: cleanPayload,
    });

    // Clean up any legacy duplicate files for the same quote ID (keeping only canonical)
    if (existingMatches.length > 1) {
      for (const extra of existingMatches.slice(1)) {
        if (extra.id !== saved.id) {
          await deleteDriveFileById(accessToken, extra.id).catch(() => {});
        }
      }
    }

    return saved;
  })();

  fileWriteInFlight.set(lockKey, run);
  try {
    return await run;
  } finally {
    if (fileWriteInFlight.get(lockKey) === run) {
      fileWriteInFlight.delete(lockKey);
    }
  }
}

/**
 * Deletes a Drive file by ID (tries permanent delete, falls back to moving to trash).
 */
async function deleteDriveFileById(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (res.status === 404) return;
  if (res.status === 401) {
    throw await parseGoogleError(res, "Token de Google expirado");
  }
  if (!res.ok) {
    // Fallback to trashing the file
    const trashRes = await fetchWithTimeout(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ trashed: true }),
      }
    );
    if (!trashRes.ok && trashRes.status !== 404) {
      throw await parseGoogleError(
        trashRes,
        "No se pudo eliminar el archivo en Google Drive"
      );
    }
  }
}

/**
 * Reads the deletion tombstones manifest from Google Drive so deleted quotes never reappear across devices.
 */
export async function getTombstonesFromDrive(
  accessToken: string,
  folderId: string
): Promise<{ fileId: string | null; tombstones: Record<string, TombstoneEntry> }> {
  const escapedFolder = escapeDriveQueryValue(folderId);
  const escapedName = escapeDriveQueryValue(TOMBSTONES_FILENAME);
  const query = encodeURIComponent(
    `'${escapedFolder}' in parents and trashed = false and (appProperties has { key='type' and value='tombstones' } or name = '${escapedName}')`
  );

  const searchRes = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&spaces=drive&pageSize=10`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!searchRes.ok) {
    throw await parseGoogleError(
      searchRes,
      "No se pudo consultar el registro de eliminaciones en Drive"
    );
  }

  const data = await searchRes.json();
  const files: GoogleDriveFile[] = data.files || [];
  if (files.length === 0) {
    return { fileId: null, tombstones: {} };
  }

  const canonical = files[0];
  const contentRes = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(canonical.id)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!contentRes.ok) {
    if (contentRes.status === 401) {
      throw await parseGoogleError(contentRes, "Token de Google expirado");
    }
    return { fileId: canonical.id, tombstones: {} };
  }

  try {
    const parsed = await contentRes.json();
    if (parsed && typeof parsed === "object" && parsed.tombstones) {
      return { fileId: canonical.id, tombstones: parsed.tombstones };
    }
    return { fileId: canonical.id, tombstones: parsed || {} };
  } catch {
    return { fileId: canonical.id, tombstones: {} };
  }
}

/**
 * Persists the merged tombstone manifest in Google Drive.
 */
export async function saveTombstonesToDrive(
  accessToken: string,
  folderId: string,
  tombstones: Record<string, TombstoneEntry>,
  existingFileId?: string | null
): Promise<GoogleDriveFile> {
  let fileId = existingFileId || null;
  if (!fileId) {
    const current = await getTombstonesFromDrive(accessToken, folderId);
    fileId = current.fileId;
  }

  return await uploadJsonFileToDrive(accessToken, {
    existingFileId: fileId,
    folderId,
    fileName: TOMBSTONES_FILENAME,
    description:
      "Registro de cotizaciones eliminadas para sincronización entre dispositivos - ONE estudio gráfico",
    appProperties: {
      app: "one_cotizador",
      type: "tombstones",
    },
    payload: {
      version: 1,
      updatedAt: new Date().toISOString(),
      tombstones,
    },
  });
}

/**
 * Reads the trashed quotations manifest from Google Drive so soft-deleted quotes stay in Trash across devices.
 */
export async function getTrashedQuotesFromDrive(
  accessToken: string,
  folderId: string
): Promise<{ fileId: string | null; trashedQuotes: Record<string, TrashedQuote> }> {
  const escapedFolder = escapeDriveQueryValue(folderId);
  const escapedName = escapeDriveQueryValue(TRASH_QUOTES_FILENAME);
  const query = encodeURIComponent(
    `'${escapedFolder}' in parents and trashed = false and (appProperties has { key='type' and value='papelera_cotizaciones' } or name = '${escapedName}')`
  );

  const searchRes = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&spaces=drive&pageSize=10`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!searchRes.ok) {
    throw await parseGoogleError(
      searchRes,
      "No se pudo consultar la papelera de cotizaciones en Drive"
    );
  }

  const data = await searchRes.json();
  const files: GoogleDriveFile[] = data.files || [];
  if (files.length === 0) {
    return { fileId: null, trashedQuotes: {} };
  }

  const canonical = files[0];
  const contentRes = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(canonical.id)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!contentRes.ok) {
    if (contentRes.status === 401) {
      throw await parseGoogleError(contentRes, "Token de Google expirado");
    }
    return { fileId: canonical.id, trashedQuotes: {} };
  }

  try {
    const parsed = await contentRes.json();
    if (parsed && typeof parsed === "object" && parsed.trashedQuotes) {
      return { fileId: canonical.id, trashedQuotes: parsed.trashedQuotes };
    }
    return { fileId: canonical.id, trashedQuotes: {} };
  } catch {
    return { fileId: canonical.id, trashedQuotes: {} };
  }
}

/**
 * Persists the trashed quotations manifest in Google Drive.
 */
export async function saveTrashedQuotesToDrive(
  accessToken: string,
  folderId: string,
  trashedQuotes: Record<string, TrashedQuote>,
  existingFileId?: string | null
): Promise<GoogleDriveFile> {
  let fileId = existingFileId || null;
  if (!fileId) {
    const current = await getTrashedQuotesFromDrive(accessToken, folderId);
    fileId = current.fileId;
  }

  return await uploadJsonFileToDrive(accessToken, {
    existingFileId: fileId,
    folderId,
    fileName: TRASH_QUOTES_FILENAME,
    description:
      "Papelera de cotizaciones eliminadas lógicamente - ONE estudio gráfico",
    appProperties: {
      app: "one_cotizador",
      type: "papelera_cotizaciones",
    },
    payload: {
      version: 1,
      updatedAt: new Date().toISOString(),
      trashedQuotes,
    },
  });
}

/**
 * Reads the client directory & client trash manifest from Google Drive.
 */
export async function getClientsDirectoryFromDrive(
  accessToken: string,
  folderId: string
): Promise<{ fileId: string | null; payload: DriveClientsPayload | null }> {
  const escapedFolder = escapeDriveQueryValue(folderId);
  const escapedName = escapeDriveQueryValue(CLIENTS_DIRECTORY_FILENAME);
  const query = encodeURIComponent(
    `'${escapedFolder}' in parents and trashed = false and (appProperties has { key='type' and value='clientes_directorio' } or name = '${escapedName}')`
  );

  const searchRes = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&spaces=drive&pageSize=10`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!searchRes.ok) {
    throw await parseGoogleError(
      searchRes,
      "No se pudo consultar el directorio de clientes en Drive"
    );
  }

  const data = await searchRes.json();
  const files: GoogleDriveFile[] = data.files || [];
  if (files.length === 0) {
    return { fileId: null, payload: null };
  }

  const canonical = files[0];
  const contentRes = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(canonical.id)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!contentRes.ok) {
    if (contentRes.status === 401) {
      throw await parseGoogleError(contentRes, "Token de Google expirado");
    }
    return { fileId: canonical.id, payload: null };
  }

  try {
    const parsed = await contentRes.json();
    if (parsed && typeof parsed === "object") {
      return {
        fileId: canonical.id,
        payload: {
          version: parsed.version || 1,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          clients: Array.isArray(parsed.clients) ? parsed.clients : [],
          trashedClients:
            parsed.trashedClients && typeof parsed.trashedClients === "object"
              ? parsed.trashedClients
              : {},
          tombstones:
            parsed.tombstones && typeof parsed.tombstones === "object"
              ? parsed.tombstones
              : {},
        },
      };
    }
    return { fileId: canonical.id, payload: null };
  } catch {
    return { fileId: canonical.id, payload: null };
  }
}

/**
 * Persists the merged client directory & client trash manifest in Google Drive.
 */
export async function saveClientsDirectoryToDrive(
  accessToken: string,
  folderId: string,
  payload: DriveClientsPayload,
  existingFileId?: string | null
): Promise<GoogleDriveFile> {
  let fileId = existingFileId || null;
  if (!fileId) {
    const current = await getClientsDirectoryFromDrive(accessToken, folderId);
    fileId = current.fileId;
  }

  return await uploadJsonFileToDrive(accessToken, {
    existingFileId: fileId,
    folderId,
    fileName: CLIENTS_DIRECTORY_FILENAME,
    description:
      "Directorio de clientes y papelera sincronizados - ONE estudio gráfico",
    appProperties: {
      app: "one_cotizador",
      type: "clientes_directorio",
    },
    payload: {
      ...payload,
      version: 1,
      updatedAt: new Date().toISOString(),
    },
  });
}

/**
 * Deletes a quotation's file(s) from Google Drive AND records its tombstone so it never reappears.
 */
export async function deleteQuoteFromDrive(
  accessToken: string,
  folderId: string,
  quoteId: string,
  knownFileId?: string | null,
  deletedAt: string = new Date().toISOString(),
  permanent: boolean = false
): Promise<{ deletedFiles: number; tombstone: TombstoneEntry }> {
  const matches = await findQuoteFilesInDrive(
    accessToken,
    folderId,
    quoteId,
    knownFileId
  );

  for (const file of matches) {
    await deleteDriveFileById(accessToken, file.id);
  }

  const { fileId: tombFileId, tombstones } = await getTombstonesFromDrive(
    accessToken,
    folderId
  );

  const tombstone: TombstoneEntry = {
    id: quoteId,
    deletedAt,
    driveFileId: matches[0]?.id || knownFileId || undefined,
    permanent,
  };

  const mergedTombstones: Record<string, TombstoneEntry> = {
    ...tombstones,
    [quoteId]: tombstone,
  };

  await saveTombstonesToDrive(accessToken, folderId, mergedTombstones, tombFileId);

  return {
    deletedFiles: matches.length,
    tombstone,
  };
}

/**
 * Lists and downloads ALL quotation files from Google Drive with full nextPageToken pagination (>100 files).
 * Also retrieves tombstones, trashed quotes, and the client directory manifest in the same listing pass.
 * Never silently swallows fatal list/auth errors so callers won't overwrite local state on failure.
 */
export async function listQuotesFromDrive(
  accessToken: string,
  folderId: string
): Promise<{
  quotes: Cotizacion[];
  tombstones: Record<string, TombstoneEntry>;
  trashedQuotes: Record<string, TrashedQuote>;
  clientsDirectory: DriveClientsPayload | null;
  failedFiles: string[];
}> {
  const escapedFolder = escapeDriveQueryValue(folderId);
  const query = encodeURIComponent(
    `'${escapedFolder}' in parents and mimeType = 'application/json' and trashed = false`
  );

  const allFiles: GoogleDriveFile[] = [];
  let pageToken: string | undefined = undefined;
  let pageGuard = 0;

  // Paginate until all files are retrieved (supports >100, >1000 files)
  do {
    pageGuard++;
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const listRes = await fetchWithTimeout(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=nextPageToken,files(id,name,createdTime,modifiedTime,webViewLink,appProperties)&orderBy=modifiedTime desc&pageSize=100&spaces=drive${pageParam}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!listRes.ok) {
      throw await parseGoogleError(
        listRes,
        "No se pudieron listar las cotizaciones en Google Drive"
      );
    }

    const listData = await listRes.json();
    if (Array.isArray(listData.files)) {
      allFiles.push(...listData.files);
    }
    pageToken = listData.nextPageToken || undefined;
  } while (pageToken && pageGuard < 50);

  let tombstones: Record<string, TombstoneEntry> = {};
  let trashedQuotes: Record<string, TrashedQuote> = {};
  let clientsDirectory: DriveClientsPayload | null = null;
  let loadedTrashQuotes = false;
  let loadedClientsDir = false;
  const quoteFiles: GoogleDriveFile[] = [];

  for (const file of allFiles) {
    if (
      file.name === TOMBSTONES_FILENAME ||
      file.appProperties?.type === "tombstones"
    ) {
      if (Object.keys(tombstones).length === 0) {
        const tRes = await fetchWithTimeout(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (tRes.status === 401) {
          throw await parseGoogleError(tRes, "Token de Google expirado");
        }
        if (tRes.ok) {
          try {
            const parsed = await tRes.json();
            tombstones = parsed?.tombstones || parsed || {};
          } catch {
            // ignore malformed tombstone file
          }
        }
      }
      continue;
    }

    if (
      file.name === TRASH_QUOTES_FILENAME ||
      file.appProperties?.type === "papelera_cotizaciones"
    ) {
      if (!loadedTrashQuotes) {
        loadedTrashQuotes = true;
        const trRes = await fetchWithTimeout(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (trRes.status === 401) {
          throw await parseGoogleError(trRes, "Token de Google expirado");
        }
        if (trRes.ok) {
          try {
            const parsed = await trRes.json();
            if (parsed && typeof parsed.trashedQuotes === "object") {
              trashedQuotes = parsed.trashedQuotes;
            }
          } catch {
            // ignore malformed trash file
          }
        }
      }
      continue;
    }

    if (
      file.name === CLIENTS_DIRECTORY_FILENAME ||
      file.appProperties?.type === "clientes_directorio"
    ) {
      if (!loadedClientsDir) {
        loadedClientsDir = true;
        const clRes = await fetchWithTimeout(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (clRes.status === 401) {
          throw await parseGoogleError(clRes, "Token de Google expirado");
        }
        if (clRes.ok) {
          try {
            const parsed = await clRes.json();
            if (parsed && typeof parsed === "object") {
              clientsDirectory = {
                version: parsed.version || 1,
                updatedAt: parsed.updatedAt || new Date().toISOString(),
                clients: Array.isArray(parsed.clients) ? parsed.clients : [],
                trashedClients:
                  parsed.trashedClients && typeof parsed.trashedClients === "object"
                    ? parsed.trashedClients
                    : {},
                tombstones:
                  parsed.tombstones && typeof parsed.tombstones === "object"
                    ? parsed.tombstones
                    : {},
              };
            }
          } catch {
            // ignore malformed clients file
          }
        }
      }
      continue;
    }

    quoteFiles.push(file);
  }

  // Download quotation JSON files in bounded concurrent batches
  const BATCH_SIZE = 6;
  const quoteMap = new Map<string, Cotizacion>();
  const failedFiles: string[] = [];

  for (let i = 0; i < quoteFiles.length; i += BATCH_SIZE) {
    const batch = quoteFiles.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (file) => {
        try {
          const getRes = await fetchWithTimeout(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
            {
              headers: { Authorization: `Bearer ${accessToken}` },
            }
          );
          if (getRes.status === 401) {
            throw await parseGoogleError(getRes, "Token de Google expirado");
          }
          if (!getRes.ok) {
            failedFiles.push(file.name);
            return null;
          }
          const quoteObj = (await getRes.json()) as Cotizacion;
          if (!quoteObj || !quoteObj.id) {
            failedFiles.push(file.name);
            return null;
          }
          return {
            ...quoteObj,
            createdAt: quoteObj.createdAt || file.createdTime || new Date().toISOString(),
            updatedAt:
              quoteObj.updatedAt ||
              quoteObj.createdAt ||
              file.modifiedTime ||
              file.createdTime ||
              new Date().toISOString(),
            driveFileId: file.id,
            driveWebViewLink: file.webViewLink || quoteObj.driveWebViewLink,
          } as Cotizacion;
        } catch (err: any) {
          if (err instanceof GoogleApiError && err.isAuthError) {
            throw err;
          }
          failedFiles.push(file.name);
          return null;
        }
      })
    );

    for (const q of batchResults) {
      if (!q) continue;
      const existing = quoteMap.get(q.id);
      if (!existing) {
        quoteMap.set(q.id, q);
      } else {
        const existingTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        const currentTs = new Date(q.updatedAt || q.createdAt || 0).getTime();
        if (currentTs > existingTs) {
          quoteMap.set(q.id, q);
        }
      }
    }
  }

  const quotes = Array.from(quoteMap.values()).sort((a, b) => {
    const dateA = new Date(a.createdAt || a.updatedAt || 0).getTime();
    const dateB = new Date(b.createdAt || b.updatedAt || 0).getTime();
    return dateB - dateA;
  });

  return { quotes, tombstones, trashedQuotes, clientsDirectory, failedFiles };
}
