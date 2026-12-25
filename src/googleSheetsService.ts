import { Cotizacion, SheetIndexRow } from "./types";
import {
  escapeDriveQueryValue,
  fetchWithTimeout,
  parseGoogleError,
} from "./googleDriveService";

export const SPREADSHEET_TITLE = "ONE Estudio Gráfico - Índice de Cotizaciones";
export const DEFAULT_SHEET_NAME = "Cotizaciones";

export const SHEET_HEADERS = [
  "ID",
  "Correlativo",
  "Fecha",
  "Cliente",
  "RUC",
  "Proyecto",
  "Moneda",
  "Subtotal",
  "IGV",
  "Total",
  "Estado",
  "Fecha Modificación",
  "Drive File ID",
] as const;

export interface IndexSpreadsheetInfo {
  spreadsheetId: string;
  sheetName: string;
  sheetId: number;
  webViewLink: string;
}

let sheetLookupInFlight: Promise<IndexSpreadsheetInfo> | null = null;

export function resetSheetsServiceLocks(): void {
  sheetLookupInFlight = null;
}

export function quoteToSheetRow(quote: Cotizacion): (string | number)[] {
  return [
    quote.id || "",
    quote.numero || "",
    quote.fecha || "",
    quote.cliente?.nombre || "",
    quote.cliente?.ruc || "",
    quote.proyecto || "",
    quote.moneda || "S/",
    Number((quote.subtotal || 0).toFixed(2)),
    Number((quote.igv || 0).toFixed(2)),
    Number((quote.total || 0).toFixed(2)),
    quote.status || "pendiente",
    quote.updatedAt || quote.createdAt || new Date().toISOString(),
    quote.driveFileId || "",
  ];
}

function escapeSheetName(sheetName: string): string {
  return `'${sheetName.replace(/'/g, "''")}'`;
}

/**
 * Fetches spreadsheet metadata to resolve the actual tab name and numeric sheetId (never assumes Sheet1).
 */
async function getSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<{ sheetName: string; sheetId: number; spreadsheetUrl: string } | null> {
  const res = await fetchWithTimeout(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,sheets(properties(sheetId,title))`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401) {
    throw await parseGoogleError(res, "Token de Google expirado");
  }
  if (!res.ok) return null;

  const data = await res.json();
  const sheets = Array.isArray(data.sheets) ? data.sheets : [];
  const preferred =
    sheets.find((s: any) => s?.properties?.title === DEFAULT_SHEET_NAME) ||
    sheets[0];

  if (!preferred?.properties) return null;

  return {
    sheetName: preferred.properties.title,
    sheetId: preferred.properties.sheetId ?? 0,
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

/**
 * Ensures the first row of the index sheet contains the required 13 column headers.
 */
async function ensureSheetHeaders(
  spreadsheetId: string,
  accessToken: string,
  sheetName: string
): Promise<void> {
  const range = `${escapeSheetName(sheetName)}!A1:M1`;
  const checkRes = await fetchWithTimeout(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (checkRes.status === 401) {
    throw await parseGoogleError(checkRes, "Token de Google expirado");
  }

  let needsHeaders = true;
  if (checkRes.ok) {
    const data = await checkRes.json();
    const firstRow = data?.values?.[0];
    if (
      Array.isArray(firstRow) &&
      firstRow.length >= SHEET_HEADERS.length &&
      firstRow[0] === SHEET_HEADERS[0] &&
      firstRow[12] === SHEET_HEADERS[12]
    ) {
      needsHeaders = false;
    }
  }

  if (needsHeaders) {
    const putRes = await fetchWithTimeout(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          values: [[...SHEET_HEADERS]],
        }),
      }
    );
    if (!putRes.ok) {
      throw await parseGoogleError(
        putRes,
        "No se pudieron escribir los encabezados en Google Sheets"
      );
    }
  }
}

/**
 * Verifies a cached spreadsheetId is not trashed in Drive and still accessible in Sheets.
 */
async function verifySpreadsheetById(
  accessToken: string,
  spreadsheetId: string
): Promise<IndexSpreadsheetInfo | null> {
  const driveRes = await fetchWithTimeout(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=id,trashed,webViewLink`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (driveRes.status === 401) {
    throw await parseGoogleError(driveRes, "Token de Google expirado");
  }
  if (!driveRes.ok) return null;
  const driveData = await driveRes.json();
  if (!driveData || driveData.trashed) return null;

  const meta = await getSpreadsheetMetadata(spreadsheetId, accessToken);
  if (!meta) return null;

  return {
    spreadsheetId,
    sheetName: meta.sheetName,
    sheetId: meta.sheetId,
    webViewLink: driveData.webViewLink || meta.spreadsheetUrl,
  };
}

/**
 * Finds or creates the single canonical Google Sheets index spreadsheet for the project.
 * Places it inside the Drive folder and tags appProperties so every device locates the exact same sheet.
 */
export async function getOrCreateIndexSpreadsheet(
  accessToken: string,
  folderId: string,
  cachedSpreadsheetId?: string | null
): Promise<IndexSpreadsheetInfo> {
  if (sheetLookupInFlight) {
    return sheetLookupInFlight;
  }

  const run = (async (): Promise<IndexSpreadsheetInfo> => {
    if (cachedSpreadsheetId) {
      const verified = await verifySpreadsheetById(
        accessToken,
        cachedSpreadsheetId
      );
      if (verified) {
        await ensureSheetHeaders(
          verified.spreadsheetId,
          accessToken,
          verified.sheetName
        );
        return verified;
      }
    }

    // Search Drive for an existing project index spreadsheet (preferring inside folder, or anywhere owned/created by app)
    const escapedTitle = escapeDriveQueryValue(SPREADSHEET_TITLE);
    const query = encodeURIComponent(
      `mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false and (appProperties has { key='type' and value='cotizaciones_index' } or name = '${escapedTitle}')`
    );

    const searchRes = await fetchWithTimeout(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink,createdTime,parents)&orderBy=createdTime asc&spaces=drive&pageSize=10`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!searchRes.ok) {
      throw await parseGoogleError(
        searchRes,
        "No se pudo buscar la hoja de índice en Google Drive"
      );
    }

    const searchData = await searchRes.json();
    if (Array.isArray(searchData.files) && searchData.files.length > 0) {
      const existing = searchData.files[0];
      const meta = await getSpreadsheetMetadata(existing.id, accessToken);
      if (meta) {
        await ensureSheetHeaders(existing.id, accessToken, meta.sheetName);
        return {
          spreadsheetId: existing.id,
          sheetName: meta.sheetName,
          sheetId: meta.sheetId,
          webViewLink: existing.webViewLink || meta.spreadsheetUrl,
        };
      }
    }

    // Create a brand-new index spreadsheet
    const createRes = await fetchWithTimeout(
      "https://sheets.googleapis.com/v4/spreadsheets",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          properties: {
            title: SPREADSHEET_TITLE,
          },
          sheets: [
            {
              properties: {
                title: DEFAULT_SHEET_NAME,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
            },
          ],
        }),
      }
    );

    if (!createRes.ok) {
      throw await parseGoogleError(
        createRes,
        "No se pudo crear la hoja de cálculo de índice en Google Sheets"
      );
    }

    const created = await createRes.json();
    const spreadsheetId: string = created.spreadsheetId;
    const sheetId: number = created.sheets?.[0]?.properties?.sheetId ?? 0;
    const sheetName: string =
      created.sheets?.[0]?.properties?.title || DEFAULT_SHEET_NAME;
    const webViewLink: string =
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

    // Move into the canonical Drive folder and tag appProperties (best-effort)
    try {
      await fetchWithTimeout(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?addParents=${encodeURIComponent(folderId)}&fields=id,parents`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            appProperties: {
              app: "one_cotizador",
              type: "cotizaciones_index",
            },
          }),
        }
      );
    } catch {
      // Non-fatal: spreadsheet still works even if parent move fails
    }

    await ensureSheetHeaders(spreadsheetId, accessToken, sheetName);

    return {
      spreadsheetId,
      sheetName,
      sheetId,
      webViewLink,
    };
  })();

  sheetLookupInFlight = run;
  try {
    return await run;
  } finally {
    if (sheetLookupInFlight === run) {
      sheetLookupInFlight = null;
    }
  }
}

/**
 * Retrieves all quotation index rows from the Google Sheet.
 */
export async function getSpreadsheetData(
  spreadsheetId: string,
  accessToken: string,
  sheetName?: string
): Promise<SheetIndexRow[]> {
  let resolvedSheetName = sheetName;
  if (!resolvedSheetName) {
    const meta = await getSpreadsheetMetadata(spreadsheetId, accessToken);
    resolvedSheetName = meta?.sheetName || DEFAULT_SHEET_NAME;
  }

  const range = `${escapeSheetName(resolvedSheetName)}!A1:M`;
  const response = await fetchWithTimeout(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    throw await parseGoogleError(
      response,
      "No se pudo leer el índice de Google Sheets"
    );
  }

  const data = await response.json();
  const values: any[][] = Array.isArray(data.values) ? data.values : [];
  const rows: SheetIndexRow[] = [];

  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (!r || !r[0]) continue;
    rows.push({
      rowNumber: i + 1, // 1-based Sheets row number
      id: String(r[0] || "").trim(),
      correlativo: String(r[1] || "").trim(),
      fecha: String(r[2] || "").trim(),
      cliente: String(r[3] || "").trim(),
      ruc: String(r[4] || "").trim(),
      proyecto: String(r[5] || "").trim(),
      moneda: String(r[6] || "S/").trim(),
      subtotal: parseFloat(String(r[7] || "0")) || 0,
      igv: parseFloat(String(r[8] || "0")) || 0,
      total: parseFloat(String(r[9] || "0")) || 0,
      estado: String(r[10] || "pendiente").trim(),
      fechaModificacion: String(r[11] || "").trim(),
      driveFileId: String(r[12] || "").trim(),
    });
  }

  return rows;
}

/**
 * Deletes specific 1-based row numbers from a sheet via batchUpdate (descending order to avoid index drift).
 */
async function deleteSheetRowsByNumber(
  spreadsheetId: string,
  accessToken: string,
  sheetId: number,
  rowNumbers: number[]
): Promise<void> {
  if (rowNumbers.length === 0) return;

  const sortedDesc = [...rowNumbers].sort((a, b) => b - a);
  const requests = sortedDesc.map((rowNum) => ({
    deleteDimension: {
      range: {
        sheetId,
        dimension: "ROWS",
        startIndex: rowNum - 1, // 0-based inclusive
        endIndex: rowNum, // 0-based exclusive
      },
    },
  }));

  const res = await fetchWithTimeout(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ requests }),
    }
  );

  if (!res.ok) {
    throw await parseGoogleError(
      res,
      "No se pudieron eliminar filas en Google Sheets"
    );
  }
}

/**
 * Inserts or updates a quotation row by ID in Google Sheets, avoiding duplicate rows.
 */
export async function upsertQuoteRowInSheet(
  spreadsheetId: string,
  accessToken: string,
  quote: Cotizacion,
  sheetInfo?: { sheetName: string; sheetId: number }
): Promise<{ action: "updated" | "inserted"; rowNumber?: number }> {
  let sheetName = sheetInfo?.sheetName;
  let sheetId = sheetInfo?.sheetId;

  if (!sheetName || sheetId === undefined) {
    const meta = await getSpreadsheetMetadata(spreadsheetId, accessToken);
    sheetName = meta?.sheetName || DEFAULT_SHEET_NAME;
    sheetId = meta?.sheetId ?? 0;
  }

  const existingRows = await getSpreadsheetData(
    spreadsheetId,
    accessToken,
    sheetName
  );
  const matchingRows = existingRows.filter((r) => r.id === quote.id);
  const rowValues = quoteToSheetRow(quote);

  if (matchingRows.length > 0) {
    const targetRow = matchingRows[0].rowNumber;
    const range = `${escapeSheetName(sheetName)}!A${targetRow}:M${targetRow}`;
    const putRes = await fetchWithTimeout(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          values: [rowValues],
        }),
      }
    );

    if (!putRes.ok) {
      throw await parseGoogleError(
        putRes,
        `Error al actualizar la cotización ${quote.id} en Google Sheets`
      );
    }

    // Deduplicate if multiple rows ever existed for the same ID
    if (matchingRows.length > 1) {
      const extraRowNums = matchingRows.slice(1).map((r) => r.rowNumber);
      await deleteSheetRowsByNumber(
        spreadsheetId,
        accessToken,
        sheetId,
        extraRowNums
      ).catch(() => {});
    }

    return { action: "updated", rowNumber: targetRow };
  }

  // Insert new row
  const range = `${escapeSheetName(sheetName)}!A:M`;
  const appendRes = await fetchWithTimeout(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        values: [rowValues],
      }),
    }
  );

  if (!appendRes.ok) {
    throw await parseGoogleError(
      appendRes,
      `Error al insertar la cotización ${quote.id} en Google Sheets`
    );
  }

  return { action: "inserted" };
}

/**
 * Deletes row(s) matching a quoteId from Google Sheets to keep index coherent with Drive.
 */
export async function deleteQuoteRowInSheet(
  spreadsheetId: string,
  accessToken: string,
  quoteId: string,
  sheetInfo?: { sheetName: string; sheetId: number }
): Promise<number> {
  let sheetName = sheetInfo?.sheetName;
  let sheetId = sheetInfo?.sheetId;

  if (!sheetName || sheetId === undefined) {
    const meta = await getSpreadsheetMetadata(spreadsheetId, accessToken);
    sheetName = meta?.sheetName || DEFAULT_SHEET_NAME;
    sheetId = meta?.sheetId ?? 0;
  }

  const existingRows = await getSpreadsheetData(
    spreadsheetId,
    accessToken,
    sheetName
  );
  const matchingRowNums = existingRows
    .filter((r) => r.id === quoteId)
    .map((r) => r.rowNumber);

  if (matchingRowNums.length > 0) {
    await deleteSheetRowsByNumber(
      spreadsheetId,
      accessToken,
      sheetId,
      matchingRowNums
    );
  }

  return matchingRowNums.length;
}

/**
 * Rebuilds the entire Google Sheets index from the canonical Google Drive quotations list.
 */
export async function rebuildSheetIndexFromDrive(
  spreadsheetId: string,
  accessToken: string,
  quotes: Cotizacion[],
  sheetName?: string
): Promise<{ rowCount: number }> {
  let resolvedSheetName = sheetName;
  if (!resolvedSheetName) {
    const meta = await getSpreadsheetMetadata(spreadsheetId, accessToken);
    resolvedSheetName = meta?.sheetName || DEFAULT_SHEET_NAME;
  }

  // Deduplicate by ID just in case, keeping newest
  const uniqueMap = new Map<string, Cotizacion>();
  for (const q of quotes) {
    if (!q?.id) continue;
    const prev = uniqueMap.get(q.id);
    if (!prev) {
      uniqueMap.set(q.id, q);
    } else {
      const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
      const curTs = new Date(q.updatedAt || q.createdAt || 0).getTime();
      if (curTs >= prevTs) uniqueMap.set(q.id, q);
    }
  }

  const sortedQuotes = Array.from(uniqueMap.values()).sort((a, b) => {
    const dateA = new Date(a.createdAt || a.updatedAt || 0).getTime();
    const dateB = new Date(b.createdAt || b.updatedAt || 0).getTime();
    return dateB - dateA;
  });

  // Clear existing sheet content
  const clearRange = `${escapeSheetName(resolvedSheetName)}!A:M`;
  const clearRes = await fetchWithTimeout(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
    }
  );
  if (!clearRes.ok) {
    throw await parseGoogleError(
      clearRes,
      "No se pudo limpiar la hoja de índice antes de reconstruirla"
    );
  }

  const allRows: (string | number)[][] = [
    [...SHEET_HEADERS],
    ...sortedQuotes.map((q) => quoteToSheetRow(q)),
  ];

  const writeRange = `${escapeSheetName(resolvedSheetName)}!A1:M${allRows.length}`;
  const putRes = await fetchWithTimeout(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        values: allRows,
      }),
    }
  );

  if (!putRes.ok) {
    throw await parseGoogleError(
      putRes,
      "No se pudo escribir el índice reconstruido en Google Sheets"
    );
  }

  return { rowCount: sortedQuotes.length };
}

// Backwards-compatible legacy wrappers
export async function createSpreadsheet(accessToken: string): Promise<string> {
  const res = await fetchWithTimeout(
    "https://sheets.googleapis.com/v4/spreadsheets",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        properties: { title: SPREADSHEET_TITLE },
        sheets: [{ properties: { title: DEFAULT_SHEET_NAME } }],
      }),
    }
  );
  if (!res.ok) {
    throw await parseGoogleError(res, "No se pudo crear la hoja de cálculo");
  }
  const data = await res.json();
  await ensureSheetHeaders(data.spreadsheetId, accessToken, DEFAULT_SHEET_NAME);
  return data.spreadsheetId;
}

export async function appendRow(
  spreadsheetId: string,
  accessToken: string,
  values: (string | number)[]
) {
  const range = `${escapeSheetName(DEFAULT_SHEET_NAME)}!A:M`;
  const response = await fetchWithTimeout(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ values: [values] }),
    }
  );

  if (!response.ok) {
    throw await parseGoogleError(response, "Error al insertar fila en Sheets");
  }

  return response.json();
}
