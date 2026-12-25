import { useState, useEffect, type ChangeEvent, type MouseEvent } from "react";
import { 
  Trash2, Plus, Check, Edit2, History, RotateCcw, 
  Loader2, Download, Eye, AlertCircle, CheckCircle, RefreshCw, X,
  Palette, Sliders, ChevronDown, ChevronUp, Copy, ArrowUp, ArrowDown, Camera,
  Database, Wifi, WifiOff, Cloud, Server, Globe, Settings, Upload, Sparkles, FileText, CheckSquare,
  MessageCircle, Printer, Send, Mail, ExternalLink, Clock, Rocket, CheckCircle2,
  Users, Search, LogOut, ShieldCheck, FolderOpen, Table2, AlertTriangle
} from "lucide-react";
import html2canvas from "html2canvas-pro";
import jsPDF from "jspdf";
import { Cotizacion, CotizacionItem, ClientData, SyncMetadata, SyncStatus, TrashedQuote, TrashedClient } from "./types";
import logoOne from "./logoONEtransparente.png";
import {
  AUTHORIZED_EMAIL,
  initAuth,
  googleSignIn,
  getAccessToken,
  invalidateAccessToken,
  logout as googleLogout,
} from "./googleAuth";
import {
  computeNextRandomQuoteNumber,
  saveQuoteWithSync,
  deleteQuoteWithSync,
  restoreQuoteFromTrashWithSync,
  permanentlyDeleteQuoteFromTrashWithSync,
  upsertClientWithSync,
  moveClientsToTrashWithSync,
  restoreClientFromTrashWithSync,
  permanentlyDeleteClientFromTrashWithSync,
  emptyTrashWithSync,
  syncAllWithCloud,
  rebuildSheetsFromDrive,
  readLocalQuotes,
  writeLocalQuotes,
  readLocalClients,
  readLocalTombstones,
  readLocalTrashedQuotes,
  readLocalTrashedClients,
  readLocalClientTombstones,
  isClientsSyncDirty,
  getClientStableId,
  ensureLocalSafetySnapshot,
  readLocalSafetySnapshot,
  readPendingQueue,
  removePendingOperation,
  readSyncMetadata,
  analyzeMigrationSources,
  executeMigrationToDrive,
  type MigrationAnalysis,
  type MigrationExecutionResult,
} from "./syncService";
import { getOrCreateDriveFolder, listQuotesFromDrive } from "./googleDriveService";
import { HistoryModal } from "./components/HistoryModal";
import { DirectoryModal } from "./components/DirectoryModal";
import { TrashModal, type TrashTab } from "./components/TrashModal";
import defaultFirebaseConfig from "../firebase-applet-config.json";

// Dynamic Client-side Firebase Firestore initialization helper (used for legacy migration / fallback)
import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore, collection, doc, setDoc, getDocs, deleteDoc } from "firebase/firestore";

let firebaseInstanceApp: any = null;
let firestoreInstanceDb: any = null;

function getActiveFirebaseDb() {
  if (firestoreInstanceDb) return firestoreInstanceDb;
  
  let config: any = defaultFirebaseConfig;
  const storedConfig = localStorage.getItem("one_firebase_config_keys");
  if (storedConfig) {
    try {
      const parsed = JSON.parse(storedConfig);
      if (parsed && parsed.apiKey) {
        config = parsed;
      }
    } catch (e) {
      console.warn("Using default Firebase configuration");
    }
  }
  
  try {
    if (config && config.apiKey) {
      if (getApps().length === 0) {
        firebaseInstanceApp = initializeApp(config);
      } else {
        firebaseInstanceApp = getApp();
      }
      firestoreInstanceDb = getFirestore(firebaseInstanceApp);
      return firestoreInstanceDb;
    }
    return null;
  } catch (err) {
    console.error("Error initializing Firebase Firestore db:", err);
    return null;
  }
}

const PRODUCT_SUGGESTIONS = [
  { nombre: 'Tarjetas de presentación couché 400 gr.', unidad: 'Millar' },
  { nombre: 'Fotochecks de PVC (impresión directa)', unidad: 'Unidad' },
  { nombre: 'Cintas sublimadas con mosquetón', unidad: 'Unidad' },
  { nombre: 'Volantes A5 en couché 115 gr.', unidad: 'Millar' },
  { nombre: 'Volantes A6 en couché 115 gr.', unidad: 'Millar' },
  { nombre: 'Volantes A7 en couché 115 gr.', unidad: 'Millar' },
  { nombre: 'Folders Foldcote C14', unidad: 'Ciento' },
  { nombre: 'Folders Foldcote C16', unidad: 'Ciento' },
  { nombre: 'Afiches couché de 115gr', unidad: 'Ciento' },
  { nombre: 'Banner lona de 12 oz', unidad: 'Unidad' },
  { nombre: 'Dípticos couché 150 gr.', unidad: 'Ciento' },
  { nombre: 'Trifoliados couché 150 gr.', unidad: 'Ciento' }
];

const POPULAR_CHIPS = [
  { label: "+ 💳 Tarjetas", desc: "Tarjetas de presentación couché 400 gr. con acabado plastificado mate", price: 0, unit: "Millar" },
  { label: "+ 🎨 Logo", desc: "Diseño de Logotipo e Identidad Corporativa (Propuestas gráficas + Paleta de colores + Tipografías + Entregables vectoriales)", price: 0, unit: "Unidad" },
  { label: "+ 📣 Volantes", desc: "Volantes publicitarios formato A5 en papel couché 115 gr. full color de alta calidad", price: 0, unit: "Millar" },
  { label: "+ 🛡️ Fotochecks", desc: "Fotochecks de PVC de alta duración (impresión directa)", price: 0, unit: "Unidad" },
  { label: "+ 🎗️ Cintas sublimadas", desc: "Cintas sublimadas de 20mm con mosquetón para fotocheck", price: 0, unit: "Unidad" },
  { label: "+ 📱 Packs Redes", desc: "Diseño y maquetación de 12 plantillas digitales editables para publicaciones de Instagram/Facebook", price: 0, unit: "Unidad" },
  { label: "+ 📁 Folders", desc: "Folders institucionales en cartulina Foldcote C14 tintero, troquelado especial y plastificado mate", price: 0, unit: "Ciento" },
  { label: "+ 🪧 Afiches", desc: "Afiches A3 impresión láser full color en papel couché de 115gr", price: 0, unit: "Ciento" },
  { label: "+ 🖼️ Banners", desc: "Banner publicitario impreso en lona de 12oz con ollaos esquineros para colgar", price: 0, unit: "Unidad" },
  { label: "+ 📄 Dípticos", desc: "Dípticos publicitarios formato A4 abierto en papel couché 150 gr. full color con doblado central", price: 0, unit: "Ciento" },
  { label: "+ 📜 Trifoliados", desc: "Folletos trifoliados (trípticos) formato A4 en papel couché 150 gr. full color con 2 pliegues", price: 0, unit: "Ciento" }
];

// CLÁUSULAS POR CATEGORÍA CON LÓGICA DE REEMPLAZO INTELIGENTE (Sin contradicciones internas)
export const CONDICIONES_CLAUSULAS = [
  // FORMA DE PAGO (Mutuamente excluyentes)
  {
    categoria: "pago",
    catLabel: "Forma de Pago",
    label: "💳 50% Adelanto",
    text: "• Forma de pago: 50% de adelanto para inicio y 50% contra entrega conforme."
  },
  {
    categoria: "pago",
    catLabel: "Forma de Pago",
    label: "💰 100% Contado",
    text: "• Forma de pago: 100% al contado por adelantado para activación inmediata."
  },
  {
    categoria: "pago",
    catLabel: "Forma de Pago",
    label: "🏢 Crédito 15 Días",
    text: "• Forma de pago: Crédito comercial a 15 días calendario previa orden de compra."
  },
  {
    categoria: "pago",
    catLabel: "Forma de Pago",
    label: "💵 Contra Entrega",
    text: "• Forma de pago: Cancelación del 100% contra entrega conforme de los productos."
  },

  // TIEMPO DE ENTREGA (Mutuamente excluyentes)
  {
    categoria: "entrega",
    catLabel: "Tiempo de Entrega",
    label: "⚡ Express 24-48h",
    text: "• Tiempo de entrega: 24 a 48 horas hábiles tras aprobación del arte final."
  },
  {
    categoria: "entrega",
    catLabel: "Tiempo de Entrega",
    label: "⏳ Estándar 3-5 días",
    text: "• Tiempo de entrega: 3 a 5 días hábiles tras confirmación de diseño."
  },
  {
    categoria: "entrega",
    catLabel: "Tiempo de Entrega",
    label: "📦 Producción 7-10 días",
    text: "• Tiempo de entrega: 7 a 10 días hábiles según volumen de producción."
  },

  // VALIDEZ DE LA COTIZACIÓN (Mutuamente excluyentes)
  {
    categoria: "validez",
    catLabel: "Validez",
    label: "📅 Validez 7 días",
    text: "• Validez de la cotización: 7 días calendario."
  },
  {
    categoria: "validez",
    catLabel: "Validez",
    label: "📅 Validez 15 días",
    text: "• Validez de la cotización: 15 días calendario."
  },
  {
    categoria: "validez",
    catLabel: "Validez",
    label: "📅 Validez 30 días",
    text: "• Validez de la cotización: 30 días calendario."
  },

  // APROBACIÓN Y AJUSTES
  {
    categoria: "aprobacion",
    catLabel: "Aprobación",
    label: "✅ Visto Bueno Digital",
    text: "• Todo trabajo se inicia únicamente tras la aprobación por escrito del arte final o visto bueno digital."
  },
  {
    categoria: "ajustes",
    catLabel: "Ajustes",
    label: "📐 Hasta 2 Revisiones",
    text: "• Incluye hasta 2 rondas de correcciones o ajustes menores sobre la propuesta elegida."
  },

  // ENTREGA Y DESPACHO (Mutuamente excluyentes)
  {
    categoria: "envio",
    catLabel: "Envío / Recojo",
    label: "🛵 Delivery Incluido",
    text: "• Incluye entrega / delivery sin costo en zona urbana de Arequipa."
  },
  {
    categoria: "envio",
    catLabel: "Envío / Recojo",
    label: "🏭 Recojo en Taller",
    text: "• Entrega para recojo en nuestro taller de diseño y producción."
  },
  {
    categoria: "envio",
    catLabel: "Envío / Recojo",
    label: "🚚 Envío a Provincias",
    text: "• Envío a provincias por agencia de transporte (flete pago en destino por el cliente)."
  }
];

const getNextSuggestedInvoiceNumber = (prefix: string, list: Cotizacion[]) => {
  return computeNextRandomQuoteNumber(prefix, list, readLocalTombstones());
};

export default function App() {
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [historyList, setHistoryList] = useState<Cotizacion[]>([]);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);

  // Document states
  const now = new Date();
  const defaultCurrentPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-`;
  const [fechaActual, setFechaActual] = useState<string>("");
  const [cotizacionPrefix, setCotizacionPrefix] = useState<string>(defaultCurrentPrefix);
  const [cotizacionNumero, setCotizacionNumero] = useState<string>("00001");
  
  // Client & project state
  const [cliente, setCliente] = useState<ClientData>({
    nombre: "",
    ruc: "",
    contacto: "",
    telefono: ""
  });
  const [proyecto, setProyecto] = useState<string>("");
  
  // Table items state
  const [items, setItems] = useState<CotizacionItem[]>([]);

  const [observaciones, setObservaciones] = useState<string>("");
  const [igvActivo, setIgvActivo] = useState<boolean>(true);
  const [previewMode, setPreviewMode] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const isDocumentClean = previewMode || isExporting;

  // Advanced Configurations & Themes Support (With automatic offline-first persistence)
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [moneda, setMoneda] = useState<string>("S/");
  const [discountPercentage, setDiscountPercentage] = useState<number>(0);
  const [themeColor, setThemeColor] = useState<string>("#2CB1C9");
  
  // Editable corporate bank details
  const [bancoSoles, setBancoSoles] = useState<string>("21579762413089");
  const [cciSoles, setCciSoles] = useState<string>("00221517976241308924");
  const [bancoDolares, setBancoDolares] = useState<string>("4320300629");
  const [cciDolares, setCciDolares] = useState<string>("00943220432030062969");
  const [detracciones, setDetracciones] = useState<string>("00101821358");

  // Emisor & Brand details (with custom profile autosave support)
  const [brandName, setBrandName] = useState<string>("ONE ESTUDIO GRÁFICO");
  const [brandSubtitle, setBrandSubtitle] = useState<string>("ESTUDIO GRÁFICO");
  const [emisorNombre, setEmisorNombre] = useState<string>("OBED GUEVARA");
  const [emisorRuc, setEmisorRuc] = useState<string>("10417585350");
  const [emisorTelefono, setEmisorTelefono] = useState<string>("+51 991 820 589");
  const [emisorEmail, setEmisorEmail] = useState<string>("obedjoel@gmail.com");
  const [emisorDireccion, setEmisorDireccion] = useState<string>("Leoncio Prado V7, Paucarpata");
  const [taxRate, setTaxRate] = useState<number>(18);
  const [contactos, setContactos] = useState<ClientData[]>([]);
  const [directoryModalOpen, setDirectoryModalOpen] = useState<boolean>(false);

  // Recycle Bin (Papelera) state for soft-deleted quotes and clients
  const [trashedQuotes, setTrashedQuotes] = useState<Record<string, TrashedQuote>>({});
  const [trashedClients, setTrashedClients] = useState<Record<string, TrashedClient>>({});
  const [trashModalOpen, setTrashModalOpen] = useState<boolean>(false);
  const [trashInitialTab, setTrashInitialTab] = useState<TrashTab>("quotes");

  const trashedQuotesCount = Object.keys(trashedQuotes).length;
  const trashedClientsCount = Object.keys(trashedClients).length;
  const trashedTotalCount = trashedQuotesCount + trashedClientsCount;

  const formatCurrency = (val: number, symbol: string = moneda) =>
    `${symbol} ${Number(val || 0).toLocaleString("es-PE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  
  // SUNAT-Style Pop-up Modal State for Items
  const [itemModalOpen, setItemModalOpen] = useState<boolean>(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [modalItemData, setModalItemData] = useState<{
    producto: string;
    cantidad: number;
    unidad: string;
    valorUnitario: number;
  }>({
    producto: "",
    cantidad: 1,
    unidad: "Unidad",
    valorUnitario: 0
  });

  // Advanced toggles
  const [showBankSettings, setShowBankSettings] = useState<boolean>(false);

  // 1. CIERRE DE VENTAS Y COMUNICACIÓN RÁPIDA (Modal, plantillas y pipeline de ventas)
  const [salesModalOpen, setSalesModalOpen] = useState<boolean>(false);
  const [salesTargetQuote, setSalesTargetQuote] = useState<Cotizacion | null>(null);
  const [salesTemplate, setSalesTemplate] = useState<"formal" | "aprobacion" | "vencimiento">("formal");
  const [salesCustomPhone, setSalesCustomPhone] = useState<string>("");
  const [salesCustomMessage, setSalesCustomMessage] = useState<string>("");
  const [currentQuoteStatus, setCurrentQuoteStatus] = useState<"pendiente" | "aprobada" | "rechazada">("pendiente");

  // Database & Cloud Sync Integration State (Google Drive primary + Google Sheets index + Local offline cache)
  const [dbSource, setDbSource] = useState<"gdrive" | "offline" | "firebase" | "server">("gdrive");
  const [firebaseConfigStr, setFirebaseConfigStr] = useState<string>("");
  const [showDbSettings, setShowDbSettings] = useState<boolean>(false);

  // Google Auth State (Single authorized owner account)
  const [authUser, setAuthUser] = useState<{ email: string; displayName: string | null; photoURL: string | null } | null>(null);
  const [hasWorkspaceAccess, setHasWorkspaceAccess] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);

  // Real Multi-Device Sync State
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("pending");
  const [syncErrorDetail, setSyncErrorDetail] = useState<string | null>(null);
  const [sheetsWarning, setSheetsWarning] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [syncMeta, setSyncMeta] = useState<SyncMetadata>(() => readSyncMetadata());
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [isRebuildingSheets, setIsRebuildingSheets] = useState<boolean>(false);

  // Existing quote editing tracker (prevents altering quote number on edit & preserves original createdAt)
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [editingQuoteCreatedAt, setEditingQuoteCreatedAt] = useState<string | null>(null);
  const [editingQuoteBaseUpdatedAt, setEditingQuoteBaseUpdatedAt] = useState<string | null>(null);
  const [editingQuoteDriveFileId, setEditingQuoteDriveFileId] = useState<string | null>(null);

  // Remote conflict resolution modal
  const [conflictModal, setConflictModal] = useState<{
    open: boolean;
    localQuote: Cotizacion | null;
    remoteQuote: Cotizacion | null;
  }>({ open: false, localQuote: null, remoteQuote: null });

  // Non-destructive Migration Assistant modal state
  const [migrationModalOpen, setMigrationModalOpen] = useState<boolean>(false);
  const [migrationStep, setMigrationStep] = useState<"idle" | "scanning" | "analyzed" | "migrating" | "done">("idle");
  const [migrationAnalysis, setMigrationAnalysis] = useState<MigrationAnalysis | null>(null);
  const [migrationBackupDownloaded, setMigrationBackupDownloaded] = useState<boolean>(false);
  const [migrationProgress, setMigrationProgress] = useState<{ current: number; total: number; quoteId: string } | null>(null);
  const [migrationResult, setMigrationResult] = useState<MigrationExecutionResult | null>(null);

  // Custom confirmation dialog (Bypasses iframe sandboxed window.confirm blocking)
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmText?: string;
    cancelText?: string;
    isDanger?: boolean;
    onConfirm: () => void;
  }>({
    open: false,
    title: "",
    description: "",
    confirmText: "Aceptar",
    cancelText: "Cancelar",
    isDanger: false,
    onConfirm: () => {}
  });

  const triggerConfirm = (params: {
    title: string;
    description: string;
    confirmText?: string;
    cancelText?: string;
    isDanger?: boolean;
    onConfirm: () => void;
  }) => {
    setConfirmModal({
      open: true,
      title: params.title,
      description: params.description,
      confirmText: params.confirmText || "Aceptar",
      cancelText: params.cancelText || "Cancelar",
      isDanger: !!params.isDanger,
      onConfirm: () => {
        params.onConfirm();
        setConfirmModal(prev => ({ ...prev, open: false }));
      }
    });
  };

  // Notification helper
  const [toast, setToast] = useState<{ message: string; type: "success" | "info" | "error" | null }>({
    message: "",
    type: null
  });

  // Totals calculations (Applying dynamic discount percentages on item subtotal sums)
  const subtotal = items.reduce((acc, curr) => {
    // Only count item subtotal if the item product description is not blank
    if (curr.producto.trim()) {
      return acc + (curr.cantidad * curr.valorUnitario || 0);
    }
    return acc;
  }, 0);
  const discountAmount = subtotal * (discountPercentage / 100);
  const taxableBase = subtotal - discountAmount;
  const igv = igvActivo ? taxableBase * (taxRate / 100) : 0;
  const total = taxableBase + igv;

  // Set default live dates & load configurations
  useEffect(() => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, "0");
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const yyyy = today.getFullYear();
    const activeFecha = `${dd}/${mm}/${yyyy}`;
    const activePrefix = `${yyyy}-${mm}-`;
    
    setFechaActual(activeFecha);
    setCotizacionPrefix(activePrefix);

    // 0. Guarantee verifiable safety snapshot of existing local quotes & clients BEFORE any persistence read/write
    ensureLocalSafetySnapshot();

    const offlineHist = readLocalQuotes();

    const raw = localStorage.getItem("one_estudio_autosave_checkpoint1");
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed.cliente) setCliente(parsed.cliente);
        if (parsed.proyecto) setProyecto(parsed.proyecto);
        
        // Auto-upgrade if it's the old default "00195" or set draft
        let startNum = getNextSuggestedInvoiceNumber(activePrefix, offlineHist);
        if (parsed.numero && parsed.numero !== "00195" && parsed.numero !== "00001") {
          startNum = parsed.numero;
        }
        setCotizacionNumero(startNum);
        
        if (parsed.observaciones && parsed.observaciones !== "Adelanto 50%, tiempo de entrega...") {
          setObservaciones(parsed.observaciones);
        } else {
          setObservaciones("");
        }
        if (parsed.igvActivo !== undefined) setIgvActivo(parsed.igvActivo);
        if (parsed.items && parsed.items.length) {
          const cleanLoadedItems = parsed.items.filter((it: CotizacionItem) => it.producto && it.producto.trim() !== "");
          setItems(cleanLoadedItems);
        }
        
        // Advanced Customizer load configs
        if (parsed.moneda) setMoneda(parsed.moneda);
        if (parsed.discountPercentage !== undefined) setDiscountPercentage(parsed.discountPercentage);
        if (parsed.themeColor) setThemeColor(parsed.themeColor);
        if (parsed.bancoSoles) setBancoSoles(parsed.bancoSoles);
        if (parsed.cciSoles) setCciSoles(parsed.cciSoles);
        if (parsed.bancoDolares) setBancoDolares(parsed.bancoDolares);
        if (parsed.cciDolares) setCciDolares(parsed.cciDolares);
        if (parsed.detracciones) setDetracciones(parsed.detracciones);

        // Customizable brand, emisor profile and taxes load configs
        if (parsed.brandName) setBrandName(parsed.brandName === "ONE ESPACIO CREATIVO" ? "ONE ESTUDIO GRÁFICO" : parsed.brandName);
        if (parsed.brandSubtitle) setBrandSubtitle(parsed.brandSubtitle);
        if (parsed.emisorNombre) setEmisorNombre(parsed.emisorNombre);
        if (parsed.emisorRuc) setEmisorRuc(parsed.emisorRuc);
        if (parsed.emisorTelefono) setEmisorTelefono(parsed.emisorTelefono);
        if (parsed.emisorEmail) setEmisorEmail(parsed.emisorEmail);
        if (parsed.emisorDireccion) setEmisorDireccion(parsed.emisorDireccion);
        if (parsed.taxRate !== undefined) setTaxRate(parsed.taxRate);
      } catch (err) {
        console.error("Error al cargar autoguardado", err);
        setCotizacionNumero(getNextSuggestedInvoiceNumber(activePrefix, offlineHist));
      }
    } else {
      setCotizacionNumero(getNextSuggestedInvoiceNumber(activePrefix, offlineHist));
    }

    // Load saved client contacts directory (preserving one_estudio_contactos intact, respecting Trash/tombstones)
    const initialTrashedQuotes = readLocalTrashedQuotes();
    const initialTrashedClients = readLocalTrashedClients();
    const initialClientTombstones = readLocalClientTombstones();
    setTrashedQuotes(initialTrashedQuotes);
    setTrashedClients(initialTrashedClients);

    const loadedContactos: ClientData[] = [...readLocalClients()];
    if (offlineHist && Array.isArray(offlineHist)) {
      offlineHist.forEach((q: Cotizacion) => {
        if (q.cliente && q.cliente.nombre && q.cliente.nombre.trim()) {
          const cid = getClientStableId(q.cliente);
          const isTrashedOrDeleted =
            Boolean(initialTrashedClients[cid]) ||
            Boolean(
              initialClientTombstones[cid] &&
                (!initialClientTombstones[cid].restoredAt ||
                  new Date(initialClientTombstones[cid].deletedAt).getTime() >
                    new Date(initialClientTombstones[cid].restoredAt!).getTime())
            );
          if (isTrashedOrDeleted) return;
          const exists = loadedContactos.some(
            (c) =>
              getClientStableId(c) === cid ||
              c.nombre.toLowerCase().trim() === q.cliente.nombre.toLowerCase().trim()
          );
          if (!exists) {
            loadedContactos.push({ ...q.cliente, id: cid });
          }
        }
      });
    }
    setContactos(loadedContactos);

    // Load database channel selection (default: Google Drive + Sheets)
    const savedDbSource = localStorage.getItem("one_db_source");
    if (savedDbSource === "gdrive" || savedDbSource === "offline" || savedDbSource === "firebase" || savedDbSource === "server") {
      setDbSource(savedDbSource);
    } else {
      setDbSource("gdrive");
      localStorage.setItem("one_db_source", "gdrive");
    }

    const savedKeys = localStorage.getItem("one_firebase_config_keys");
    if (savedKeys) {
      setFirebaseConfigStr(savedKeys);
    }

    // Load local cache & pending state immediately (NEVER deletes existing quotes or clients on init)
    const initialLocalQuotes = readLocalQuotes();
    const initialPending = readPendingQueue();
    const initialMeta = readSyncMetadata();
    setHistoryList(initialLocalQuotes);
    setPendingSyncCount(initialPending.length + (isClientsSyncDirty() ? 1 : 0));
    setSyncMeta(initialMeta);
    setSyncStatus(
      initialPending.length > 0 || isClientsSyncDirty()
        ? "pending"
        : initialMeta.lastSyncedAt
          ? "synced"
          : "pending"
    );

    // Initialize Firebase Google Auth listener (single authorized account)
    const unsubscribeAuth = initAuth(
      (user, workspaceReady) => {
        setAuthUser({
          email: user.email || "",
          displayName: user.displayName,
          photoURL: user.photoURL,
        });
        setHasWorkspaceAccess(workspaceReady);
        setAuthError(null);
      },
      (reason) => {
        setAuthUser(null);
        setHasWorkspaceAccess(false);
        if (reason) {
          setAuthError(reason);
          showNotification(reason, "error");
        }
      }
    );

    const handleOnline = () => {
      setIsOnline(true);
      const token = getAccessToken();
      const pending = readPendingQueue();
      if (token && (pending.length > 0 || isClientsSyncDirty())) {
        syncAllWithCloud({ accessToken: token, isOnline: true }).then((res) => {
          setHistoryList(res.mergedQuotes);
          setTrashedQuotes(res.trashedQuotes);
          setContactos(res.clients);
          setTrashedClients(res.trashedClients);
          setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
          setSyncMeta(res.meta);
          setSyncStatus(res.status);
          setSheetsWarning(res.sheetsWarning || null);
          if (res.status === "synced") {
            setSyncErrorDetail(null);
            showNotification(
              `Conexión recuperada: ${res.uploaded} subida(s) y ${res.deleted} eliminación(es) sincronizadas con Drive.`,
              "success"
            );
          } else if (res.authRequired) {
            invalidateAccessToken();
            setHasWorkspaceAccess(false);
            setSyncErrorDetail(res.errorMessage || "Reautoriza tu cuenta de Google.");
          }
        });
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncStatus("pending");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    setIsLoaded(true);

    return () => {
      unsubscribeAuth();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Universal Autoflow Autosave Effect! Triggered automatically on state transitions
  useEffect(() => {
    if (!isLoaded) return;
    const draft = {
      cliente,
      proyecto,
      numero: cotizacionNumero,
      observaciones,
      igvActivo,
      items,
      moneda,
      discountPercentage,
      themeColor,
      bancoSoles,
      cciSoles,
      bancoDolares,
      cciDolares,
      detracciones,
      brandName,
      brandSubtitle,
      emisorNombre,
      emisorRuc,
      emisorTelefono,
      emisorEmail,
      emisorDireccion,
      taxRate
    };
    localStorage.setItem("one_estudio_autosave_checkpoint1", JSON.stringify(draft));
  }, [
    isLoaded, cliente, proyecto, cotizacionNumero, observaciones, igvActivo, 
    items, moneda, discountPercentage, themeColor, 
    bancoSoles, cciSoles, bancoDolares, cciDolares, detracciones,
    brandName, brandSubtitle, emisorNombre, emisorRuc, emisorTelefono, emisorEmail, emisorDireccion, taxRate
  ]);

  // Compatibility helper (prevents build errors from legacy event signatures)
  const saveLocalDraft = (
    _updatedCliente: ClientData, 
    _updatedProyecto: string, 
    _updatedNumero: string, 
    _updatedObservaciones: string, 
    _updatedIgv: boolean, 
    _updatedItems: CotizacionItem[]
  ) => {
    // Autosaved reactively in the effect above!
  };

  const updateItemsAndAutosave = (newItems: CotizacionItem[]) => {
    setItems(newItems);
  };

  const showNotification = (message: string, type: "success" | "info" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast({ message: "", type: null });
    }, 4500);
  };

  // Google Sign-In & Reauthorization (single owner account: AUTHORIZED_EMAIL)
  const handleGoogleSignIn = async (options?: { forceConsent?: boolean; skipAutoSync?: boolean }): Promise<string | null> => {
    setIsAuthenticating(true);
    setAuthError(null);
    try {
      const authRes = await googleSignIn({ forceConsent: options?.forceConsent });
      setAuthUser({
        email: authRes.user.email || "",
        displayName: authRes.user.displayName,
        photoURL: authRes.user.photoURL,
      });
      setHasWorkspaceAccess(true);
      showNotification(`Sesión autorizada como ${authRes.user.email}. Conectado a Google Drive y Sheets.`, "success");

      if (!options?.skipAutoSync) {
        await handleSyncCloudAndLocal({ explicitToken: authRes.accessToken, silent: false });
      }
      return authRes.accessToken;
    } catch (err: any) {
      const msg = err?.message || "No se pudo iniciar sesión con Google.";
      setAuthError(msg);
      setHasWorkspaceAccess(false);
      showNotification(msg, "error");
      return null;
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleGoogleLogout = async () => {
    await googleLogout();
    setAuthUser(null);
    setHasWorkspaceAccess(false);
    setAuthError(null);
    setSyncStatus(readPendingQueue().length > 0 ? "pending" : "pending");
    showNotification("Sesión de Google cerrada. Tu copia local permanece intacta.", "info");
  };

  // Sync / REST backend calls & Google Drive Primary History Fetch
  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      if (dbSource === "gdrive") {
        // Always show local cache immediately (never clears local copy)
        const localCached = readLocalQuotes();
        setHistoryList(localCached);
        const token = getAccessToken();

        if (!token) {
          setHasWorkspaceAccess(false);
          setSyncStatus(readPendingQueue().length > 0 ? "pending" : "pending");
          if (localCached.length > 0) {
            showNotification(
              `Mostrando ${localCached.length} cotización(es) locales. Conecta Google Drive para sincronizar entre dispositivos.`,
              "info"
            );
          }
          return;
        }

        await handleSyncCloudAndLocal({ explicitToken: token, silent: true });
      } else if (dbSource === "firebase") {
        const db = getActiveFirebaseDb();
        if (!db) {
          showNotification("Firestore no configurado. Ingrese sus credenciales en 'Ajustes BD'.", "error");
          return;
        }
        try {
          const colRef = collection(db, "cotizaciones");
          const snapshot = await getDocs(colRef);
          const data = snapshot.docs.map(docVal => docVal.data() as Cotizacion);
          data.sort((a, b) => {
            const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return dateB - dateA;
          });
          setHistoryList(data);
          showNotification(`Cargadas ${data.length} cotizaciones desde Firestore (respaldo legado).`, "success");
        } catch (dbErr: any) {
          console.error("Firestore read error:", dbErr);
          showNotification(`Error al leer de Firestore: ${dbErr.message}`, "error");
        }
      } else if (dbSource === "offline") {
        const offlineHist = readLocalQuotes();
        setHistoryList(offlineHist);
        showNotification(`Cargadas ${offlineHist.length} cotizaciones locales (Dispositivo).`, "success");
      } else {
        const { getIdToken } = await import("./googleAuth");
        const token = await getIdToken();
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch("/api/cotizaciones", { headers });
        if (res.ok) {
          const data = await res.json();
          setHistoryList(data);
        } else {
          showNotification("No se pudo conectar al servidor local de historial.", "error");
        }
      }
    } catch (err) {
      console.error(err);
      showNotification("Error de red al consultar historial. Se conserva tu copia local.", "error");
    } finally {
      setLoadingHistory(false);
    }
  };

  const buildCurrentQuotePayload = (overrideNumero?: string): Cotizacion => {
    const activeNum = overrideNumero || cotizacionNumero;
    const quoteId = `${cotizacionPrefix}${activeNum}`;
    const isEditingExisting = !overrideNumero && editingQuoteId === quoteId;
    const existingLocal = readLocalQuotes().find((q) => q.id === quoteId);
    const nowIso = new Date().toISOString();

    return {
      id: quoteId,
      numero: activeNum,
      prefix: cotizacionPrefix,
      fecha: fechaActual,
      cliente,
      proyecto,
      observaciones,
      igvActivo,
      items,
      subtotal,
      igv,
      total,
      moneda,
      discountPercentage,
      discountAmount,
      themeColor,
      bancoSoles,
      cciSoles,
      bancoDolares,
      cciDolares,
      detracciones,
      brandName,
      brandSubtitle,
      emisorNombre,
      emisorRuc,
      emisorTelefono,
      emisorEmail,
      emisorDireccion,
      taxRate,
      status: currentQuoteStatus,
      createdAt: isEditingExisting
        ? editingQuoteCreatedAt || existingLocal?.createdAt || nowIso
        : existingLocal?.createdAt || nowIso,
      updatedAt: nowIso,
      driveFileId: isEditingExisting
        ? editingQuoteDriveFileId || existingLocal?.driveFileId
        : existingLocal?.driveFileId,
    };
  };

  const handleSaveToDatabase = async (options?: { forceOverwrite?: boolean; saveAsNewNumber?: boolean }) => {
    const validItems = items.filter(i => i.producto.trim() !== "");
    if (!validItems.length) {
      showNotification("Por favor, agregue al menos un ítem o concepto de servicio.", "info");
      return;
    }

    setLoading(true);
    let overrideNumero: string | undefined;
    if (options?.saveAsNewNumber) {
      const mergedKnown = historyList.length ? historyList : readLocalQuotes();
      overrideNumero = computeNextRandomQuoteNumber(cotizacionPrefix, mergedKnown, readLocalTombstones());
      setCotizacionNumero(overrideNumero);
      setEditingQuoteId(null);
      setEditingQuoteCreatedAt(null);
      setEditingQuoteBaseUpdatedAt(null);
      setEditingQuoteDriveFileId(null);
    }

    const payload = buildCurrentQuotePayload(overrideNumero);
    const quoteId = payload.id;
    const isEditingExisting = !options?.saveAsNewNumber && editingQuoteId === quoteId;

    try {
      if (dbSource === "gdrive") {
        setSyncStatus("syncing");
        setSyncErrorDetail(null);
        setSheetsWarning(null);

        const accessToken = getAccessToken();
        const result = await saveQuoteWithSync(payload, {
          accessToken,
          baseRemoteUpdatedAt: isEditingExisting ? editingQuoteBaseUpdatedAt : null,
          forceOverwrite: options?.forceOverwrite,
          isOnline,
        });

        setHistoryList(result.mergedQuotes);
        setSyncMeta(result.meta);
        setPendingSyncCount(readPendingQueue().length);

        if (result.status === "conflict" && result.remoteConflictQuote) {
          setSyncStatus("pending");
          setConflictModal({
            open: true,
            localQuote: result.savedQuote,
            remoteQuote: result.remoteConflictQuote,
          });
          showNotification(
            `Conflicto detectado en ${quoteId}: existe una modificación más reciente en Google Drive.`,
            "info"
          );
          return;
        }

        setSyncStatus(result.status);
        setSheetsWarning(result.sheetsWarning || null);

        if (result.authRequired) {
          invalidateAccessToken();
          setHasWorkspaceAccess(false);
        }

        if (result.status === "synced") {
          setSyncErrorDetail(null);
          if (isEditingExisting) {
            // Req 6: Do NOT modify quote number when editing an existing quotation
            setEditingQuoteCreatedAt(result.savedQuote.createdAt || null);
            setEditingQuoteBaseUpdatedAt(result.savedQuote.updatedAt || null);
            setEditingQuoteDriveFileId(result.savedQuote.driveFileId || null);
            showNotification(
              result.sheetsWarning
                ? `Cotización ${quoteId} actualizada en Google Drive (aviso en Sheets: revisa la barra superior).`
                : `Cotización ${quoteId} actualizada y sincronizada en Google Drive y Sheets.`,
              "success"
            );
          } else {
            const nextNum = computeNextRandomQuoteNumber(
              cotizacionPrefix,
              result.mergedQuotes,
              readLocalTombstones()
            );
            setCotizacionNumero(nextNum);
            setEditingQuoteId(null);
            setEditingQuoteCreatedAt(null);
            setEditingQuoteBaseUpdatedAt(null);
            setEditingQuoteDriveFileId(null);
            showNotification(
              result.sheetsWarning
                ? `Cotización ${quoteId} guardada en Google Drive (Sheets con aviso). Siguiente N°: ${nextNum}.`
                : `Cotización ${quoteId} sincronizada en Drive y Sheets. Nueva correlativa aleatoria: N° ${nextNum}.`,
              "success"
            );
          }
        } else {
          // NEVER claim synced when Drive did not complete!
          setSyncErrorDetail(result.errorMessage || "Pendiente de sincronización con Google Drive.");
          if (isEditingExisting) {
            setEditingQuoteBaseUpdatedAt(result.savedQuote.updatedAt || null);
            showNotification(
              `Cambios de ${quoteId} guardados localmente (Pendiente de sincronizar con Drive).`,
              "info"
            );
          } else {
            const nextNum = computeNextRandomQuoteNumber(
              cotizacionPrefix,
              result.mergedQuotes,
              readLocalTombstones()
            );
            setCotizacionNumero(nextNum);
            setEditingQuoteId(null);
            setEditingQuoteCreatedAt(null);
            setEditingQuoteBaseUpdatedAt(null);
            setEditingQuoteDriveFileId(null);
            showNotification(
              result.errorMessage ||
                `Cotización ${quoteId} guardada localmente como PENDIENTE. Siguiente N°: ${nextNum}.`,
              "info"
            );
          }
        }
      } else if (dbSource === "firebase") {
        const db = getActiveFirebaseDb();
        if (!db) {
          showNotification("Firebase Firestore no configurado. Ingrese sus credenciales.", "error");
          return;
        }
        const docRef = doc(db, "cotizaciones", quoteId);
        await setDoc(docRef, payload);

        const hist = readLocalQuotes();
        const idx = hist.findIndex((c) => c.id === payload.id);
        if (idx > -1) hist[idx] = payload;
        else hist.unshift(payload);
        localStorage.setItem("one_hist_checkpoint1", JSON.stringify(hist));
        setHistoryList(hist);

        if (isEditingExisting) {
          setEditingQuoteBaseUpdatedAt(payload.updatedAt || null);
          showNotification(`Cotización ${quoteId} actualizada en Firestore.`, "success");
        } else {
          const nextNum = getNextSuggestedInvoiceNumber(cotizacionPrefix, hist);
          setCotizacionNumero(nextNum);
          showNotification(`Cotización ${quoteId} guardada. Siguiente N° aleatorio: ${nextNum}.`, "success");
        }
      } else if (dbSource === "offline") {
        const hist = readLocalQuotes();
        const idx = hist.findIndex((c) => c.id === payload.id);
        if (idx > -1) hist[idx] = payload;
        else hist.unshift(payload);
        localStorage.setItem("one_hist_checkpoint1", JSON.stringify(hist));
        setHistoryList(hist);

        if (isEditingExisting) {
          setEditingQuoteBaseUpdatedAt(payload.updatedAt || null);
          showNotification(`Cotización ${quoteId} actualizada localmente.`, "success");
        } else {
          const nextNum = getNextSuggestedInvoiceNumber(cotizacionPrefix, hist);
          setCotizacionNumero(nextNum);
          showNotification(`Cotización ${quoteId} guardada localmente. Nueva correlativa: N° ${nextNum}.`, "success");
        }
      } else {
        const { getIdToken } = await import("./googleAuth");
        const token = await getIdToken();
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const response = await fetch("/api/cotizaciones", {
          method: "POST",
          headers,
          body: JSON.stringify(payload)
        });

        if (response.ok) {
          const hist = readLocalQuotes();
          const idx = hist.findIndex((c) => c.id === payload.id);
          if (idx > -1) hist[idx] = payload;
          else hist.unshift(payload);
          localStorage.setItem("one_hist_checkpoint1", JSON.stringify(hist));
          setHistoryList(hist);

          if (isEditingExisting) {
            setEditingQuoteBaseUpdatedAt(payload.updatedAt || null);
            showNotification(`Cotización ${quoteId} actualizada en servidor.`, "success");
          } else {
            const nextNum = getNextSuggestedInvoiceNumber(cotizacionPrefix, hist);
            setCotizacionNumero(nextNum);
            showNotification(`Cotización ${quoteId} guardada en servidor. Próxima correlatividad: N° ${nextNum}.`, "success");
          }
        } else {
          showNotification("Error de servidor al intentar guardar.", "error");
        }
      }
    } catch (err: any) {
      console.error(err);
      setSyncStatus("error");
      setSyncErrorDetail(err?.message || "Error de conexión al guardar.");
      showNotification("Error de conexión al guardar los datos.", "error");
    } finally {
      setLoading(false);
    }
  };

  // Cláusulas por categoría con lógica inteligente de no contradicción
  const handleApplyConditionClause = (categoria: string, clauseText: string) => {
    setObservaciones(prev => {
      const lines = prev.split("\n").map(l => l.trim()).filter(Boolean);
      
      const categoryKeywords: Record<string, string[]> = {
        pago: ["forma de pago", "adelanto", "saldo", "al contado", "crédito", "contra entrega", "cancelación"],
        entrega: ["tiempo de entrega", "días hábiles", "horas hábiles", "plazo de entrega"],
        validez: ["validez de la cotización", "validez:"],
        aprobacion: ["aprobación por escrito", "visto bueno", "confirmación escrita"],
        ajustes: ["rondas de correcciones", "revisiones", "ajustes menores"],
        envio: ["delivery", "recojo en taller", "envío a provincias", "agencia de transporte"]
      };

      const keywords = categoryKeywords[categoria] || [];
      const matchIndex = lines.findIndex(line => {
        const lower = line.toLowerCase();
        return keywords.some(kw => lower.includes(kw));
      });

      if (matchIndex !== -1) {
        // Si el usuario vuelve a presionar la misma cláusula activa, la desactiva/quita
        if (lines[matchIndex] === clauseText.trim()) {
          lines.splice(matchIndex, 1);
          return lines.join("\n");
        }
        // Reemplaza la cláusula incompatible existente en esa categoría
        lines[matchIndex] = clauseText.trim();
      } else {
        lines.push(clauseText.trim());
      }

      return lines.join("\n");
    });
  };

  // Sincronización bidireccional completa entre Almacenamiento Local y Google Drive (principal) + Sheets (índice)
  const handleSyncCloudAndLocal = async (options?: { explicitToken?: string | null; silent?: boolean }) => {
    setSyncStatus("syncing");
    setSyncErrorDetail(null);
    if (!options?.silent) setLoading(true);

    try {
      let token = options?.explicitToken ?? getAccessToken();

      // If manual sync was clicked without an active token, prompt Google sign-in once
      if (!token && !options?.silent) {
        token = await handleGoogleSignIn({ skipAutoSync: true });
        if (!token) {
          setSyncStatus(readPendingQueue().length > 0 ? "pending" : "error");
          return;
        }
      }

      const res = await syncAllWithCloud({
        accessToken: token,
        isOnline,
      });

      setHistoryList(res.mergedQuotes);
      setTrashedQuotes(res.trashedQuotes);
      setContactos(res.clients);
      setTrashedClients(res.trashedClients);
      setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
      setSyncMeta(res.meta);
      setSyncStatus(res.status);
      setSheetsWarning(res.sheetsWarning || null);

      if (res.authRequired) {
        invalidateAccessToken();
        setHasWorkspaceAccess(false);
        setSyncErrorDetail(res.errorMessage || "Tu sesión de Google Drive caducó. Reautoriza para sincronizar.");
        if (!options?.silent) {
          showNotification(res.errorMessage || "Reautoriza Google Drive para sincronizar.", "error");
        }
        return;
      }

      if (res.conflicts.length > 0) {
        const firstConflict = res.conflicts[0];
        setConflictModal({
          open: true,
          localQuote: firstConflict.localQuote,
          remoteQuote: firstConflict.remoteQuote,
        });
        showNotification(
          `Se detectó ${res.conflicts.length} conflicto(s) con cambios desde otro dispositivo. Elige qué versión conservar.`,
          "info"
        );
        return;
      }

      // If not currently editing an existing quote, ensure suggested number exceeds cloud max!
      if (!editingQuoteId && !items.some((i) => i.producto.trim())) {
        const currentQuoteId = `${cotizacionPrefix}${cotizacionNumero}`;
        const alreadyTaken =
          res.mergedQuotes.some((q) => q.id === currentQuoteId) ||
          Boolean(readLocalTombstones()[currentQuoteId]);
        if (alreadyTaken) {
          const safeNext = computeNextRandomQuoteNumber(
            cotizacionPrefix,
            res.mergedQuotes,
            readLocalTombstones()
          );
          setCotizacionNumero(safeNext);
        }
      }

      if (res.status === "synced") {
        setSyncErrorDetail(null);
        if (!options?.silent || res.downloaded > 0 || res.uploaded > 0 || res.deleted > 0) {
          showNotification(
            `Sincronizado con Google Drive: ${res.mergedQuotes.length} cotización(es) (${res.downloaded} descargada(s), ${res.uploaded} subida(s), ${res.deleted} eliminada(s)).`,
            "success"
          );
        }
      } else {
        setSyncErrorDetail(res.errorMessage || "Sincronización incompleta.");
        if (!options?.silent) {
          showNotification(res.errorMessage || "No se completó la sincronización con Drive.", "error");
        }
      }
    } catch (err: any) {
      console.error("Sync error:", err);
      setSyncStatus("error");
      setSyncErrorDetail(err?.message || "Fallo de conexión durante la sincronización.");
      if (!options?.silent) {
        showNotification(`Error durante la sincronización: ${err.message || "Fallo de conexión"}`, "error");
      }
    } finally {
      if (!options?.silent) setLoading(false);
    }
  };

  // Reconstruir el índice completo de Google Sheets a partir de los archivos en Google Drive
  const handleRebuildSheetsIndex = () => {
    triggerConfirm({
      title: "Reconstruir Índice en Google Sheets",
      description:
        "Se leerán todas las cotizaciones almacenadas en Google Drive y se reescribirá la hoja de índice en Google Sheets sin duplicados. ¿Deseas continuar?",
      confirmText: "Reconstruir Sheets",
      onConfirm: async () => {
        setIsRebuildingSheets(true);
        try {
          let token = getAccessToken();
          if (!token) {
            token = await handleGoogleSignIn({ skipAutoSync: true });
            if (!token) return;
          }
          const rebuilt = await rebuildSheetsFromDrive(token);
          setSyncMeta(rebuilt.meta);
          setSheetsWarning(null);
          showNotification(
            `Índice de Google Sheets reconstruido con ${rebuilt.rowCount} cotización(es) desde Drive.`,
            "success"
          );
        } catch (err: any) {
          if (err?.isAuthError) {
            invalidateAccessToken();
            setHasWorkspaceAccess(false);
          }
          showNotification(
            `No se pudo reconstruir Sheets: ${err?.message || "Error de conexión"}`,
            "error"
          );
        } finally {
          setIsRebuildingSheets(false);
        }
      },
    });
  };

  // Asistente de Migración Segura (detecta Local, Firestore, Servidor y Drive para cotizaciones Y clientes; respalda; valida IDs)
  const handleOpenMigrationWizard = async () => {
    setMigrationModalOpen(true);
    setMigrationStep("scanning");
    setMigrationAnalysis(null);
    setMigrationResult(null);
    setMigrationBackupDownloaded(false);
    setMigrationProgress(null);

    try {
      ensureLocalSafetySnapshot();
      const localQuotes = readLocalQuotes();
      const localClients = readLocalClients();
      const localTombstones = readLocalTombstones();
      const localClientTombstones = readLocalClientTombstones();

      // 1. Scan Firestore quotes AND clients (with 5s timeout so it never hangs)
      let firestoreQuotes: Cotizacion[] = [];
      let firestoreClients: ClientData[] = [];
      try {
        const db = getActiveFirebaseDb();
        if (db) {
          const [qSnap, cSnap]: any = await Promise.race([
            Promise.all([
              getDocs(collection(db, "cotizaciones")).catch(() => null),
              getDocs(collection(db, "directorio_clientes")).catch(() => null),
            ]),
            new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 5000)),
          ]);
          if (qSnap?.docs) {
            firestoreQuotes = qSnap.docs.map((d: any) => d.data() as Cotizacion).filter((q: any) => q?.id);
          }
          if (cSnap?.docs) {
            firestoreClients = cSnap.docs.map((d: any) => d.data() as ClientData).filter((c: any) => c?.nombre);
          }
        }
      } catch {
        // Firestore unreachable or not configured — non-fatal
      }

      // 2. Scan REST Server fallback (with 4s timeout)
      let serverQuotes: Cotizacion[] = [];
      try {
        const { getIdToken } = await import("./googleAuth");
        const idToken = await getIdToken();
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        const res = await fetch("/api/cotizaciones", { headers, signal: controller.signal });
        clearTimeout(timer);
        if (res.ok) {
          const parsed = await res.json();
          if (Array.isArray(parsed)) serverQuotes = parsed.filter((q: any) => q?.id);
        }
      } catch {
        // Server endpoint unreachable or unauthenticated — non-fatal
      }

      // 3. Scan existing Google Drive folder if already authorized
      let driveQuotes: Cotizacion[] = [];
      let driveClients: ClientData[] = [];
      let driveTombstones = { ...localTombstones };
      let driveClientTombstones = { ...localClientTombstones };
      const token = getAccessToken();
      if (token) {
        try {
          const folder = await getOrCreateDriveFolder(token, syncMeta.driveFolderId);
          const listed = await listQuotesFromDrive(token, folder.id);
          driveQuotes = listed.quotes;
          driveTombstones = { ...localTombstones, ...listed.tombstones };
          if (listed.clientsDirectory) {
            driveClients = listed.clientsDirectory.clients || [];
            driveClientTombstones = {
              ...localClientTombstones,
              ...(listed.clientsDirectory.tombstones || {}),
            };
          }
        } catch {
          // Will require auth before executing migration
        }
      }

      const analysis = analyzeMigrationSources({
        localQuotes,
        firestoreQuotes,
        serverQuotes,
        driveQuotes,
        tombstones: driveTombstones,
        localClients,
        firestoreClients,
        driveClients,
        clientTombstones: driveClientTombstones,
      });

      setMigrationAnalysis(analysis);
      setMigrationStep("analyzed");
    } catch (err: any) {
      showNotification(`Error al analizar fuentes de migración: ${err?.message || "Error"}`, "error");
      setMigrationStep("idle");
    }
  };

  const handleDownloadPreMigrationBackup = () => {
    if (!migrationAnalysis) return;
    const backup = {
      version: "3.1-pre-migration-verified",
      createdAt: new Date().toISOString(),
      app: "ONE estudio gráfico - Cotizador",
      counts: migrationAnalysis.counts,
      clientCounts: migrationAnalysis.clientCounts,
      duplicateIds: migrationAnalysis.duplicateIds,
      clientDuplicateIds: migrationAnalysis.clientDuplicateIds,
      differences: migrationAnalysis.differences,
      rawSources: migrationAnalysis.rawSources,
      rawClientSources: migrationAnalysis.rawClientSources,
      contactos: readLocalClients(),
      trashedQuotes: readLocalTrashedQuotes(),
      trashedClients: readLocalTrashedClients(),
      tombstones: readLocalTombstones(),
      clientTombstones: readLocalClientTombstones(),
      safetySnapshot: readLocalSafetySnapshot(),
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `respaldo_pre_migracion_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMigrationBackupDownloaded(true);
    showNotification("Respaldo completo pre-migración (cotizaciones, clientes y papelera) descargado en JSON.", "success");
  };

  const handleRunMigration = async () => {
    if (!migrationAnalysis) return;
    let token = getAccessToken();
    if (!token) {
      token = await handleGoogleSignIn({ skipAutoSync: true });
      if (!token) return;
    }

    setMigrationStep("migrating");
    try {
      const result = await executeMigrationToDrive({
        accessToken: token,
        analysis: migrationAnalysis,
        onProgress: (current, total, quoteId) => {
          setMigrationProgress({ current, total, quoteId });
        },
      });
      setMigrationResult(result);
      setHistoryList(result.finalQuotes);
      setContactos(result.finalClients);
      setSyncMeta(result.meta);
      setSheetsWarning(result.sheetsWarning || null);
      const allValidated = result.validated && result.clientsValidated;
      setSyncStatus(allValidated ? "synced" : "error");
      setDbSource("gdrive");
      localStorage.setItem("one_db_source", "gdrive");
      setMigrationStep("done");

      if (allValidated) {
        showNotification(
          `Migración validada: ${result.actualDriveCount}/${result.expectedCount} cotizaciones y ${result.actualDriveClientsCount}/${result.expectedClientsCount} clientes confirmados en Drive.`,
          "success"
        );
      } else {
        showNotification(
          `Migración con observaciones: faltan ${result.missingIds.length} cotización(es) y ${result.missingClientIds.length} cliente(s). Los orígenes anteriores siguen intactos.`,
          "error"
        );
      }
    } catch (err: any) {
      if (err?.isAuthError) {
        invalidateAccessToken();
        setHasWorkspaceAccess(false);
      }
      setMigrationStep("analyzed");
      showNotification(`Error durante la migración: ${err?.message || "Error de conexión"}`, "error");
    }
  };

  // Resolución de Conflictos Multi-dispositivo (funciona tanto desde Guardar como desde Sincronizar)
  const handleResolveConflictKeepLocal = async () => {
    const localQuote = conflictModal.localQuote;
    if (!localQuote) return;
    setConflictModal({ open: false, localQuote: null, remoteQuote: null });
    setLoading(true);
    setSyncStatus("syncing");
    try {
      let token = getAccessToken();
      if (!token) {
        token = await handleGoogleSignIn({ skipAutoSync: true });
      }
      const result = await saveQuoteWithSync(localQuote, {
        accessToken: token,
        isOnline,
        forceOverwrite: true,
      });
      setHistoryList(result.mergedQuotes);
      setPendingSyncCount(readPendingQueue().length);
      setSyncMeta(result.meta);
      setSyncStatus(result.status === "conflict" ? "pending" : result.status);
      setSheetsWarning(result.sheetsWarning || null);
      if (result.status === "synced") {
        setSyncErrorDetail(null);
        if (editingQuoteId === localQuote.id) {
          setEditingQuoteBaseUpdatedAt(result.savedQuote.updatedAt || null);
          setEditingQuoteDriveFileId(result.savedQuote.driveFileId || null);
        }
        showNotification(`Versión local de ${localQuote.id} sobrescrita en Google Drive.`, "success");
      } else {
        setSyncErrorDetail(result.errorMessage || "No se pudo sobrescribir en Drive.");
        showNotification(result.errorMessage || "No se pudo completar la sobrescritura.", "error");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResolveConflictUseRemote = () => {
    const remoteQuote = conflictModal.remoteQuote;
    if (!remoteQuote) return;
    const current = readLocalQuotes();
    const idx = current.findIndex((q) => q.id === remoteQuote.id);
    const syncedRemote: Cotizacion = { ...remoteQuote, syncState: "synced" };
    const updated = [...current];
    if (idx > -1) updated[idx] = syncedRemote;
    else updated.unshift(syncedRemote);
    writeLocalQuotes(updated);
    removePendingOperation(remoteQuote.id);
    setHistoryList(updated);
    setPendingSyncCount(readPendingQueue().length);
    setSyncStatus(readPendingQueue().length > 0 ? "pending" : "synced");
    setSyncErrorDetail(null);
    setConflictModal({ open: false, localQuote: null, remoteQuote: null });
    handleCargarQuote(syncedRemote);
    showNotification(`Se conservó la versión más reciente de Google Drive para ${remoteQuote.id}.`, "success");
  };

  const handleResolveConflictSaveAsNew = async () => {
    const localQuote = conflictModal.localQuote;
    const remoteQuote = conflictModal.remoteQuote;
    if (!localQuote) return;
    setConflictModal({ open: false, localQuote: null, remoteQuote: null });
    setLoading(true);
    setSyncStatus("syncing");
    try {
      // 1. Preserve remote version under the original ID so nothing is lost
      const current = readLocalQuotes();
      const updated = [...current];
      if (remoteQuote) {
        const idx = updated.findIndex((q) => q.id === remoteQuote.id);
        const syncedRemote: Cotizacion = { ...remoteQuote, syncState: "synced" };
        if (idx > -1) updated[idx] = syncedRemote;
        else updated.unshift(syncedRemote);
        writeLocalQuotes(updated);
        removePendingOperation(remoteQuote.id);
      }

      // 2. Generate a new random ascending number (+1 to +3) for the local changes
      const prefix = localQuote.prefix || cotizacionPrefix;
      const newNumero = computeNextRandomQuoteNumber(prefix, updated, readLocalTombstones());
      const nowIso = new Date().toISOString();
      const newQuote: Cotizacion = {
        ...localQuote,
        id: `${prefix}${newNumero}`,
        prefix,
        numero: newNumero,
        createdAt: nowIso,
        updatedAt: nowIso,
        driveFileId: undefined,
        driveWebViewLink: undefined,
        syncState: "pending",
      };

      let token = getAccessToken();
      if (!token) {
        token = await handleGoogleSignIn({ skipAutoSync: true });
      }
      const result = await saveQuoteWithSync(newQuote, {
        accessToken: token,
        isOnline,
        forceOverwrite: true,
      });
      setHistoryList(result.mergedQuotes);
      setPendingSyncCount(readPendingQueue().length);
      setSyncMeta(result.meta);
      setSyncStatus(result.status === "conflict" ? "pending" : result.status);
      setSheetsWarning(result.sheetsWarning || null);
      handleCargarQuote(result.savedQuote);
      showNotification(
        `Versión remota conservada (${remoteQuote?.id || localQuote.id}) y tus cambios guardados como nueva cotización ${newQuote.id}.`,
        "success"
      );
    } finally {
      setLoading(false);
    }
  };

  // Exportar respaldo integral en JSON para guardar en Google Drive, USB o enviar
  const handleExportBackupJson = () => {
    const localHist = JSON.parse(localStorage.getItem("one_hist_checkpoint1") || "[]");
    const storedContactos = JSON.parse(localStorage.getItem("one_estudio_contactos") || "[]");
    const draft = localStorage.getItem("one_estudio_autosave_checkpoint1");

    const backupData = {
      version: "2.0",
      app: "ONE estudio gráfico - Cotizador",
      exportDate: new Date().toISOString(),
      cotizaciones: historyList.length ? historyList : localHist,
      contactos: storedContactos,
      draft: draft ? JSON.parse(draft) : null,
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `respaldo_cotizaciones_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification("Respaldo completo exportado en archivo JSON.", "success");
  };

  // Importar y restaurar respaldo desde archivo JSON en cualquier dispositivo
  const handleImportBackupJson = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const parsed = JSON.parse(content);
        const importedQuotes: Cotizacion[] = Array.isArray(parsed) ? parsed : (parsed.cotizaciones || []);

        if (!importedQuotes.length) {
          showNotification("El archivo JSON no contiene cotizaciones.", "error");
          return;
        }

        let currentHist = JSON.parse(localStorage.getItem("one_hist_checkpoint1") || "[]");
        const map = new Map(currentHist.map((q: any) => [q.id, q]));

        importedQuotes.forEach(q => {
          if (q && q.id) map.set(q.id, q);
        });

        const updatedList = Array.from(map.values()) as Cotizacion[];
        localStorage.setItem("one_hist_checkpoint1", JSON.stringify(updatedList));
        setHistoryList(updatedList);

        if (parsed.contactos && Array.isArray(parsed.contactos)) {
          setContactos(parsed.contactos);
          localStorage.setItem("one_estudio_contactos", JSON.stringify(parsed.contactos));
        }

        // Subir también a Firestore Cloud
        const db = getActiveFirebaseDb();
        if (db) {
          for (const q of importedQuotes) {
            if (q.id) await setDoc(doc(db, "cotizaciones", q.id), q);
          }
        }

        showNotification(`¡Restauradas ${importedQuotes.length} cotizaciones y sincronizadas con la nube!`, "success");
      } catch (err) {
        console.error(err);
        showNotification("Error al procesar el archivo JSON de respaldo.", "error");
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  };

  // Exportar todas las cotizaciones a formato CSV para Excel
  const handleExportCsv = () => {
    const list = historyList.length ? historyList : JSON.parse(localStorage.getItem("one_hist_checkpoint1") || "[]");
    if (!list.length) {
      showNotification("No hay cotizaciones registradas para exportar a CSV.", "info");
      return;
    }

    const headers = ["ID", "NUMERO", "FECHA", "CLIENTE", "RUC", "PROYECTO", "MONEDA", "SUBTOTAL", "IGV", "TOTAL"];
    const rows = list.map((q: Cotizacion) => [
      `"${q.id || ''}"`,
      `"${q.numero || ''}"`,
      `"${q.fecha || ''}"`,
      `"${(q.cliente?.nombre || '').replace(/"/g, '""')}"`,
      `"${q.cliente?.ruc || ''}"`,
      `"${(q.proyecto || '').replace(/"/g, '""')}"`,
      `"${q.moneda || 'S/'}"`,
      (q.subtotal || 0).toFixed(2),
      (q.igv || 0).toFixed(2),
      (q.total || 0).toFixed(2)
    ]);

    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reporte_cotizaciones_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification("Reporte CSV generado exitosamente para Excel.", "success");
  };

  const handleCargarQuote = (selected: Cotizacion) => {
    if (selected.cliente) setCliente(selected.cliente);
    if (selected.proyecto !== undefined) setProyecto(selected.proyecto);
    if (selected.numero) setCotizacionNumero(selected.numero);
    if (selected.fecha) setFechaActual(selected.fecha);
    if (selected.prefix) setCotizacionPrefix(selected.prefix);
    setObservaciones(selected.observaciones || "");
    if (selected.igvActivo !== undefined) setIgvActivo(selected.igvActivo);
    if (selected.items) setItems(selected.items);

    // Load advanced customizer properties synced to this record
    setMoneda(selected.moneda || "S/");
    setDiscountPercentage(selected.discountPercentage !== undefined ? selected.discountPercentage : 0);
    setThemeColor(selected.themeColor || "#2CB1C9");
    setBancoSoles(selected.bancoSoles || "21579762413089");
    setCciSoles(selected.cciSoles || "00221517976241308924");
    setBancoDolares(selected.bancoDolares || "4320300629");
    setCciDolares(selected.cciDolares || "00943220432030062969");
    setDetracciones(selected.detracciones || "00101821358");

    // Load customizable brand and emisor details
    setBrandName(selected.brandName && selected.brandName !== "ONE ESPACIO CREATIVO" ? selected.brandName : "ONE ESTUDIO GRÁFICO");
    setBrandSubtitle(selected.brandSubtitle || "ESTUDIO GRÁFICO");
    setEmisorNombre(selected.emisorNombre || "OBED GUEVARA");
    setEmisorRuc(selected.emisorRuc || "10417585350");
    setEmisorTelefono(selected.emisorTelefono || "+51 991 820 589");
    setEmisorEmail(selected.emisorEmail || "obedjoel@gmail.com");
    setEmisorDireccion(selected.emisorDireccion || "Leoncio Prado V7, Paucarpata");
    setTaxRate(selected.taxRate !== undefined ? selected.taxRate : 18);
    setCurrentQuoteStatus(selected.status || "pendiente");

    // Track existing quote identity so edits preserve its number, createdAt, and detect remote conflicts
    setEditingQuoteId(selected.id);
    setEditingQuoteCreatedAt(selected.createdAt || null);
    setEditingQuoteBaseUpdatedAt(selected.updatedAt || selected.createdAt || null);
    setEditingQuoteDriveFileId(selected.driveFileId || null);

    setHistoryOpen(false);
    showNotification(`Cotización ${selected.id} cargada para edición (su número se conservará al guardar).`, "success");
  };

  // Enviar cotización a la Papelera (eliminación lógica + sincronización con Google Drive/Sheets)
  const handleTrashQuote = (target: Cotizacion) => {
    const id = target.id;
    triggerConfirm({
      title: "Enviar a la Papelera",
      description: `¿Deseas mover la cotización ${id} (${target.cliente?.nombre || "Sin cliente"}) a la papelera? Podrás restaurarla cuando lo necesites desde la ventana Papelera.`,
      isDanger: true,
      confirmText: "Enviar a papelera",
      onConfirm: async () => {
        try {
          if (dbSource === "gdrive") {
            setSyncStatus("syncing");
            const res = await deleteQuoteWithSync(id, {
              accessToken: getAccessToken(),
              knownDriveFileId: target.driveFileId,
              quoteSnapshot: target,
              permanent: false,
              isOnline,
            });
            setHistoryList(res.mergedQuotes);
            setTrashedQuotes(res.trashedQuotes);
            setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
            setSyncMeta(res.meta);
            setSyncStatus(res.status);
            setSheetsWarning(res.sheetsWarning || null);

            if (editingQuoteId === id) {
              setEditingQuoteId(null);
              setEditingQuoteCreatedAt(null);
              setEditingQuoteBaseUpdatedAt(null);
              setEditingQuoteDriveFileId(null);
            }

            if (res.authRequired) {
              invalidateAccessToken();
              setHasWorkspaceAccess(false);
            }

            if (res.status === "synced") {
              showNotification(`Cotización ${id} enviada a la papelera y sincronizada con Drive.`, "info");
            } else {
              setSyncErrorDetail(res.errorMessage || "Movimiento a papelera pendiente de sincronizar.");
              showNotification(
                res.errorMessage || `Cotización ${id} enviada a la papelera (pendiente en Drive).`,
                "info"
              );
            }
          } else {
            // Soft-delete uniformly into local Trash so user can always recover in any storage mode
            const res = await deleteQuoteWithSync(id, {
              accessToken: null,
              knownDriveFileId: target.driveFileId,
              quoteSnapshot: target,
              permanent: false,
              isOnline: false,
            });
            setHistoryList(res.mergedQuotes);
            setTrashedQuotes(res.trashedQuotes);
            if (dbSource === "firebase") {
              const db = getActiveFirebaseDb();
              if (db) await deleteDoc(doc(db, "cotizaciones", id)).catch(() => {});
            } else if (dbSource === "server") {
              const { getIdToken } = await import("./googleAuth");
              const token = await getIdToken();
              const headers: Record<string, string> = {};
              if (token) headers["Authorization"] = `Bearer ${token}`;
              await fetch(`/api/cotizaciones/${id}`, { method: "DELETE", headers }).catch(() => {});
            }
            showNotification(`Cotización ${id} movida a la papelera.`, "info");
          }
        } catch (err) {
          console.error(err);
          setSyncStatus("error");
          showNotification("Error al mover la cotización a la papelera.", "error");
        }
      },
    });
  };

  // Restaurar cotización desde la Papelera (con toda su información original + sincronización)
  const handleRestoreQuoteFromTrash = async (quoteId: string) => {
    try {
      setSyncStatus("syncing");
      const res = await restoreQuoteFromTrashWithSync(quoteId, {
        accessToken: dbSource === "gdrive" ? getAccessToken() : null,
        isOnline: dbSource === "gdrive" ? isOnline : false,
      });
      setHistoryList(res.mergedQuotes);
      setTrashedQuotes(res.trashedQuotes);
      setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
      setSyncMeta(res.meta);
      setSyncStatus(res.status);
      setSheetsWarning(res.sheetsWarning || null);
      if (res.authRequired) {
        invalidateAccessToken();
        setHasWorkspaceAccess(false);
      }
      showNotification(
        res.status === "synced"
          ? `Cotización ${quoteId} restaurada y sincronizada con Drive.`
          : `Cotización ${quoteId} restaurada en el historial local.`,
        "success"
      );
    } catch (err: any) {
      setSyncStatus("error");
      showNotification(`No se pudo restaurar la cotización: ${err?.message || "Error"}`, "error");
    }
  };

  // Eliminación definitiva individual de una cotización desde la Papelera
  const handlePermanentDeleteQuote = (entry: TrashedQuote) => {
    triggerConfirm({
      title: "Eliminar Cotización Definitivamente",
      description: `¿Deseas eliminar de forma definitiva la cotización ${entry.id}? Esta acción no se puede deshacer y se sincronizará para que no reaparezca en otros dispositivos.`,
      isDanger: true,
      confirmText: "Eliminar definitivamente",
      onConfirm: async () => {
        try {
          setSyncStatus("syncing");
          const res = await permanentlyDeleteQuoteFromTrashWithSync(entry.id, {
            accessToken: dbSource === "gdrive" ? getAccessToken() : null,
            isOnline: dbSource === "gdrive" ? isOnline : false,
          });
          setHistoryList(res.mergedQuotes);
          setTrashedQuotes(res.trashedQuotes);
          setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
          setSyncMeta(res.meta);
          setSyncStatus(res.status);
          if (res.authRequired) {
            invalidateAccessToken();
            setHasWorkspaceAccess(false);
          }
          showNotification(`Cotización ${entry.id} eliminada definitivamente.`, "info");
        } catch (err: any) {
          setSyncStatus("error");
          showNotification(`Error al eliminar definitivamente: ${err?.message || "Error"}`, "error");
        }
      },
    });
  };

  // Restaurar cliente desde la Papelera
  const handleRestoreClientFromTrash = async (clientId: string) => {
    try {
      const res = await restoreClientFromTrashWithSync(clientId, {
        accessToken: dbSource === "gdrive" ? getAccessToken() : null,
        isOnline: dbSource === "gdrive" ? isOnline : false,
      });
      setContactos(res.clients);
      setTrashedClients(res.trashedClients);
      setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
      setSyncMeta(res.meta);
      if (res.authRequired) {
        invalidateAccessToken();
        setHasWorkspaceAccess(false);
      }
      showNotification(
        `Cliente "${res.restoredClient?.nombre || "registro"}" restaurado en el directorio.`,
        "success"
      );
    } catch (err: any) {
      showNotification(`No se pudo restaurar el cliente: ${err?.message || "Error"}`, "error");
    }
  };

  // Eliminación definitiva individual de un cliente desde la Papelera (nunca altera cotizaciones históricas)
  const handlePermanentDeleteClient = (entry: TrashedClient) => {
    triggerConfirm({
      title: "Eliminar Cliente Definitivamente",
      description: `¿Deseas eliminar de forma definitiva a "${entry.client.nombre}" de la papelera? Esta acción no se puede deshacer. Las cotizaciones históricas emitidas a este cliente permanecerán intactas.`,
      isDanger: true,
      confirmText: "Eliminar definitivamente",
      onConfirm: async () => {
        try {
          const res = await permanentlyDeleteClientFromTrashWithSync(entry.id, {
            accessToken: dbSource === "gdrive" ? getAccessToken() : null,
            isOnline: dbSource === "gdrive" ? isOnline : false,
          });
          setContactos(res.clients);
          setTrashedClients(res.trashedClients);
          setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
          setSyncMeta(res.meta);
          if (res.authRequired) {
            invalidateAccessToken();
            setHasWorkspaceAccess(false);
          }
          showNotification(`Cliente "${entry.client.nombre}" eliminado definitivamente.`, "info");
        } catch (err: any) {
          showNotification(`Error al eliminar cliente definitivamente: ${err?.message || "Error"}`, "error");
        }
      },
    });
  };

  // Vaciar Papelera (total o por categoría) con confirmación
  const handleEmptyTrash = (scope: "all" | "quotes" | "clients") => {
    const label =
      scope === "quotes"
        ? "todas las cotizaciones de la papelera"
        : scope === "clients"
          ? "todos los clientes de la papelera"
          : "toda la papelera (cotizaciones y clientes)";
    triggerConfirm({
      title: "Vaciar Papelera",
      description: `¿Estás seguro de que deseas eliminar de forma definitiva ${label}? Esta acción no se puede deshacer y se sincronizará entre tus dispositivos.`,
      isDanger: true,
      confirmText: "Vaciar definitivamente",
      onConfirm: async () => {
        try {
          setSyncStatus("syncing");
          const res = await emptyTrashWithSync({
            scope,
            accessToken: dbSource === "gdrive" ? getAccessToken() : null,
            isOnline: dbSource === "gdrive" ? isOnline : false,
          });
          setTrashedQuotes(res.trashedQuotes);
          setTrashedClients(res.trashedClients);
          setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
          setSyncMeta(res.meta);
          setSyncStatus(res.status);
          if (res.authRequired) {
            invalidateAccessToken();
            setHasWorkspaceAccess(false);
          }
          showNotification(
            `Papelera vaciada (${res.purgedQuotesCount} cotización(es) y ${res.purgedClientsCount} cliente(s) eliminados definitivamente).`,
            "info"
          );
        } catch (err: any) {
          setSyncStatus("error");
          showNotification(`Error al vaciar la papelera: ${err?.message || "Error"}`, "error");
        }
      },
    });
  };

  const handleLimpiarTodo = () => {
    triggerConfirm({
      title: "Confirmar Limpieza",
      description: "¿Está seguro de que desea restablecer todo? Se borrarán los datos ingresados actualmente en el editor para iniciar una nueva propuesta.",
      confirmText: "Restablecer",
      isDanger: true,
      onConfirm: () => {
        const resetCliente = { nombre: "", ruc: "", contacto: "", telefono: "" };
        const resetProyecto = "";
        const today = new Date();
        const mm = String(today.getMonth() + 1).padStart(2, "0");
        const yyyy = today.getFullYear();
        const freshPrefix = `${yyyy}-${mm}-`;
        const allKnown = historyList.length ? historyList : readLocalQuotes();
        setCotizacionPrefix(freshPrefix);
        const resetNumero = computeNextRandomQuoteNumber(freshPrefix, allKnown, readLocalTombstones());
        const resetObs = "";
        const resetItems: CotizacionItem[] = [];

        setCliente(resetCliente);
        setProyecto(resetProyecto);
        setCotizacionNumero(resetNumero);
        setObservaciones(resetObs);
        setItems(resetItems);
        setIgvActivo(true);
        setPreviewMode(false);
        setEditingQuoteId(null);
        setEditingQuoteCreatedAt(null);
        setEditingQuoteBaseUpdatedAt(null);
        setEditingQuoteDriveFileId(null);
        setCurrentQuoteStatus("pendiente");

        // Reset advanced customizations
        setMoneda("S/");
        setDiscountPercentage(0);
        setThemeColor("#2CB1C9");
        setBancoSoles("21579762413089");
        setCciSoles("00221517976241308924");
        setBancoDolares("4320300629");
        setCciDolares("00943220432030062969");
        setDetracciones("00101821358");
        setShowBankSettings(false);

        // Reset brand details
        setBrandName("ONE ESTUDIO GRÁFICO");
        setBrandSubtitle("ESTUDIO GRÁFICO");
        setEmisorNombre("OBED GUEVARA");
        setEmisorRuc("10417585350");
        setEmisorTelefono("+51 991 820 589");
        setEmisorEmail("obedjoel@gmail.com");
        setEmisorDireccion("Leoncio Prado V7, Paucarpata");
        setTaxRate(18);

        localStorage.removeItem("one_estudio_autosave_checkpoint1");
        showNotification(`Editor restablecido. Nueva cotización N° ${resetNumero}.`, "info");
      }
    });
  };

  // Nomenclatura oficial dinámica: ONE COTIZACIÓN YYYY-MM-(número)
  const getFullQuotationFilename = (prefix = cotizacionPrefix, numero = cotizacionNumero) => {
    let cleanNum = String(numero || "00001").trim();
    const effectivePrefix = prefix || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-`;
    if (cleanNum.startsWith(effectivePrefix)) {
      cleanNum = cleanNum.replace(effectivePrefix, "");
    }
    cleanNum = cleanNum.replace(/^[ -]+/, "").trim() || "00001";
    return `ONE COTIZACIÓN ${effectivePrefix}${cleanNum}`;
  };

  // Descarga directa de archivo PDF con la nomenclatura requerida: ONE COTIZACIÓN 2026-10-XXXXX.pdf
  const handleDownloadDirectPDF = async (targetQuote?: Cotizacion | null): Promise<boolean> => {
    // Si se pasa una cotización del historial que no está en el lienzo activo, se carga primero
    if (targetQuote && targetQuote.id !== `${cotizacionPrefix}${cotizacionNumero}`) {
      handleCargarQuote(targetQuote);
      await new Promise(resolve => setTimeout(resolve, 350));
    }

    const activeItems = targetQuote ? (targetQuote.items || []) : items;
    const validItems = activeItems.filter(i => i.producto && i.producto.trim() !== "");
    if (!validItems.length) {
      showNotification("Debe tener al menos un ítem con descripción para poder generar la cotización.", "info");
      return false;
    }

    setLoading(true);
    setIsExporting(true); // Activa modo limpio de documento para renderizar solo lo final
    const qNum = targetQuote ? targetQuote.numero : cotizacionNumero;
    const qPrefix = targetQuote ? targetQuote.prefix : cotizacionPrefix;
    const pdfFilename = `${getFullQuotationFilename(qPrefix, qNum)}.pdf`;
    showNotification(`Generando "${pdfFilename}"...`, "info");

    const previousDocTitle = document.title;
    document.title = getFullQuotationFilename(qPrefix, qNum);

    try {
      // Esperar brevemente para que React aplique el modo limpio sin controles auxiliares
      await new Promise(resolve => setTimeout(resolve, 300));

      const docElement = document.getElementById("main-cotizador-sheet");
      if (!docElement) throw new Error("Elemento de cotización no encontrado");

      // Aplicar clase temporal para que los inputs se muestren limpios sin bordes durante la captura
      docElement.classList.add("pdf-capture-mode");
      await new Promise(resolve => setTimeout(resolve, 150));

      const canvas = await html2canvas(docElement, {
        scale: 2.5,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
        scrollX: 0,
        scrollY: 0,
        windowWidth: 920,
        ignoreElements: (element) => {
          return element.classList.contains("no-print") || 
                 element.classList.contains("no-pdf") ||
                 element.classList.contains("clause-builder") ||
                 element.tagName === "BUTTON";
        }
      });

      docElement.classList.remove("pdf-capture-mode");

      const imgData = canvas.toDataURL("image/jpeg", 0.98);
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4"
      });

      const pdfPageWidth = 210;
      const pdfPageHeight = 297;
      // EXACTAMENTE DE CANTO A CANTO (0 márgenes para que ocupe todo el ancho)
      const contentWidth = pdfPageWidth;
      const contentHeight = (canvas.height * contentWidth) / canvas.width;

      if (contentHeight <= pdfPageHeight) {
        pdf.addImage(imgData, "JPEG", 0, 0, contentWidth, contentHeight, undefined, "FAST");
      } else {
        let heightLeft = contentHeight;
        let position = 0;

        pdf.addImage(imgData, "JPEG", 0, position, contentWidth, contentHeight, undefined, "FAST");
        heightLeft -= pdfPageHeight;

        while (heightLeft > 0) {
          position = heightLeft - contentHeight;
          pdf.addPage();
          pdf.addImage(imgData, "JPEG", 0, position, contentWidth, contentHeight, undefined, "FAST");
          heightLeft -= pdfPageHeight;
        }
      }

      // Descarga directa por Blob para máxima compatibilidad con el navegador y entornos iframe
      try {
        const pdfBlob = pdf.output("blob");
        const pdfUrl = URL.createObjectURL(pdfBlob);
        const downloadLink = document.createElement("a");
        downloadLink.href = pdfUrl;
        downloadLink.download = pdfFilename;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        setTimeout(() => {
          document.body.removeChild(downloadLink);
          URL.revokeObjectURL(pdfUrl);
        }, 3000);
      } catch (blobErr) {
        console.warn("Fallback to pdf.save:", blobErr);
        pdf.save(pdfFilename);
      }

      showNotification(`¡Archivo "${pdfFilename}" descargado exitosamente!`, "success");
      return true;
    } catch (err) {
      console.error("Error al generar PDF:", err);
      showNotification("Abriendo vista para impresión de alta calidad...", "info");
      window.print();
      return false;
    } finally {
      document.title = previousDocTitle;
      const docElement = document.getElementById("main-cotizador-sheet");
      if (docElement) docElement.classList.remove("pdf-capture-mode");
      setIsExporting(false);
      setLoading(false);
    }
  };

  // Diálogo nativo de impresión / Guardar como PDF del navegador
  const handleExportPDF = async () => {
    const validItems = items.filter(i => i.producto.trim() !== "");
    if (!validItems.length) {
      showNotification("Debe tener al menos un ítem con descripción para poder generar la cotización.", "info");
      return;
    }

    setLoading(true);
    setIsExporting(true);
    const pdfFilename = getFullQuotationFilename();
    showNotification(`Preparando impresión de "${pdfFilename}.pdf"...`, "info");

    const previousDocTitle = document.title;
    document.title = pdfFilename;

    try {
      await new Promise(resolve => setTimeout(resolve, 350));
      window.print();
    } catch (err) {
      console.error(err);
      showNotification("Error al intentar abrir el diálogo de impresión.", "error");
    } finally {
      document.title = previousDocTitle;
      setIsExporting(false);
      setLoading(false);
    }
  };

  // Captura de imagen corporativa en PNG de alta resolución
  const handleCaptureScreenshot = async () => {
    const validItems = items.filter(i => i.producto.trim() !== "");
    if (!validItems.length) {
      showNotification("Debe tener al menos un ítem con descripción para poder capturar la cotización.", "info");
      return;
    }

    setLoading(true);
    setIsExporting(true);
    const imgFilename = `${getFullQuotationFilename()}.png`;
    showNotification(`Generando captura "${imgFilename}"...`, "info");

    try {
      await new Promise(resolve => setTimeout(resolve, 300));
      
      const docElement = document.getElementById("main-cotizador-sheet");
      if (docElement) {
        docElement.classList.add("pdf-capture-mode");
        const canvas = await html2canvas(docElement, {
          scale: 3,
          useCORS: true,
          backgroundColor: "#ffffff",
          logging: false,
          ignoreElements: (element) => {
            return element.classList.contains("no-print") || 
                   element.classList.contains("no-pdf") ||
                   element.classList.contains("clause-builder") ||
                   element.tagName === "BUTTON";
          }
        });
        docElement.classList.remove("pdf-capture-mode");
        
        const imgData = canvas.toDataURL("image/png", 1.0);
        const link = document.createElement("a");
        link.href = imgData;
        link.download = imgFilename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        showNotification(`¡Captura descargada correctamente como "${imgFilename}"!`, "success");
      } else {
        showNotification("No se encontró el contenedor de la cotización para capturar.", "error");
      }
    } catch (err) {
      console.error(err);
      showNotification("Error de procesamiento al capturar la imagen.", "error");
    } finally {
      const docElement = document.getElementById("main-cotizador-sheet");
      if (docElement) docElement.classList.remove("pdf-capture-mode");
      setIsExporting(false);
      setLoading(false);
    }
  };

  // 1. CIERRE DE VENTAS Y COMUNICACIÓN RÁPIDA: Generador dinámico de mensajes por etapas comerciales
  const generateSalesMessage = (
    templateType: "formal" | "aprobacion" | "vencimiento",
    targetQuote?: Cotizacion | null
  ) => {
    const qItems = targetQuote ? (targetQuote.items || []) : items;
    const validItems = qItems.filter(i => i.producto && i.producto.trim() !== "");
    const qNum = targetQuote ? targetQuote.numero : cotizacionNumero;
    const qPrefix = targetQuote ? targetQuote.prefix : cotizacionPrefix;
    const fullNomenclature = getFullQuotationFilename(qPrefix, qNum);
    const qCliente = targetQuote ? targetQuote.cliente : cliente;
    const qProyecto = targetQuote ? targetQuote.proyecto : proyecto;
    const qFecha = targetQuote ? targetQuote.fecha : fechaActual;
    const qTotal = targetQuote ? targetQuote.total : total;
    const qMoneda = targetQuote ? (targetQuote.moneda || "S/") : moneda;
    const qIgv = targetQuote ? targetQuote.igvActivo : igvActivo;
    const qObs = targetQuote ? (targetQuote.observaciones || "") : observaciones;

    const clientGreeting = qCliente.contacto?.trim() 
      ? `Estimado(a) *${qCliente.contacto.trim()}*` 
      : qCliente.nombre?.trim() 
        ? `Estimado(a) *${qCliente.nombre.trim()}*` 
        : `Estimado(a) Cliente`;

    const clientSimpleName = qCliente.contacto?.trim() || qCliente.nombre?.trim() || "Cliente";

    const itemsSummary = validItems.map((item, idx) => {
      const sub = (item.cantidad * item.valorUnitario).toFixed(2);
      return `  ${idx + 1}. *${item.producto.trim()}*\n     └ Cant: ${item.cantidad} ${item.unidad} | Unit: ${qMoneda} ${(item.valorUnitario || 0).toFixed(2)} | Subtotal: ${qMoneda} ${sub}`;
    }).join("\n");

    const bankDetails = [
      bancoSoles ? `• *BCP Soles:* ${bancoSoles} (CCI: ${cciSoles || '00221517976241308924'})` : "",
      bancoDolares ? `• *ScotiaBank Dólares:* ${bancoDolares}` : "",
      "• *Titular:* OBED GUEVARA (RUC: 10417585350)",
      "• *Yape / Plin:* +51 991 820 589"
    ].filter(Boolean).join("\n");

    if (templateType === "formal") {
      return `Hola ${clientGreeting} 👋
Te saluda Obed Guevara de *ONE estudio gráfico* (Estudio Gráfico & Publicitario).

📄 *COTIZACIÓN FORMAL:*
*${fullNomenclature}*
📅 *Fecha:* ${qFecha}
${qProyecto ? `💼 *Proyecto:* ${qProyecto}\n` : ""}
📝 *Detalle de Servicios:*
${itemsSummary || "  1. Servicios de diseño e impresión publicitaria."}

💰 *TOTAL:* *${qMoneda} ${qTotal.toFixed(2)}* ${qIgv ? "(Incluye IGV)" : "(No incluye IGV)"}

💳 *Cuentas Bancarias para Inicio / Adelanto:*
${bankDetails}
${qObs.trim() ? `\n📌 *Condiciones:* \n${qObs.trim()}\n` : ""}
📎 *Adjunto el documento formal en PDF:*
*${fullNomenclature}.pdf*

Quedo atento a tus comentarios o visto bueno para iniciar la producción de inmediato. ¡Muchas gracias por tu preferencia! ✨`;
    }

    if (templateType === "aprobacion") {
      return `¡Excelente ${clientSimpleName}! 🎉
Confirmamos con mucho gusto la recepción de tu visto bueno para la cotización:
📄 *${fullNomenclature}*
${qProyecto ? `💼 *Proyecto:* ${qProyecto}\n` : ""}💰 *Total Acordado:* *${qMoneda} ${qTotal.toFixed(2)}*

Para activar la orden de trabajo en taller de inmediato:
1️⃣ Realiza el abono del adelanto del 50% (*${qMoneda} ${(qTotal * 0.5).toFixed(2)}*)
${bankDetails}
2️⃣ Envíanos la captura o constancia del depósito por este medio.

¡Inmediatamente preparamos el arte final para tu confirmación! Muchas gracias por confiar en ONE estudio gráfico 🚀`;
    }

    if (templateType === "vencimiento") {
      return `Hola ${clientSimpleName} 👋
Te saluda Obed de *ONE estudio gráfico*.

Te escribimos para recordarte que la cotización *${fullNomenclature}* por *${qMoneda} ${qTotal.toFixed(2)}* está próxima a cumplir su periodo de validez.

Para mantenerte los precios de materiales y los tiempos de entrega pactados, confírmanos si aprobamos el trabajo hoy.

📎 Documento: *${fullNomenclature}.pdf*
¡Cualquier duda adicional estamos para servirte! ✨`;
    }

    return "";
  };

  // 1. CIERRE DE VENTAS: Apertura del Modal Interactivo de Comunicación Rápida
  const handleOpenSalesModal = (target?: Cotizacion) => {
    const q = target || null;
    setSalesTargetQuote(q);
    const targetPhone = q ? (q.cliente?.telefono || "") : (cliente.telefono || "");
    setSalesCustomPhone(targetPhone);
    const initialMsg = generateSalesMessage("formal", q);
    setSalesCustomMessage(initialMsg);
    setSalesTemplate("formal");
    setCurrentQuoteStatus(q?.status || "pendiente");
    setSalesModalOpen(true);
  };

  const handleSelectSalesTemplate = (tmpl: "formal" | "aprobacion" | "vencimiento") => {
    setSalesTemplate(tmpl);
    setSalesCustomMessage(generateSalesMessage(tmpl, salesTargetQuote));
  };

  // 1. CIERRE DE VENTAS: Envío formal a WhatsApp
  const handleExecuteSendWhatsApp = (targetQuote?: Cotizacion | null, customMsg?: string, customPhone?: string) => {
    const qCliente = targetQuote ? targetQuote.cliente : cliente;
    const qNum = targetQuote ? targetQuote.numero : cotizacionNumero;
    const qPrefix = targetQuote ? targetQuote.prefix : cotizacionPrefix;
    const fullNomenclature = getFullQuotationFilename(qPrefix, qNum);

    const messageToSend = customMsg || salesCustomMessage || generateSalesMessage("formal", targetQuote);

    const rawPhone = customPhone !== undefined ? customPhone : (qCliente.telefono || "");
    let cleanPhone = rawPhone.replace(/\D/g, "");
    if (cleanPhone.length === 9 && cleanPhone.startsWith("9")) {
      cleanPhone = "51" + cleanPhone; // Código de Perú
    }

    const encodedText = encodeURIComponent(messageToSend);
    const waUrl = cleanPhone 
      ? `https://wa.me/${cleanPhone}?text=${encodedText}` 
      : `https://wa.me/?text=${encodedText}`;

    window.open(waUrl, "_blank");
    navigator.clipboard?.writeText(messageToSend).catch(() => {});
    showNotification(`¡WhatsApp preparado para ${fullNomenclature}! Adjunta el archivo "${fullNomenclature}.pdf" en el chat.`, "success");
  };

  // 1. CIERRE DE VENTAS: Descargar PDF oficial y abrir WhatsApp en 1 Clic
  const handleDownloadAndOpenWhatsApp = async (targetQuote?: Cotizacion | null, customMsg?: string, customPhone?: string) => {
    const qNum = targetQuote ? targetQuote.numero : cotizacionNumero;
    const qPrefix = targetQuote ? targetQuote.prefix : cotizacionPrefix;
    const fullNomenclature = getFullQuotationFilename(qPrefix, qNum);
    const pdfFilename = `${fullNomenclature}.pdf`;

    // 1. Descargar el archivo PDF con la nomenclatura requerida
    const success = await handleDownloadDirectPDF(targetQuote);
    if (!success) {
      return;
    }

    // 2. Abrir WhatsApp y copiar texto
    setTimeout(() => {
      handleExecuteSendWhatsApp(targetQuote, customMsg, customPhone);
    }, 450);
  };

  // 1. CIERRE DE VENTAS: Envío por correo electrónico
  const handleSendEmail = (targetQuote?: Cotizacion | null, customMsg?: string) => {
    const qNum = targetQuote ? targetQuote.numero : cotizacionNumero;
    const qPrefix = targetQuote ? targetQuote.prefix : cotizacionPrefix;
    const fullNomenclature = getFullQuotationFilename(qPrefix, qNum);

    const subject = encodeURIComponent(`Cotización: ${fullNomenclature} - ONE estudio gráfico`);
    const body = encodeURIComponent(customMsg || salesCustomMessage || generateSalesMessage("formal", targetQuote));
    
    const mailtoUrl = `mailto:?subject=${subject}&body=${body}`;
    window.location.href = mailtoUrl;
    showNotification(`Abriendo correo para ${fullNomenclature}. Adjunte el PDF: ${fullNomenclature}.pdf`, "info");
  };

  // 1. CIERRE DE VENTAS: Actualizar estado de cotización en el pipeline
  const handleUpdateQuoteStatus = async (quoteId: string, newStatus: "pendiente" | "aprobada" | "rechazada") => {
    try {
      setCurrentQuoteStatus(newStatus);
      setHistoryList(prev => prev.map(q => q.id === quoteId ? { ...q, status: newStatus } : q));
      
      let offlineHist = JSON.parse(localStorage.getItem("one_hist_checkpoint1") || "[]");
      offlineHist = offlineHist.map((q: any) => q.id === quoteId ? { ...q, status: newStatus } : q);
      localStorage.setItem("one_hist_checkpoint1", JSON.stringify(offlineHist));

      const db = getActiveFirebaseDb();
      if (db) {
        const docRef = doc(db, "cotizaciones", quoteId);
        await setDoc(docRef, { status: newStatus }, { merge: true });
      }

      showNotification(`Estado de cotización actualizado a: ${newStatus.toUpperCase()}`, "success");
    } catch (err) {
      console.error("Error updating quote status:", err);
    }
  };

  // Envío tradicional directo por WhatsApp (fallback rápido)
  const handleShareWhatsApp = (targetQuote?: Cotizacion) => {
    handleOpenSalesModal(targetQuote);
  };

  // Duplicar / Clonar Cotización existente con nuevo correlativo aleatorio ascendente
  const handleCloneQuote = (sourceQuote?: Cotizacion) => {
    const knownQuotes = historyList.length ? historyList : readLocalQuotes();
    const nextNum = computeNextRandomQuoteNumber(cotizacionPrefix, knownQuotes, readLocalTombstones());

    if (sourceQuote) {
      if (sourceQuote.cliente) setCliente({ ...sourceQuote.cliente });
      if (sourceQuote.proyecto) setProyecto(`${sourceQuote.proyecto} (Copia)`);
      if (sourceQuote.items) {
        const cloned = sourceQuote.items.map(item => ({
          ...item,
          id: Math.random().toString(36).substring(7)
        }));
        setItems(cloned);
      }
      if (sourceQuote.observaciones) setObservaciones(sourceQuote.observaciones);
      if (sourceQuote.igvActivo !== undefined) setIgvActivo(sourceQuote.igvActivo);
      if (sourceQuote.moneda) setMoneda(sourceQuote.moneda);
      if (sourceQuote.discountPercentage !== undefined) setDiscountPercentage(sourceQuote.discountPercentage);
      if (sourceQuote.themeColor) setThemeColor(sourceQuote.themeColor);
    } else {
      if (proyecto) setProyecto(`${proyecto} (Copia)`);
      const cloned = items.map(item => ({
        ...item,
        id: Math.random().toString(36).substring(7)
      }));
      setItems(cloned);
    }

    setCotizacionNumero(nextNum);
    setEditingQuoteId(null);
    setEditingQuoteCreatedAt(null);
    setEditingQuoteBaseUpdatedAt(null);
    setEditingQuoteDriveFileId(null);
    setHistoryOpen(false);
    showNotification(`¡Cotización clonada con éxito! Nuevo correlativo aleatorio asignado: N° ${nextNum}.`, "success");
  };

  // Edit / Add / Remove row managers
  const handleItemPropertyChange = (itemId: string, field: keyof CotizacionItem, val: any) => {
    const updated = items.map(item => {
      if (item.id === itemId) {
        const updatedItem = { ...item, [field]: val };
        // Autocomplete default units if matched
        if (field === "producto") {
          const match = PRODUCT_SUGGESTIONS.find(p => p.nombre === val);
          if (match) {
            updatedItem.unidad = match.unidad;
          }
        }
        return updatedItem;
      }
      return item;
    });
    updateItemsAndAutosave(updated);
  };

  // SUNAT-Style Modal Handlers for Items
  const handleOpenAddItemModal = (initialData?: Partial<CotizacionItem>) => {
    setEditingItemId(null);
    setModalItemData({
      producto: initialData?.producto || "",
      cantidad: initialData?.cantidad !== undefined ? initialData.cantidad : 1,
      unidad: initialData?.unidad || "Unidad",
      valorUnitario: initialData?.valorUnitario !== undefined ? initialData.valorUnitario : 0
    });
    setItemModalOpen(true);
  };

  const handleOpenEditItemModal = (item: CotizacionItem) => {
    setEditingItemId(item.id);
    setModalItemData({
      producto: item.producto || "",
      cantidad: item.cantidad !== undefined ? item.cantidad : 1,
      unidad: item.unidad || "Unidad",
      valorUnitario: item.valorUnitario !== undefined ? item.valorUnitario : 0
    });
    setItemModalOpen(true);
  };

  const handleSaveItemModal = () => {
    const desc = modalItemData.producto.trim();
    if (!desc) {
      showNotification("Por favor, ingrese la descripción del producto o servicio.", "info");
      return;
    }
    const cant = Number(modalItemData.cantidad) > 0 ? Number(modalItemData.cantidad) : 1;
    const precio = Number(modalItemData.valorUnitario) >= 0 ? Number(modalItemData.valorUnitario) : 0;
    const unid = modalItemData.unidad || "Unidad";

    if (editingItemId) {
      // Modifying existing item
      const updated = items.map(it => {
        if (it.id === editingItemId) {
          return {
            ...it,
            producto: desc,
            cantidad: cant,
            unidad: unid,
            valorUnitario: precio,
            confirmed: true
          };
        }
        return it;
      });
      updateItemsAndAutosave(updated);
      showNotification("Ítem actualizado correctamente.", "success");
    } else {
      // Adding new item
      const nextId = String(Date.now());
      const newItem: CotizacionItem = {
        id: nextId,
        producto: desc,
        cantidad: cant,
        unidad: unid,
        valorUnitario: precio,
        confirmed: true
      };
      const cleanCurrent = items.filter(it => it.producto && it.producto.trim() !== "");
      const updated = [...cleanCurrent, newItem];
      updateItemsAndAutosave(updated);
      showNotification("Ítem adicionado a la cotización.", "success");
    }
    setItemModalOpen(false);
  };

  const handleRemoveItem = (itemId: string) => {
    const updated = items.filter(i => i.id !== itemId);
    updateItemsAndAutosave(updated);
    showNotification("Ítem eliminado.", "info");
  };

  const handleDuplicateItem = (itemId: string) => {
    const index = items.findIndex(i => i.id === itemId);
    if (index > -1) {
      const itemToDup = items[index];
      const newItem: CotizacionItem = {
        ...itemToDup,
        id: String(Date.now() + Math.random()),
        confirmed: true
      };
      const updated = [...items];
      updated.splice(index + 1, 0, newItem);
      updateItemsAndAutosave(updated);
      showNotification("Ítem duplicado con éxito.", "success");
    }
  };

  const handleMoveItem = (index: number, direction: "up" | "down") => {
    if (direction === "up" && index === 0) return;
    if (direction === "down" && index === items.length - 1) return;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    const updated = [...items];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    updateItemsAndAutosave(updated);
  };

  const handleQuickAddChip = (chip: typeof POPULAR_CHIPS[0]) => {
    handleOpenAddItemModal({
      producto: chip.desc,
      unidad: chip.unit,
      valorUnitario: chip.price,
      cantidad: 1
    });
  };

  const handleSaveContacto = async () => {
    if (!cliente.nombre.trim()) {
      showNotification("Ingrese una Empresa / Razón Social para poder guardarlo en el directorio.", "info");
      return;
    }
    const res = await upsertClientWithSync(cliente, {
      accessToken: dbSource === "gdrive" ? getAccessToken() : null,
      isOnline: dbSource === "gdrive" ? isOnline : false,
    });
    setContactos(res.clients);
    setTrashedClients(res.trashedClients);
    setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));

    // Also mirror to legacy Firestore if configured (non-fatal)
    try {
      const db = getActiveFirebaseDb();
      if (db) {
        const cleanDocId = cliente.nombre.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 60) || `cli_${Date.now()}`;
        setDoc(doc(db, "directorio_clientes", cleanDocId), cliente, { merge: true }).catch(() => {});
      }
    } catch (_) {}

    showNotification(`Cliente "${cliente.nombre}" guardado con éxito en el directorio.`, "success");
  };

  const handleSaveDirectorioClient = async (
    cleanedCliente: ClientData,
    originalCliente?: ClientData | null
  ) => {
    const res = await upsertClientWithSync(cleanedCliente, {
      previousClient: originalCliente,
      accessToken: dbSource === "gdrive" ? getAccessToken() : null,
      isOnline: dbSource === "gdrive" ? isOnline : false,
    });
    setContactos(res.clients);
    setTrashedClients(res.trashedClients);
    setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));

    // Si el cliente editado es el mismo que está cargado actualmente en el editor, actualizarlo
    if (
      originalCliente &&
      cliente.nombre.toLowerCase().trim() === originalCliente.nombre.toLowerCase().trim()
    ) {
      setCliente(cleanedCliente);
    }

    // Legacy Firestore mirror (non-fatal)
    try {
      const db = getActiveFirebaseDb();
      if (db) {
        const cleanDocId = cleanedCliente.nombre.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 60) || `cli_${Date.now()}`;
        if (originalCliente) {
          const oldDocId = originalCliente.nombre.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 60);
          if (oldDocId && oldDocId !== cleanDocId) {
            deleteDoc(doc(db, "directorio_clientes", oldDocId)).catch(() => {});
          }
        }
        setDoc(doc(db, "directorio_clientes", cleanDocId), cleanedCliente, { merge: true }).catch(() => {});
      }
    } catch (_) {}

    showNotification(
      originalCliente
        ? `Cliente "${cleanedCliente.nombre}" actualizado en el directorio.`
        : `Cliente "${cleanedCliente.nombre}" guardado en el directorio.`,
      "success"
    );
  };

  const handleLoadSampleContactos = async () => {
    const samples: ClientData[] = [
      {
        nombre: "INVERSIONES Y SERVICIOS GRAFICOS S.A.C.",
        ruc: "20601234567",
        contacto: "Lic. Carlos Mendoza",
        telefono: "+51 984 123 456"
      },
      {
        nombre: "CONSTRUCTORA & INMOBILIARIA DEL SUR",
        ruc: "20459871234",
        contacto: "Arq. Patricia Delgado",
        telefono: "+51 958 654 321"
      },
      {
        nombre: "RESTAURANTE Y EVENTOS MISTURA S.R.L.",
        ruc: "20123498765",
        contacto: "Renato Flores",
        telefono: "+51 997 789 123"
      }
    ];
    let latestClients = contactos;
    for (const s of samples) {
      if (!latestClients.some(c => c.nombre.toLowerCase().trim() === s.nombre.toLowerCase().trim())) {
        const res = await upsertClientWithSync(s, {
          accessToken: dbSource === "gdrive" ? getAccessToken() : null,
          isOnline: dbSource === "gdrive" ? isOnline : false,
        });
        latestClients = res.clients;
        setTrashedClients(res.trashedClients);
      }
    }
    setContactos(latestClients);
    showNotification("Clientes de ejemplo añadidos al directorio.", "success");
  };

  // Vaciar directorio de clientes -> traslada todos los clientes a la Papelera (nunca toca cotizaciones históricas)
  const handleClearContactos = () => {
    if (contactos.length === 0) return;
    triggerConfirm({
      title: "Vaciar Directorio de Clientes",
      description: `Se moverán los ${contactos.length} cliente(s) del directorio a la Papelera. Podrás restaurarlos cuando lo necesites y tus cotizaciones históricas permanecerán intactas.`,
      isDanger: true,
      confirmText: "Mover a papelera",
      onConfirm: async () => {
        const res = await moveClientsToTrashWithSync(contactos, {
          accessToken: dbSource === "gdrive" ? getAccessToken() : null,
          isOnline: dbSource === "gdrive" ? isOnline : false,
        });
        setContactos(res.clients);
        setTrashedClients(res.trashedClients);
        setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
        showNotification("Todos los clientes fueron movidos a la papelera.", "info");
      },
    });
  };

  const handleSelectContacto = (cont: ClientData) => {
    setCliente(cont);
    setDirectoryModalOpen(false);
    showNotification(`Cliente "${cont.nombre}" cargado exitosamente en la cotización.`, "success");
  };

  // Eliminar cliente individual -> lo mueve a la Papelera (nunca altera cotizaciones históricas)
  const handleTrashSingleContacto = (cont: ClientData) => {
    triggerConfirm({
      title: "Enviar Cliente a la Papelera",
      description: `¿Deseas mover a "${cont.nombre}" a la papelera? Las cotizaciones históricas emitidas a este cliente no se verán afectadas.`,
      isDanger: true,
      confirmText: "Enviar a papelera",
      onConfirm: async () => {
        const res = await moveClientsToTrashWithSync([cont], {
          accessToken: dbSource === "gdrive" ? getAccessToken() : null,
          isOnline: dbSource === "gdrive" ? isOnline : false,
        });
        setContactos(res.clients);
        setTrashedClients(res.trashedClients);
        setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
        showNotification(`Cliente "${cont.nombre}" movido a la papelera.`, "info");
      },
    });
  };

  // Re-organize layout numbering safely inside render views
  const confirmedOrNotEmptyItems = items.filter(item => 
    item.producto && item.producto.trim() !== ""
  );

  return (
    <div className="min-h-screen font-['Poppins'] flex flex-col bg-slate-100 text-[#0F1829] p-2 sm:p-5">
      
      {/* Dynamic Toast System */}
      {toast.message && (
        <div className={`no-print print:hidden fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-2xl transition-all duration-300 transform translate-y-0 scale-100 max-w-md ${
          toast.type === "success" ? "bg-emerald-600 text-white" :
          toast.type === "error" ? "bg-rose-600 text-white" : "bg-[#040d16] text-[#2CB1C9] border border-[#2CB1C9]/30"
        }`}>
          {toast.type === "success" && <CheckCircle className="w-5 h-5 shrink-0" />}
          {toast.type === "error" && <AlertCircle className="w-5 h-5 shrink-0" />}
          <span className="text-xs font-semibold leading-normal">{toast.message}</span>
        </div>
      )}

      {/* Loading Overlay */}
      {loading && (
        <div className="no-print print:hidden fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/60 backdrop-blur-sm transition-all text-center">
          <div className="bg-white p-6 sm:p-8 rounded-2xl shadow-2xl flex flex-col items-center gap-4 max-w-xs border border-slate-100">
            <Loader2 className="w-12 h-12 text-[#2CB1C9] animate-spin" />
            <p className="text-xs font-black uppercase tracking-wider text-slate-800">Generando Cotización...</p>
          </div>
        </div>
      )}

      {/* Preview header reminder */}
      {previewMode && (
        <div className="no-print print:hidden bg-[#2CB1C9] text-white px-5 sm:px-6 py-3 flex items-center justify-between sticky top-0 z-40 rounded-xl max-w-[900px] w-full mx-auto shadow-lg mb-4 gap-3 animate-fade-in select-none border border-cyan-300/30">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 animate-pulse" />
            <span className="text-xs font-bold tracking-wider uppercase">VISTA PREVIA DEL DOCUMENTO</span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={() => handleDownloadDirectPDF()}
              className="bg-[#040D16] hover:bg-black text-[#2CB1C9] border border-[#2CB1C9]/50 text-xs font-bold px-3.5 py-1.5 rounded-full transition-all cursor-pointer flex items-center gap-1.5 shadow-sm active:scale-95"
              title={`Descargar archivo PDF: ${getFullQuotationFilename()}.pdf`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar PDF</span>
            </button>
            <button
              onClick={handleCaptureScreenshot}
              className="bg-white/10 hover:bg-white/20 text-white text-xs font-semibold px-3 py-1.5 rounded-full transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
              title="Descargar imagen PNG de alta resolución"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Captura PNG</span>
            </button>
            <button
              onClick={handleExportPDF}
              className="bg-white/10 hover:bg-white/20 text-white text-xs font-semibold px-3 py-1.5 rounded-full transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
              title="Abrir diálogo de impresión del navegador"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Imprimir</span>
            </button>
            <button
              onClick={() => setPreviewMode(false)}
              className="ml-2 bg-white/20 hover:bg-white text-white hover:text-[#040D16] p-2 rounded-full transition-all cursor-pointer flex items-center justify-center active:scale-90 shadow-sm"
              title="Regresar al editor"
              aria-label="Cerrar vista previa y regresar al editor"
            >
              <X className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>
        </div>
      )}

      {/* STYLE INJECTIONS FOR DYNAMIC BRANDING THEMES */}
      <style>{`
        .theme-bg { background-color: ${themeColor} !important; }
        .theme-text { color: ${themeColor} !important; }
        .theme-border { border-color: ${themeColor} !important; }
        .theme-border-b { border-bottom-color: ${themeColor} !important; }
        .theme-border-l { border-left-color: ${themeColor} !important; }
        .theme-outline:focus { outline-color: ${themeColor} !important; }
        .accent-checkbox { accent-color: ${themeColor} !important; }
        .theme-ring:focus { --tw-ring-color: ${themeColor} !important; }
      `}</style>

      {/* 
        ===========================================================
        COMPACT INTEGRATED EDITOR CONTROL RIBBON
        =========================================================== 
      */}
      {/* 
        ===========================================================
        COMPACT SYSTEM INTEGRATION PANEL (Option 3 Implementation)
        =========================================================== 
      */}
      {!previewMode && (
        <div className="no-print print:hidden max-w-[900px] w-full mx-auto bg-slate-900 text-white rounded-xl shadow-md p-4 mb-5 border border-slate-800 animate-fade-in text-xs select-none">
          <div className="flex flex-col gap-3">
            {/* Row 1: Header, Google Single-User Auth & Real Sync State */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <Database className="w-4 h-4 text-[#2CB1C9] shrink-0" />
                <span className="font-extrabold uppercase tracking-wider text-slate-200 text-[11px]">
                  Google Drive + Sheets • Sincronización
                </span>

                {/* Real 4-state Sync Badge */}
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                    syncStatus === "synced"
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                      : syncStatus === "syncing"
                        ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/40"
                        : syncStatus === "error"
                          ? "bg-rose-500/15 text-rose-300 border-rose-500/40"
                          : "bg-amber-500/15 text-amber-300 border-amber-500/40"
                  }`}
                  title={
                    syncMeta.lastSyncedAt
                      ? `Última sincronización confirmada en Drive: ${new Date(syncMeta.lastSyncedAt).toLocaleString()}`
                      : "Aún no se ha completado una sincronización con Google Drive"
                  }
                >
                  {syncStatus === "synced" && <CheckCircle2 className="w-3 h-3" />}
                  {syncStatus === "syncing" && <Loader2 className="w-3 h-3 animate-spin" />}
                  {syncStatus === "pending" && <Clock className="w-3 h-3" />}
                  {syncStatus === "error" && <AlertTriangle className="w-3 h-3" />}
                  <span>
                    {syncStatus === "synced"
                      ? "Sincronizado"
                      : syncStatus === "syncing"
                        ? "Sincronizando..."
                        : syncStatus === "error"
                          ? "Error de sincronización"
                          : pendingSyncCount > 0
                            ? `Pendiente (${pendingSyncCount})`
                            : "Pendiente"}
                  </span>
                </span>

                {!isOnline && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    <WifiOff className="w-3 h-3" /> Sin conexión
                  </span>
                )}
              </div>

              {/* Single-user Google Auth Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {!authUser ? (
                  <button
                    type="button"
                    disabled={isAuthenticating}
                    onClick={() => handleGoogleSignIn()}
                    className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-3 py-1.5 rounded-lg font-bold text-[11px] transition-all cursor-pointer flex items-center gap-2 shadow-sm active:scale-95 disabled:opacity-60"
                    title={`Iniciar sesión con Google (${AUTHORIZED_EMAIL}) para sincronizar con Drive y Sheets`}
                  >
                    {isAuthenticating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                    ) : (
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                        <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"/>
                        <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"/>
                        <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
                      </svg>
                    )}
                    <span>Iniciar sesión con Google</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center gap-1.5 bg-slate-950/90 px-2.5 py-1 rounded-full border border-slate-700 text-[10.5px]">
                      <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${hasWorkspaceAccess ? "text-emerald-400" : "text-amber-400"}`} />
                      <span className="text-slate-200 font-semibold truncate max-w-[180px]" title={authUser.email}>
                        {authUser.email}
                      </span>
                    </div>

                    {!hasWorkspaceAccess && (
                      <button
                        type="button"
                        disabled={isAuthenticating}
                        onClick={() => handleGoogleSignIn({ forceConsent: false })}
                        className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-2.5 py-1 rounded-lg font-black text-[10.5px] transition-all cursor-pointer flex items-center gap-1 shadow-sm disabled:opacity-60"
                        title="Google requiere renovar el token OAuth para acceder a Drive y Sheets en esta sesión"
                      >
                        {isAuthenticating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Cloud className="w-3 h-3" />}
                        <span>Autorizar Drive y Sheets</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleGoogleLogout}
                      className="bg-slate-800 hover:bg-rose-600/80 text-slate-300 hover:text-white p-1.5 rounded-lg border border-slate-700 transition-all cursor-pointer"
                      title="Cerrar sesión de Google"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Real Error / Warning Banners (never hidden) */}
            {(authError || syncErrorDetail || sheetsWarning) && (
              <div className="space-y-1.5">
                {authError && (
                  <div className="bg-rose-950/70 border border-rose-500/40 text-rose-200 rounded-lg px-3 py-2 flex items-start justify-between gap-2 text-[10.5px]">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      <span>{authError}</span>
                    </div>
                    <button type="button" onClick={() => setAuthError(null)} className="text-rose-300 hover:text-white cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {syncErrorDetail && (
                  <div className="bg-rose-950/60 border border-rose-500/35 text-rose-200 rounded-lg px-3 py-2 flex items-start justify-between gap-2 text-[10.5px]">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      <span>{syncErrorDetail}</span>
                    </div>
                    <button type="button" onClick={() => setSyncErrorDetail(null)} className="text-rose-300 hover:text-white cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {sheetsWarning && (
                  <div className="bg-amber-950/60 border border-amber-500/40 text-amber-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                    <div className="flex items-start gap-2 flex-1">
                      <Table2 className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>{sheetsWarning}</span>
                    </div>
                    <button
                      type="button"
                      disabled={isRebuildingSheets}
                      onClick={handleRebuildSheetsIndex}
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-2.5 py-1 rounded font-black text-[10px] cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      Reconstruir Sheets
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Row 2: Persistence Mode Selectors & Sync / Migration / Backup Tools */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Storage channel selector */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-400 text-[10.5px]">Almacenamiento:</span>
                <div className="inline-flex flex-wrap bg-slate-950 p-1 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setDbSource("gdrive");
                      localStorage.setItem("one_db_source", "gdrive");
                      showNotification("Google Drive (principal) + Google Sheets (índice) activo.", "success");
                      fetchHistory();
                    }}
                    className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer flex items-center gap-1.5 text-[10.5px] ${
                      dbSource === "gdrive"
                        ? "bg-[#2CB1C9] text-slate-950 shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                    title="Guarda cada cotización completa en Google Drive y actualiza el índice en Google Sheets"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>Drive + Sheets</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDbSource("offline");
                      localStorage.setItem("one_db_source", "offline");
                      showNotification("Modo Solo Dispositivo activo. Se guarda localmente en este navegador.", "info");
                    }}
                    className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer flex items-center gap-1.5 text-[10.5px] ${
                      dbSource === "offline"
                        ? "bg-amber-600 text-white shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                    title="Guarda únicamente en la memoria local de este navegador"
                  >
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>Local</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDbSource("firebase");
                      localStorage.setItem("one_db_source", "firebase");
                      showNotification("Canal legado Firestore seleccionado (solo lectura/respaldo).", "info");
                      fetchHistory();
                    }}
                    className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer flex items-center gap-1 text-[10.5px] ${
                      dbSource === "firebase"
                        ? "bg-slate-700 text-cyan-300 shadow-sm"
                        : "text-slate-500 hover:text-slate-300"
                    }`}
                    title="Acceso al historial legado en Firestore"
                  >
                    <span>Firestore</span>
                  </button>
                </div>
              </div>

              {/* Multi-device sync, Rebuild Sheets, Migration & Backup tools */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSyncCloudAndLocal()}
                  disabled={loading || syncStatus === "syncing"}
                  className="bg-cyan-600/25 hover:bg-cyan-600/40 text-cyan-200 border border-cyan-500/50 px-2.5 py-1.5 rounded-lg transition-all font-bold cursor-pointer flex items-center gap-1.5 text-[10.5px] disabled:opacity-50"
                  title="Sincronizar cotizaciones locales y pendientes con Google Drive y Google Sheets"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === "syncing" ? "animate-spin" : ""}`} />
                  <span>Sincronizar{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ""}</span>
                </button>

                <button
                  type="button"
                  onClick={handleRebuildSheetsIndex}
                  disabled={isRebuildingSheets}
                  className="bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 px-2.5 py-1.5 rounded-lg transition-all font-bold cursor-pointer flex items-center gap-1.5 text-[10.5px] disabled:opacity-50"
                  title="Reconstruir la hoja índice en Google Sheets a partir de los JSON guardados en Google Drive"
                >
                  <Table2 className={`w-3.5 h-3.5 ${isRebuildingSheets ? "animate-pulse" : ""}`} />
                  <span>Reconstruir Sheets</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenMigrationWizard}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-2.5 py-1.5 rounded-lg transition-all font-bold cursor-pointer flex items-center gap-1.5 text-[10.5px]"
                  title="Detectar historial y clientes existentes (Local, Firestore, Servidor, Drive), descargar respaldo y migrar sin perder datos"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Migrar</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTrashInitialTab("quotes");
                    setTrashModalOpen(true);
                  }}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-1.5 rounded-lg transition-all font-bold cursor-pointer flex items-center gap-1.5 text-[10.5px]"
                  title="Abrir Papelera de Cotizaciones y Clientes"
                >
                  <Trash2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>Papelera{trashedTotalCount > 0 ? ` (${trashedTotalCount})` : ""}</span>
                </button>

                {syncMeta.driveFolderUrl && (
                  <a
                    href={syncMeta.driveFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 px-2 py-1.5 rounded-lg transition-all font-bold flex items-center gap-1 text-[10.5px]"
                    title="Abrir carpeta ONE Estudio Gráfico - Cotizaciones en Google Drive"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Drive</span>
                  </a>
                )}

                {syncMeta.spreadsheetUrl && (
                  <a
                    href={syncMeta.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 px-2 py-1.5 rounded-lg transition-all font-bold flex items-center gap-1 text-[10.5px]"
                    title="Abrir hoja índice de cotizaciones en Google Sheets"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sheets</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleExportBackupJson}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2 py-1.5 rounded-lg transition-all font-bold cursor-pointer flex items-center gap-1 text-[10.5px]"
                  title="Descargar copia de seguridad física en archivo JSON"
                >
                  <Download className="w-3.5 h-3.5 text-slate-300" />
                  <span className="hidden sm:inline">JSON</span>
                </button>

                <label
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2 py-1.5 rounded-lg transition-all font-bold cursor-pointer flex items-center gap-1 text-[10.5px]"
                  title="Restaurar cotizaciones desde un archivo de respaldo JSON"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-300" />
                  <span className="hidden sm:inline">Importar</span>
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleImportBackupJson}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-slate-700 px-2 py-1.5 rounded-lg transition-all font-bold cursor-pointer flex items-center gap-1 text-[10.5px]"
                  title="Descargar reporte consolidado en formato CSV para Excel"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowDbSettings(!showDbSettings)}
                  className="bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-slate-200 p-1.5 rounded-lg border border-slate-800 transition-all cursor-pointer"
                  title="Ajustes técnicos avanzados"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Compact status summary note */}
            <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-300">
              <p className="leading-snug">
                {dbSource === "gdrive" ? (
                  hasWorkspaceAccess ? (
                    <>
                      <strong className="text-cyan-300">Drive + Sheets activo:</strong> cada cotización se guarda como JSON completo en la carpeta <em className="text-slate-100">ONE Estudio Gráfico - Cotizaciones</em> y se indexa en Google Sheets.
                    </>
                  ) : authUser ? (
                    <>
                      <strong className="text-amber-300">Sesión activa sin permiso temporal de Drive:</strong> haz clic en <em className="text-amber-200">Autorizar Drive y Sheets</em> para sincronizar con la nube. Tus cambios locales siguen protegidos.
                    </>
                  ) : (
                    <>
                      <strong className="text-slate-200">Trabajo local protegido:</strong> inicia sesión con <span className="font-mono text-cyan-300">{AUTHORIZED_EMAIL}</span> para sincronizar entre dispositivos usando Google Drive y Google Sheets.
                    </>
                  )
                ) : dbSource === "offline" ? (
                  <>
                    <strong className="text-amber-300">Modo Solo Dispositivo:</strong> las cotizaciones se guardan únicamente en este navegador hasta que cambies a Drive + Sheets y sincronices.
                  </>
                ) : (
                  <>
                    <strong className="text-slate-200">Canal legado ({dbSource}):</strong> usa <em className="text-amber-300">Migrar</em> para transferir tu historial a Google Drive y Google Sheets con respaldo previo.
                  </>
                )}
              </p>
              {syncMeta.lastSyncedAt && (
                <span className="text-[10px] text-slate-400 font-mono shrink-0">
                  Últ. sync: {new Date(syncMeta.lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              )}
            </div>

            {/* Advanced connection panel (legacy Firestore & Server fallback settings) */}
            {showDbSettings && (
              <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 animate-fade-in mt-1 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-[#2CB1C9] uppercase text-[10px] tracking-wider">
                    Ajustes Técnicos & Canales Legados
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDbSource("server");
                        localStorage.setItem("one_db_source", "server");
                        showNotification("Canal legado Servidor API seleccionado.", "info");
                        fetchHistory();
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                        dbSource === "server"
                          ? "bg-emerald-600 text-white border-emerald-500"
                          : "bg-slate-900 text-slate-400 border-slate-700 hover:text-white"
                      }`}
                    >
                      Usar Servidor API (Legado)
                    </button>
                    <span className="text-[9.5px] text-slate-400 font-mono">
                      Cuenta: {AUTHORIZED_EMAIL} • Proyecto: {defaultFirebaseConfig.projectId}
                    </span>
                  </div>
                </div>
                <p className="text-slate-400 leading-normal text-[10px]">
                  Configuración opcional de Firestore (usada solo si deseas leer o migrar desde un proyecto Firebase personalizado):
                </p>
                <textarea
                  value={firebaseConfigStr}
                  onChange={(e) => setFirebaseConfigStr(e.target.value)}
                  placeholder={`{\n  "apiKey": "${defaultFirebaseConfig.apiKey}",\n  "projectId": "${defaultFirebaseConfig.projectId}",\n  "authDomain": "${defaultFirebaseConfig.authDomain}"\n}`}
                  className="w-full h-16 bg-slate-900 border border-slate-800 rounded p-2 text-slate-200 font-mono text-[10px] focus:outline-none focus:border-[#2CB1C9]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFirebaseConfigStr("");
                      localStorage.removeItem("one_firebase_config_keys");
                      firestoreInstanceDb = null;
                      firebaseInstanceApp = null;
                      showNotification("Restablecido a la configuración predeterminada.", "info");
                    }}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1 rounded font-semibold text-[10px] cursor-pointer"
                  >
                    Restablecer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const parsed = JSON.parse(firebaseConfigStr);
                        if (!parsed.apiKey) {
                          showNotification("El JSON debe contener al menos el campo 'apiKey'.", "error");
                          return;
                        }
                        localStorage.setItem("one_firebase_config_keys", JSON.stringify(parsed));
                        firestoreInstanceDb = null;
                        firebaseInstanceApp = null;
                        const testDb = getActiveFirebaseDb();
                        if (testDb) {
                          showNotification("Configuración personalizada de Firestore guardada.", "success");
                        } else {
                          showNotification("Error de inicialización. Verifica los valores.", "error");
                        }
                      } catch {
                        showNotification("Formato JSON inválido. Revisa las comillas y comas.", "error");
                      }
                    }}
                    className="bg-[#2CB1C9] hover:bg-[#2CB1C9]/80 text-slate-950 px-3 py-1 rounded font-black text-[10px] cursor-pointer uppercase transition-all"
                  >
                    Guardar Config
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 
        ===========================================================
        THE REAL UNIFIED INVOICE CANVAS (Matches user's single HTML)
        =========================================================== 
      */}
      <div 
        id="main-cotizador-sheet" 
        className="max-w-[900px] w-full mx-auto bg-white rounded-lg overflow-hidden shadow-[0_4px_12px_rgba(0,0,0,0.1)] transition-all flex flex-col border border-slate-200"
      >
        
        {/* ENCABEZADO CON LOGO (Estilo limpio blanco con línea divisoria cyan de canto a canto) */}
        <div className="print-fixed-header w-full">
          <div className="bg-white text-slate-800 p-6 sm:px-8 sm:py-5 print:px-8 print:py-4 flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between border-b-[3px] border-solid border-[#2CB1C9]">
            <div className="flex flex-col mb-4 sm:mb-0 print:mb-0">
              <img src={logoOne} alt="ONE estudio gráfico Logo" className="h-16 print:h-14 w-auto max-w-[240px] object-contain" />
            </div>

            <div className="text-left sm:text-right print:text-right text-xs space-y-0.5 text-slate-600">
              <h2 className="text-sm font-extrabold text-[#2CB1C9] tracking-wider uppercase mb-1">OBED GUEVARA</h2>
              <p className="font-semibold text-slate-700">RUC: 10417585350</p>
              <p className="flex items-center sm:justify-end gap-1.5"><i className='bx bxl-whatsapp text-sm text-[#2CB1C9]' /> +51 991 820 589</p>
              <p className="flex items-center sm:justify-end gap-1.5"><i className='bx bx-envelope text-sm text-[#2CB1C9]' /> obedjoel@gmail.com</p>
              <p className="flex items-center sm:justify-end gap-1.5"><i className='bx bx-map text-sm text-[#2CB1C9]' /> Leoncio Prado V7, Paucarpata</p>
            </div>
          </div>
        </div>

        <div className="print-body-content flex-1 max-w-[900px] w-full mx-auto">
          {/* SECCIÓN FECHA Y NÚMERO (Fondo blanco con línea cyan de canto a canto) */}
          <div className="flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between px-6 sm:px-8 print:px-8 py-3 bg-white border-b-[2px] border-solid border-[#2CB1C9] gap-2">
            <div>
              <p className="text-xs text-slate-800 font-bold select-none">
                <strong>Fecha de Emisión:</strong> {fechaActual || "Cargando..."}
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-800 font-bold">
              <span>N° COTIZACIÓN:</span>
              <span className="font-extrabold text-[#2CB1C9] select-none">{cotizacionPrefix}</span>
              <input 
                type="text" 
                value={cotizacionNumero}
                onChange={(e) => {
                  setCotizacionNumero(e.target.value);
                }}
                className="w-20 text-xs text-[#2CB1C9] font-extrabold font-sans placeholder-slate-400 border-b border-dashed border-[#2CB1C9] focus:outline-none focus:border-solid bg-transparent px-1 py-0 text-center hover:bg-slate-100 rounded transition-colors print:border-none print:bg-transparent"
                title="Haz clic para modificar el número correlativo de la cotización"
                placeholder="00001"
              />
            </div>
          </div>

          {/* MAIN BODY OF THE DOCUMENT */}
          <div className="p-6 sm:p-8 print:px-8 print:py-5 space-y-6 print:space-y-4">

          {/* DATOS CLIENTE */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 border-l-4 theme-border-l pl-3.5 select-none">
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                <span>INFORMACIÓN DEL CLIENTE</span>
              </h2>
              {!isDocumentClean && (
                <div className="flex flex-wrap items-center gap-1.5 no-print no-pdf">
                  <button 
                    type="button"
                    onClick={handleSaveContacto}
                    className="text-[10px] font-black uppercase bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-md transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95"
                    title="Almacenar este contacto en el directorio de clientes para usarlo en futuras cotizaciones"
                  >
                    <span>💾 GUARDAR EN DIRECTORIO</span>
                  </button>
                  <button 
                    type="button"
                    onClick={() => setDirectoryModalOpen(true)}
                    className="text-[10px] font-black uppercase bg-[#040D16] hover:bg-slate-850 text-[#2CB1C9] border-2 border-[#2CB1C9] px-3 py-1.5 rounded-md transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 ring-1 ring-[#2CB1C9]/30"
                    title="Abrir directorio para elegir un cliente y cargar sus datos en 1 clic"
                  >
                    <Users className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>MOSTRAR DIRECTORIO</span>
                    <span className="bg-[#2CB1C9] text-[#040D16] text-[9.5px] font-black px-1.5 py-0.2 rounded-full leading-tight">
                      {contactos.length}
                    </span>
                  </button>
                  {contactos.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearContactos}
                      className="text-[10px] font-extrabold uppercase bg-rose-50 hover:bg-rose-100 text-rose-700 px-2 py-1.5 rounded-md transition-all cursor-pointer"
                      title="Mover todos los clientes del directorio a la papelera"
                    >
                      🗑️ Vaciar
                    </button>
                  )}
                </div>
              )}
            </div>

            {!isDocumentClean && (
              <div className="no-print no-pdf flex flex-wrap items-center justify-between gap-2.5 bg-slate-50 border border-slate-200 p-2.5 rounded-lg text-xs animate-fade-in select-none">
                <div className="flex items-center gap-2 flex-1 min-w-[260px]">
                  <Users className="w-4 h-4 text-[#2CB1C9] shrink-0" />
                  <span className="font-extrabold text-[10px] uppercase tracking-wider text-slate-700 whitespace-nowrap">
                    Elegir del Directorio:
                  </span>
                  {contactos.length > 0 ? (
                    <select
                      className="bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-xs text-slate-800 font-semibold focus:outline-none focus:border-[#2CB1C9] max-w-sm cursor-pointer shadow-xs transition-colors"
                      value=""
                      onChange={(e) => {
                        const selected = contactos.find(c => c.nombre === e.target.value);
                        if (selected) handleSelectContacto(selected);
                      }}
                    >
                      <option value="">-- Cargar cliente guardado ({contactos.length} disponibles) --</option>
                      {contactos.map((cont, cIdx) => (
                        <option key={cIdx} value={cont.nombre}>
                          🏢 {cont.nombre} {cont.ruc ? `[RUC: ${cont.ruc}]` : ""} {cont.contacto ? `(${cont.contacto})` : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">
                      Directorio vacío. Escribe los datos abajo y pulsa "GUARDAR EN DIRECTORIO".
                    </span>
                  )}
                </div>
                <button 
                  type="button"
                  onClick={() => setDirectoryModalOpen(true)}
                  className="text-[10.5px] font-black text-[#2CB1C9] hover:underline flex items-center gap-1 cursor-pointer uppercase tracking-wider"
                >
                  <span>Abrir catálogo de clientes</span>
                  <span>↗</span>
                </button>
              </div>
            )}
            
            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4 print:gap-6">
              
              {/* Column 1 info inputs */}
              <div className="space-y-3 text-xs">
                <div>
                  {isDocumentClean ? (
                    <div className="py-2.5 px-1 border-b border-transparent text-[#0F1829]">
                      <p className="text-[10px] text-slate-400 font-bold uppercase select-none">Empresa / Razón Social</p>
                      <p className="font-semibold text-slate-800 select-all">{cliente.nombre || "-(Sin especificar)-"}</p>
                    </div>
                  ) : (
                    <input 
                      type="text" 
                      placeholder="Empresa / Razón Social" 
                      value={cliente.nombre}
                      onChange={(e) => {
                        const newCli = { ...cliente, nombre: e.target.value };
                        setCliente(newCli);
                      }}
                      className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded focus:border-slate-550 focus:outline-none transition-all placeholder:text-slate-400 font-medium font-sans theme-outline"
                    />
                  )}
                </div>

                <div>
                  {isDocumentClean ? (
                    <div className="py-2.5 print:py-0 px-1 border-b border-transparent text-[#0F1829]">
                      <p className="text-[10px] text-slate-400 font-bold uppercase select-none">RUC / DNI</p>
                      <p className="font-semibold text-slate-800 font-mono select-all">{cliente.ruc || "-(Sin especificar)-"}</p>
                    </div>
                  ) : (
                    <input 
                      type="text" 
                      placeholder="RUC / DNI" 
                      value={cliente.ruc}
                      onChange={(e) => {
                        const newCli = { ...cliente, ruc: e.target.value };
                        setCliente(newCli);
                      }}
                      className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded focus:border-slate-550 focus:outline-none transition-all placeholder:text-slate-400 font-medium theme-outline"
                    />
                  )}
                </div>
              </div>

              {/* Column 2 info inputs */}
              <div className="space-y-3 text-xs print:space-y-1">
                <div>
                  {isDocumentClean ? (
                    <div className="py-2.5 print:py-0 px-1 border-b border-transparent text-[#0F1829]">
                      <p className="text-[10px] text-slate-400 font-bold uppercase select-none">Nombre de Contacto</p>
                      <p className="font-semibold text-slate-800 select-all">{cliente.contacto || "-(Sin especificar)-"}</p>
                    </div>
                  ) : (
                    <input 
                      type="text" 
                      placeholder="Nombre de Contacto" 
                      value={cliente.contacto}
                      onChange={(e) => {
                        const newCli = { ...cliente, contacto: e.target.value };
                        setCliente(newCli);
                      }}
                      className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded focus:border-slate-550 focus:outline-none transition-all placeholder:text-slate-400 font-medium theme-outline"
                    />
                  )}
                </div>

                <div>
                  {isDocumentClean ? (
                    <div className="py-2.5 print:py-0 px-1 border-b border-transparent text-[#0F1829]">
                      <p className="text-[10px] text-slate-400 font-bold uppercase select-none">Teléfono / Celular</p>
                      <p className="font-semibold text-slate-800 select-all">{cliente.telefono || "-(Sin especificar)-"}</p>
                    </div>
                  ) : (
                    <input 
                      type="text" 
                      placeholder="Teléfono / Celular" 
                      value={cliente.telefono}
                      onChange={(e) => {
                        const newCli = { ...cliente, telefono: e.target.value };
                        setCliente(newCli);
                      }}
                      className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded focus:border-slate-550 focus:outline-none transition-all placeholder:text-slate-400 font-medium theme-outline"
                    />
                  )}
                </div>
              </div>

            </div>
          </div>

          {/* PROYECTO */}
          <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-l-4 theme-border-l pl-3.5 select-none animate-fade-in">
              PROYECTO:
            </h2>
            <div>
              {isDocumentClean ? (
                <p className="text-sm font-extrabold theme-text bg-slate-50 py-3 print:py-1 px-4 print:px-2 rounded-lg select-all inline-block uppercase leading-snug">
                  {proyecto || "-(Sujeto a Proyecto o Campaña Publicitaria)-"}
                </p>
              ) : (
                <input 
                  type="text" 
                  placeholder="Nombre del proyecto o campaña publicitaria" 
                  value={proyecto}
                  onChange={(e) => {
                    setProyecto(e.target.value);
                  }}
                  className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded focus:border-slate-500 focus:outline-none transition-all placeholder:text-slate-400 font-medium uppercase font-sans tracking-wide theme-outline"
                />
              )}
            </div>
          </div>

          {/* DETALLE DE SERVICIOS */}
          <div className="pt-2 border-t border-slate-100 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 select-none">
              <div className="flex items-center gap-2.5">
                <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-l-4 theme-border-l pl-3.5 leading-none">
                  DETALLE DE SERVICIOS
                </h2>
                {!isDocumentClean && (
                  <button
                    type="button"
                    onClick={() => handleOpenAddItemModal()}
                    className="no-print no-pdf bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 font-black text-[11px] px-3 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1.5 shadow-sm active:scale-95 uppercase tracking-wide"
                    title="Agregar nuevo ítem / producto"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>Agregar</span>
                  </button>
                )}
              </div>
              {!isDocumentClean && (
                <div className="no-print no-pdf flex flex-wrap items-center gap-1 bg-slate-50 p-1 rounded-md border border-slate-200/50">
                  <span className="text-[9px] text-slate-400 font-extrabold uppercase mr-1 px-1">Rápidos:</span>
                  {POPULAR_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      onClick={() => handleQuickAddChip(chip)}
                      className="text-[10px] font-extrabold bg-white hover:bg-slate-100 text-slate-600 px-2 py-0.5 rounded transition-all cursor-pointer border border-slate-250 active:scale-95 shadow-sm hover:text-slate-900"
                      title={`Agregar: ${chip.desc}`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* If empty in editor mode */}
            {confirmedOrNotEmptyItems.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl bg-slate-50/60 p-8 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-xl bg-[#2CB1C9]/15 text-[#2CB1C9] flex items-center justify-center border border-[#2CB1C9]/30">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-black text-slate-700 uppercase tracking-wider">
                    No hay productos o servicios agregados
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-sm mx-auto mt-0.5 font-sans">
                    Haz clic en <strong>"Agregar"</strong> para registrar el producto o servicio en la ventana emergente con amplio espacio de lectura y edición.
                  </p>
                </div>
                {!isDocumentClean && (
                  <button
                    type="button"
                    onClick={() => handleOpenAddItemModal()}
                    className="no-print no-pdf bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 font-black text-xs px-5 py-2.5 rounded-xl transition-all cursor-pointer inline-flex items-center gap-2 shadow-sm active:scale-95 uppercase tracking-wider"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                    <span>+ Agregar Ítem</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 select-none">
                      <th className="p-3 print:p-1.5 font-semibold text-slate-500 w-[5%] text-center font-sans text-[10px] uppercase">Ítem</th>
                      <th className="p-3 print:p-1.5 font-semibold text-slate-500 w-[48%] font-sans text-[10px] uppercase">Descripción</th>
                      <th className="p-3 print:p-1.5 font-semibold text-slate-500 w-[8%] text-center font-sans text-[10px] uppercase">Cant.</th>
                      <th className="p-3 print:p-1.5 font-semibold text-slate-500 w-[12%] font-sans text-[10px] uppercase">Unidad</th>
                      <th className="p-3 print:p-1.5 font-semibold text-slate-500 w-[13%] text-right font-sans text-[10px] uppercase">P. Unit.</th>
                      <th className="p-3 print:p-1.5 font-semibold text-slate-500 w-[14%] text-right font-sans text-[10px] uppercase">Subtotal</th>
                      {!isDocumentClean && <th className="p-3 w-[12%] no-print no-pdf text-right pr-4 font-sans text-[10px] uppercase text-slate-400">Acciones</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {confirmedOrNotEmptyItems.map((item, idx) => {
                      const rowNumber = idx + 1;
                      const isEven = rowNumber % 2 === 0;
                      
                      return (
                        <tr 
                          key={item.id}
                          className={`${isEven ? "bg-slate-50/20" : "bg-white"} transition-all group hover:bg-cyan-50/20`}
                        >
                          {/* Number */}
                          <td className="p-3 print:p-1.5 text-center text-slate-400 font-mono font-medium">{rowNumber}</td>
   
                          {/* Product / service description */}
                          <td className="p-3 print:p-1.5">
                            <div className="text-slate-850 py-1 select-all font-medium whitespace-pre-line leading-relaxed text-[11.5px]">
                              {item.producto}
                            </div>
                          </td>
   
                          {/* Quantity */}
                          <td className="p-3 print:p-1.5 text-center">
                            <span className="font-semibold font-sans text-[11.5px]">{item.cantidad}</span>
                          </td>
   
                          {/* Unit */}
                          <td className="p-3 print:p-1.5">
                            <span className="font-semibold text-slate-500 text-[11px]">{item.unidad}</span>
                          </td>
   
                          {/* Unit Price */}
                          <td className="p-3 print:p-1.5 text-right">
                            <span className="font-semibold font-sans text-[11.5px]">{moneda} {(item.valorUnitario || 0).toFixed(2)}</span>
                          </td>
   
                          {/* Subtotal */}
                          <td className="p-3 print:p-1.5 text-right font-sans font-bold text-slate-850 text-[11.5px]">
                            {moneda} {((item.cantidad || 0) * (item.valorUnitario || 0)).toFixed(2)}
                          </td>
   
                          {/* Action controls */}
                          {!isDocumentClean && (
                            <td className="no-print no-pdf p-1 px-3 text-right select-none">
                              <div className="flex items-center gap-1 justify-end">
                                
                                {/* Move Row Up/Down */}
                                <button
                                  type="button"
                                  onClick={() => handleMoveItem(idx, "up")}
                                  disabled={idx === 0}
                                  className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded disabled:opacity-20 cursor-pointer"
                                  title="Mover hacia arriba"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                
                                <button
                                  type="button"
                                  onClick={() => handleMoveItem(idx, "down")}
                                  disabled={idx === confirmedOrNotEmptyItems.length - 1}
                                  className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded disabled:opacity-20 cursor-pointer"
                                  title="Mover hacia abajo"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>

                                {/* Grupo de acciones juntas: Editar (solo ícono), Copiar y Borrar */}
                                <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200 ml-1">
                                  {/* Edit Item - Solo Ícono */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditItemModal(item)}
                                    className="p-1 text-amber-600 hover:text-amber-800 hover:bg-amber-100/80 rounded transition-all cursor-pointer"
                                    title="Editar servicio"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>

                                  {/* Copy Item */}
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateItem(item.id)}
                                    className="p-1 text-cyan-600 hover:text-cyan-800 hover:bg-cyan-100/80 rounded transition-all cursor-pointer"
                                    title="Copiar / Duplicar servicio"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>

                                  {/* Remove Item */}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveItem(item.id)}
                                    className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-100/80 rounded transition-all cursor-pointer"
                                    title="Eliminar servicio"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Bottom Add button */}
            {!isDocumentClean && confirmedOrNotEmptyItems.length > 0 && (
              <div className="no-print no-pdf flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleOpenAddItemModal()}
                  className="bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 font-black text-xs px-3.5 py-2 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 shadow-sm active:scale-95 uppercase tracking-wide"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                  <span>+ Agregar Ítem</span>
                </button>
                <span className="text-[11px] text-slate-500 font-sans">
                  Total de ítems: <strong className="text-slate-800">{confirmedOrNotEmptyItems.length}</strong>
                </span>
              </div>
            )}
          </div>

          {/* CONDITIONS AND TOTALS SPLIT BLOCK */}
          <div className="grid grid-cols-1 md:grid-cols-10 print:grid-cols-10 gap-6 print:gap-8 pt-4 border-t border-slate-100">
            
            {/* Direct observations conditions text zone */}
            <div className="md:col-span-6 print:col-span-6 space-y-2.5">
              <div className="flex items-center justify-between border-l-4 theme-border-l pl-3.5 select-none">
                <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  CONDICIONES
                </h2>
                {!isDocumentClean && observaciones.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setObservaciones("");
                      showNotification("Cajón de condiciones vaciado.", "info");
                    }}
                    className="no-print no-pdf text-[10px] text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2 py-0.5 rounded font-bold transition-all cursor-pointer flex items-center gap-1 border border-rose-200"
                    title="Vaciar cajón de texto de condiciones"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Vaciar Texto</span>
                  </button>
                )}
              </div>

              {isDocumentClean ? (
                <div className="text-[10px] text-slate-700 font-medium leading-relaxed bg-slate-50/50 p-3.5 print:p-2 rounded border border-slate-200/50 whitespace-pre-line select-text">
                  {observaciones.trim() || "-(Sin condiciones particulares especificadas)-"}
                </div>
              ) : (
                <div className="space-y-3">
                  <textarea 
                    rows={4} 
                    placeholder="Escribe aquí las condiciones particulares o selecciona cláusulas de abajo..."
                    value={observaciones}
                    onChange={(e) => {
                      setObservaciones(e.target.value);
                    }}
                    className="w-full text-xs p-3 bg-white border border-slate-300 rounded focus:border-slate-550 focus:outline-none transition-all placeholder:text-slate-400 leading-relaxed font-sans font-medium"
                  />
                  
                  {/* Cláusulas por Categoría */}
                  <div className="clause-builder no-print no-pdf bg-slate-50 border border-slate-200/80 p-2.5 rounded-lg text-[10px] select-none space-y-2 shadow-2xs">
                    {/* Categorías agrupadas */}
                    {[
                      { key: "pago", title: "Forma de Pago" },
                      { key: "entrega", title: "Tiempo Entrega" },
                      { key: "validez", title: "Validez Oferta" },
                      { key: "aprobacion", title: "Visto Bueno" },
                      { key: "ajustes", title: "Ajustes / Cambios" },
                      { key: "envio", title: "Entrega / Envío" }
                    ].map(catGroup => {
                      const clausulasDeCat = CONDICIONES_CLAUSULAS.filter(c => c.categoria === catGroup.key);
                      if (!clausulasDeCat.length) return null;

                      return (
                        <div key={catGroup.key} className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                          <span className="text-[9px] font-bold text-slate-400 min-w-[95px] shrink-0 uppercase tracking-tight">
                            {catGroup.title}:
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {clausulasDeCat.map((cl) => {
                              const isPresent = observaciones.includes(cl.text.trim());
                              return (
                                <button
                                  key={cl.label}
                                  type="button"
                                  onClick={() => handleApplyConditionClause(cl.categoria, cl.text)}
                                  className={`px-2 py-0.5 rounded text-[9.5px] font-semibold transition-all cursor-pointer border flex items-center gap-1 ${
                                    isPresent
                                      ? "bg-[#2CB1C9] text-white border-[#2CB1C9] shadow-xs font-bold"
                                      : "bg-white text-slate-700 hover:bg-slate-100 border-slate-250 hover:border-slate-350"
                                  }`}
                                  title={isPresent ? "Haz clic para quitar esta cláusula" : `Haz clic para seleccionar (${catGroup.title})`}
                                >
                                  {isPresent && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                  <span>{cl.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Totals table calculations */}
            <div className="md:col-span-4 print:col-span-4 flex flex-col justify-start">
              <div className="border border-slate-200 rounded overflow-hidden select-none">
                
                {/* Subtotal */}
                <div className="flex items-center justify-between p-2.5 print:p-1.5 bg-slate-50/50 border-b border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Subtotal</span>
                  <span className="text-xs font-bold text-slate-700 font-sans">{moneda} {subtotal.toFixed(2)}</span>
                </div>

                {/* Promotional Discount line */}
                {discountPercentage > 0 && (
                  <div className="flex items-center justify-between p-2.5 print:p-1.5 bg-rose-50/40 border-b border-rose-100 text-rose-700 font-medium transition-all duration-300 animate-fade-in">
                    <span className="text-[10px] uppercase font-bold tracking-wider">Descuento ({discountPercentage}%)</span>
                    <span className="text-xs font-bold font-sans">-{moneda} {discountAmount.toFixed(2)}</span>
                  </div>
                )}

                {/* Tax level toggling */}
                <div className="flex items-center justify-between p-2.5 border-b border-slate-200 bg-white">
                  <div className="flex flex-col text-left">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1.5 label-chk">
                      <span>IGV ({taxRate}%)</span>
                      {!isDocumentClean && (
                        <input 
                          type="checkbox" 
                          checked={igvActivo}
                          onChange={(e) => {
                            setIgvActivo(e.target.checked);
                          }}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-slate-700 accent-checkbox cursor-pointer no-print no-pdf"
                        />
                      )}
                    </span>
                    {!isDocumentClean && igvActivo && (
                      <div className="no-print no-pdf flex items-center gap-1 mt-1 text-[10px] text-slate-500">
                        <span>Tasa:</span>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={taxRate}
                          onChange={(e) => setTaxRate(Number(e.target.value))}
                          className="w-10 bg-transparent border-b border-dashed border-slate-300 text-center focus:outline-none focus:border-[#2CB1C9] font-sans text-[10px] p-0 font-bold"
                          title="Editar tasa impositiva (%)"
                        />
                        <span>%</span>
                      </div>
                    )}
                  </div>
                  <span className="text-xs font-bold text-slate-700 font-sans">
                    {igvActivo ? `${moneda} ${igv.toFixed(2)}` : `${moneda} 0.00`}
                  </span>
                </div>

                {/* Big summary line total */}
                <div className="flex items-center justify-between p-3.5 print:p-2 bg-slate-50 border-t-[3px] border-solid theme-border text-[#040D16]">
                  <span className="text-xs font-extrabold uppercase tracking-widest text-[#040D16] font-sans">Total Final</span>
                  <span className="text-sm font-black font-sans theme-text">{moneda} {total.toFixed(2)}</span>
                </div>

              </div>
            </div>

          </div>
        </div>
        </div>

        {/* PIE DE PÁGINA (Estilo limpio blanco con línea superior cyan de canto a canto) */}
        <div className="print-fixed-footer w-full">
          <div className="bg-white text-slate-700 p-6 sm:px-8 sm:py-5 print:px-8 print:py-4 flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between border-t-[3px] border-solid border-[#2CB1C9] gap-4 select-none">
            <div className="text-left sm:text-left print:text-left text-[10.5px] space-y-1 text-slate-600 font-medium">
              {bancoSoles && <p><strong>BCP Soles:</strong> {bancoSoles} {cciSoles && <>| <strong>CCI:</strong> {cciSoles}</>}</p>}
              {bancoDolares && <p><strong>ScotiaBank Dólares:</strong> {bancoDolares} {cciDolares && <>| <strong>CCI:</strong> {cciDolares}</>}</p>}
              {detracciones && <p><strong>Detracciones BN:</strong> {detracciones}</p>}
            </div>
            <div className="text-left sm:text-right print:text-right text-[10.5px] leading-tight text-slate-600 shrink-0">
              <p className="font-extrabold text-slate-900 uppercase text-xs leading-none mb-1">OBED GUEVARA</p>
              <p className="flex items-center sm:justify-end gap-1 text-[#2CB1C9] font-bold"><i className='bx bxl-instagram text-xs' /> @one.estudiografico</p>
              <p className="flex items-center sm:justify-end gap-1 text-slate-600 mt-0.5"><i className='bx bxl-whatsapp text-xs text-emerald-500' /> +51 991 820 589</p>
            </div>
          </div>
        </div>

      </div>

      {/* 
        ===========================================================
        THE BOTONERA (Bottom actions bar matching their original UI)
        =========================================================== 
      */}
      {!previewMode && (
        <div className="no-print print:hidden max-w-[900px] w-full mx-auto mt-6 flex flex-wrap items-center justify-between gap-2.5 px-1 pb-10">
          <div className="flex items-center gap-2">
            {editingQuoteId && (
              <span className="inline-flex items-center gap-1.5 bg-cyan-50 text-cyan-800 border border-cyan-200 px-2.5 py-1 rounded-lg text-[11px] font-bold">
                <Edit2 className="w-3 h-3" />
                <span>Editando {editingQuoteId}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 ml-auto">
          <button 
            type="button"
            onClick={handleLimpiarTodo}
            className="py-2.5 px-3.5 bg-slate-400 hover:bg-slate-500 text-white font-extrabold rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-slate-900/10 uppercase"
            title="Restablecer cotizador para una nueva propuesta"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Limpiar</span>
          </button>

          <button 
            type="button"
            onClick={() => handleCloneQuote()}
            className="py-2.5 px-3.5 bg-slate-600 hover:bg-slate-700 text-white font-extrabold rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-slate-600/10 uppercase"
            title="Duplicar / clonar esta cotización con un nuevo número correlativo"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Clonar</span>
          </button>

          <button 
            type="button"
            onClick={() => handleSaveToDatabase()}
            className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-emerald-700/10 uppercase"
            title={
              editingQuoteId
                ? `Actualizar cotización ${editingQuoteId} en Google Drive y Google Sheets sin cambiar su número`
                : "Guardar cotización en Google Drive, Google Sheets y copia local"
            }
          >
            <Check className="w-3.5 h-3.5" />
            <span>{editingQuoteId ? "Actualizar" : "Guardar DB"}</span>
          </button>

          <button 
            type="button"
            onClick={() => {
              setHistoryOpen(true);
              fetchHistory();
            }}
            className="py-2.5 px-3.5 bg-slate-700 hover:bg-slate-800 text-white font-extrabold rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-slate-700/10 uppercase"
            title="Consultar historial de cotizaciones guardadas"
          >
            <History className="w-3.5 h-3.5" />
            <span>Historial</span>
          </button>

          <button 
            type="button"
            onClick={() => setPreviewMode(true)}
            className="py-2.5 px-4 bg-[#2CB1C9] hover:bg-[#2CB1C9]/85 text-white font-extrabold rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-cyan-600/10 uppercase"
            title="Vista previa del documento final"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Vista Previa</span>
          </button>

          <button 
            type="button"
            onClick={() => handleDownloadDirectPDF()}
            className="py-2.5 px-4 bg-[#040D16] hover:bg-black text-[#2CB1C9] border border-[#2CB1C9] font-black rounded-lg text-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md uppercase active:scale-95"
            title={`Descargar archivo PDF: ${getFullQuotationFilename()}.pdf`}
          >
            <Download className="w-4 h-4" />
            <span>Descargar PDF</span>
          </button>

          </div>
        </div>
      )}

      {/* REDESIGNED HISTORIAL DE COTIZACIONES MODAL */}
      <HistoryModal
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        quotations={historyList}
        isLoading={loadingHistory}
        syncStatus={syncStatus}
        pendingSyncCount={pendingSyncCount}
        trashedQuotesCount={trashedQuotesCount}
        onSyncNow={() => handleSyncCloudAndLocal()}
        onOpenTrash={() => {
          setHistoryOpen(false);
          setTrashInitialTab("quotes");
          setTrashModalOpen(true);
        }}
        onOpenQuote={handleCargarQuote}
        onCloneQuote={handleCloneQuote}
        onDownloadPdf={(q) => {
          setHistoryOpen(false);
          handleDownloadDirectPDF(q);
        }}
        onTrashQuote={handleTrashQuote}
        formatCurrency={formatCurrency}
      />

      {/* REDESIGNED DIRECTORIO DE CLIENTES MODAL */}
      <DirectoryModal
        isOpen={directoryModalOpen}
        onClose={() => setDirectoryModalOpen(false)}
        clients={contactos}
        trashedClientsCount={trashedClientsCount}
        onSelectClient={handleSelectContacto}
        onSaveClient={handleSaveDirectorioClient}
        onTrashClient={handleTrashSingleContacto}
        onClearDirectory={handleClearContactos}
        onSeedExamples={handleLoadSampleContactos}
        onOpenTrash={() => {
          setDirectoryModalOpen(false);
          setTrashInitialTab("clients");
          setTrashModalOpen(true);
        }}
      />

      {/* REDESIGNED PAPELERA (RECYCLE BIN) MODAL */}
      <TrashModal
        isOpen={trashModalOpen}
        initialTab={trashInitialTab}
        onClose={() => setTrashModalOpen(false)}
        trashedQuotes={trashedQuotes}
        trashedClients={trashedClients}
        onRestoreQuote={handleRestoreQuoteFromTrash}
        onPermanentDeleteQuote={handlePermanentDeleteQuote}
        onRestoreClient={handleRestoreClientFromTrash}
        onPermanentDeleteClient={handlePermanentDeleteClient}
        onEmptyTrash={handleEmptyTrash}
        formatCurrency={formatCurrency}
      />

      {/* 
        ===========================================================
        MODAL AGREGAR / MODIFICAR ÍTEM (ESTILO SUNAT POP-UP)
        =========================================================== 
      */}
      {itemModalOpen && (
        <div className="no-print print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-[3px] p-3 sm:p-4 transition-all animate-fade-in font-sans">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full flex flex-col overflow-hidden max-h-[92vh] border border-slate-200">
            
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-800 bg-[#040D16] text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-[#2CB1C9]/20 text-[#2CB1C9] rounded-xl border border-[#2CB1C9]/30">
                  {editingItemId ? <Edit2 className="w-5 h-5" /> : <Plus className="w-5 h-5 stroke-[2.5]" />}
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                    <span>{editingItemId ? "Modificar Ítem / Producto" : "Agregar Ítem / Producto"}</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {editingItemId 
                      ? "Lee, revisa y corrige la descripción y los datos del ítem con total comodidad." 
                      : "Ingresa la descripción detallada, cantidad y precio del producto o servicio."}
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="text-slate-400 hover:text-white transition-all cursor-pointer p-1.5 rounded-lg hover:bg-white/10"
                title="Cerrar ventana"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50">
              
              {/* Row 1: Unidad de Medida, Cantidad, Valor Unitario */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Unidad */}
                <div>
                  <label className="text-[10px] font-black uppercase text-slate-600 block mb-1">
                    Unidad de Medida
                  </label>
                  <select
                    value={modalItemData.unidad}
                    onChange={(e) => setModalItemData({ ...modalItemData, unidad: e.target.value })}
                    className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg focus:border-[#2CB1C9] focus:outline-none font-bold text-slate-700 shadow-2xs"
                  >
                    <option value="Unidad">Unidad</option>
                    <option value="Millar">Millar</option>
                    <option value="Ciento">Ciento</option>
                    <option value="Docena">Docena</option>
                    <option value="Paquete">Paquete</option>
                    <option value="Servicio">Servicio</option>
                    <option value="Metro">Metro</option>
                    <option value="Global">Global</option>
                    <option value="Horas">Horas</option>
                  </select>
                </div>

                {/* Cantidad */}
                <div>
                  <label className="text-[10px] font-black uppercase text-slate-600 block mb-1">
                    Cantidad *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={modalItemData.cantidad}
                    onChange={(e) => setModalItemData({ ...modalItemData, cantidad: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg focus:border-[#2CB1C9] focus:outline-none font-bold text-slate-800 font-sans shadow-2xs"
                  />
                </div>

                {/* Valor Unitario */}
                <div>
                  <label className="text-[10px] font-black uppercase text-slate-600 block mb-1">
                    Valor / P. Unit. ({moneda})
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 select-none">
                      {moneda}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={modalItemData.valorUnitario}
                      onChange={(e) => setModalItemData({ ...modalItemData, valorUnitario: Number(e.target.value) })}
                      className="w-full text-xs pl-8 pr-2.5 py-2.5 bg-white border border-slate-300 rounded-lg focus:border-[#2CB1C9] focus:outline-none font-bold text-slate-800 font-sans shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Descripción (Spacious, Comfortable Textarea) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-black uppercase text-slate-700 flex items-center gap-1.5">
                    <span>Descripción del Producto o Servicio</span>
                    <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400 font-mono">
                      {modalItemData.producto.length} caracteres
                    </span>
                    {modalItemData.producto.trim() && (
                      <button
                        type="button"
                        onClick={() => setModalItemData({ ...modalItemData, producto: "" })}
                        className="text-[10px] text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                        title="Limpiar descripción"
                      >
                        Limpiar
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  rows={6}
                  value={modalItemData.producto}
                  onChange={(e) => setModalItemData({ ...modalItemData, producto: e.target.value })}
                  placeholder="Escribe la descripción completa del producto o servicio... Tienes amplio espacio para detallar materiales, acabados, medidas, especificaciones o requisitos sin cortes de línea."
                  className="w-full text-xs sm:text-sm p-3.5 bg-white border border-slate-300 rounded-xl focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/20 focus:outline-none transition-all placeholder:text-slate-400 font-sans font-medium leading-relaxed text-slate-850 resize-y shadow-2xs"
                  autoFocus
                />
                <p className="text-[10px] text-slate-400">
                  💡 Puedes redactar libremente en varios párrafos o líneas. Se mantendrá la lectura clara tanto en pantalla como en el PDF final.
                </p>
              </div>

              {/* Row 3: Plantillas / Chips Rápidos para rellenar */}
              <div className="bg-white border border-slate-200/90 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase text-slate-600 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#2CB1C9]" />
                    <span>Sugerencias / Plantillas Rápidas:</span>
                  </span>
                  <span className="text-[9.5px] text-slate-400">Clic para rellenar descripción</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_CHIPS.map(chip => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        setModalItemData({
                          ...modalItemData,
                          producto: chip.desc,
                          unidad: chip.unit,
                          valorUnitario: chip.price || modalItemData.valorUnitario
                        });
                      }}
                      className="text-[10.5px] font-bold bg-slate-50 hover:bg-[#2CB1C9]/10 hover:text-[#0b6b7d] hover:border-[#2CB1C9]/50 text-slate-700 px-2.5 py-1 rounded-lg border border-slate-200 transition-all cursor-pointer shadow-2xs active:scale-95"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 4: Resumen de Cálculo en tiempo real */}
              <div className="bg-[#040D16] text-white rounded-xl p-3.5 flex items-center justify-between shadow-sm border border-slate-800">
                <div className="text-[11px] text-slate-300">
                  <span className="font-semibold uppercase tracking-wider text-[10px] text-slate-400">Subtotal del Ítem:</span>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    {modalItemData.cantidad || 0} {modalItemData.unidad} × {moneda} {(Number(modalItemData.valorUnitario) || 0).toFixed(2)}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-base sm:text-lg font-black text-[#2CB1C9] font-sans tracking-tight">
                    {moneda} {((Number(modalItemData.cantidad) || 0) * (Number(modalItemData.valorUnitario) || 0)).toFixed(2)}
                  </span>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="p-3.5 sm:p-4 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer rounded-lg hover:bg-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveItemModal}
                className="bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 font-black text-xs px-5 py-2.5 rounded-xl transition-all cursor-pointer flex items-center gap-2 shadow-md active:scale-95 uppercase tracking-wider"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>{editingItemId ? "Aceptar / Guardar Cambios" : "Aceptar / Agregar Ítem"}</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* MODAL RESOLUCIÓN DE CONFLICTOS MULTI-DISPOSITIVO */}
      {conflictModal.open && conflictModal.localQuote && conflictModal.remoteQuote && (
        <div className="no-print print:hidden fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 backdrop-blur-[2px] p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200">
            <div className="p-4 sm:p-5 bg-amber-950 text-white flex items-center justify-between border-b border-amber-800">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider">
                    Conflicto Detectado: {conflictModal.localQuote.id}
                  </h3>
                  <p className="text-[11px] text-amber-200 mt-0.5">
                    Esta cotización fue modificada desde otro dispositivo en Google Drive. Elige cómo resolver sin perder datos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConflictModal({ open: false, localQuote: null, remoteQuote: null })}
                className="text-amber-300 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 text-xs">
              <div className="bg-white rounded-xl p-3.5 border border-cyan-200 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-cyan-700">Tu versión local</span>
                <p className="font-bold text-slate-800">{conflictModal.localQuote.cliente?.nombre || "(Sin cliente)"}</p>
                <p className="text-[11px] text-slate-600">
                  {conflictModal.localQuote.items?.length || 0} ítem(s) • {conflictModal.localQuote.moneda || "S/"} {(conflictModal.localQuote.total || 0).toFixed(2)}
                </p>
                <p className="text-[10px] text-slate-400 font-mono">
                  Modif.: {conflictModal.localQuote.updatedAt ? new Date(conflictModal.localQuote.updatedAt).toLocaleString() : "—"}
                </p>
              </div>

              <div className="bg-white rounded-xl p-3.5 border border-emerald-200 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-emerald-700">Versión en Google Drive</span>
                <p className="font-bold text-slate-800">{conflictModal.remoteQuote.cliente?.nombre || "(Sin cliente)"}</p>
                <p className="text-[11px] text-slate-600">
                  {conflictModal.remoteQuote.items?.length || 0} ítem(s) • {conflictModal.remoteQuote.moneda || "S/"} {(conflictModal.remoteQuote.total || 0).toFixed(2)}
                </p>
                <p className="text-[10px] text-slate-400 font-mono">
                  Modif.: {conflictModal.remoteQuote.updatedAt ? new Date(conflictModal.remoteQuote.updatedAt).toLocaleString() : "—"}
                </p>
              </div>
            </div>

            <div className="p-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleResolveConflictUseRemote}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs cursor-pointer"
              >
                Conservar versión de Drive
              </button>
              <button
                type="button"
                onClick={handleResolveConflictSaveAsNew}
                className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-lg text-xs cursor-pointer"
              >
                Guardar local con nuevo número
              </button>
              <button
                type="button"
                onClick={handleResolveConflictKeepLocal}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-xs cursor-pointer"
              >
                Sobrescribir en Drive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ASISTENTE DE MIGRACIÓN SEGURA A GOOGLE DRIVE + SHEETS */}
      {migrationModalOpen && (
        <div className="no-print print:hidden fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/70 backdrop-blur-[2px] p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="p-4 sm:p-5 bg-[#040D16] text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <Database className="w-5 h-5 text-[#2CB1C9]" />
                <div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider">
                    Migración Segura a Google Drive + Sheets
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Detecta todas tus fuentes, respalda antes de migrar y mantiene intacto el origen anterior.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMigrationModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 bg-slate-50 space-y-4 text-xs">
              {migrationStep === "scanning" && (
                <div className="flex flex-col items-center justify-center py-12 gap-3 text-slate-500">
                  <Loader2 className="w-8 h-8 text-[#2CB1C9] animate-spin" />
                  <p className="font-bold uppercase tracking-wider">Analizando LocalStorage, Firestore, Servidor y Drive...</p>
                </div>
              )}

              {migrationAnalysis && (migrationStep === "analyzed" || migrationStep === "migrating") && (
                <>
                  {/* Source counts — Quotations */}
                  <div className="space-y-1.5">
                    <h4 className="font-bold uppercase text-[10.5px] tracking-wider text-slate-500">
                      Cotizaciones detectadas por origen
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <div className="bg-white p-3 rounded-lg border border-slate-200 text-center">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Local</span>
                        <span className="text-lg font-black text-slate-800 tabular-nums">{migrationAnalysis.counts.local}</span>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-slate-200 text-center">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Firestore</span>
                        <span className="text-lg font-black text-cyan-700 tabular-nums">{migrationAnalysis.counts.firestore}</span>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-slate-200 text-center">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Servidor</span>
                        <span className="text-lg font-black text-slate-700 tabular-nums">{migrationAnalysis.counts.server}</span>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-slate-200 text-center">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Ya en Drive</span>
                        <span className="text-lg font-black text-emerald-600 tabular-nums">{migrationAnalysis.counts.drive}</span>
                      </div>
                      <div className="bg-[#040D16] text-white p-3 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] font-bold uppercase text-cyan-300 block">Únicas</span>
                        <span className="text-lg font-black text-white tabular-nums">{migrationAnalysis.expectedFinalQuotes.length}</span>
                      </div>
                    </div>
                  </div>

                  {/* Source counts — Client Directory */}
                  <div className="space-y-1.5">
                    <h4 className="font-bold uppercase text-[10.5px] tracking-wider text-slate-500">
                      Directorio de clientes detectado (one_estudio_contactos)
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-center">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Local</span>
                        <span className="text-base font-black text-slate-800 tabular-nums">{migrationAnalysis.clientCounts.local}</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-center">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Firestore</span>
                        <span className="text-base font-black text-cyan-700 tabular-nums">{migrationAnalysis.clientCounts.firestore}</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-center">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Ya en Drive</span>
                        <span className="text-base font-black text-emerald-600 tabular-nums">{migrationAnalysis.clientCounts.drive}</span>
                      </div>
                      <div className="bg-[#040D16] text-white p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] font-bold uppercase text-cyan-300 block">Únicos</span>
                        <span className="text-base font-black text-white tabular-nums">{migrationAnalysis.expectedFinalClients.length}</span>
                      </div>
                    </div>
                  </div>

                  {/* Duplicates & differences report */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                    <h4 className="font-black uppercase text-[11px] text-slate-700">
                      Auditoría de Duplicados y Protección de Datos Locales
                    </h4>
                    <p className="text-slate-600">
                      Cotizaciones duplicadas: <strong>{migrationAnalysis.duplicateIds.length}</strong> · Diferencias de contenido: <strong>{migrationAnalysis.differences.length}</strong> · Cotizaciones por subir: <strong>{migrationAnalysis.toImportToDrive.length}</strong> · Clientes por incorporar: <strong>{migrationAnalysis.clientsToImportCount}</strong>.
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Regla de protección: se crea automáticamente una copia de seguridad interna verificable de <code className="font-mono">one_hist_checkpoint1</code> y <code className="font-mono">one_estudio_contactos</code> antes de migrar. Nunca se sobrescriben registros más recientes ni se eliminan orígenes anteriores.
                    </p>
                    {migrationAnalysis.differences.length > 0 && (
                      <div className="max-h-36 overflow-y-auto mt-2 divide-y divide-slate-100 border border-slate-200 rounded-lg">
                        {migrationAnalysis.differences.map((diff) => (
                          <div key={diff.id} className="p-2 text-[11px] flex flex-wrap items-center justify-between gap-2 bg-amber-50/40">
                            <span className="font-mono font-bold text-slate-800">{diff.id}</span>
                            <span className="text-slate-600">{diff.summary}</span>
                            <span className="font-bold text-emerald-700">Ganadora: {diff.winnerSource}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Step 1: Backup */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="font-black text-slate-800">Paso 1: Respaldo completo previo</h4>
                      <p className="text-[11px] text-slate-500">
                        Descarga todas las cotizaciones crudas, directorio de clientes, papelera y eliminaciones en JSON antes de importar.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadPreMigrationBackup}
                      className={`px-3.5 py-2 rounded-lg font-bold text-xs cursor-pointer flex items-center gap-1.5 ${
                        migrationBackupDownloaded
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          : "bg-slate-800 hover:bg-slate-900 text-white"
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{migrationBackupDownloaded ? "Respaldo descargado ✓" : "Descargar Respaldo JSON"}</span>
                    </button>
                  </div>

                  {/* Progress indicator when migrating */}
                  {migrationStep === "migrating" && (
                    <div className="bg-cyan-50 border border-cyan-200 rounded-xl p-4 flex items-center gap-3">
                      <Loader2 className="w-5 h-5 text-cyan-700 animate-spin shrink-0" />
                      <div>
                        <p className="font-bold text-cyan-900">
                          Importando cotizaciones y clientes a Google Drive y reconstruyendo Sheets...
                        </p>
                        {migrationProgress && (
                          <p className="text-[11px] text-cyan-700 font-mono">
                            {migrationProgress.current} de {migrationProgress.total} ({migrationProgress.quoteId})
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {migrationStep === "done" && migrationResult && (
                <div className="space-y-3">
                  <div
                    className={`rounded-xl p-4 border ${
                      migrationResult.validated && migrationResult.clientsValidated
                        ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                        : "bg-rose-50 border-rose-300 text-rose-900"
                    }`}
                  >
                    <h4 className="font-black text-sm flex items-center gap-2">
                      {migrationResult.validated && migrationResult.clientsValidated ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="w-5 h-5 text-rose-600" />
                      )}
                      <span>
                        {migrationResult.validated && migrationResult.clientsValidated
                          ? "Migración Validada Correctamente"
                          : "Migración con Observaciones — Requiere Revisión"}
                      </span>
                    </h4>
                    <p className="text-xs mt-1 tabular-nums">
                      Cotizaciones confirmadas en Drive: <strong>{migrationResult.actualDriveCount} / {migrationResult.expectedCount}</strong> · Subidas: <strong>{migrationResult.importedCount}</strong> · Filas en Sheets: <strong>{migrationResult.sheetsRowCount}</strong>.
                    </p>
                    <p className="text-xs mt-1 tabular-nums">
                      Clientes confirmados en Drive: <strong>{migrationResult.actualDriveClientsCount} / {migrationResult.expectedClientsCount}</strong> · Incorporados: <strong>{migrationResult.importedClientsCount}</strong>.
                    </p>
                    <p className="text-[11px] mt-1.5 opacity-80">
                      Copia de seguridad local verificada ({new Date(migrationResult.safetySnapshotCreatedAt).toLocaleString("es-PE")}). Tus registros anteriores permanecen intactos.
                    </p>
                    {migrationResult.missingIds.length > 0 && (
                      <p className="text-[11px] font-mono mt-2 text-rose-700">
                        Cotizaciones faltantes en Drive: {migrationResult.missingIds.join(", ")}
                      </p>
                    )}
                    {migrationResult.missingClientIds.length > 0 && (
                      <p className="text-[11px] font-mono mt-1 text-rose-700">
                        Clientes faltantes en Drive: {migrationResult.missingClientIds.join(", ")}
                      </p>
                    )}
                    {migrationResult.sheetsWarning && (
                      <p className="text-[11px] mt-2 text-amber-800 font-semibold">
                        Aviso de Sheets: {migrationResult.sheetsWarning}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {migrationResult.meta.driveFolderUrl && (
                      <a
                        href={migrationResult.meta.driveFolderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold text-xs flex items-center gap-1.5"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Abrir carpeta en Google Drive</span>
                      </a>
                    )}
                    {migrationResult.meta.spreadsheetUrl && (
                      <a
                        href={migrationResult.meta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs flex items-center gap-1.5"
                      >
                        <Table2 className="w-3.5 h-3.5" />
                        <span>Abrir índice en Google Sheets</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMigrationModalOpen(false)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-lg text-xs cursor-pointer"
              >
                Cerrar
              </button>

              {migrationStep === "analyzed" && migrationAnalysis && (
                <button
                  type="button"
                  onClick={handleRunMigration}
                  className="px-5 py-2 bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 font-black rounded-lg text-xs cursor-pointer uppercase tracking-wider flex items-center gap-1.5"
                >
                  <Cloud className="w-4 h-4" />
                  <span>Importar {migrationAnalysis.expectedFinalQuotes.length} cotización(es) a Drive + Sheets</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM CONFIRMATION DIALOG (Protects against iframe sandbox blocking of confirm()) */}
      {confirmModal.open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-4 transition-all animate-fade-in font-sans">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full flex flex-col overflow-hidden border border-slate-200 p-5 space-y-4">
            <div className="flex items-start gap-4">
              <div className={`p-2.5 rounded-full shrink-0 ${confirmModal.isDanger ? 'bg-rose-50 text-rose-600' : 'bg-cyan-50 text-[#2CB1C9]'}`}>
                <AlertCircle className="w-5.5 h-5.5" />
              </div>
              <div className="space-y-1.5 flex-1">
                <h3 className="text-sm font-black text-slate-850 leading-snug uppercase tracking-wide">
                  {confirmModal.title}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed font-semibold">
                  {confirmModal.description}
                </p>
              </div>
            </div>
            
            <div className="flex items-center justify-end gap-2.5 pt-1.5 select-none text-xs">
              <button
                type="button"
                onClick={() => setConfirmModal(prev => ({ ...prev, open: false }))}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-800 font-extrabold rounded-md transition-all cursor-pointer text-xs uppercase"
              >
                {confirmModal.cancelText}
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    confirmModal.onConfirm();
                  } catch (err) {
                    console.error("Error al ejecutar acción confirmada:", err);
                  } finally {
                    setConfirmModal(prev => ({ ...prev, open: false }));
                  }
                }}
                className={`px-4.5 py-2 text-white font-extrabold rounded-md transition-all cursor-pointer text-xs uppercase ${
                  confirmModal.isDanger 
                    ? 'bg-rose-600 hover:bg-rose-700 active:bg-rose-850 shadow-sm' 
                    : 'bg-[#2CB1C9] hover:bg-[#2CB1C9]/90 active:bg-cyan-750 shadow-sm'
                }`}
              >
                {confirmModal.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
