import assert from "node:assert/strict";
import type { Cotizacion, TrashedQuote } from "../src/types";
import {
  LOCAL_CLIENTS_KEY,
  LOCAL_QUOTES_KEY,
  LOCAL_TRASH_QUOTES_KEY,
  readLocalClients,
  readLocalQuotes,
  writeLocalClients,
  writeLocalQuotes,
  writeLocalTrashedQuotes,
} from "../src/syncService";
import {
  buildNewQuoteTabUrl,
  clearTabDraft,
  computeNextQuoteNumberAcrossTabs,
  ensureAvailableQuoteNumberBeforeSave,
  readActiveTabNumbers,
  readSharedIssuerConfig,
  readTabDraft,
  registerActiveTabNumber,
  resolveTabSession,
  unregisterActiveTabNumber,
  writeTabDraft,
  type IterableStorageLike,
  type TabDraftPayload,
} from "../src/tabSessionManager";

function createMemoryStorage(): IterableStorageLike {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

function makeQuote(id: string, prefix: string, numero: string, clientName: string): Cotizacion {
  return {
    id,
    prefix,
    numero,
    fecha: "25/12/2026",
    cliente: { nombre: clientName, ruc: "20551234567", contacto: "Ana", telefono: "999111222" },
    proyecto: `Proyecto ${id}`,
    items: [
      { id: "it1", cantidad: 2, unidad: "Millar", producto: "Tarjetas", valorUnitario: 120, confirmed: true },
    ],
    subtotal: 240,
    igv: 43.2,
    total: 283.2,
    igvActivo: true,
    observaciones: "50% adelanto",
    moneda: "S/",
    createdAt: "2026-12-25T10:00:00.000Z",
    updatedAt: "2026-12-25T10:00:00.000Z",
  };
}

function makeDraft(
  prefix: string,
  numero: string,
  clientName: string,
  proyecto: string
): TabDraftPayload {
  return {
    cliente: { nombre: clientName, ruc: "20601234567", contacto: "Contacto", telefono: "987654321" },
    proyecto,
    prefix,
    numero,
    observaciones: `Obs ${proyecto}`,
    igvActivo: true,
    items: [{ id: "1", cantidad: 1, unidad: "Unidad", producto: `Servicio ${proyecto}`, valorUnitario: 500, confirmed: true }],
    status: "pendiente",
    editingQuoteId: null,
    editingQuoteCreatedAt: null,
    editingQuoteBaseUpdatedAt: null,
    editingQuoteDriveFileId: null,
    moneda: "S/",
    discountPercentage: 0,
    themeColor: "#2CB1C9",
    bancoSoles: "21579762413089",
    cciSoles: "00221517976241308924",
    bancoDolares: "4320300629",
    cciDolares: "00943220432030062969",
    detracciones: "00101821358",
    brandName: "ONE ESTUDIO GRÁFICO",
    brandSubtitle: "ESTUDIO GRÁFICO",
    emisorNombre: "OBED GUEVARA",
    emisorRuc: "10417585350",
    emisorTelefono: "+51 991 820 589",
    emisorEmail: "obedjoel@gmail.com",
    emisorDireccion: "Leoncio Prado V7, Paucarpata",
    taxRate: 18,
  };
}

async function runTests() {
  const sharedLocal = createMemoryStorage();
  const tabASession = createMemoryStorage();
  const tabBSession = createMemoryStorage();
  const prefix = "2026-12-";

  // Seed existing local history & clients to confirm zero data loss
  const historicalQuotes = [
    makeQuote(`${prefix}00120`, prefix, "00120", "Cliente Histórico 1"),
    makeQuote(`${prefix}00122`, prefix, "00122", "Cliente Histórico 2"),
  ];
  writeLocalQuotes(historicalQuotes, sharedLocal);
  writeLocalClients(
    [
      { id: "c1", nombre: "Cliente Histórico 1", ruc: "20111111111", contacto: "Luis", telefono: "999000111" },
      { id: "c2", nombre: "Cliente Histórico 2", ruc: "20222222222", contacto: "María", telefono: "999000222" },
    ],
    sharedLocal
  );

  // Also seed a trashed quote with number 00124 so numbering skips trashed IDs too
  const trashedMap: Record<string, TrashedQuote> = {
    [`${prefix}00124`]: {
      id: `${prefix}00124`,
      quote: makeQuote(`${prefix}00124`, prefix, "00124", "Cliente Papelera"),
      deletedAt: "2026-12-25T11:00:00.000Z",
    },
  };
  writeLocalTrashedQuotes(trashedMap, sharedLocal);

  // -------------------------------------------------------------------------
  // Test 1: Tab A opens with unsaved work & Tab B opens via «Nueva cotización»
  // -------------------------------------------------------------------------
  const sessionA = resolveTabSession("https://cotizador.example.com/", tabASession);
  assert.equal(sessionA.tabId, "primary");
  assert.equal(sessionA.isNewTabIntent, false);

  // Tab A gets a number strictly greater than max(00120, 00122, 00124) -> e.g. 00126 (with randomFn=0.5 -> +2)
  const numA = computeNextQuoteNumberAcrossTabs(
    sessionA.tabId,
    prefix,
    historicalQuotes,
    {},
    trashedMap,
    sharedLocal,
    () => 0.5 // +2 => 00126
  );
  assert.equal(numA, "00126");

  // User types unsaved edits in Tab A
  const draftA = makeDraft(prefix, numA, "Empresa Alfa SAC", "Branding Integral Alfa");
  draftA.themeColor = "#1D4ED8";
  draftA.bancoSoles = "999-CUSTOM-SOLES";
  writeTabDraft(sessionA.tabId, draftA, sharedLocal, tabASession);
  registerActiveTabNumber(sessionA.tabId, prefix, numA, null, sharedLocal);

  // User clicks «Nueva cotización» -> opens Tab B with unique ?draft=<id>&new=1
  const newUrlB = buildNewQuoteTabUrl("https://cotizador.example.com/");
  assert.ok(newUrlB.includes("draft="));
  assert.ok(newUrlB.includes("new=1"));

  const sessionB = resolveTabSession(newUrlB, tabBSession);
  assert.notEqual(sessionB.tabId, sessionA.tabId);
  assert.equal(sessionB.isNewTabIntent, true);
  assert.ok(sessionB.cleanUrl && !sessionB.cleanUrl.includes("new=1") && sessionB.cleanUrl.includes(`draft=${sessionB.tabId}`));

  // Tab B inherits shared studio config (bank/theme) without copying Tab A's client or items
  const sharedConfigB = readSharedIssuerConfig(sharedLocal);
  assert.equal(sharedConfigB.themeColor, "#1D4ED8");
  assert.equal(sharedConfigB.bancoSoles, "999-CUSTOM-SOLES");

  // Tab B computes next random ascending number STRICTLY ABOVE Tab A's unsaved 00126!
  const numB = computeNextQuoteNumberAcrossTabs(
    sessionB.tabId,
    prefix,
    historicalQuotes,
    {},
    trashedMap,
    sharedLocal,
    () => 0.99 // +3 => 00129
  );
  assert.equal(numB, "00129");
  assert.ok(Number(numB) > Number(numA), "Tab B number must exceed Tab A active unsaved number");

  // Confirm Tab A's unsaved draft is 100% untouched
  const draftACheck = readTabDraft(sessionA.tabId, sharedLocal, tabASession);
  assert.equal(draftACheck?.cliente?.nombre, "Empresa Alfa SAC");
  assert.equal(draftACheck?.proyecto, "Branding Integral Alfa");
  assert.equal(draftACheck?.numero, "00126");
  console.log("✅ [1/5] Nueva pestaña inicia en blanco con correlativo ascendente sin alterar la pestaña original");

  // -------------------------------------------------------------------------
  // Test 2: Simultaneous editing in Tab A and Tab B without interference
  // -------------------------------------------------------------------------
  const draftB = makeDraft(prefix, numB, "Corporación Beta EIRL", "Señalética Corporativa Beta");
  writeTabDraft(sessionB.tabId, draftB, sharedLocal, tabBSession);
  registerActiveTabNumber(sessionB.tabId, prefix, numB, null, sharedLocal);

  // Edit Tab A again
  draftA.proyecto = "Branding Integral Alfa v2 (No guardado)";
  draftA.items.push({ id: "2", cantidad: 5, unidad: "Ciento", producto: "Folders C14", valorUnitario: 180, confirmed: true });
  writeTabDraft(sessionA.tabId, draftA, sharedLocal, tabASession);

  // Edit Tab B again
  draftB.proyecto = "Señalética Corporativa Beta v2";
  writeTabDraft(sessionB.tabId, draftB, sharedLocal, tabBSession);

  const readA = readTabDraft(sessionA.tabId, sharedLocal, tabASession);
  const readB = readTabDraft(sessionB.tabId, sharedLocal, tabBSession);
  assert.equal(readA?.cliente?.nombre, "Empresa Alfa SAC");
  assert.equal(readA?.proyecto, "Branding Integral Alfa v2 (No guardado)");
  assert.equal(readA?.items?.length, 2);
  assert.equal(readB?.cliente?.nombre, "Corporación Beta EIRL");
  assert.equal(readB?.proyecto, "Señalética Corporativa Beta v2");
  assert.equal(readB?.items?.length, 1);
  console.log("✅ [2/5] Edición simultánea en 2 pestañas mantiene borradores completamente aislados");

  // -------------------------------------------------------------------------
  // Test 3: Saving both quotations produces distinct IDs + collision guard
  // -------------------------------------------------------------------------
  // Save Tab A quote (00126)
  const checkA = ensureAvailableQuoteNumberBeforeSave({
    tabId: sessionA.tabId,
    prefix,
    numero: numA,
    isEditingExisting: false,
    knownQuotes: historicalQuotes,
    storage: sharedLocal,
  });
  assert.equal(checkA.reassigned, false);
  assert.equal(checkA.fullId, `${prefix}00126`);

  const savedA = makeQuote(checkA.fullId, prefix, checkA.numero, "Empresa Alfa SAC");
  writeLocalQuotes([savedA, ...historicalQuotes], sharedLocal);

  // Save Tab B quote (00129)
  const checkB = ensureAvailableQuoteNumberBeforeSave({
    tabId: sessionB.tabId,
    prefix,
    numero: numB,
    isEditingExisting: false,
    knownQuotes: historicalQuotes, // even with stale in-memory list, checks fresh localStorage!
    storage: sharedLocal,
  });
  assert.equal(checkB.reassigned, false);
  assert.equal(checkB.fullId, `${prefix}00129`);

  const savedB = makeQuote(checkB.fullId, prefix, checkB.numero, "Corporación Beta EIRL");
  writeLocalQuotes([savedB, savedA, ...historicalQuotes], sharedLocal);

  // Simulate forced collision: a 3rd tab attempts to save with already-saved ID 00129
  const checkCollision = ensureAvailableQuoteNumberBeforeSave({
    tabId: "draft_tab_c",
    prefix,
    numero: "00129",
    isEditingExisting: false,
    knownQuotes: historicalQuotes,
    storage: sharedLocal,
    randomFn: () => 0.1, // +1 => 00130
  });
  assert.equal(checkCollision.reassigned, true);
  assert.equal(checkCollision.previousId, `${prefix}00129`);
  assert.equal(checkCollision.fullId, `${prefix}00130`);
  console.log("✅ [3/5] Guardado multi-pestaña asigna IDs distintos y previene colisiones antes de guardar");

  // -------------------------------------------------------------------------
  // Test 4: Independent recovery after reloading BOTH tabs
  // -------------------------------------------------------------------------
  // Reload Tab A (same URL root, same sessionStorage)
  const reloadedSessionA = resolveTabSession("https://cotizador.example.com/", tabASession);
  assert.equal(reloadedSessionA.tabId, "primary");
  assert.equal(reloadedSessionA.isNewTabIntent, false);
  const recoveredA = readTabDraft(reloadedSessionA.tabId, sharedLocal, tabASession);
  assert.equal(recoveredA?.cliente?.nombre, "Empresa Alfa SAC");
  assert.equal(recoveredA?.proyecto, "Branding Integral Alfa v2 (No guardado)");

  // Reload Tab B using cleanUrl (without &new=1, keeping ?draft=<tabId>)
  const reloadedSessionB = resolveTabSession(sessionB.cleanUrl!, tabBSession);
  assert.equal(reloadedSessionB.tabId, sessionB.tabId);
  assert.equal(reloadedSessionB.isNewTabIntent, false);
  const recoveredB = readTabDraft(reloadedSessionB.tabId, sharedLocal, tabBSession);
  assert.equal(recoveredB?.cliente?.nombre, "Corporación Beta EIRL");
  assert.equal(recoveredB?.proyecto, "Señalética Corporativa Beta v2");
  console.log("✅ [4/5] Recarga independiente de ambas pestañas recupera exactamente cada borrador");

  // -------------------------------------------------------------------------
  // Test 5: Closing/clearing Tab B leaves Tab A and local records untouched
  // -------------------------------------------------------------------------
  unregisterActiveTabNumber(sessionB.tabId, sharedLocal);
  clearTabDraft(sessionB.tabId, sharedLocal, tabBSession);

  const activeMap = readActiveTabNumbers(sharedLocal);
  assert.ok(activeMap[sessionA.tabId], "Tab A reservation must remain active");
  assert.equal(activeMap[sessionB.tabId], undefined, "Tab B reservation must be cleared");

  const stillIntactA = readTabDraft(sessionA.tabId, sharedLocal, tabASession);
  assert.equal(stillIntactA?.cliente?.nombre, "Empresa Alfa SAC");

  // Verify shared local history & contacts were never corrupted or deleted
  const finalQuotes = readLocalQuotes(sharedLocal);
  const finalClients = readLocalClients(sharedLocal);
  assert.equal(finalQuotes.length, 4);
  assert.equal(finalClients.length, 2);
  assert.ok(sharedLocal.getItem(LOCAL_QUOTES_KEY));
  assert.ok(sharedLocal.getItem(LOCAL_CLIENTS_KEY));
  assert.ok(sharedLocal.getItem(LOCAL_TRASH_QUOTES_KEY));
  console.log("✅ [5/5] Cerrar/limpiar una pestaña deja intacta la otra y conserva historial/clientes locales");

  console.log("\n🎉 TODAS LAS PRUEBAS MULTI-PESTAÑA PASARON (5/5)");
}

runTests().catch((err) => {
  console.error("❌ Error en pruebas multi-pestaña:", err);
  process.exit(1);
});
