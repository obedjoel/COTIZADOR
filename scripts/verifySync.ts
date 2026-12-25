import assert from "node:assert/strict";
import { ClientData, Cotizacion } from "../src/types";
import {
  DRIVE_FOLDER_NAME,
  TOMBSTONES_FILENAME,
  getOrCreateDriveFolder,
  listQuotesFromDrive,
  resetDriveServiceLocks,
  saveQuoteToDrive,
} from "../src/googleDriveService";
import {
  SHEET_HEADERS,
  SPREADSHEET_TITLE,
  getSpreadsheetData,
  resetSheetsServiceLocks,
  upsertQuoteRowInSheet,
} from "../src/googleSheetsService";
import {
  StorageLike,
  analyzeMigrationSources,
  computeNextRandomQuoteNumber,
  deleteQuoteWithSync,
  emptyTrashWithSync,
  ensureLocalSafetySnapshot,
  executeMigrationToDrive,
  getClientStableId,
  moveClientsToTrashWithSync,
  permanentlyDeleteClientFromTrashWithSync,
  permanentlyDeleteQuoteFromTrashWithSync,
  readLocalClients,
  readLocalQuotes,
  readLocalSafetySnapshot,
  readLocalTrashedClients,
  readLocalTrashedQuotes,
  readPendingQueue,
  rebuildSheetsFromDrive,
  restoreClientFromTrashWithSync,
  restoreQuoteFromTrashWithSync,
  saveQuoteWithSync,
  syncAllWithCloud,
  upsertClientWithSync,
  writeLocalClients,
  writeLocalQuotes,
} from "../src/syncService";
import {
  filterAndSortQuotations,
  filterClients,
  filterTrashedClients,
  filterTrashedQuotes,
  getMatchingItemSnippet,
} from "../src/searchUtils";
import { AUTHORIZED_EMAIL, isAuthorizedEmail } from "../src/googleAuth";

// ============================================================================
// Stateful In-Memory Google Drive v3 + Google Sheets v4 HTTP Simulator
// ============================================================================

interface MockDriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties: Record<string, string>;
  modifiedTime: string;
  webViewLink: string;
  trashed: boolean;
  content: string;
}

interface MockSheetData {
  spreadsheetId: string;
  title: string;
  sheetId: number;
  sheetName: string;
  rows: string[][];
}

class GoogleWorkspaceMockServer {
  files = new Map<string, MockDriveFile>();
  spreadsheets = new Map<string, MockSheetData>();
  private idCounter = 1;
  failDriveReads = false;
  failDriveWrites = false;
  failSheets = false;
  return401 = false;
  maxPageSize = 50; // Forces real pagination when >50 files exist

  reset() {
    this.files.clear();
    this.spreadsheets.clear();
    this.idCounter = 1;
    this.failDriveReads = false;
    this.failDriveWrites = false;
    this.failSheets = false;
    this.return401 = false;
    resetDriveServiceLocks();
    resetSheetsServiceLocks();
  }

  private nextId(prefix: string) {
    return `${prefix}_${String(this.idCounter++).padStart(4, "0")}`;
  }

  private jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  private parseMultipart(rawBody: string): { metadata: any; content: string } {
    const trimmed = rawBody.replace(/^\r?\n/, "");
    const boundaryMatch = trimmed.match(/^--([^\r\n]+)/);
    if (!boundaryMatch) throw new Error("Invalid multipart body");
    const boundary = boundaryMatch[1];
    const parts = trimmed.split(`--${boundary}`).slice(1, -1);
    const metaPart = parts[0] || "";
    const contentPart = parts[1] || "";

    const metaJson = metaPart.split("\r\n\r\n").slice(1).join("\r\n\r\n").trim();
    const contentRaw = contentPart.split("\r\n\r\n").slice(1).join("\r\n\r\n");
    const content = contentRaw.replace(/\r\n$/, "");

    return {
      metadata: metaJson ? JSON.parse(metaJson) : {},
      content,
    };
  }

  private matchesDriveQuery(file: MockDriveFile, q: string): boolean {
    if (/trashed\s*=\s*false/.test(q) && file.trashed) return false;

    const mimeMatch = q.match(/mimeType\s*=\s*'([^']+)'/);
    if (mimeMatch && file.mimeType !== mimeMatch[1]) return false;

    const parentMatch = q.match(/'([^']+)'\s+in\s+parents/);
    if (parentMatch && !file.parents.includes(parentMatch[1])) return false;

    // Handle OR clause: (appProperties has { key='...' and value='...' } or name = '...')
    const orGroupMatch = q.match(/\(([^)]+)\s+or\s+([^)]+)\)/);
    if (orGroupMatch) {
      const leftOk = this.matchesSingleClause(file, orGroupMatch[1]);
      const rightOk = this.matchesSingleClause(file, orGroupMatch[2]);
      return leftOk || rightOk;
    }

    const nameMatch = q.match(/name\s*=\s*'([^']+)'/);
    if (nameMatch) {
      const expectedName = nameMatch[1].replace(/\\'/g, "'").replace(/\\\\/g, "\\");
      if (file.name !== expectedName) return false;
    }

    const propMatches = [
      ...q.matchAll(/appProperties\s+has\s*\{\s*key\s*=\s*'([^']+)'\s+and\s+value\s*=\s*'([^']+)'\s*\}/g),
    ];
    for (const m of propMatches) {
      const key = m[1];
      const val = m[2].replace(/\\'/g, "'").replace(/\\\\/g, "\\");
      if (file.appProperties[key] !== val) return false;
    }

    return true;
  }

  private matchesSingleClause(file: MockDriveFile, clause: string): boolean {
    const prop = clause.match(/appProperties\s+has\s*\{\s*key\s*=\s*'([^']+)'\s+and\s+value\s*=\s*'([^']+)'\s*\}/);
    if (prop) {
      const val = prop[2].replace(/\\'/g, "'").replace(/\\\\/g, "\\");
      return file.appProperties[prop[1]] === val;
    }
    const name = clause.match(/name\s*=\s*'([^']+)'/);
    if (name) {
      const expected = name[1].replace(/\\'/g, "'").replace(/\\\\/g, "\\");
      return file.name === expected;
    }
    return false;
  }

  handleFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(urlStr);
    const method = (init?.method || "GET").toUpperCase();

    if (this.return401) {
      return this.jsonResponse({ error: { code: 401, message: "Invalid Credentials" } }, 401);
    }

    // ---- GOOGLE DRIVE UPLOAD API ----
    if (url.hostname === "www.googleapis.com" && url.pathname.startsWith("/upload/drive/v3/files")) {
      if (this.failDriveWrites) throw new TypeError("Failed to fetch (simulated network offline)");
      const bodyStr = String(init?.body || "");
      const { metadata, content } = this.parseMultipart(bodyStr);

      if (method === "POST") {
        const id = this.nextId("file");
        const now = new Date().toISOString();
        const file: MockDriveFile = {
          id,
          name: metadata.name || "untitled.json",
          mimeType: metadata.mimeType || "application/json",
          parents: metadata.parents || [],
          appProperties: metadata.appProperties || {},
          modifiedTime: now,
          webViewLink: `https://drive.google.com/file/d/${id}/view`,
          trashed: false,
          content,
        };
        this.files.set(id, file);
        return this.jsonResponse({
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          modifiedTime: file.modifiedTime,
          webViewLink: file.webViewLink,
          appProperties: file.appProperties,
        });
      }

      if (method === "PATCH") {
        const fileId = url.pathname.split("/").pop() || "";
        const existing = this.files.get(fileId);
        if (!existing) return this.jsonResponse({ error: { message: "Not Found" } }, 404);
        existing.name = metadata.name || existing.name;
        existing.appProperties = { ...existing.appProperties, ...(metadata.appProperties || {}) };
        existing.content = content;
        existing.modifiedTime = new Date().toISOString();
        return this.jsonResponse({
          id: existing.id,
          name: existing.name,
          mimeType: existing.mimeType,
          modifiedTime: existing.modifiedTime,
          webViewLink: existing.webViewLink,
          appProperties: existing.appProperties,
        });
      }
    }

    // ---- GOOGLE DRIVE FILES API ----
    if (url.hostname === "www.googleapis.com" && url.pathname.startsWith("/drive/v3/files")) {
      const pathParts = url.pathname.replace("/drive/v3/files", "").split("/").filter(Boolean);

      // List files: GET /drive/v3/files
      if (method === "GET" && pathParts.length === 0) {
        if (this.failDriveReads) throw new TypeError("Failed to fetch (simulated network offline)");
        const q = url.searchParams.get("q") || "";
        const requestedSize = Number(url.searchParams.get("pageSize") || "100");
        const pageSize = Math.min(requestedSize, this.maxPageSize);
        const pageToken = url.searchParams.get("pageToken");
        const offset = pageToken ? Number(pageToken) : 0;

        const matched = Array.from(this.files.values()).filter((f) => this.matchesDriveQuery(f, q));
        const page = matched.slice(offset, offset + pageSize);
        const nextPageToken = offset + pageSize < matched.length ? String(offset + pageSize) : undefined;

        return this.jsonResponse({
          files: page.map((f) => ({
            id: f.id,
            name: f.name,
            mimeType: f.mimeType,
            modifiedTime: f.modifiedTime,
            webViewLink: f.webViewLink,
            appProperties: f.appProperties,
            parents: f.parents,
            trashed: f.trashed,
          })),
          nextPageToken,
        });
      }

      // Create folder/metadata-only file: POST /drive/v3/files
      if (method === "POST" && pathParts.length === 0) {
        if (this.failDriveWrites) throw new TypeError("Failed to fetch (simulated network offline)");
        const metadata = JSON.parse(String(init?.body || "{}"));
        const id = this.nextId(metadata.mimeType?.includes("folder") ? "folder" : "file");
        const now = new Date().toISOString();
        const file: MockDriveFile = {
          id,
          name: metadata.name || "Folder",
          mimeType: metadata.mimeType || "application/octet-stream",
          parents: metadata.parents || [],
          appProperties: metadata.appProperties || {},
          modifiedTime: now,
          webViewLink: `https://drive.google.com/drive/folders/${id}`,
          trashed: false,
          content: "",
        };
        this.files.set(id, file);
        return this.jsonResponse({
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          webViewLink: file.webViewLink,
          appProperties: file.appProperties,
        });
      }

      const fileId = pathParts[0];
      const existing = this.files.get(fileId);

      // GET /drive/v3/files/:id (metadata or ?alt=media)
      if (method === "GET" && fileId) {
        if (this.failDriveReads) throw new TypeError("Failed to fetch (simulated network offline)");
        if (!existing || existing.trashed) {
          return this.jsonResponse({ error: { message: "File not found" } }, 404);
        }
        if (url.searchParams.get("alt") === "media") {
          return new Response(existing.content, {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return this.jsonResponse({
          id: existing.id,
          name: existing.name,
          mimeType: existing.mimeType,
          modifiedTime: existing.modifiedTime,
          webViewLink: existing.webViewLink,
          appProperties: existing.appProperties,
          parents: existing.parents,
          trashed: existing.trashed,
        });
      }

      // PATCH /drive/v3/files/:id (move parents / update metadata)
      if (method === "PATCH" && fileId) {
        if (this.failDriveWrites) throw new TypeError("Failed to fetch (simulated network offline)");
        if (!existing) return this.jsonResponse({ error: { message: "Not Found" } }, 404);
        const addParents = url.searchParams.get("addParents");
        const removeParents = url.searchParams.get("removeParents");
        if (removeParents) {
          const toRemove = new Set(removeParents.split(","));
          existing.parents = existing.parents.filter((p) => !toRemove.has(p));
        }
        if (addParents) {
          for (const p of addParents.split(",")) {
            if (!existing.parents.includes(p)) existing.parents.push(p);
          }
        }
        if (init?.body) {
          const meta = JSON.parse(String(init.body));
          if (meta.appProperties) {
            existing.appProperties = { ...existing.appProperties, ...meta.appProperties };
          }
        }
        existing.modifiedTime = new Date().toISOString();
        return this.jsonResponse({ id: existing.id, parents: existing.parents, appProperties: existing.appProperties });
      }

      // DELETE /drive/v3/files/:id
      if (method === "DELETE" && fileId) {
        if (this.failDriveWrites) throw new TypeError("Failed to fetch (simulated network offline)");
        if (!existing) return this.jsonResponse({ error: { message: "Not Found" } }, 404);
        this.files.delete(fileId);
        return new Response(null, { status: 204 });
      }
    }

    // ---- GOOGLE SHEETS v4 API ----
    if (url.hostname === "sheets.googleapis.com" && url.pathname.startsWith("/v4/spreadsheets")) {
      if (this.failSheets) {
        return this.jsonResponse({ error: { code: 503, message: "Sheets service temporarily unavailable" } }, 503);
      }

      const tail = url.pathname.replace("/v4/spreadsheets", "");

      // POST /v4/spreadsheets (create spreadsheet)
      if (method === "POST" && tail === "") {
        const body = JSON.parse(String(init?.body || "{}"));
        const id = this.nextId("sheet");
        const title = body.properties?.title || SPREADSHEET_TITLE;
        const sheetName = body.sheets?.[0]?.properties?.title || "Cotizaciones";
        const sheet: MockSheetData = {
          spreadsheetId: id,
          title,
          sheetId: 0,
          sheetName,
          rows: [],
        };
        this.spreadsheets.set(id, sheet);
        // Also register in Drive files list
        this.files.set(id, {
          id,
          name: title,
          mimeType: "application/vnd.google-apps.spreadsheet",
          parents: ["root"],
          appProperties: {},
          modifiedTime: new Date().toISOString(),
          webViewLink: `https://docs.google.com/spreadsheets/d/${id}/edit`,
          trashed: false,
          content: "",
        });
        return this.jsonResponse({
          spreadsheetId: id,
          spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${id}/edit`,
          sheets: [{ properties: { sheetId: 0, title: sheetName } }],
        });
      }

      // Extract spreadsheetId (stripping :batchUpdate suffix if present)
      const segs = tail.split("/").filter(Boolean);
      const rawFirstSeg = segs[0] || "";
      const isBatchUpdate = rawFirstSeg.endsWith(":batchUpdate");
      const spreadsheetId = isBatchUpdate ? rawFirstSeg.replace(/:batchUpdate$/, "") : rawFirstSeg;
      const sheet = this.spreadsheets.get(spreadsheetId);
      if (!sheet) return this.jsonResponse({ error: { code: 404, message: "Spreadsheet not found" } }, 404);

      // GET /v4/spreadsheets/:id (metadata)
      if (method === "GET" && segs.length === 1 && !isBatchUpdate) {
        return this.jsonResponse({
          spreadsheetId: sheet.spreadsheetId,
          spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${sheet.spreadsheetId}/edit`,
          sheets: [{ properties: { sheetId: sheet.sheetId, title: sheet.sheetName } }],
        });
      }

      // POST /v4/spreadsheets/:id:batchUpdate (deleteDimension)
      if (method === "POST" && isBatchUpdate) {
        const body = JSON.parse(String(init?.body || "{}"));
        for (const req of body.requests || []) {
          if (req.deleteDimension?.range) {
            const { startIndex, endIndex } = req.deleteDimension.range;
            sheet.rows.splice(startIndex, endIndex - startIndex);
          }
        }
        return this.jsonResponse({ spreadsheetId, replies: [] });
      }

      // Values operations: /v4/spreadsheets/:id/values/:range...
      if (segs[1] === "values") {
        const rangePart = decodeURIComponent(segs.slice(2).join("/"));

        // Clear: POST .../values/:range:clear
        if (method === "POST" && rangePart.endsWith(":clear")) {
          sheet.rows = [];
          return this.jsonResponse({ spreadsheetId });
        }

        // Append: POST .../values/:range:append
        if (method === "POST" && rangePart.endsWith(":append")) {
          const body = JSON.parse(String(init?.body || "{}"));
          const newRows: string[][] = (body.values || []).map((r: any[]) => r.map((v) => String(v ?? "")));
          sheet.rows.push(...newRows);
          return this.jsonResponse({ spreadsheetId, updates: { updatedRows: newRows.length } });
        }

        // Get: GET .../values/:range
        if (method === "GET") {
          return this.jsonResponse({
            range: rangePart,
            majorDimension: "ROWS",
            values: sheet.rows.map((r) => [...r]),
          });
        }

        // Put: PUT .../values/:range
        if (method === "PUT") {
          const body = JSON.parse(String(init?.body || "{}"));
          const incoming: string[][] = (body.values || []).map((r: any[]) => r.map((v) => String(v ?? "")));
          const rowMatch = rangePart.match(/![A-Z]+(\d+)(?::[A-Z]+(\d+))?/);
          const startRow1 = rowMatch ? Number(rowMatch[1]) : 1;
          for (let i = 0; i < incoming.length; i++) {
            const idx = startRow1 - 1 + i;
            while (sheet.rows.length <= idx) sheet.rows.push([]);
            sheet.rows[idx] = incoming[i];
          }
          return this.jsonResponse({ spreadsheetId, updatedRows: incoming.length });
        }
      }
    }

    throw new Error(`Unhandled mock fetch: ${method} ${urlStr}`);
  };
}

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

function makeSampleQuote(overrides: Partial<Cotizacion> = {}): Cotizacion {
  const id = overrides.id || "2026-12-00010";
  const parts = id.split("-");
  const prefix = overrides.prefix || `${parts[0]}-${parts[1]}-`;
  const numero = overrides.numero || parts[2];
  return {
    id,
    prefix,
    numero,
    fecha: "24/12/2026",
    cliente: {
      nombre: "INVERSIONES DEL SUR S.A.C.",
      ruc: "20601234567",
      contacto: "Lic. Carlos Mendoza",
      telefono: "+51 984 123 456",
    },
    proyecto: "Campaña Corporativa Q1",
    items: [
      {
        id: "it-1",
        producto: "Folders Foldcote C14 con plastificado mate",
        cantidad: 2,
        unidad: "Ciento",
        valorUnitario: 350,
        confirmed: true,
      },
      {
        id: "it-2",
        producto: "Afiches A3 couché de 115gr",
        cantidad: 3,
        unidad: "Ciento",
        valorUnitario: 180,
        confirmed: true,
      },
    ],
    observaciones: "• Forma de pago: 50% adelanto.\n• Entrega en 3 días hábiles.",
    igvActivo: true,
    subtotal: 1240,
    igv: 200.88,
    total: 1316.88,
    moneda: "S/",
    discountPercentage: 10,
    themeColor: "#2CB1C9",
    bancoSoles: "215-79762413-0-89",
    cciSoles: "00221517976241308924",
    bancoDolares: "736-0607603",
    cciDolares: "",
    detracciones: "00-101-123456",
    brandName: "ONE ESTUDIO GRÁFICO",
    brandSubtitle: "Diseño & Impresión Publicitaria",
    emisorNombre: "OBED GUEVARA",
    emisorRuc: "10417585350",
    emisorTelefono: "+51 991 820 589",
    emisorEmail: "obedjoel@gmail.com",
    emisorDireccion: "Arequipa, Perú",
    taxRate: 18,
    status: "pendiente",
    createdAt: "2026-12-24T10:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
    ...overrides,
  };
}

async function runTests() {
  const mock = new GoogleWorkspaceMockServer();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mock.handleFetch as typeof fetch;

  const TOKEN = "fake-google-oauth-access-token";
  let passed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    mock.reset();
    try {
      await fn();
      passed++;
      console.log(`  ✓ ${name}`);
    } catch (err) {
      console.error(`  ✗ ${name}`);
      throw err;
    }
  }

  console.log("Ejecutando verificaciones reales de sincronización Google Drive + Sheets:\n");

  try {
    // ------------------------------------------------------------------------
    // TEST 0: Single-owner authorized email enforcement
    // ------------------------------------------------------------------------
    await test("0. Autenticación restringida a la cuenta autorizada única", () => {
      assert.equal(isAuthorizedEmail(AUTHORIZED_EMAIL), true);
      assert.equal(isAuthorizedEmail(AUTHORIZED_EMAIL.toUpperCase()), true);
      assert.equal(isAuthorizedEmail("otro.usuario@gmail.com"), false);
      assert.equal(isAuthorizedEmail(null), false);
      assert.equal(isAuthorizedEmail(""), false);
    });

    // ------------------------------------------------------------------------
    // TEST 1 & 5: Save quote in Session A -> Recover in Session B with ALL fields preserved
    // ------------------------------------------------------------------------
    await test("1 & 5. Guardar cotización en Sesión A, recuperarla en Sesión B y conservar todos los campos/formatos", async () => {
      const sessionA = createMemoryStorage();
      const sessionB = createMemoryStorage();
      const original = makeSampleQuote();

      const saved = await saveQuoteWithSync(original, {
        accessToken: TOKEN,
        isOnline: true,
        storage: sessionA,
      });

      assert.equal(saved.status, "synced");
      assert.ok(saved.savedQuote.driveFileId, "Debe guardar driveFileId");
      assert.equal(saved.sheetsWarning, undefined);

      // Session B starts completely empty
      assert.equal(readLocalQuotes(sessionB).length, 0);
      const syncB = await syncAllWithCloud({
        accessToken: TOKEN,
        isOnline: true,
        storage: sessionB,
      });

      assert.equal(syncB.status, "synced");
      assert.equal(syncB.downloaded, 1);
      assert.equal(syncB.mergedQuotes.length, 1);

      const recovered = syncB.mergedQuotes[0];
      // Verify EVERY field and format preserved
      assert.equal(recovered.id, original.id);
      assert.equal(recovered.prefix, original.prefix);
      assert.equal(recovered.numero, original.numero);
      assert.equal(recovered.fecha, original.fecha);
      assert.deepEqual(recovered.cliente, original.cliente);
      assert.equal(recovered.proyecto, original.proyecto);
      assert.deepEqual(recovered.items, original.items);
      assert.equal(recovered.observaciones, original.observaciones);
      assert.equal(recovered.igvActivo, original.igvActivo);
      assert.equal(recovered.subtotal, original.subtotal);
      assert.equal(recovered.igv, original.igv);
      assert.equal(recovered.total, original.total);
      assert.equal(recovered.moneda, original.moneda);
      assert.equal(recovered.discountPercentage, original.discountPercentage);
      assert.equal(recovered.themeColor, original.themeColor);
      assert.equal(recovered.bancoSoles, original.bancoSoles);
      assert.equal(recovered.cciSoles, original.cciSoles);
      assert.equal(recovered.bancoDolares, original.bancoDolares);
      assert.equal(recovered.detracciones, original.detracciones);
      assert.equal(recovered.brandName, original.brandName);
      assert.equal(recovered.brandSubtitle, original.brandSubtitle);
      assert.equal(recovered.emisorNombre, original.emisorNombre);
      assert.equal(recovered.emisorRuc, original.emisorRuc);
      assert.equal(recovered.emisorTelefono, original.emisorTelefono);
      assert.equal(recovered.emisorEmail, original.emisorEmail);
      assert.equal(recovered.emisorDireccion, original.emisorDireccion);
      assert.equal(recovered.taxRate, original.taxRate);
      assert.equal(recovered.status, original.status);
      assert.equal(recovered.createdAt, original.createdAt);

      // Verify Google Sheets row also matches 13 columns
      const sheetId = saved.meta.spreadsheetId!;
      const rawSheet = mock.spreadsheets.get(sheetId)!;
      assert.deepEqual(rawSheet.rows[0], [...SHEET_HEADERS]);
      const sheetRows = await getSpreadsheetData(sheetId, TOKEN);
      assert.equal(sheetRows.length, 1, "Debe haber 1 fila de datos en Sheets");
      assert.equal(sheetRows[0].id, original.id);
      assert.equal(sheetRows[0].cliente, original.cliente.nombre);
      assert.equal(sheetRows[0].driveFileId, saved.savedQuote.driveFileId);
    });

    // ------------------------------------------------------------------------
    // TEST 2: Edit quote -> updates exact same Drive file & Sheets row, keeps createdAt & number
    // ------------------------------------------------------------------------
    await test("2. Editar cotización actualiza el mismo archivo en Drive y fila en Sheets sin cambiar número ni createdAt", async () => {
      const storage = createMemoryStorage();
      const q1 = makeSampleQuote({ id: "2026-12-00025", numero: "00025" });

      const firstSave = await saveQuoteWithSync(q1, {
        accessToken: TOKEN,
        isOnline: true,
        storage,
      });
      const initialFileId = firstSave.savedQuote.driveFileId!;

      // Wait 5ms so updatedAt strictly advances
      await new Promise((r) => setTimeout(r, 5));

      const edited: Cotizacion = {
        ...firstSave.savedQuote,
        proyecto: "Campaña Corporativa Q1 - Revisión Final",
        total: 1850.5,
        status: "aprobada",
        updatedAt: new Date().toISOString(),
      };

      const secondSave = await saveQuoteWithSync(edited, {
        accessToken: TOKEN,
        isOnline: true,
        baseRemoteUpdatedAt: firstSave.savedQuote.updatedAt,
        storage,
      });

      assert.equal(secondSave.status, "synced");
      assert.equal(secondSave.savedQuote.id, "2026-12-00025", "El número no debe cambiar al editar");
      assert.equal(secondSave.savedQuote.driveFileId, initialFileId, "Debe actualizar el mismo archivo en Drive");
      assert.equal(secondSave.savedQuote.createdAt, q1.createdAt, "Debe conservar createdAt original");
      assert.notEqual(secondSave.savedQuote.updatedAt, q1.createdAt, "updatedAt debe actualizarse");

      // Check Drive has exactly 1 quote file (no duplicates)
      const folder = await getOrCreateDriveFolder(TOKEN);
      const listed = await listQuotesFromDrive(TOKEN, folder.id);
      assert.equal(listed.quotes.length, 1);
      assert.equal(listed.quotes[0].proyecto, "Campaña Corporativa Q1 - Revisión Final");
      assert.equal(listed.quotes[0].status, "aprobada");

      // Check Sheets has exactly 1 data row (updated in place)
      const sheetRows = await getSpreadsheetData(secondSave.meta.spreadsheetId!, TOKEN);
      assert.equal(sheetRows.length, 1, "Solo 1 fila actualizada en Sheets");
      assert.equal(sheetRows[0].proyecto, "Campaña Corporativa Q1 - Revisión Final");
      assert.equal(sheetRows[0].estado, "aprobada");
    });

    // ------------------------------------------------------------------------
    // TEST 3: Delete quote -> never reappears on other session sync
    // ------------------------------------------------------------------------
    await test("3. Eliminar cotización borra de Drive/Sheets, registra tombstone y no reaparece al sincronizar otra sesión", async () => {
      const sessionA = createMemoryStorage();
      const sessionB = createMemoryStorage();

      const q1 = makeSampleQuote({ id: "2026-12-00030", numero: "00030" });
      const q2 = makeSampleQuote({ id: "2026-12-00032", numero: "00032" });

      await saveQuoteWithSync(q1, { accessToken: TOKEN, isOnline: true, storage: sessionA });
      await saveQuoteWithSync(q2, { accessToken: TOKEN, isOnline: true, storage: sessionA });

      // Session B downloads both
      const bFirst = await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: sessionB });
      assert.equal(bFirst.mergedQuotes.length, 2);

      // Session A deletes q1
      const delRes = await deleteQuoteWithSync("2026-12-00030", {
        accessToken: TOKEN,
        isOnline: true,
        storage: sessionA,
      });
      assert.equal(delRes.status, "synced");
      assert.equal(delRes.mergedQuotes.length, 1);

      // Verify Sheets row removed
      const sheetRows = await getSpreadsheetData(delRes.meta.spreadsheetId!, TOKEN);
      assert.equal(sheetRows.length, 1, "Solo q2 debe quedar en Sheets");
      assert.equal(sheetRows[0].id, "2026-12-00032");

      // Session B (which still has q1 locally!) syncs with Drive
      const bSecond = await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: sessionB });
      assert.equal(bSecond.status, "synced");
      assert.equal(bSecond.mergedQuotes.length, 1, "q1 NO debe reaparecer en Sesión B");
      assert.equal(bSecond.mergedQuotes[0].id, "2026-12-00032");

      // Double check Drive still only has q2
      const folder = await getOrCreateDriveFolder(TOKEN);
      const listed = await listQuotesFromDrive(TOKEN, folder.id);
      assert.equal(listed.quotes.length, 1);
      assert.ok(listed.tombstones["2026-12-00030"], "Tombstone debe persistir en Drive");
    });

    // ------------------------------------------------------------------------
    // TEST 4: Network failure recovery, local preservation, non-fatal Sheets error & rebuild
    // ------------------------------------------------------------------------
    await test("4. Recuperación ante fallo de conexión, protección de copia local y tolerancia a fallo de Sheets", async () => {
      const storage = createMemoryStorage();
      const qOffline = makeSampleQuote({ id: "2026-12-00040", numero: "00040" });

      // 4a. Save while offline -> queued as pending, never claims synced
      const offlineSave = await saveQuoteWithSync(qOffline, {
        accessToken: TOKEN,
        isOnline: false,
        storage,
      });
      assert.equal(offlineSave.status, "pending");
      assert.equal(readLocalQuotes(storage).length, 1);
      assert.equal(readPendingQueue(storage).length, 1);

      // 4b. Failed download must NOT erase local copy and must NOT claim synced
      mock.failDriveReads = true;
      const failedSync = await syncAllWithCloud({
        accessToken: TOKEN,
        isOnline: true,
        storage,
      });
      assert.notEqual(failedSync.status, "synced", "Nunca debe reportar sincronizado si falló Drive");
      assert.ok(failedSync.errorMessage, "Debe incluir detalle del error de conexión");
      assert.equal(readLocalQuotes(storage).length, 1, "Fallo de descarga NO debe borrar copia local");
      assert.equal(readPendingQueue(storage).length, 1, "Cola pendiente debe permanecer intacta");

      // 4b-bis. Expired OAuth token (401) -> returns error + authRequired: true
      mock.failDriveReads = false;
      mock.return401 = true;
      const expiredSync = await syncAllWithCloud({
        accessToken: TOKEN,
        isOnline: true,
        storage,
      });
      assert.equal(expiredSync.status, "error");
      assert.equal(expiredSync.authRequired, true, "Debe exigir reautorización ante 401");
      assert.equal(readLocalQuotes(storage).length, 1, "401 NO debe borrar copia local");
      mock.return401 = false;

      // 4c. Reconnect with Drive healthy, but Sheets failing -> Drive MUST succeed, Sheets warning non-fatal
      mock.failSheets = true;
      const recoveredSync = await syncAllWithCloud({
        accessToken: TOKEN,
        isOnline: true,
        storage,
      });
      assert.equal(recoveredSync.status, "synced", "Drive se sincronizó correctamente aunque Sheets falló");
      assert.equal(recoveredSync.uploaded, 1);
      assert.equal(readPendingQueue(storage).length, 0);
      assert.ok(recoveredSync.sheetsWarning, "Debe informar aviso no fatal de Sheets");

      // 4d. Sheets comes back -> Rebuild index from Drive
      mock.failSheets = false;
      const rebuilt = await rebuildSheetsFromDrive(TOKEN, storage);
      assert.equal(rebuilt.rowCount, 1);
      const sheetRows = await getSpreadsheetData(rebuilt.meta.spreadsheetId!, TOKEN);
      assert.equal(sheetRows.length, 1);
      assert.equal(sheetRows[0].id, "2026-12-00040");
    });

    // ------------------------------------------------------------------------
    // TEST 6: No duplicate folders/files/rows + Pagination > 100 files
    // ------------------------------------------------------------------------
    await test("6. Sin duplicados (carpetas, archivos y filas) + paginación de >100 archivos en Drive", async () => {
      // 6a. Concurrent folder lookups -> exactly 1 folder
      const folders = await Promise.all([
        getOrCreateDriveFolder(TOKEN),
        getOrCreateDriveFolder(TOKEN),
        getOrCreateDriveFolder(TOKEN),
        getOrCreateDriveFolder(TOKEN),
        getOrCreateDriveFolder(TOKEN),
      ]);
      const uniqueFolderIds = new Set(folders.map((f) => f.id));
      assert.equal(uniqueFolderIds.size, 1, "No debe crear carpetas duplicadas");
      const folderId = folders[0].id;

      // 6b. Concurrent quote saves for same ID -> exactly 1 file
      const sameQuote = makeSampleQuote({ id: "2026-12-00050", numero: "00050" });
      await Promise.all([
        saveQuoteToDrive(TOKEN, folderId, sameQuote),
        saveQuoteToDrive(TOKEN, folderId, sameQuote),
        saveQuoteToDrive(TOKEN, folderId, sameQuote),
      ]);
      const quoteFiles = Array.from(mock.files.values()).filter(
        (f) => f.appProperties.cotizacionId === "2026-12-00050"
      );
      assert.equal(quoteFiles.length, 1, "No debe crear archivos duplicados en Drive");

      // 6c. Repeated Sheets upserts -> exactly 1 row
      const rebuilt = await rebuildSheetsFromDrive(TOKEN, createMemoryStorage());
      await upsertQuoteRowInSheet(rebuilt.meta.spreadsheetId!, TOKEN, sameQuote);
      await upsertQuoteRowInSheet(rebuilt.meta.spreadsheetId!, TOKEN, sameQuote);
      const rowsAfter = await getSpreadsheetData(rebuilt.meta.spreadsheetId!, TOKEN);
      assert.equal(rowsAfter.length, 1, "No debe duplicar filas en Sheets");

      // 6d. Pagination > 100 files (insert 124 more = 125 total quotes in Drive; mock pageSize=50 -> 3 pages)
      for (let i = 1; i <= 124; i++) {
        const num = String(100 + i).padStart(5, "0");
        const q = makeSampleQuote({ id: `2026-12-${num}`, numero: num });
        await saveQuoteToDrive(TOKEN, folderId, q);
      }

      const listedAll = await listQuotesFromDrive(TOKEN, folderId);
      assert.equal(listedAll.quotes.length, 125, "Debe recuperar los 125 archivos usando nextPageToken");
      const driveFoldersCount = Array.from(mock.files.values()).filter(
        (f) => f.name === DRIVE_FOLDER_NAME && f.mimeType === "application/vnd.google-apps.folder"
      ).length;
      assert.equal(driveFoldersCount, 1);
    });

    // ------------------------------------------------------------------------
    // TEST 7: Random ascending numbering (+1 to +3) across local + cloud + tombstones
    // ------------------------------------------------------------------------
    await test("7. Numeración aleatoria ascendente (+1 a +3) sobre máximo local, nube y tombstones", () => {
      const prefix = "2026-12-";
      const existing = [
        makeSampleQuote({ id: "2026-12-00010", numero: "00010" }),
        makeSampleQuote({ id: "2026-12-00018", numero: "00018" }),
      ];
      // Even if 00022 was deleted (tombstone), next number MUST exceed 22!
      const tombstones = {
        "2026-12-00022": { id: "2026-12-00022", deletedAt: new Date().toISOString() },
      };

      const seenIncrements = new Set<number>();
      for (let i = 0; i < 100; i++) {
        const nextStr = computeNextRandomQuoteNumber(prefix, existing, tombstones);
        const nextNum = parseInt(nextStr, 10);
        const diff = nextNum - 22;
        assert.ok(diff >= 1 && diff <= 3, `Incremento fuera de rango 1..3: ${diff}`);
        seenIncrements.add(diff);
      }
      assert.ok(seenIncrements.size >= 2, "La numeración debe variar aleatoriamente entre +1, +2 y +3");
    });

    // ------------------------------------------------------------------------
    // TEST 8: Conflict detection prevents accidental overwrite from another device
    // ------------------------------------------------------------------------
    await test("8. Prevención de sobrescritura accidental cuando otro dispositivo modificó la cotización", async () => {
      const deviceA = createMemoryStorage();
      const deviceB = createMemoryStorage();

      const baseQuote = makeSampleQuote({ id: "2026-12-00070", numero: "00070" });
      const initSave = await saveQuoteWithSync(baseQuote, {
        accessToken: TOKEN,
        isOnline: true,
        storage: deviceA,
      });

      // Device B syncs and edits the quote remotely
      await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: deviceB });
      await new Promise((r) => setTimeout(r, 10));
      const deviceBEdit: Cotizacion = {
        ...initSave.savedQuote,
        proyecto: "Editado desde Celular (Dispositivo B)",
        updatedAt: new Date().toISOString(),
      };
      await saveQuoteWithSync(deviceBEdit, {
        accessToken: TOKEN,
        isOnline: true,
        baseRemoteUpdatedAt: initSave.savedQuote.updatedAt,
        storage: deviceB,
      });

      // Device A (stale baseRemoteUpdatedAt) tries to save its own edit -> MUST detect conflict!
      await new Promise((r) => setTimeout(r, 10));
      const deviceAEdit: Cotizacion = {
        ...initSave.savedQuote,
        proyecto: "Editado desde Laptop sin refrescar (Dispositivo A)",
        updatedAt: new Date().toISOString(),
      };
      const conflictRes = await saveQuoteWithSync(deviceAEdit, {
        accessToken: TOKEN,
        isOnline: true,
        baseRemoteUpdatedAt: initSave.savedQuote.updatedAt,
        storage: deviceA,
      });

      assert.equal(conflictRes.status, "conflict", "Debe detectar conflicto en lugar de sobrescribir");
      assert.ok(conflictRes.remoteConflictQuote, "Debe retornar la cotización remota en conflicto");
      assert.equal(conflictRes.remoteConflictQuote.proyecto, "Editado desde Celular (Dispositivo B)");

      // Confirm Drive still holds Device B's version untouched
      const folder = await getOrCreateDriveFolder(TOKEN);
      const listed = await listQuotesFromDrive(TOKEN, folder.id);
      assert.equal(listed.quotes[0].proyecto, "Editado desde Celular (Dispositivo B)");
    });

    // ------------------------------------------------------------------------
    // TEST 9: Safe migration with duplicate & diff detection + Drive readback validation
    // ------------------------------------------------------------------------
    await test("9. Migración segura: detecta duplicados y diferencias, respeta versión más reciente y valida en Drive", async () => {
      const storage = createMemoryStorage();

      // Pre-existing newer version in Drive
      const folder = await getOrCreateDriveFolder(TOKEN);
      const newerInDrive = makeSampleQuote({
        id: "2026-12-00080",
        numero: "00080",
        proyecto: "Versión más reciente en Drive",
        updatedAt: "2026-12-24T15:00:00.000Z",
      });
      await saveQuoteToDrive(TOKEN, folder.id, newerInDrive);

      // Older duplicate in Firestore + unique quote in Firestore + unique quote in Local
      const olderInFirestore = makeSampleQuote({
        id: "2026-12-00080",
        numero: "00080",
        proyecto: "Versión antigua en Firestore",
        updatedAt: "2026-12-24T11:00:00.000Z",
      });
      const onlyInFirestore = makeSampleQuote({
        id: "2026-12-00082",
        numero: "00082",
        proyecto: "Solo en Firestore",
      });
      const onlyInLocal = makeSampleQuote({
        id: "2026-12-00085",
        numero: "00085",
        proyecto: "Solo en LocalStorage",
      });

      const analysis = analyzeMigrationSources({
        localQuotes: [onlyInLocal],
        firestoreQuotes: [olderInFirestore, onlyInFirestore],
        serverQuotes: [],
        driveQuotes: [newerInDrive],
      });

      assert.equal(analysis.expectedFinalQuotes.length, 3);
      assert.deepEqual(analysis.duplicateIds, ["2026-12-00080"]);
      assert.equal(analysis.differences.length, 1);
      assert.equal(analysis.differences[0].winnerSource, "drive");
      assert.equal(analysis.skippedOlderThanDrive, 1);

      const migResult = await executeMigrationToDrive({
        accessToken: TOKEN,
        analysis,
        storage,
      });

      assert.equal(migResult.validated, true);
      assert.equal(migResult.expectedCount, 3);
      assert.equal(migResult.actualDriveCount, 3);
      assert.equal(migResult.missingIds.length, 0);
      assert.equal(migResult.importedCount, 2);
      assert.equal(migResult.sheetsRowCount, 3);

      // Verify Drive did NOT overwrite newerInDrive
      const q80 = migResult.finalQuotes.find((q) => q.id === "2026-12-00080")!;
      assert.equal(q80.proyecto, "Versión más reciente en Drive");

      // Verify tombstones filename constant exists and was never corrupted
      assert.equal(TOMBSTONES_FILENAME, "_deleted_cotizaciones.json");
    });

    // ------------------------------------------------------------------------
    // TEST 10: Protection & conservation of existing local clients & quotes + non-destructive migration
    // ------------------------------------------------------------------------
    await test("10. Conservación íntegra de one_estudio_contactos y one_hist_checkpoint1 + respaldo verificable y migración de clientes", async () => {
      const storage = createMemoryStorage();
      const legacyLocalQuotes: Cotizacion[] = [
        makeSampleQuote({ id: "2026-10-00001", prefix: "2026-10-", numero: "00001", fecha: "05/10/2026" }),
        makeSampleQuote({ id: "2026-11-00004", prefix: "2026-11-", numero: "00004", fecha: "12/11/2026" }),
      ];
      const legacyLocalClients: ClientData[] = [
        { nombre: "CLINICA DEL SUR S.A.C.", ruc: "20554433221", contacto: "Dra. Elena Paredes", telefono: "959111222" },
        { nombre: "FERRETERIA EL CONSTRUCTOR", ruc: "10445566778", contacto: "Pedro Quispe", telefono: "984333444" },
      ];

      // Pre-populate legacy local mode data
      writeLocalQuotes(legacyLocalQuotes, storage);
      writeLocalClients(legacyLocalClients, storage);

      // 1. Create verifiable safety snapshot before any persistence changes
      const snap = ensureLocalSafetySnapshot(storage);
      assert.equal(snap.quotesCount, 2);
      assert.equal(snap.clientsCount, 2);
      assert.ok(readLocalSafetySnapshot(storage), "El snapshot de seguridad debe quedar persistido");

      // 2. Analyze + execute non-destructive migration (including a Firestore duplicate client with missing phone)
      const analysis = analyzeMigrationSources({
        localQuotes: readLocalQuotes(storage),
        firestoreQuotes: [],
        serverQuotes: [],
        driveQuotes: [],
        localClients: readLocalClients(storage),
        firestoreClients: [
          { nombre: "CLINICA DEL SUR S.A.C.", ruc: "20554433221", contacto: "", telefono: "" },
          { nombre: "HOTEL MIRADOR AREQUIPA", ruc: "20609988776", contacto: "Lucía Torres", telefono: "958222111" },
        ],
        driveClients: [],
      });

      assert.equal(analysis.clientCounts.local, 2);
      assert.equal(analysis.clientCounts.firestore, 2);
      assert.equal(analysis.clientDuplicateIds.length, 1);
      assert.equal(analysis.expectedFinalClients.length, 3);

      const migRes = await executeMigrationToDrive({
        accessToken: TOKEN,
        analysis,
        storage,
      });

      assert.equal(migRes.validated, true);
      assert.equal(migRes.clientsValidated, true);
      assert.equal(migRes.actualDriveCount, 2);
      assert.equal(migRes.actualDriveClientsCount, 3);
      assert.equal(migRes.missingClientIds.length, 0);

      // Verify local client data was enriched, never lost or overwritten with empty fields
      const mergedClinica = readLocalClients(storage).find((c) => c.ruc === "20554433221")!;
      assert.equal(mergedClinica.contacto, "Dra. Elena Paredes");
      assert.equal(mergedClinica.telefono, "959111222");
      assert.equal(readLocalQuotes(storage).length, 2);
      assert.equal(readLocalClients(storage).length, 3);
    });

    // ------------------------------------------------------------------------
    // TEST 11: Quote Recycle Bin (soft-delete, restore, permanent delete, empty trash) across devices
    // ------------------------------------------------------------------------
    await test("11. Papelera de Cotizaciones: eliminación lógica, restauración íntegra, borrado definitivo y sync multidispositivo", async () => {
      const deviceA = createMemoryStorage();
      const deviceB = createMemoryStorage();

      const q1 = makeSampleQuote({ id: "2026-12-00101", numero: "00101", proyecto: "Identidad Visual Completa" });
      const q2 = makeSampleQuote({ id: "2026-12-00104", numero: "00104", proyecto: "Señalética Corporativa" });

      await saveQuoteWithSync(q1, { accessToken: TOKEN, isOnline: true, storage: deviceA });
      await saveQuoteWithSync(q2, { accessToken: TOKEN, isOnline: true, storage: deviceA });
      await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: deviceB });
      assert.equal(readLocalQuotes(deviceB).length, 2);

      // 11a. Soft-delete q1 on Device A -> moves to Trash (not permanently purged)
      const softDel = await deleteQuoteWithSync(q1.id, {
        accessToken: TOKEN,
        isOnline: true,
        permanent: false,
        storage: deviceA,
      });
      assert.equal(softDel.status, "synced");
      assert.equal(softDel.mergedQuotes.length, 1);
      assert.ok(softDel.trashedQuotes[q1.id], "q1 debe aparecer en la Papelera");
      assert.equal(softDel.trashedQuotes[q1.id].quote.proyecto, "Identidad Visual Completa");

      // Device B syncs -> q1 removed from active history AND appears in Device B's Trash (never resurrects!)
      const bAfterTrash = await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: deviceB });
      assert.equal(bAfterTrash.mergedQuotes.length, 1);
      assert.ok(bAfterTrash.trashedQuotes[q1.id], "Device B debe ver q1 en Papelera");

      // 11b. Restore q1 from Trash on Device B -> returns with ALL original data to both devices
      const restored = await restoreQuoteFromTrashWithSync(q1.id, {
        accessToken: TOKEN,
        isOnline: true,
        storage: deviceB,
      });
      assert.equal(restored.status, "synced");
      assert.equal(restored.mergedQuotes.length, 2);
      assert.equal(restored.trashedQuotes[q1.id], undefined, "q1 ya no debe estar en Papelera tras restaurar");

      const aAfterRestore = await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: deviceA });
      assert.equal(aAfterRestore.mergedQuotes.length, 2, "Device A debe recuperar q1 restaurada");
      const recoveredQ1 = aAfterRestore.mergedQuotes.find((q) => q.id === q1.id)!;
      assert.equal(recoveredQ1.proyecto, "Identidad Visual Completa");
      assert.equal(recoveredQ1.items.length, 2);

      // 11c. Soft-delete both q1 & q2, permanently delete q1, then Empty Trash for q2
      await deleteQuoteWithSync(q1.id, { accessToken: TOKEN, isOnline: true, permanent: false, storage: deviceA });
      await deleteQuoteWithSync(q2.id, { accessToken: TOKEN, isOnline: true, permanent: false, storage: deviceA });
      const permRes = await permanentlyDeleteQuoteFromTrashWithSync(q1.id, {
        accessToken: TOKEN,
        isOnline: true,
        storage: deviceA,
      });
      assert.equal(permRes.trashedQuotes[q1.id], undefined);
      assert.ok(permRes.trashedQuotes[q2.id]);

      const emptyRes = await emptyTrashWithSync({
        scope: "quotes",
        accessToken: TOKEN,
        isOnline: true,
        storage: deviceA,
      });
      assert.equal(emptyRes.purgedQuotesCount, 1);
      assert.equal(Object.keys(emptyRes.trashedQuotes).length, 0);

      // Device B (stale!) syncs -> BOTH q1 & q2 stay gone from active AND Trash!
      const bAfterPurge = await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: deviceB });
      assert.equal(bAfterPurge.mergedQuotes.length, 0);
      assert.equal(Object.keys(bAfterPurge.trashedQuotes).length, 0);
    });

    // ------------------------------------------------------------------------
    // TEST 12: Client Trash + "Vaciar directorio" keeps historical quotes 100% intact & syncs across devices
    // ------------------------------------------------------------------------
    await test("12. Papelera de Clientes y 'Vaciar directorio': sincroniza borrado/restauración sin alterar cotizaciones históricas", async () => {
      const deviceA = createMemoryStorage();
      const deviceB = createMemoryStorage();

      const c1: ClientData = { nombre: "AGROINDUSTRIAS PERU S.A.", ruc: "20111222333", contacto: "Ana Díaz", telefono: "959000111" };
      const c2: ClientData = { nombre: "TEXTILES AREQUIPA S.R.L.", ruc: "20444555666", contacto: "Luis Salas", telefono: "984000222" };

      // Save historical quote referencing c1
      const histQuote = makeSampleQuote({
        id: "2026-12-00200",
        numero: "00200",
        cliente: c1,
        proyecto: "Catálogo Exportación",
      });
      await saveQuoteWithSync(histQuote, { accessToken: TOKEN, isOnline: true, storage: deviceA });
      await upsertClientWithSync(c1, { accessToken: TOKEN, isOnline: true, storage: deviceA });
      await upsertClientWithSync(c2, { accessToken: TOKEN, isOnline: true, storage: deviceA });

      // Device B syncs -> gets 2 clients + 1 quote
      const bInit = await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: deviceB });
      assert.equal(bInit.clients.length, 2);
      assert.equal(bInit.mergedQuotes.length, 1);

      // "Vaciar directorio de clientes" on Device A -> moves BOTH clients to Trash
      const clearRes = await moveClientsToTrashWithSync(readLocalClients(deviceA), {
        accessToken: TOKEN,
        isOnline: true,
        storage: deviceA,
      });
      assert.equal(clearRes.clients.length, 0);
      assert.equal(Object.keys(clearRes.trashedClients).length, 2);

      // Historical quotation MUST remain 100% untouched!
      assert.equal(readLocalQuotes(deviceA).length, 1);
      assert.equal(readLocalQuotes(deviceA)[0].cliente.nombre, "AGROINDUSTRIAS PERU S.A.");

      // Device B syncs -> sees 0 active clients, 2 trashed clients, and 1 untouched historical quote!
      const bAfterClear = await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: deviceB });
      assert.equal(bAfterClear.clients.length, 0, "Los clientes vaciados no deben reaparecer en Device B");
      assert.equal(Object.keys(bAfterClear.trashedClients).length, 2);
      assert.equal(bAfterClear.mergedQuotes.length, 1);
      assert.equal(bAfterClear.mergedQuotes[0].cliente.nombre, "AGROINDUSTRIAS PERU S.A.");

      // Restore c1 on Device B & permanently delete c2 on Device B
      const c1Id = getClientStableId(c1);
      const c2Id = getClientStableId(c2);
      const restoreRes = await restoreClientFromTrashWithSync(c1Id, {
        accessToken: TOKEN,
        isOnline: true,
        storage: deviceB,
      });
      assert.equal(restoreRes.clients.length, 1);
      assert.equal(restoreRes.clients[0].nombre, "AGROINDUSTRIAS PERU S.A.");

      const purgeRes = await permanentlyDeleteClientFromTrashWithSync(c2Id, {
        accessToken: TOKEN,
        isOnline: true,
        storage: deviceB,
      });
      assert.equal(Object.keys(purgeRes.trashedClients).length, 0);

      // Device A syncs -> c1 restored, c2 permanently gone, historical quote still intact!
      const aFinal = await syncAllWithCloud({ accessToken: TOKEN, isOnline: true, storage: deviceA });
      assert.equal(aFinal.clients.length, 1);
      assert.equal(aFinal.clients[0].nombre, "AGROINDUSTRIAS PERU S.A.");
      assert.equal(Object.keys(aFinal.trashedClients).length, 0);
      assert.equal(aFinal.mergedQuotes.length, 1);
    });

    // ------------------------------------------------------------------------
    // TEST 13: Advanced History Search (date day/month/year, client, RUC, contact, project, number, items[].producto)
    // ------------------------------------------------------------------------
    await test("13. Buscador avanzado en Historial: fecha, cliente, RUC, contacto, proyecto, número, items[].producto, tildes y filtros combinados", () => {
      const qMarzo = makeSampleQuote({
        id: "2026-03-00012",
        prefix: "2026-03-",
        numero: "00012",
        fecha: "15/03/2026",
        status: "aprobada",
        cliente: {
          nombre: "Clínica Odontológica Sonrisa",
          ruc: "20609111222",
          contacto: "Dra. Mónica Gutiérrez",
          telefono: "959111000",
        },
        proyecto: "Renovación de Imagen Institucional",
        items: [
          { id: "1", producto: "Trifoliados couché 150gr con doblez", cantidad: 5, unidad: "Ciento", valorUnitario: 120, confirmed: true },
          { id: "2", producto: "Fotochecks de PVC impresión directa", cantidad: 20, unidad: "Unidad", valorUnitario: 15, confirmed: true },
        ],
      });

      const qJulio = makeSampleQuote({
        id: "2026-07-00045",
        prefix: "2026-07-",
        numero: "00045",
        fecha: "28/07/2026",
        status: "pendiente",
        cliente: {
          nombre: "Maderera Los Andes S.R.L.",
          ruc: "20458889991",
          contacto: "Ing. José Ramírez",
          telefono: "984222333",
        },
        proyecto: "Feria Agroindustrial Fiestas Patrias",
        items: [
          { id: "1", producto: "Banner lona de 12 oz con ollaos", cantidad: 4, unidad: "Unidad", valorUnitario: 85, confirmed: true },
        ],
      });

      const q2025 = makeSampleQuote({
        id: "2025-11-00099",
        prefix: "2025-11-",
        numero: "00099",
        fecha: "03/11/2025",
        status: "rechazada",
        cliente: {
          nombre: "Cafetería El Grano Dorado",
          ruc: "10412345678",
          contacto: "Sofía León",
          telefono: "955444555",
        },
        proyecto: "Menús y Volantes",
        items: [
          { id: "1", producto: "Dípticos plastificados mate", cantidad: 2, unidad: "Ciento", valorUnitario: 210, confirmed: true },
        ],
      });

      const source = [q2025, qMarzo, qJulio];
      const snapshotBefore = JSON.stringify(source);

      // Default sort: newest emission date first (Julio 2026 -> Marzo 2026 -> Nov 2025)
      const allSorted = filterAndSortQuotations(source, { query: "" });
      assert.deepEqual(
        allSorted.map((q) => q.id),
        ["2026-07-00045", "2026-03-00012", "2025-11-00099"]
      );

      // Search by year, Spanish month name, numeric month, and day
      assert.equal(filterAndSortQuotations(source, { query: "2025" }).length, 1);
      assert.equal(filterAndSortQuotations(source, { query: "marzo" })[0].id, "2026-03-00012");
      assert.equal(filterAndSortQuotations(source, { query: "07/2026" })[0].id, "2026-07-00045");
      assert.equal(filterAndSortQuotations(source, { query: "15/03/2026" })[0].id, "2026-03-00012");

      // Search by client name (accent- & case-insensitive)
      assert.equal(filterAndSortQuotations(source, { query: "clinica odontologica" })[0].id, "2026-03-00012");
      assert.equal(filterAndSortQuotations(source, { query: "CAFETERIA" })[0].id, "2025-11-00099");

      // Search by RUC (partial)
      assert.equal(filterAndSortQuotations(source, { query: "2045888" })[0].id, "2026-07-00045");

      // Search by contact (accent-insensitive) & project
      assert.equal(filterAndSortQuotations(source, { query: "monica gutierrez" })[0].id, "2026-03-00012");
      assert.equal(filterAndSortQuotations(source, { query: "fiestas patrias" })[0].id, "2026-07-00045");

      // Search by quote number
      assert.equal(filterAndSortQuotations(source, { query: "00045" })[0].id, "2026-07-00045");

      // Search inside items[].producto (accent-insensitive)
      assert.equal(filterAndSortQuotations(source, { query: "trifoliados couche" })[0].id, "2026-03-00012");
      assert.equal(filterAndSortQuotations(source, { query: "lona de 12 oz" })[0].id, "2026-07-00045");
      assert.equal(filterAndSortQuotations(source, { query: "dipticos" })[0].id, "2025-11-00099");
      assert.ok(getMatchingItemSnippet(qMarzo, "fotochecks")?.includes("Fotochecks"));

      // Combined query + status + date range
      const combined = filterAndSortQuotations(source, {
        query: "2026",
        status: "aprobada",
        dateFrom: "2026-03-01",
        dateTo: "2026-03-31",
      });
      assert.equal(combined.length, 1);
      assert.equal(combined[0].id, "2026-03-00012");

      // Confirm source array was NEVER mutated
      assert.equal(JSON.stringify(source), snapshotBefore);
    });

    // ------------------------------------------------------------------------
    // TEST 14: Directory & Trash search helpers
    // ------------------------------------------------------------------------
    await test("14. Buscadores de Directorio de Clientes y Papelera (nombre, RUC, contacto, teléfono y número)", () => {
      const clients: ClientData[] = [
        { nombre: "Óptica Visión Clara", ruc: "20511223344", contacto: "Andrés Peña", telefono: "959888777" },
        { nombre: "Imprenta Gráfica Sur", ruc: "10455667788", contacto: "Rosa Choque", telefono: "984111222" },
      ];
      assert.equal(filterClients(clients, "optica")[0].ruc, "20511223344");
      assert.equal(filterClients(clients, "1045566")[0].nombre, "Imprenta Gráfica Sur");
      assert.equal(filterClients(clients, "andres pena")[0].ruc, "20511223344");
      assert.equal(filterClients(clients, "984111")[0].nombre, "Imprenta Gráfica Sur");

      const trashedQ = {
        "2026-12-00300": {
          id: "2026-12-00300",
          quote: makeSampleQuote({ id: "2026-12-00300", numero: "00300", cliente: clients[0] }),
          deletedAt: "2026-12-24T18:00:00.000Z",
        },
      };
      assert.equal(filterTrashedQuotes(trashedQ, "00300").length, 1);
      assert.equal(filterTrashedQuotes(trashedQ, "vision clara").length, 1);

      const trashedC = {
        c1: { id: "c1", client: clients[1], deletedAt: "2026-12-24T19:00:00.000Z" },
      };
      assert.equal(filterTrashedClients(trashedC, "grafica sur").length, 1);
      assert.equal(filterTrashedClients(trashedC, "1045566").length, 1);
    });

    console.log(`\n✅ TODAS LAS PRUEBAS PASARON EXITOSAMENTE (${passed}/${passed}).`);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

runTests().catch((err) => {
  console.error("\n❌ FALLÓ UNA PRUEBA:", err);
  process.exit(1);
});
