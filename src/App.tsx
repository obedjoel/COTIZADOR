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
import { Cotizacion, CotizacionItem, ClientData, SyncMetadata, SyncStatus, TrashedQuote, TrashedClient } from "./types";
import { downloadQuotationPdf, printQuotationPdf } from "./pdf/quotationPdfService";
import { getQuotationBaseFilename, type PdfIssuerDefaults } from "./pdf/quotationPdfUtils";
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
  LOCAL_QUOTES_KEY,
  LOCAL_CLIENTS_KEY,
  LOCAL_TRASH_QUOTES_KEY,
  LOCAL_TRASH_CLIENTS_KEY,
  LOCAL_PENDING_KEY,
  LOCAL_SYNC_META_KEY,
  type MigrationAnalysis,
  type MigrationExecutionResult,
} from "./syncService";
import { getOrCreateDriveFolder, listQuotesFromDrive } from "./googleDriveService";
import { HistoryModal } from "./components/HistoryModal";
import { DirectoryModal } from "./components/DirectoryModal";
import { TrashModal, type TrashTab } from "./components/TrashModal";
import { TopWorkspaceBar } from "./components/TopWorkspaceBar";
import { SettingsModal } from "./components/SettingsModal";
import { PdfPreviewModal } from "./components/PdfPreviewModal";
import {
  resolveTabSession,
  buildNewQuoteTabUrl,
  readTabDraft,
  writeTabDraft,
  clearTabDraft,
  readSharedIssuerConfig,
  pruneStaleTabDrafts,
  registerActiveTabNumber,
  unregisterActiveTabNumber,
  computeNextQuoteNumberAcrossTabs,
  ensureAvailableQuoteNumberBeforeSave,
} from "./tabSessionManager";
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
  // Independent per-tab session & draft identity (multi-tab isolation)
  const [initialTabSession] = useState(() => resolveTabSession());
  const tabId = initialTabSession.tabId;
  const [newQuoteTabUrl, setNewQuoteTabUrl] = useState<string>(() => buildNewQuoteTabUrl());

  // Integrated @react-pdf/renderer PDF Preview Viewer state
  const [pdfPreviewState, setPdfPreviewState] = useState<{
    isOpen: boolean;
    quote: Cotizacion | null;
    sourceLabel: "Editor" | "Historial";
  }>({
    isOpen: false,
    quote: null,
    sourceLabel: "Editor",
  });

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
  const [showQuickClauses, setShowQuickClauses] = useState<boolean>(false);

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

  // Set default live dates & load independent per-tab draft + shared studio data
  useEffect(() => {
    // Strip transient `&new=1` parameter once this tab starts, keeping `?draft=<tabId>`
    // so reloading this tab restores its own independent draft.
    if (initialTabSession.cleanUrl && typeof window !== "undefined") {
      try {
        window.history.replaceState(null, "", initialTabSession.cleanUrl);
      } catch {
        // ignore history API errors in sandboxed iframes
      }
    }

    pruneStaleTabDrafts();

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
    const initialTrashedQuotes = readLocalTrashedQuotes();
    const initialTrashedClients = readLocalTrashedClients();
    const initialClientTombstones = readLocalClientTombstones();
    const initialTombstones = readLocalTombstones();
    setTrashedQuotes(initialTrashedQuotes);
    setTrashedClients(initialTrashedClients);

    if (initialTabSession.isNewTabIntent) {
      // Brand-new blank quotation tab triggered from «Nueva cotización»:
      // Inherit studio settings (bank/emisor/theme) without copying client/project/items.
      const sharedConfig = readSharedIssuerConfig();
      if (sharedConfig.moneda) setMoneda(sharedConfig.moneda);
      if (sharedConfig.themeColor) setThemeColor(sharedConfig.themeColor);
      if (sharedConfig.bancoSoles) setBancoSoles(sharedConfig.bancoSoles);
      if (sharedConfig.cciSoles) setCciSoles(sharedConfig.cciSoles);
      if (sharedConfig.bancoDolares) setBancoDolares(sharedConfig.bancoDolares);
      if (sharedConfig.cciDolares) setCciDolares(sharedConfig.cciDolares);
      if (sharedConfig.detracciones) setDetracciones(sharedConfig.detracciones);
      if (sharedConfig.brandName) setBrandName(sharedConfig.brandName);
      if (sharedConfig.brandSubtitle) setBrandSubtitle(sharedConfig.brandSubtitle);
      if (sharedConfig.emisorNombre) setEmisorNombre(sharedConfig.emisorNombre);
      if (sharedConfig.emisorRuc) setEmisorRuc(sharedConfig.emisorRuc);
      if (sharedConfig.emisorTelefono) setEmisorTelefono(sharedConfig.emisorTelefono);
      if (sharedConfig.emisorEmail) setEmisorEmail(sharedConfig.emisorEmail);
      if (sharedConfig.emisorDireccion) setEmisorDireccion(sharedConfig.emisorDireccion);
      if (sharedConfig.taxRate !== undefined) setTaxRate(sharedConfig.taxRate);

      const freshNumero = computeNextQuoteNumberAcrossTabs(
        tabId,
        activePrefix,
        offlineHist,
        initialTombstones,
        initialTrashedQuotes
      );
      setCotizacionNumero(freshNumero);
      setCliente({ nombre: "", ruc: "", contacto: "", telefono: "" });
      setProyecto("");
      setItems([]);
      setObservaciones("");
      setEditingQuoteId(null);
      setEditingQuoteCreatedAt(null);
      setEditingQuoteBaseUpdatedAt(null);
      setEditingQuoteDriveFileId(null);
      setCurrentQuoteStatus("pendiente");

      // Register immediately so another new tab opened right away gets an even higher number
      registerActiveTabNumber(tabId, activePrefix, freshNumero, null);
    } else {
      const savedDraft = readTabDraft(tabId);
      if (savedDraft) {
        try {
          if (savedDraft.cliente) setCliente(savedDraft.cliente);
          if (savedDraft.proyecto !== undefined) setProyecto(savedDraft.proyecto);

          const restoredPrefix = savedDraft.prefix || activePrefix;
          setCotizacionPrefix(restoredPrefix);

          // Auto-upgrade if it's the old default "00195" or missing
          let startNum = computeNextQuoteNumberAcrossTabs(
            tabId,
            restoredPrefix,
            offlineHist,
            initialTombstones,
            initialTrashedQuotes
          );
          if (savedDraft.numero && savedDraft.numero !== "00195" && savedDraft.numero !== "00001") {
            startNum = savedDraft.numero;
          }
          setCotizacionNumero(startNum);

          if (savedDraft.observaciones && savedDraft.observaciones !== "Adelanto 50%, tiempo de entrega...") {
            setObservaciones(savedDraft.observaciones);
          } else {
            setObservaciones("");
          }
          if (savedDraft.igvActivo !== undefined) setIgvActivo(savedDraft.igvActivo);
          if (savedDraft.items && savedDraft.items.length) {
            const cleanLoadedItems = savedDraft.items.filter(
              (it: CotizacionItem) => it.producto && it.producto.trim() !== ""
            );
            setItems(cleanLoadedItems);
          }

          if (savedDraft.status) setCurrentQuoteStatus(savedDraft.status);
          if (savedDraft.editingQuoteId !== undefined) setEditingQuoteId(savedDraft.editingQuoteId || null);
          if (savedDraft.editingQuoteCreatedAt !== undefined) {
            setEditingQuoteCreatedAt(savedDraft.editingQuoteCreatedAt || null);
          }
          if (savedDraft.editingQuoteBaseUpdatedAt !== undefined) {
            setEditingQuoteBaseUpdatedAt(savedDraft.editingQuoteBaseUpdatedAt || null);
          }
          if (savedDraft.editingQuoteDriveFileId !== undefined) {
            setEditingQuoteDriveFileId(savedDraft.editingQuoteDriveFileId || null);
          }

          // Advanced Customizer load configs
          if (savedDraft.moneda) setMoneda(savedDraft.moneda);
          if (savedDraft.discountPercentage !== undefined) setDiscountPercentage(savedDraft.discountPercentage);
          if (savedDraft.themeColor) setThemeColor(savedDraft.themeColor);
          if (savedDraft.bancoSoles) setBancoSoles(savedDraft.bancoSoles);
          if (savedDraft.cciSoles) setCciSoles(savedDraft.cciSoles);
          if (savedDraft.bancoDolares) setBancoDolares(savedDraft.bancoDolares);
          if (savedDraft.cciDolares) setCciDolares(savedDraft.cciDolares);
          if (savedDraft.detracciones) setDetracciones(savedDraft.detracciones);

          // Customizable brand, emisor profile and taxes load configs
          if (savedDraft.brandName) {
            setBrandName(
              savedDraft.brandName === "ONE ESPACIO CREATIVO"
                ? "ONE ESTUDIO GRÁFICO"
                : savedDraft.brandName
            );
          }
          if (savedDraft.brandSubtitle) setBrandSubtitle(savedDraft.brandSubtitle);
          if (savedDraft.emisorNombre) setEmisorNombre(savedDraft.emisorNombre);
          if (savedDraft.emisorRuc) setEmisorRuc(savedDraft.emisorRuc);
          if (savedDraft.emisorTelefono) setEmisorTelefono(savedDraft.emisorTelefono);
          if (savedDraft.emisorEmail) setEmisorEmail(savedDraft.emisorEmail);
          if (savedDraft.emisorDireccion) setEmisorDireccion(savedDraft.emisorDireccion);
          if (savedDraft.taxRate !== undefined) setTaxRate(savedDraft.taxRate);

          registerActiveTabNumber(tabId, restoredPrefix, startNum, savedDraft.editingQuoteId || null);
        } catch (err) {
          console.error("Error al cargar autoguardado de pestaña", err);
          const fallbackNum = computeNextQuoteNumberAcrossTabs(
            tabId,
            activePrefix,
            offlineHist,
            initialTombstones,
            initialTrashedQuotes
          );
          setCotizacionNumero(fallbackNum);
          registerActiveTabNumber(tabId, activePrefix, fallbackNum, null);
        }
      } else {
        const startNum = computeNextQuoteNumberAcrossTabs(
          tabId,
          activePrefix,
          offlineHist,
          initialTombstones,
          initialTrashedQuotes
        );
        setCotizacionNumero(startNum);
        registerActiveTabNumber(tabId, activePrefix, startNum, null);
      }
    }

    // Helper to build merged contacts directory respecting trash & tombstones
    const buildActiveContactosList = (quotesSource: Cotizacion[]) => {
      const currentTrashedClients = readLocalTrashedClients();
      const currentClientTombstones = readLocalClientTombstones();
      const loadedContactos: ClientData[] = [...readLocalClients()];
      if (quotesSource && Array.isArray(quotesSource)) {
        quotesSource.forEach((q: Cotizacion) => {
          if (q.cliente && q.cliente.nombre && q.cliente.nombre.trim()) {
            const cid = getClientStableId(q.cliente);
            const isTrashedOrDeleted =
              Boolean(currentTrashedClients[cid]) ||
              Boolean(
                currentClientTombstones[cid] &&
                  (!currentClientTombstones[cid].restoredAt ||
                    new Date(currentClientTombstones[cid].deletedAt).getTime() >
                      new Date(currentClientTombstones[cid].restoredAt!).getTime())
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
      return loadedContactos;
    };

    setContactos(buildActiveContactosList(offlineHist));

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

    // Keep shared history, clients, and trash synchronized across open browser tabs
    // WITHOUT ever overwriting the active quotation form in this tab.
    const handleStorageEvent = (event: StorageEvent) => {
      if (!event.key) return;
      if (event.key === LOCAL_QUOTES_KEY) {
        const freshQuotes = readLocalQuotes();
        setHistoryList(freshQuotes);
        setContactos(buildActiveContactosList(freshQuotes));
      } else if (event.key === LOCAL_CLIENTS_KEY) {
        setContactos(buildActiveContactosList(readLocalQuotes()));
      } else if (event.key === LOCAL_TRASH_QUOTES_KEY) {
        setTrashedQuotes(readLocalTrashedQuotes());
      } else if (event.key === LOCAL_TRASH_CLIENTS_KEY) {
        setTrashedClients(readLocalTrashedClients());
        setContactos(buildActiveContactosList(readLocalQuotes()));
      } else if (event.key === LOCAL_PENDING_KEY || event.key === LOCAL_SYNC_META_KEY) {
        setPendingSyncCount(readPendingQueue().length + (isClientsSyncDirty() ? 1 : 0));
        setSyncMeta(readSyncMetadata());
      }
    };

    const handleTabUnload = () => {
      unregisterActiveTabNumber(tabId);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("storage", handleStorageEvent);
    window.addEventListener("beforeunload", handleTabUnload);
    window.addEventListener("pagehide", handleTabUnload);

    setIsLoaded(true);

    return () => {
      unsubscribeAuth();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("storage", handleStorageEvent);
      window.removeEventListener("beforeunload", handleTabUnload);
      window.removeEventListener("pagehide", handleTabUnload);
      unregisterActiveTabNumber(tabId);
    };
  }, []);

  // Independent per-tab autosave + active quote number reservation!
  // Each tab writes exclusively to its own draft slot so simultaneous tabs never overwrite one another.
  useEffect(() => {
    if (!isLoaded) return;
    writeTabDraft(tabId, {
      cliente,
      proyecto,
      prefix: cotizacionPrefix,
      numero: cotizacionNumero,
      observaciones,
      igvActivo,
      items,
      status: currentQuoteStatus,
      editingQuoteId,
      editingQuoteCreatedAt,
      editingQuoteBaseUpdatedAt,
      editingQuoteDriveFileId,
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
      taxRate,
    });
    registerActiveTabNumber(tabId, cotizacionPrefix, cotizacionNumero, editingQuoteId);
  }, [
    isLoaded, tabId, cliente, proyecto, cotizacionPrefix, cotizacionNumero, observaciones, igvActivo,
    items, currentQuoteStatus, editingQuoteId, editingQuoteCreatedAt, editingQuoteBaseUpdatedAt, editingQuoteDriveFileId,
    moneda, discountPercentage, themeColor,
    bancoSoles, cciSoles, bancoDolares, cciDolares, detracciones,
    brandName, brandSubtitle, emisorNombre, emisorRuc, emisorTelefono, emisorEmail, emisorDireccion, taxRate
  ]);

  const handleNewQuoteTabClick = () => {
    // Refresh this tab's active number reservation right before opening the new tab
    registerActiveTabNumber(tabId, cotizacionPrefix, cotizacionNumero, editingQuoteId);
    // Rotate the link target asynchronously so subsequent clicks open distinct independent tabs
    setTimeout(() => {
      setNewQuoteTabUrl(buildNewQuoteTabUrl());
    }, 0);
  };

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
    let reassignedNotice = "";

    const currentFullId = `${cotizacionPrefix}${cotizacionNumero}`;
    const isEditingExistingInitial = !options?.saveAsNewNumber && editingQuoteId === currentFullId;

    if (options?.saveAsNewNumber) {
      const mergedKnown = historyList.length ? historyList : readLocalQuotes();
      overrideNumero = computeNextQuoteNumberAcrossTabs(
        tabId,
        cotizacionPrefix,
        mergedKnown,
        readLocalTombstones(),
        readLocalTrashedQuotes()
      );
      setCotizacionNumero(overrideNumero);
      setEditingQuoteId(null);
      setEditingQuoteCreatedAt(null);
      setEditingQuoteBaseUpdatedAt(null);
      setEditingQuoteDriveFileId(null);
    } else if (!isEditingExistingInitial) {
      // Multi-tab collision guard: verify quote number is still unique across saved/trashed/tombstoned records
      const availability = ensureAvailableQuoteNumberBeforeSave({
        tabId,
        prefix: cotizacionPrefix,
        numero: cotizacionNumero,
        isEditingExisting: false,
        knownQuotes: historyList,
      });
      if (availability.reassigned) {
        overrideNumero = availability.numero;
        setCotizacionNumero(availability.numero);
        reassignedNotice = ` (N° ajustado de ${availability.previousId} a ${availability.fullId} para evitar duplicados)`;
      }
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
            const nextNum = computeNextQuoteNumberAcrossTabs(
              tabId,
              cotizacionPrefix,
              result.mergedQuotes,
              readLocalTombstones(),
              readLocalTrashedQuotes()
            );
            setCotizacionNumero(nextNum);
            setEditingQuoteId(null);
            setEditingQuoteCreatedAt(null);
            setEditingQuoteBaseUpdatedAt(null);
            setEditingQuoteDriveFileId(null);
            showNotification(
              result.sheetsWarning
                ? `Cotización ${quoteId} guardada en Google Drive${reassignedNotice} (Sheets con aviso). Siguiente N°: ${nextNum}.`
                : `Cotización ${quoteId} sincronizada en Drive y Sheets${reassignedNotice}. Nueva correlativa aleatoria: N° ${nextNum}.`,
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
            const nextNum = computeNextQuoteNumberAcrossTabs(
              tabId,
              cotizacionPrefix,
              result.mergedQuotes,
              readLocalTombstones(),
              readLocalTrashedQuotes()
            );
            setCotizacionNumero(nextNum);
            setEditingQuoteId(null);
            setEditingQuoteCreatedAt(null);
            setEditingQuoteBaseUpdatedAt(null);
            setEditingQuoteDriveFileId(null);
            showNotification(
              result.errorMessage ||
                `Cotización ${quoteId} guardada localmente como PENDIENTE${reassignedNotice}. Siguiente N°: ${nextNum}.`,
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
          const nextNum = computeNextQuoteNumberAcrossTabs(
            tabId,
            cotizacionPrefix,
            hist,
            readLocalTombstones(),
            readLocalTrashedQuotes()
          );
          setCotizacionNumero(nextNum);
          showNotification(`Cotización ${quoteId} guardada${reassignedNotice}. Siguiente N° aleatorio: ${nextNum}.`, "success");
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
          const nextNum = computeNextQuoteNumberAcrossTabs(
            tabId,
            cotizacionPrefix,
            hist,
            readLocalTombstones(),
            readLocalTrashedQuotes()
          );
          setCotizacionNumero(nextNum);
          showNotification(`Cotización ${quoteId} guardada localmente${reassignedNotice}. Nueva correlativa: N° ${nextNum}.`, "success");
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
            const nextNum = computeNextQuoteNumberAcrossTabs(
              tabId,
              cotizacionPrefix,
              hist,
              readLocalTombstones(),
              readLocalTrashedQuotes()
            );
            setCotizacionNumero(nextNum);
            showNotification(`Cotización ${quoteId} guardada en servidor${reassignedNotice}. Próxima correlatividad: N° ${nextNum}.`, "success");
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
          const safeNext = computeNextQuoteNumberAcrossTabs(
            tabId,
            cotizacionPrefix,
            res.mergedQuotes,
            readLocalTombstones(),
            res.trashedQuotes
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
      const newNumero = computeNextQuoteNumberAcrossTabs(
        tabId,
        prefix,
        updated,
        readLocalTombstones(),
        readLocalTrashedQuotes()
      );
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
        const resetNumero = computeNextQuoteNumberAcrossTabs(
          tabId,
          freshPrefix,
          allKnown,
          readLocalTombstones(),
          readLocalTrashedQuotes()
        );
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

        clearTabDraft(tabId);
        showNotification(`Editor restablecido. Nueva cotización N° ${resetNumero}.`, "info");
      }
    });
  };

  // Nomenclatura oficial dinámica: ONE COTIZACIÓN AAAA-MM-XXXXX
  const getFullQuotationFilename = (prefix = cotizacionPrefix, numero = cotizacionNumero) => {
    return getQuotationBaseFilename(prefix, numero);
  };

  const getCurrentIssuerDefaults = (): Partial<PdfIssuerDefaults> => ({
    brandName,
    emisorNombre,
    emisorRuc,
    emisorTelefono,
    emisorEmail,
    emisorDireccion,
    themeColor,
    bancoSoles,
    cciSoles,
    bancoDolares,
    cciDolares,
    detracciones,
  });

  // Generador unificado de PDF A4 con texto real seleccionable (@react-pdf/renderer)
  // Desde el historial utiliza directamente los datos del registro sin cargarlo en el editor.
  const handleDownloadDirectPDF = async (targetQuote?: Cotizacion | null): Promise<boolean> => {
    const quoteForPdf: Cotizacion = targetQuote || buildCurrentQuotePayload();
    const validItems = (quoteForPdf.items || []).filter(
      (i) => i && typeof i.producto === "string" && i.producto.trim() !== ""
    );
    if (!validItems.length) {
      showNotification("Debe tener al menos un ítem con descripción para poder generar la cotización.", "info");
      return false;
    }

    setLoading(true);
    const baseName = getQuotationBaseFilename(quoteForPdf.prefix, quoteForPdf.numero, quoteForPdf.id);
    const pdfFilename = `${baseName}.pdf`;
    showNotification(`Generando "${pdfFilename}"...`, "info");

    try {
      const generated = await downloadQuotationPdf(quoteForPdf, {
        defaults: getCurrentIssuerDefaults(),
      });
      showNotification(`Archivo "${generated.filename}" descargado correctamente.`, "success");
      return true;
    } catch (err) {
      console.error("Error al generar PDF con @react-pdf/renderer:", err);
      showNotification("No se pudo generar el PDF. Inténtalo nuevamente.", "error");
      return false;
    } finally {
      setLoading(false);
    }
  };

  // Impresión unificada: imprime el mismo documento PDF A4 generado por @react-pdf/renderer
  const handleExportPDF = async (targetQuote?: Cotizacion | null) => {
    const quoteForPrint: Cotizacion = targetQuote || buildCurrentQuotePayload();
    const validItems = (quoteForPrint.items || []).filter(
      (i) => i && typeof i.producto === "string" && i.producto.trim() !== ""
    );
    if (!validItems.length) {
      showNotification("Debe tener al menos un ítem con descripción para poder imprimir la cotización.", "info");
      return;
    }

    setLoading(true);
    const baseName = getQuotationBaseFilename(quoteForPrint.prefix, quoteForPrint.numero, quoteForPrint.id);
    showNotification(`Preparando impresión de "${baseName}.pdf"...`, "info");

    try {
      await printQuotationPdf(quoteForPrint, {
        defaults: getCurrentIssuerDefaults(),
      });
    } catch (err) {
      console.error("Error al imprimir PDF generado:", err);
      showNotification("No se pudo abrir la impresión directa del PDF; usando impresión del navegador.", "info");
      window.print();
    } finally {
      setLoading(false);
    }
  };

  // Vista previa integrada del PDF real (@react-pdf/renderer) desde el Editor
  const handleOpenPdfPreviewFromEditor = () => {
    const quoteSnapshot = buildCurrentQuotePayload();
    const validItems = (quoteSnapshot.items || []).filter(
      (i) => i && typeof i.producto === "string" && i.producto.trim() !== ""
    );
    if (!validItems.length) {
      showNotification("Agrega al menos un ítem con descripción para ver la vista previa del PDF.", "info");
      return;
    }
    setPdfPreviewState({
      isOpen: true,
      quote: quoteSnapshot,
      sourceLabel: "Editor",
    });
  };

  // Vista previa integrada del PDF real directamente desde un registro del Historial (sin tocar el editor activo)
  const handleOpenPdfPreviewFromHistory = (targetQuote: Cotizacion) => {
    const validItems = (targetQuote.items || []).filter(
      (i) => i && typeof i.producto === "string" && i.producto.trim() !== ""
    );
    if (!validItems.length) {
      showNotification("Esta cotización histórica no tiene ítems registrados para generar el PDF.", "info");
      return;
    }
    setPdfPreviewState({
      isOpen: true,
      quote: targetQuote,
      sourceLabel: "Historial",
    });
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
    const nextNum = computeNextQuoteNumberAcrossTabs(
      tabId,
      cotizacionPrefix,
      knownQuotes,
      readLocalTombstones(),
      readLocalTrashedQuotes()
    );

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
    <div className="min-h-screen font-sans flex flex-col bg-slate-100 text-[#0F1829] px-2.5 py-3 sm:px-5 sm:py-6">

      {/* Toast Notification */}
      {toast.message && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print print:hidden fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-2xl max-w-md text-xs font-bold transition-all ${
            toast.type === "success"
              ? "bg-emerald-600 text-white border-emerald-500"
              : toast.type === "error"
                ? "bg-rose-600 text-white border-rose-500"
                : "bg-[#040D16] text-[#2CB1C9] border-[#2CB1C9]/40"
          }`}
        >
          {toast.type === "success" && <CheckCircle className="w-4 h-4 text-white shrink-0" />}
          {toast.type === "error" && <AlertCircle className="w-4 h-4 text-white shrink-0" />}
          {toast.type === "info" && <CheckCircle2 className="w-4 h-4 text-[#2CB1C9] shrink-0" />}
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}

      {/* Loading Overlay */}
      {loading && (
        <div className="no-print print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="bg-white px-6 py-5 rounded-2xl border border-slate-200 shadow-2xl flex items-center gap-3.5 max-w-xs">
            <Loader2 className="w-6 h-6 text-[#2CB1C9] animate-spin shrink-0" />
            <p className="text-sm font-bold text-slate-800">Procesando documento...</p>
          </div>
        </div>
      )}

      {/* Preview Top Bar */}
      {previewMode && (
        <div className="no-print print:hidden bg-[#2CB1C9] text-white px-4 sm:px-5 py-2.5 flex items-center justify-between sticky top-2 z-40 rounded-xl max-w-[920px] w-full mx-auto mb-4 gap-3 shadow-lg select-none">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4 text-white" />
            </div>
            <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-white truncate">
              Vista previa del documento
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleDownloadDirectPDF()}
              className="h-9 bg-[#040D16] hover:bg-black text-[#2CB1C9] border border-[#040D16] text-xs font-black uppercase tracking-wide px-3.5 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-md"
              title={`Descargar archivo PDF: ${getFullQuotationFilename()}.pdf`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              onClick={handleCaptureScreenshot}
              className="h-9 bg-white/20 hover:bg-white/30 border border-white/30 text-white text-xs font-bold px-3 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Descargar imagen PNG de alta resolución"
            >
              <Camera className="w-3.5 h-3.5 text-white" />
              <span className="hidden sm:inline">Captura PNG</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportPDF()}
              className="h-9 bg-white/20 hover:bg-white/30 border border-white/30 text-white text-xs font-bold px-3 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Imprimir documento PDF generado"
            >
              <Printer className="w-3.5 h-3.5 text-white" />
              <span className="hidden sm:inline">Imprimir</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode(false)}
              className="ml-1 h-10 w-10 bg-white/20 hover:bg-white text-white hover:text-[#040D16] rounded-full transition-colors cursor-pointer inline-flex items-center justify-center shrink-0 border border-white/40 shadow-sm"
              title="Regresar al editor"
              aria-label="Cerrar vista previa y regresar al editor"
            >
              <X className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>
        </div>
      )}

      {/* Dynamic Theme Tokens */}
      <style>{`
        .theme-bg { background-color: ${themeColor} !important; }
        .theme-text { color: ${themeColor} !important; }
        .theme-border { border-color: ${themeColor} !important; }
        .theme-border-b { border-bottom-color: ${themeColor} !important; }
        .theme-border-l { border-left-color: ${themeColor} !important; }
        .theme-outline:focus { outline-color: ${themeColor} !important; border-color: ${themeColor} !important; }
        .theme-ring:focus { --tw-ring-color: ${themeColor} !important; }
        .accent-checkbox { accent-color: ${themeColor} !important; }
      `}</style>

      {/* Reorganized Top Workspace Bar */}
      {!previewMode && (
        <TopWorkspaceBar
          authorizedEmail={AUTHORIZED_EMAIL}
          authUser={authUser}
          hasWorkspaceAccess={hasWorkspaceAccess}
          isAuthenticating={isAuthenticating}
          isOnline={isOnline}
          loading={loading}
          syncStatus={syncStatus}
          pendingSyncCount={pendingSyncCount}
          syncMeta={syncMeta}
          dbSource={dbSource}
          isRebuildingSheets={isRebuildingSheets}
          historyCount={historyList.length}
          clientsCount={contactos.length}
          trashedTotalCount={trashedTotalCount}
          authError={authError}
          syncErrorDetail={syncErrorDetail}
          sheetsWarning={sheetsWarning}
          onDismissAuthError={() => setAuthError(null)}
          onDismissSyncError={() => setSyncErrorDetail(null)}
          onGoogleSignIn={(opts) => handleGoogleSignIn(opts)}
          onGoogleLogout={handleGoogleLogout}
          onChangeDbSource={(source) => {
            setDbSource(source);
            localStorage.setItem("one_db_source", source);
            if (source === "gdrive") {
              showNotification("Google Drive (principal) + Google Sheets (índice) activo.", "success");
              fetchHistory();
            } else if (source === "offline") {
              showNotification("Modo Solo Dispositivo activo. Se guarda localmente en este navegador.", "info");
            } else {
              showNotification("Canal legado Firestore seleccionado (solo lectura/respaldo).", "info");
              fetchHistory();
            }
          }}
          onSyncNow={() => handleSyncCloudAndLocal()}
          onOpenHistory={() => {
            setHistoryOpen(true);
            fetchHistory();
          }}
          onOpenDirectory={() => setDirectoryModalOpen(true)}
          onOpenTrash={() => {
            setTrashInitialTab("quotes");
            setTrashModalOpen(true);
          }}
          onRebuildSheets={handleRebuildSheetsIndex}
          onOpenMigration={handleOpenMigrationWizard}
          onExportBackupJson={handleExportBackupJson}
          onImportBackupJson={handleImportBackupJson}
          onExportCsv={handleExportCsv}
          onCapturePng={handleCaptureScreenshot}
          onOpenSettings={() => setShowDbSettings(true)}
          newQuoteTabUrl={newQuoteTabUrl}
          onNewQuoteTabClick={handleNewQuoteTabClick}
        />
      )}

      {/* 
        ===========================================================
        THE REAL UNIFIED INVOICE CANVAS (Matches user's single HTML)
        =========================================================== 
      */}
      <div
        id="main-cotizador-sheet"
        className="max-w-[920px] w-full mx-auto bg-white rounded-xl overflow-hidden shadow-[0_4px_12px_rgba(0,0,0,0.1)] flex flex-col border border-slate-200/80"
      >
        {/* ENCABEZADO DEL DOCUMENTO */}
        <div className="print-fixed-header w-full bg-[#10273F]">
          <div className="bg-[#10273F] text-[#22C2DC] px-5 py-6 sm:px-8 sm:py-7 print:px-8 print:py-5 flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between gap-5 border-b-[3px] border-solid border-[#22C2DC]">
            <div className="flex flex-col shrink-0">
              <img
                src={logoOne}
                alt="ONE Estudio Gráfico"
                className="h-16 sm:h-[74px] print:h-16 w-auto max-w-[260px] object-contain select-none"
              />
            </div>

            <div className="text-left sm:text-right print:text-right text-xs space-y-1 text-[#22C2DC]">
              <h2 className="text-sm sm:text-[15px] font-extrabold text-[#22C2DC] uppercase tracking-[0.14em]">
                OBED GUEVARA
              </h2>
              <p className="font-bold text-[#22C2DC] tabular-nums tracking-wide">
                RUC 10417585350
              </p>
              <p className="flex items-center sm:justify-end print:justify-end gap-1.5 tabular-nums font-medium text-[#22C2DC]">
                <i className="bx bxl-whatsapp text-[15px] text-[#22C2DC] shrink-0" />
                <span>+51 991 820 589</span>
              </p>
              <p className="flex items-center sm:justify-end print:justify-end gap-1.5 font-medium text-[#22C2DC]">
                <i className="bx bx-envelope text-[15px] text-[#22C2DC] shrink-0" />
                <span>obedjoel@gmail.com</span>
              </p>
              <p className="flex items-center sm:justify-end print:justify-end gap-1.5 font-medium text-[#22C2DC]">
                <i className="bx bx-map text-[15px] text-[#22C2DC] shrink-0" />
                <span>Leoncio Prado V7, Paucarpata</span>
              </p>
            </div>
          </div>
        </div>

        <div className="print-body-content flex-1 max-w-[920px] w-full mx-auto">
          {/* FRANJA DE EMISIÓN Y NÚMERO DE COTIZACIÓN */}
          <div className="flex flex-col sm:flex-row print:flex-row items-start sm:items-end print:items-end justify-between px-5 sm:px-8 print:px-8 py-4 bg-white border-b-[2px] border-solid theme-border-b gap-3">
            <div className="space-y-0.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 select-none">
                Fecha de emisión
              </span>
              <p className="text-sm font-bold text-[#0F1829] tabular-nums select-none">
                {fechaActual || "Cargando..."}
              </p>
              {!isDocumentClean && editingQuoteId && (
                <p className="no-print no-pdf inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full mt-1 tabular-nums">
                  <span>Editando cotización · {editingQuoteId}</span>
                </p>
              )}
            </div>

            <div className="text-left sm:text-right print:text-right">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 select-none">
                Cotización N.°
              </span>
              <div className="inline-flex items-baseline gap-0.5 mt-0.5">
                <span className="text-lg sm:text-xl font-black tracking-tight theme-text tabular-nums select-none">
                  {cotizacionPrefix}
                </span>
                <input
                  type="text"
                  value={cotizacionNumero}
                  onChange={(e) => setCotizacionNumero(e.target.value)}
                  aria-label="Número correlativo de cotización"
                  className="w-[5.2rem] text-lg sm:text-xl font-black tracking-tight theme-text tabular-nums placeholder:text-slate-400 border-b-2 border-dashed theme-border focus:border-solid focus:outline-none bg-transparent px-0.5 py-0 text-left sm:text-right hover:bg-slate-50 rounded-xs transition-colors print:border-none print:bg-transparent"
                  title="Haz clic para modificar el número correlativo"
                  placeholder="00001"
                />
              </div>
            </div>
          </div>

          {/* CUERPO PRINCIPAL DEL DOCUMENTO */}
          <div className="p-5 sm:p-8 print:px-8 print:py-5 space-y-7 print:space-y-4">
            {/* SECCIÓN 1: DATOS DEL CLIENTE */}
            <section className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1 select-none">
                <h2 className="border-l-4 theme-border-l pl-3.5 text-xs font-extrabold tracking-wider uppercase text-slate-800">
                  Información del cliente
                </h2>

                {!isDocumentClean && (
                  <div className="flex flex-wrap items-center gap-2 no-print no-pdf">
                    <button
                      type="button"
                      onClick={handleSaveContacto}
                      className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold uppercase tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                      title="Guardar este cliente en el directorio"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Guardar en directorio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirectoryModalOpen(true)}
                      className="h-8 px-3 rounded-lg border border-[#2CB1C9] bg-[#040D16] hover:bg-black text-[#2CB1C9] text-[11px] font-extrabold uppercase tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                      title="Abrir directorio para elegir o editar clientes"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Directorio</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-[#2CB1C9] text-[#040D16] text-[10px] font-black leading-none tabular-nums">
                        {contactos.length}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {!isDocumentClean && contactos.length > 0 && (
                <div className="no-print no-pdf flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg select-none">
                  <label
                    htmlFor="quick-client-select"
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-600 whitespace-nowrap shrink-0"
                  >
                    Cargar del directorio
                  </label>
                  <select
                    id="quick-client-select"
                    className="flex-1 h-9 bg-white border border-slate-300 rounded-lg px-2.5 text-xs sm:text-sm text-slate-800 font-semibold focus:outline-none theme-outline cursor-pointer"
                    value=""
                    onChange={(e) => {
                      const selected = contactos.find((c) => c.nombre === e.target.value);
                      if (selected) handleSelectContacto(selected);
                    }}
                  >
                    <option value="">
                      Seleccionar cliente guardado ({contactos.length} disponibles)...
                    </option>
                    {contactos.map((cont, cIdx) => (
                      <option key={cIdx} value={cont.nombre}>
                        {cont.nombre}
                        {cont.ruc ? ` — RUC ${cont.ruc}` : ""}
                        {cont.contacto ? ` (${cont.contacto})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-x-5 gap-y-3.5 print:gap-y-2">
                {/* Empresa / Razón Social */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 select-none">
                    Empresa o razón social
                  </label>
                  {isDocumentClean ? (
                    <p className="text-sm font-bold text-[#0F1829] select-all leading-snug">
                      {cliente.nombre || "Sin especificar"}
                    </p>
                  ) : (
                    <input
                      type="text"
                      placeholder="Ej. Constructora Andina S.A.C."
                      value={cliente.nombre}
                      onChange={(e) => setCliente({ ...cliente, nombre: e.target.value })}
                      className="w-full h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none theme-outline transition-colors"
                    />
                  )}
                </div>

                {/* Persona de Contacto */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 select-none">
                    Persona de contacto
                  </label>
                  {isDocumentClean ? (
                    <p className="text-sm font-semibold text-slate-800 select-all leading-snug">
                      {cliente.contacto || "Sin especificar"}
                    </p>
                  ) : (
                    <input
                      type="text"
                      placeholder="Nombre del contacto"
                      value={cliente.contacto}
                      onChange={(e) => setCliente({ ...cliente, contacto: e.target.value })}
                      className="w-full h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none theme-outline transition-colors"
                    />
                  )}
                </div>

                {/* RUC / DNI */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 select-none">
                    RUC / DNI
                  </label>
                  {isDocumentClean ? (
                    <p className="text-sm font-semibold text-slate-800 font-mono tabular-nums select-all leading-snug">
                      {cliente.ruc || "Sin especificar"}
                    </p>
                  ) : (
                    <input
                      type="text"
                      placeholder="Ej. 20601234567"
                      value={cliente.ruc}
                      onChange={(e) => setCliente({ ...cliente, ruc: e.target.value })}
                      className="w-full h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none theme-outline transition-colors"
                    />
                  )}
                </div>

                {/* Teléfono / Celular */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 select-none">
                    Teléfono / Celular
                  </label>
                  {isDocumentClean ? (
                    <p className="text-sm font-semibold text-slate-800 tabular-nums select-all leading-snug">
                      {cliente.telefono || "Sin especificar"}
                    </p>
                  ) : (
                    <input
                      type="text"
                      placeholder="Ej. 987 654 321"
                      value={cliente.telefono}
                      onChange={(e) => setCliente({ ...cliente, telefono: e.target.value })}
                      className="w-full h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none theme-outline transition-colors"
                    />
                  )}
                </div>
              </div>
            </section>

            {/* SECCIÓN 2: PROYECTO */}
            <section className="space-y-2.5">
              <div className="pb-1 select-none">
                <h2 className="border-l-4 theme-border-l pl-3.5 text-xs font-extrabold tracking-wider uppercase text-slate-800">
                  Proyecto
                </h2>
              </div>
              {isDocumentClean ? (
                <p className="text-sm sm:text-base font-extrabold theme-text bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 rounded-lg uppercase tracking-wide select-all leading-snug">
                  {proyecto || "Sujeto a proyecto o campaña publicitaria"}
                </p>
              ) : (
                <input
                  type="text"
                  placeholder="Ej. Impresión de material corporativo y señalética"
                  value={proyecto}
                  onChange={(e) => setProyecto(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none theme-outline transition-colors"
                />
              )}
            </section>

            {/* SECCIÓN 3: DETALLE DE SERVICIOS */}
            <section className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1 select-none">
                <div className="flex items-center gap-2.5">
                  <h2 className="border-l-4 theme-border-l pl-3.5 text-xs font-extrabold tracking-wider uppercase text-slate-800">
                    Detalle de servicios
                  </h2>
                  {confirmedOrNotEmptyItems.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#2CB1C9]/15 text-[#0c6879] text-[11px] font-bold tabular-nums">
                      {confirmedOrNotEmptyItems.length}{" "}
                      {confirmedOrNotEmptyItems.length === 1 ? "ítem" : "ítems"}
                    </span>
                  )}
                </div>

                {!isDocumentClean && (
                  <button
                    type="button"
                    onClick={() => handleOpenAddItemModal()}
                    className="no-print no-pdf h-9 px-4 rounded-lg bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                    title="Agregar nuevo producto o servicio"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>Agregar ítem</span>
                  </button>
                )}
              </div>

              {/* Plantillas rápidas compactas */}
              {!isDocumentClean && (
                <div className="no-print no-pdf flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200 px-3 py-2.5 rounded-lg select-none">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mr-1">
                    Rápidos:
                  </span>
                  {POPULAR_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => handleQuickAddChip(chip)}
                      className="h-7 px-2.5 text-xs font-semibold bg-white hover:bg-[#2CB1C9]/15 text-slate-700 hover:text-[#040D16] rounded-md border border-slate-200 hover:border-[#2CB1C9] transition-colors whitespace-nowrap cursor-pointer"
                      title={`Agregar: ${chip.desc}`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Estado vacío */}
              {confirmedOrNotEmptyItems.length === 0 ? (
                <div className="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50/60 px-6 py-10 text-center space-y-3">
                  <FileText className="w-8 h-8 text-[#2CB1C9]/70 mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-800">
                      Aún no hay productos o servicios agregados
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Agrega un ítem manualmente o selecciona una plantilla rápida para comenzar la cotización.
                    </p>
                  </div>
                  {!isDocumentClean && (
                    <button
                      type="button"
                      onClick={() => handleOpenAddItemModal()}
                      className="no-print no-pdf h-9 px-4 rounded-lg bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      <span>Agregar primer ítem</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Tabla comercial (Desktop siempre + Vista previa / PDF / Impresión siempre) */}
                  <div
                    className={`${
                      isDocumentClean ? "block" : "hidden md:block print:block"
                    } overflow-x-auto rounded-lg border border-slate-200 bg-white`}
                  >
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b-2 border-slate-200 select-none text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                          <th className="py-2.5 px-3 print:p-2 w-[6%] text-center">N.°</th>
                          <th className="py-2.5 px-3 print:p-2 w-[45%]">Descripción</th>
                          <th className="py-2.5 px-3 print:p-2 w-[8%] text-center">Cant.</th>
                          <th className="py-2.5 px-3 print:p-2 w-[11%]">Unidad</th>
                          <th className="py-2.5 px-3 print:p-2 w-[14%] text-right">P. Unit.</th>
                          <th className="py-2.5 px-3 print:p-2 w-[16%] text-right">Subtotal</th>
                          {!isDocumentClean && (
                            <th className="py-2.5 px-3 w-[13%] no-print no-pdf text-right text-slate-500">
                              Acciones
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-slate-800">
                        {confirmedOrNotEmptyItems.map((item, idx) => {
                          const rowNumber = idx + 1;
                          const rowSubtotal = (item.cantidad || 0) * (item.valorUnitario || 0);

                          return (
                            <tr
                              key={item.id}
                              className="bg-white hover:bg-cyan-50/25 transition-colors align-top"
                            >
                              <td className="py-3 px-3 print:p-2 text-center text-xs text-slate-400 font-mono font-semibold tabular-nums">
                                {rowNumber}
                              </td>

                              <td className="py-3 px-3 print:p-2">
                                <div className="text-[13px] print:text-[11.5px] text-slate-800 font-normal whitespace-pre-line leading-relaxed select-all">
                                  {item.producto}
                                </div>
                              </td>

                              <td className="py-3 px-3 print:p-2 text-center text-[13px] print:text-[11.5px] font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                                {item.cantidad}
                              </td>

                              <td className="py-3 px-3 print:p-2 text-xs text-slate-600 font-medium whitespace-nowrap">
                                {item.unidad}
                              </td>

                              <td className="py-3 px-3 print:p-2 text-right text-[13px] print:text-[11.5px] font-medium text-slate-700 tabular-nums whitespace-nowrap">
                                {moneda} {(item.valorUnitario || 0).toFixed(2)}
                              </td>

                              <td className="py-3 px-3 print:p-2 text-right text-[13px] print:text-[11.5px] font-bold text-[#040D16] tabular-nums whitespace-nowrap">
                                {moneda} {rowSubtotal.toFixed(2)}
                              </td>

                              {!isDocumentClean && (
                                <td className="no-print no-pdf py-2.5 px-3 text-right select-none whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1 justify-end">
                                    <button
                                      type="button"
                                      onClick={() => handleMoveItem(idx, "up")}
                                      disabled={idx === 0}
                                      className="h-7 w-7 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 cursor-pointer"
                                      title="Mover hacia arriba"
                                      aria-label="Mover ítem hacia arriba"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleMoveItem(idx, "down")}
                                      disabled={idx === confirmedOrNotEmptyItems.length - 1}
                                      className="h-7 w-7 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 cursor-pointer"
                                      title="Mover hacia abajo"
                                      aria-label="Mover ítem hacia abajo"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>

                                    {/* Acciones agrupadas con diferenciación cromática: Editar (solo ícono), Copiar y Borrar */}
                                    <div className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 ml-0.5">
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditItemModal(item)}
                                        className="h-7 w-7 inline-flex items-center justify-center text-amber-600 hover:text-amber-700 hover:bg-amber-100/80 rounded-md transition-colors cursor-pointer"
                                        title="Editar servicio"
                                        aria-label="Editar servicio"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDuplicateItem(item.id)}
                                        className="h-7 w-7 inline-flex items-center justify-center text-cyan-600 hover:text-cyan-700 hover:bg-cyan-100/80 rounded-md transition-colors cursor-pointer"
                                        title="Copiar / Duplicar servicio"
                                        aria-label="Copiar servicio"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveItem(item.id)}
                                        className="h-7 w-7 inline-flex items-center justify-center text-rose-500 hover:text-rose-700 hover:bg-rose-100/80 rounded-md transition-colors cursor-pointer"
                                        title="Eliminar servicio"
                                        aria-label="Eliminar servicio"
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

                  {/* Lista móvil optimizada (sin scroll horizontal al editar en celular) */}
                  {!isDocumentClean && (
                    <div className="md:hidden print:hidden no-print no-pdf rounded-lg border border-slate-200 bg-white divide-y divide-slate-200">
                      {confirmedOrNotEmptyItems.map((item, idx) => {
                        const rowNumber = idx + 1;
                        const rowSubtotal = (item.cantidad || 0) * (item.valorUnitario || 0);

                        return (
                          <div key={item.id} className="p-3.5 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-mono font-bold theme-text tabular-nums shrink-0 pt-0.5">
                                #{rowNumber}
                              </span>
                              <div className="flex-1 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                                {item.producto}
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                              <span className="text-slate-600 tabular-nums">
                                {item.cantidad} {item.unidad} × {moneda}{" "}
                                {(item.valorUnitario || 0).toFixed(2)}
                              </span>
                              <span className="text-sm font-extrabold text-[#040D16] tabular-nums">
                                {moneda} {rowSubtotal.toFixed(2)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleMoveItem(idx, "up")}
                                  disabled={idx === 0}
                                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30 cursor-pointer"
                                  aria-label="Mover hacia arriba"
                                >
                                  <ArrowUp className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveItem(idx, "down")}
                                  disabled={idx === confirmedOrNotEmptyItems.length - 1}
                                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30 cursor-pointer"
                                  aria-label="Mover hacia abajo"
                                >
                                  <ArrowDown className="w-4 h-4" />
                                </button>
                              </div>

                              {/* Acciones juntas cromáticas: Editar (solo ícono), Copiar y Borrar */}
                              <div className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditItemModal(item)}
                                  className="h-9 w-10 inline-flex items-center justify-center text-amber-600 hover:bg-amber-100/80 rounded-md cursor-pointer"
                                  title="Editar servicio"
                                  aria-label="Editar servicio"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDuplicateItem(item.id)}
                                  className="h-9 w-10 inline-flex items-center justify-center text-cyan-600 hover:bg-cyan-100/80 rounded-md cursor-pointer"
                                  title="Copiar servicio"
                                  aria-label="Copiar servicio"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItem(item.id)}
                                  className="h-9 w-10 inline-flex items-center justify-center text-rose-500 hover:bg-rose-100/80 rounded-md cursor-pointer"
                                  title="Eliminar servicio"
                                  aria-label="Eliminar servicio"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* SECCIÓN 4: OBSERVACIONES Y RESUMEN DE IMPORTES */}
            <section className="grid grid-cols-1 md:grid-cols-12 print:grid-cols-12 gap-6 print:gap-8 pt-5 border-t border-slate-200">
              {/* Observaciones y condiciones */}
              <div className="md:col-span-7 print:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 select-none">
                  <h2 className="border-l-4 theme-border-l pl-3.5 text-xs font-extrabold tracking-wider uppercase text-slate-800">
                    Condiciones y observaciones
                  </h2>
                  {!isDocumentClean && (
                    <div className="no-print no-pdf flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowQuickClauses((v) => !v)}
                        className={`h-7 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                          showQuickClauses
                            ? "border-[#2CB1C9] bg-[#2CB1C9]/15 text-[#0c6879]"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
                        }`}
                      >
                        <span>Cláusulas rápidas</span>
                        {showQuickClauses ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {observaciones.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setObservaciones("");
                            showNotification("Observaciones vaciadas.", "info");
                          }}
                          className="h-7 px-2.5 rounded-lg text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
                          title="Vaciar texto de condiciones"
                        >
                          Vaciar texto
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isDocumentClean ? (
                  <div className="text-xs print:text-[10.5px] text-slate-700 leading-relaxed bg-slate-50/70 p-3.5 print:p-2.5 rounded-lg border border-slate-200/80 whitespace-pre-line select-text">
                    {observaciones.trim() || "Sin condiciones particulares especificadas."}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <textarea
                      rows={5}
                      placeholder="Escribe aquí las condiciones comerciales, plazos de entrega o notas adicionales..."
                      value={observaciones}
                      onChange={(e) => setObservaciones(e.target.value)}
                      className="w-full p-3 text-[13px] bg-white border border-slate-300 rounded-lg text-slate-800 placeholder:text-slate-400 leading-relaxed focus:outline-none theme-outline transition-colors resize-y"
                    />

                    {/* Selector de cláusulas rápidas (plegable para mantener limpia la interfaz) */}
                    {showQuickClauses && (
                      <div className="clause-builder no-print no-pdf bg-slate-50 border border-slate-200 p-3 rounded-lg select-none space-y-2.5">
                        {[
                          { key: "pago", title: "Forma de pago" },
                          { key: "entrega", title: "Plazo de entrega" },
                          { key: "validez", title: "Validez" },
                          { key: "aprobacion", title: "Visto bueno" },
                          { key: "ajustes", title: "Ajustes" },
                          { key: "envio", title: "Envío" },
                        ].map((catGroup) => {
                          const clausulasDeCat = CONDICIONES_CLAUSULAS.filter(
                            (c) => c.categoria === catGroup.key
                          );
                          if (!clausulasDeCat.length) return null;

                          return (
                            <div
                              key={catGroup.key}
                              className="flex flex-col sm:flex-row sm:items-start gap-1.5 sm:gap-3"
                            >
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 sm:w-28 shrink-0 sm:pt-1.5">
                                {catGroup.title}
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {clausulasDeCat.map((cl) => {
                                  const isPresent = observaciones.includes(cl.text.trim());
                                  return (
                                    <button
                                      key={cl.label}
                                      type="button"
                                      onClick={() =>
                                        handleApplyConditionClause(cl.categoria, cl.text)
                                      }
                                      className={`h-7 px-2.5 rounded-md text-xs transition-colors cursor-pointer border inline-flex items-center gap-1 ${
                                        isPresent
                                          ? "bg-[#2CB1C9] text-white border-[#2CB1C9] font-bold shadow-xs"
                                          : "bg-white text-slate-700 hover:bg-cyan-50/60 hover:border-[#2CB1C9]/60 border-slate-200 font-medium"
                                      }`}
                                      title={
                                        isPresent
                                          ? "Quitar esta cláusula"
                                          : `Agregar (${catGroup.title})`
                                      }
                                    >
                                      {isPresent && (
                                        <Check className="w-3 h-3 text-white stroke-[2.5]" />
                                      )}
                                      <span>{cl.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Resumen de importes */}
              <div className="md:col-span-5 print:col-span-5 flex flex-col justify-start space-y-2">
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs select-none">
                  {/* Subtotal */}
                  <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50/50 border-b border-slate-100">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Subtotal
                    </span>
                    <span className="text-sm font-bold text-slate-800 tabular-nums">
                      {moneda} {subtotal.toFixed(2)}
                    </span>
                  </div>

                  {/* Descuento */}
                  {discountPercentage > 0 && (
                    <div className="flex items-center justify-between px-4 py-2.5 bg-rose-50/50 border-b border-rose-100 text-rose-700">
                      <span className="text-xs font-bold uppercase tracking-wider">
                        Descuento ({discountPercentage}%)
                      </span>
                      <span className="text-sm font-bold tabular-nums">
                        -{moneda} {discountAmount.toFixed(2)}
                      </span>
                    </div>
                  )}

                  {/* IGV */}
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200">
                    <div className="flex flex-col">
                      <label className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 cursor-pointer">
                        {!isDocumentClean && (
                          <input
                            type="checkbox"
                            checked={igvActivo}
                            onChange={(e) => setIgvActivo(e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 accent-checkbox cursor-pointer no-print no-pdf"
                          />
                        )}
                        <span className="tabular-nums">IGV ({taxRate}%)</span>
                      </label>
                      {!isDocumentClean && igvActivo && (
                        <div className="no-print no-pdf flex items-center gap-1 mt-1 pl-6 text-[11px] text-slate-500">
                          <span>Tasa:</span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={taxRate}
                            onChange={(e) => setTaxRate(Number(e.target.value))}
                            className="w-11 bg-transparent border-b border-dashed theme-border text-center focus:outline-none text-[11px] font-bold text-slate-700 tabular-nums"
                            title="Editar tasa impositiva (%)"
                          />
                          <span>%</span>
                        </div>
                      )}
                    </div>
                    <span className="text-sm font-bold text-slate-800 tabular-nums">
                      {igvActivo ? `${moneda} ${igv.toFixed(2)}` : `${moneda} 0.00`}
                    </span>
                  </div>

                  {/* Total Final con color de acento personalizable */}
                  <div className="flex items-baseline justify-between px-4 py-4 bg-slate-50 border-t-[3px] border-solid theme-border">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      Total final
                    </span>
                    <span className="text-xl sm:text-2xl print:text-lg font-black tracking-tight theme-text tabular-nums">
                      {moneda} {total.toFixed(2)}
                    </span>
                  </div>
                </div>

                {!isDocumentClean && (
                  <div className="no-print no-pdf flex items-center justify-between px-1 text-[11px] text-slate-500">
                    <span>
                      Moneda: <strong className="text-slate-700">{moneda === "S/" ? "Soles" : moneda === "$" ? "Dólares" : "Euros"}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowDbSettings(true)}
                      className="theme-text hover:underline font-bold transition-colors cursor-pointer"
                    >
                      Cambiar moneda, color o descuento
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>

        {/* PIE DE PÁGINA DEL DOCUMENTO */}
        <div className="print-fixed-footer w-full">
          <div className="bg-white text-slate-600 px-5 py-4 sm:px-8 sm:py-5 print:px-8 print:py-4 flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between border-t-[3px] border-solid theme-border gap-4 select-none">
            <div className="text-left text-[11px] space-y-1 text-slate-600 tabular-nums">
              {bancoSoles && (
                <p>
                  <strong className="text-slate-800">BCP Soles:</strong> {bancoSoles}
                  {cciSoles && (
                    <>
                      {" "}· <strong className="text-slate-800">CCI:</strong> {cciSoles}
                    </>
                  )}
                </p>
              )}
              {bancoDolares && (
                <p>
                  <strong className="text-slate-800">Scotiabank Dólares:</strong> {bancoDolares}
                  {cciDolares && (
                    <>
                      {" "}· <strong className="text-slate-800">CCI:</strong> {cciDolares}
                    </>
                  )}
                </p>
              )}
              {detracciones && (
                <p>
                  <strong className="text-slate-800">Detracciones BN:</strong> {detracciones}
                </p>
              )}
            </div>

            <div className="text-left sm:text-right print:text-right text-[11px] leading-snug text-slate-600 shrink-0">
              <p className="font-extrabold text-[#040D16] text-xs mb-0.5 uppercase tracking-wide">
                OBED GUEVARA
              </p>
              <p className="flex items-center sm:justify-end print:justify-end gap-1 theme-text font-bold">
                <i className="bx bxl-instagram text-xs" />
                <span>@one.estudiografico</span>
              </p>
              <p className="flex items-center sm:justify-end print:justify-end gap-1 text-slate-600 tabular-nums">
                <i className="bx bxl-whatsapp text-xs text-emerald-500" />
                <span>+51 991 820 589</span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* BARRA DE ACCIONES INFERIOR (Distribución 2 zonas + diferenciación cromática original) */}
      {!previewMode && (
        <div className="no-print print:hidden max-w-[920px] w-full mx-auto mt-5 pb-10">
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Acciones secundarias */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLimpiarTodo}
                className="h-10 px-3.5 rounded-lg bg-slate-400 hover:bg-slate-500 text-white text-xs font-extrabold uppercase tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
                title="Restablecer cotizador para una nueva propuesta"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>

              <button
                type="button"
                onClick={() => handleCloneQuote()}
                className="h-10 px-3.5 rounded-lg bg-slate-600 hover:bg-slate-700 text-white text-xs font-extrabold uppercase tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
                title="Duplicar esta cotización con un nuevo número correlativo"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Clonar</span>
              </button>

              <button
                type="button"
                onClick={handleOpenPdfPreviewFromEditor}
                className="h-10 px-3.5 rounded-lg bg-[#2CB1C9] hover:bg-[#259eb4] text-white text-xs font-extrabold uppercase tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
                title="Abrir vista previa profesional del PDF A4 con texto real seleccionable"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Vista previa</span>
              </button>
            </div>

            {/* Acciones principales */}
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => handleSaveToDatabase()}
                className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer flex-1 sm:flex-none justify-center shadow-sm"
                title={
                  editingQuoteId
                    ? `Actualizar cotización ${editingQuoteId} en Google Drive y Sheets`
                    : "Guardar cotización en Google Drive, Sheets y copia local"
                }
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>{editingQuoteId ? "Actualizar cotización" : "Guardar cotización"}</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadDirectPDF()}
                className="h-10 px-5 rounded-lg bg-[#040D16] hover:bg-black text-[#2CB1C9] border-2 border-[#2CB1C9] text-xs font-black uppercase tracking-wide inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer flex-1 sm:flex-none justify-center shadow-md"
                title={`Descargar archivo PDF: ${getFullQuotationFilename()}.pdf`}
              >
                <Download className="w-4 h-4" />
                <span>Descargar PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VISOR INTEGRADO DE VISTA PREVIA PDF REAL (@react-pdf/renderer + PDF.js) */}
      <PdfPreviewModal
        isOpen={pdfPreviewState.isOpen}
        quote={pdfPreviewState.quote}
        issuerDefaults={getCurrentIssuerDefaults()}
        sourceLabel={pdfPreviewState.sourceLabel}
        onClose={() => setPdfPreviewState((prev) => ({ ...prev, isOpen: false }))}
        onNotify={showNotification}
      />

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
        onPreviewPdf={handleOpenPdfPreviewFromHistory}
        onDownloadPdf={(q) => {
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

      {/* VENTANA DE CONFIGURACIÓN UNIFICADA */}
      <SettingsModal
        isOpen={showDbSettings}
        onClose={() => setShowDbSettings(false)}
        themeColor={themeColor}
        onChangeThemeColor={(val) => setThemeColor(val)}
        moneda={moneda}
        onChangeMoneda={(val) => setMoneda(val)}
        discountPercentage={discountPercentage}
        onChangeDiscount={(val) => setDiscountPercentage(val)}
        taxRate={taxRate}
        onChangeTaxRate={(val) => setTaxRate(val)}
        currentQuoteStatus={currentQuoteStatus}
        onChangeQuoteStatus={(val) => setCurrentQuoteStatus(val)}
        bancoSoles={bancoSoles}
        onChangeBancoSoles={(val) => setBancoSoles(val)}
        cciSoles={cciSoles}
        onChangeCciSoles={(val) => setCciSoles(val)}
        bancoDolares={bancoDolares}
        onChangeBancoDolares={(val) => setBancoDolares(val)}
        cciDolares={cciDolares}
        onChangeCciDolares={(val) => setCciDolares(val)}
        detracciones={detracciones}
        onChangeDetracciones={(val) => setDetracciones(val)}
        authorizedEmail={AUTHORIZED_EMAIL}
        defaultProjectId={defaultFirebaseConfig.projectId || ""}
        defaultApiKey={defaultFirebaseConfig.apiKey || ""}
        defaultAuthDomain={defaultFirebaseConfig.authDomain || ""}
        dbSource={dbSource}
        onSelectServerChannel={() => {
          setDbSource("server");
          localStorage.setItem("one_db_source", "server");
          showNotification("Canal cambiado a Servidor API (legado)", "info");
        }}
        firebaseConfigStr={firebaseConfigStr}
        onChangeFirebaseConfigStr={(val) => setFirebaseConfigStr(val)}
        onResetFirebaseConfig={() => {
          localStorage.removeItem("one_firebase_config_keys");
          setFirebaseConfigStr("");
          showNotification("Configuración de Firebase restablecida", "info");
        }}
        onSaveFirebaseConfig={() => {
          if (!firebaseConfigStr.trim()) {
            localStorage.removeItem("one_firebase_config_keys");
            showNotification("Se usará la configuración por defecto de Firebase", "info");
            return;
          }
          try {
            JSON.parse(firebaseConfigStr);
            localStorage.setItem("one_firebase_config_keys", firebaseConfigStr);
            showNotification("Configuración de Firebase guardada correctamente", "success");
          } catch {
            showNotification("El JSON de Firebase no tiene un formato válido", "error");
          }
        }}
      />

      {/* MODAL AGREGAR / MODIFICAR ÍTEM */}
      {itemModalOpen && (
        <div
          className="no-print print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-2 sm:p-4 font-sans"
          role="dialog"
          aria-modal="true"
          aria-labelledby="item-modal-title"
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full flex flex-col overflow-hidden max-h-[92vh] border border-slate-200">
            {/* Encabezado corporativo */}
            <header className="px-5 py-4 bg-[#040D16] text-white flex items-center justify-between gap-3 shrink-0 border-b-2 border-[#2CB1C9]/40">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-[#2CB1C9]/15 border border-[#2CB1C9]/30 text-[#2CB1C9] flex items-center justify-center shrink-0">
                  {editingItemId ? <Edit2 className="w-4 h-4" /> : <Plus className="w-5 h-5" />}
                </div>
                <div className="min-w-0">
                  <h3
                    id="item-modal-title"
                    className="text-sm sm:text-base font-extrabold uppercase tracking-wide text-white"
                  >
                    {editingItemId ? "Editar servicio o producto" : "Agregar servicio o producto"}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {editingItemId
                      ? "Revisa y actualiza la descripción, unidad, cantidad y precio unitario."
                      : "Ingresa los detalles, cantidad y valor unitario del servicio a cotizar."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                aria-label="Cerrar ventana"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            {/* Cuerpo */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-white">
              {/* Fila 1: Unidad, Cantidad, Valor Unitario */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
                    Unidad de medida
                  </label>
                  <select
                    value={modalItemData.unidad}
                    onChange={(e) => setModalItemData({ ...modalItemData, unidad: e.target.value })}
                    className="w-full h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg focus:outline-none theme-outline text-slate-800"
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

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
                    Cantidad <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={modalItemData.cantidad}
                    onChange={(e) => setModalItemData({ ...modalItemData, cantidad: Number(e.target.value) })}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none theme-outline font-bold text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
                    Precio unitario ({moneda})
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
                      className="w-full h-10 pl-8 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none theme-outline font-bold text-slate-900 tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Fila 2: Descripción */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Descripción del producto o servicio <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-3 text-[11px] text-slate-400">
                    <span className="tabular-nums">{modalItemData.producto.length} caracteres</span>
                    {modalItemData.producto.trim() && (
                      <button
                        type="button"
                        onClick={() => setModalItemData({ ...modalItemData, producto: "" })}
                        className="text-rose-600 hover:text-rose-700 transition-colors cursor-pointer font-bold"
                      >
                        Limpiar
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={modalItemData.producto}
                  onChange={(e) => setModalItemData({ ...modalItemData, producto: e.target.value })}
                  placeholder="Detalla materiales, medidas, acabados, gramajes o especificaciones del servicio."
                  className="w-full text-sm p-3 bg-white border border-slate-300 rounded-lg focus:outline-none theme-outline transition-colors placeholder:text-slate-400 leading-relaxed text-slate-800 resize-y"
                  autoFocus
                />
                <p className="text-[11px] text-slate-500">
                  Puedes usar varias líneas o párrafos; se conservarán exactamente igual en el PDF final.
                </p>
              </div>

              {/* Fila 3: Plantillas rápidas */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                    Plantillas rápidas
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Selecciona una opción para completar el campo
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        setModalItemData({
                          ...modalItemData,
                          producto: chip.desc,
                          unidad: chip.unit,
                          valorUnitario: chip.price || modalItemData.valorUnitario,
                        });
                      }}
                      className="h-7 px-2.5 text-xs font-semibold bg-white hover:bg-[#2CB1C9]/15 hover:border-[#2CB1C9] text-slate-700 hover:text-[#040D16] rounded-md border border-slate-200 transition-colors cursor-pointer"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Fila 4: Resumen de subtotal */}
              <div className="bg-[#040D16] border border-slate-800 rounded-xl px-4 py-3.5 flex items-center justify-between gap-4 shadow-sm">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Subtotal del ítem
                  </span>
                  <span className="text-xs text-slate-300 tabular-nums">
                    {modalItemData.cantidad || 0} {modalItemData.unidad} × {moneda}{" "}
                    {(Number(modalItemData.valorUnitario) || 0).toFixed(2)}
                  </span>
                </div>
                <span className="text-xl font-black text-[#2CB1C9] tabular-nums tracking-tight">
                  {moneda}{" "}
                  {((Number(modalItemData.cantidad) || 0) * (Number(modalItemData.valorUnitario) || 0)).toFixed(2)}
                </span>
              </div>
            </div>

            {/* Pie */}
            <footer className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="h-9 px-4 text-xs font-bold text-slate-700 hover:bg-slate-200/70 bg-white border border-slate-300 rounded-lg transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveItemModal}
                className="h-9 px-4 bg-[#2CB1C9] hover:bg-[#259eb4] text-[#040D16] font-black uppercase tracking-wide text-xs rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>{editingItemId ? "Guardar cambios" : "Agregar ítem"}</span>
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* MODAL RESOLUCIÓN DE CONFLICTOS MULTI-DISPOSITIVO */}
      {conflictModal.open && conflictModal.localQuote && conflictModal.remoteQuote && (
        <div
          className="no-print print:hidden fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4 font-sans"
          role="dialog"
          aria-modal="true"
          aria-labelledby="conflict-modal-title"
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-amber-300 flex flex-col">
            <header className="px-5 py-4 bg-amber-950 text-white flex items-center justify-between gap-3 border-b-2 border-amber-500/40">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 id="conflict-modal-title" className="text-sm sm:text-base font-extrabold uppercase tracking-wide text-white">
                    Conflicto de versión · <span className="font-mono text-amber-300">{conflictModal.localQuote.id}</span>
                  </h3>
                  <p className="text-xs text-amber-200/80 mt-0.5">
                    Esta cotización fue modificada en otro dispositivo. Elige cómo resolver sin perder información.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConflictModal({ open: false, localQuote: null, remoteQuote: null })}
                aria-label="Cerrar"
                className="h-8 w-8 rounded-lg text-amber-200 hover:text-white hover:bg-amber-900 inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white text-xs">
              <div className="bg-cyan-50/50 rounded-xl p-3.5 border border-cyan-200 space-y-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-cyan-600 text-white text-[10px] font-extrabold uppercase tracking-wider">
                  Versión local
                </span>
                <p className="font-bold text-slate-900 text-sm">
                  {conflictModal.localQuote.cliente?.nombre || "(Sin cliente)"}
                </p>
                <p className="text-xs text-slate-600 tabular-nums font-semibold">
                  {conflictModal.localQuote.items?.length || 0} ítem(s) · {conflictModal.localQuote.moneda || "S/"}{" "}
                  {(conflictModal.localQuote.total || 0).toFixed(2)}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Modificada:{" "}
                  {conflictModal.localQuote.updatedAt
                    ? new Date(conflictModal.localQuote.updatedAt).toLocaleString("es-PE")
                    : "—"}
                </p>
              </div>

              <div className="bg-emerald-50/50 rounded-xl p-3.5 border border-emerald-200 space-y-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold uppercase tracking-wider">
                  Versión en Google Drive
                </span>
                <p className="font-bold text-slate-900 text-sm">
                  {conflictModal.remoteQuote.cliente?.nombre || "(Sin cliente)"}
                </p>
                <p className="text-xs text-slate-600 tabular-nums font-semibold">
                  {conflictModal.remoteQuote.items?.length || 0} ítem(s) · {conflictModal.remoteQuote.moneda || "S/"}{" "}
                  {(conflictModal.remoteQuote.total || 0).toFixed(2)}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Modificada:{" "}
                  {conflictModal.remoteQuote.updatedAt
                    ? new Date(conflictModal.remoteQuote.updatedAt).toLocaleString("es-PE")
                    : "—"}
                </p>
              </div>
            </div>

            <footer className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleResolveConflictUseRemote}
                className="h-9 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs cursor-pointer transition-colors shadow-xs"
              >
                Conservar versión de Drive
              </button>
              <button
                type="button"
                onClick={handleResolveConflictSaveAsNew}
                className="h-9 px-3.5 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-lg text-xs cursor-pointer transition-colors shadow-xs"
              >
                Guardar local como nueva
              </button>
              <button
                type="button"
                onClick={handleResolveConflictKeepLocal}
                className="h-9 px-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-xs cursor-pointer transition-colors shadow-xs"
              >
                Sobrescribir en Drive
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* MODAL ASISTENTE DE MIGRACIÓN SEGURA A GOOGLE DRIVE + SHEETS */}
      {migrationModalOpen && (
        <div
          className="no-print print:hidden fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-2 sm:p-4 font-sans"
          role="dialog"
          aria-modal="true"
          aria-labelledby="migration-modal-title"
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <header className="px-5 py-4 bg-[#040D16] text-white flex items-center justify-between gap-3 shrink-0 border-b-2 border-[#2CB1C9]/40">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-[#2CB1C9]/15 border border-[#2CB1C9]/30 text-[#2CB1C9] flex items-center justify-center shrink-0">
                  <Cloud className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 id="migration-modal-title" className="text-sm sm:text-base font-extrabold uppercase tracking-wide text-white">
                    Migración segura a Google Drive y Sheets
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Detecta tus registros locales, crea un respaldo previo y conserva intacto el origen anterior.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMigrationModalOpen(false)}
                aria-label="Cerrar migración"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto p-5 bg-white space-y-5 text-xs">
              {migrationStep === "scanning" && (
                <div className="flex flex-col items-center justify-center py-12 gap-3 text-slate-500">
                  <Loader2 className="w-7 h-7 text-[#2CB1C9] animate-spin" />
                  <p className="text-sm font-bold text-slate-700">
                    Analizando almacenamiento local, Firestore, servidor y Google Drive...
                  </p>
                </div>
              )}

              {migrationAnalysis && (migrationStep === "analyzed" || migrationStep === "migrating") && (
                <>
                  {/* Conteo — Cotizaciones */}
                  <div className="space-y-2">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                      Cotizaciones detectadas por origen
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <div className="bg-amber-50 p-3 rounded-xl border border-amber-200 text-center">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block">Local</span>
                        <span className="text-lg font-black text-amber-900 tabular-nums">{migrationAnalysis.counts.local}</span>
                      </div>
                      <div className="bg-indigo-50 p-3 rounded-xl border border-indigo-200 text-center">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block">Firestore</span>
                        <span className="text-lg font-black text-indigo-900 tabular-nums">{migrationAnalysis.counts.firestore}</span>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-center">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Servidor</span>
                        <span className="text-lg font-black text-slate-800 tabular-nums">{migrationAnalysis.counts.server}</span>
                      </div>
                      <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200 text-center">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">En Drive</span>
                        <span className="text-lg font-black text-emerald-800 tabular-nums">{migrationAnalysis.counts.drive}</span>
                      </div>
                      <div className="bg-[#040D16] text-white p-3 rounded-xl border border-[#2CB1C9]/40 text-center col-span-2 sm:col-span-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">Únicas</span>
                        <span className="text-lg font-black text-[#2CB1C9] tabular-nums">{migrationAnalysis.expectedFinalQuotes.length}</span>
                      </div>
                    </div>
                  </div>

                  {/* Conteo — Directorio */}
                  <div className="space-y-2">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                      Directorio de clientes detectado
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="bg-amber-50 p-2.5 rounded-xl border border-amber-200 text-center">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block">Local</span>
                        <span className="text-base font-black text-amber-900 tabular-nums">{migrationAnalysis.clientCounts.local}</span>
                      </div>
                      <div className="bg-indigo-50 p-2.5 rounded-xl border border-indigo-200 text-center">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block">Firestore</span>
                        <span className="text-base font-black text-indigo-900 tabular-nums">{migrationAnalysis.clientCounts.firestore}</span>
                      </div>
                      <div className="bg-emerald-50 p-2.5 rounded-xl border border-emerald-200 text-center">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">En Drive</span>
                        <span className="text-base font-black text-emerald-800 tabular-nums">{migrationAnalysis.clientCounts.drive}</span>
                      </div>
                      <div className="bg-[#040D16] text-white p-2.5 rounded-xl border border-[#2CB1C9]/40 text-center">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">Únicos</span>
                        <span className="text-base font-black text-[#2CB1C9] tabular-nums">{migrationAnalysis.expectedFinalClients.length}</span>
                      </div>
                    </div>
                  </div>

                  {/* Auditoría de duplicados */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      Auditoría de duplicados y protección local
                    </h4>
                    <p className="text-slate-600 tabular-nums leading-relaxed">
                      Duplicadas: <strong className="text-slate-900">{migrationAnalysis.duplicateIds.length}</strong> · Diferencias: <strong className="text-slate-900">{migrationAnalysis.differences.length}</strong> · Cotizaciones por subir: <strong className="text-[#0c6879]">{migrationAnalysis.toImportToDrive.length}</strong> · Clientes por incorporar: <strong className="text-[#0c6879]">{migrationAnalysis.clientsToImportCount}</strong>.
                    </p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Antes de subir se genera una copia de seguridad interna verificable de <code className="font-mono text-slate-700">one_hist_checkpoint1</code> y <code className="font-mono text-slate-700">one_estudio_contactos</code>. No se borran ni sobrescriben registros más recientes.
                    </p>
                    {migrationAnalysis.differences.length > 0 && (
                      <div className="max-h-36 overflow-y-auto mt-2 divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                        {migrationAnalysis.differences.map((diff) => (
                          <div key={diff.id} className="px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#0c6879]">{diff.id}</span>
                            <span className="text-slate-600">{diff.summary}</span>
                            <span className="font-bold text-emerald-700">Ganadora: {diff.winnerSource}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Paso 1: Respaldo previo */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                        Paso 1: Respaldo completo previo
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Descarga tus cotizaciones, clientes y papelera en formato JSON antes de iniciar la importación.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadPreMigrationBackup}
                      className={`h-9 px-3.5 rounded-lg font-bold text-xs cursor-pointer inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                        migrationBackupDownloaded
                          ? "bg-emerald-600 text-white border border-emerald-600 shadow-xs"
                          : "bg-[#040D16] hover:bg-black text-[#2CB1C9] border border-[#2CB1C9]"
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{migrationBackupDownloaded ? "Respaldo descargado" : "Descargar respaldo JSON"}</span>
                    </button>
                  </div>

                  {/* Progreso durante la migración */}
                  {migrationStep === "migrating" && (
                    <div className="bg-cyan-50 border border-cyan-200 rounded-xl p-4 flex items-center gap-3">
                      <Loader2 className="w-5 h-5 text-[#2CB1C9] animate-spin shrink-0" />
                      <div>
                        <p className="font-bold text-slate-900">
                          Importando cotizaciones y clientes a Google Drive y reconstruyendo Sheets...
                        </p>
                        {migrationProgress && (
                          <p className="text-[11px] text-cyan-800 font-mono tabular-nums mt-0.5">
                            {migrationProgress.current} de {migrationProgress.total} ({migrationProgress.quoteId})
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {migrationStep === "done" && migrationResult && (
                <div className="space-y-4">
                  <div
                    className={`rounded-xl p-4 border ${
                      migrationResult.validated && migrationResult.clientsValidated
                        ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                        : "bg-rose-50 border-rose-200 text-rose-950"
                    }`}
                  >
                    <h4 className="font-extrabold text-sm flex items-center gap-2">
                      {migrationResult.validated && migrationResult.clientsValidated ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                      )}
                      <span>
                        {migrationResult.validated && migrationResult.clientsValidated
                          ? "Migración validada correctamente"
                          : "Migración con observaciones — requiere revisión"}
                      </span>
                    </h4>
                    <p className="text-xs mt-2 tabular-nums">
                      Cotizaciones confirmadas en Drive: <strong>{migrationResult.actualDriveCount} / {migrationResult.expectedCount}</strong> · Subidas: <strong>{migrationResult.importedCount}</strong> · Filas en Sheets: <strong>{migrationResult.sheetsRowCount}</strong>.
                    </p>
                    <p className="text-xs mt-1 tabular-nums">
                      Clientes confirmados en Drive: <strong>{migrationResult.actualDriveClientsCount} / {migrationResult.expectedClientsCount}</strong> · Incorporados: <strong>{migrationResult.importedClientsCount}</strong>.
                    </p>
                    {migrationResult.safetySnapshotCreatedAt && (
                      <p className="text-[11px] mt-1.5 opacity-80 tabular-nums">
                        Copia de seguridad local verificada ({new Date(migrationResult.safetySnapshotCreatedAt).toLocaleString("es-PE")}). Tus registros anteriores permanecen intactos.
                      </p>
                    )}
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
                      <p className="text-[11px] mt-2 text-amber-800 font-bold">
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
                        className="h-9 px-3.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-sky-600" />
                        <span>Abrir carpeta en Google Drive</span>
                      </a>
                    )}
                    {migrationResult.meta.spreadsheetUrl && (
                      <a
                        href={migrationResult.meta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Table2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Abrir índice en Google Sheets</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>

            <footer className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMigrationModalOpen(false)}
                className="h-9 px-4 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold rounded-lg text-xs cursor-pointer transition-colors"
              >
                Cerrar
              </button>

              {migrationStep === "analyzed" && migrationAnalysis && (
                <button
                  type="button"
                  onClick={handleRunMigration}
                  className="h-9 px-4 bg-[#2CB1C9] hover:bg-[#259eb4] text-[#040D16] font-black uppercase tracking-wide rounded-lg text-xs cursor-pointer inline-flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <Cloud className="w-4 h-4" />
                  <span>Importar {migrationAnalysis.expectedFinalQuotes.length} cotización(es) a Drive</span>
                </button>
              )}
            </footer>
          </div>
        </div>
      )}

      {/* DIÁLOGO DE CONFIRMACIÓN UNIFICADO */}
      {confirmModal.open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 font-sans"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full overflow-hidden border border-slate-200">
            <div className="p-5 flex items-start gap-3.5">
              <div
                className={`h-10 w-10 rounded-full shrink-0 inline-flex items-center justify-center ${
                  confirmModal.isDanger
                    ? "bg-rose-100 text-rose-600 border border-rose-200"
                    : "bg-cyan-100 text-[#0c6879] border border-cyan-200"
                }`}
              >
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1 flex-1 min-w-0">
                <h3 id="confirm-modal-title" className="text-sm font-extrabold text-slate-900 leading-snug">
                  {confirmModal.title}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {confirmModal.description}
                </p>
              </div>
            </div>

            <footer className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal((prev) => ({ ...prev, open: false }))}
                className="h-9 px-3.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold rounded-lg transition-colors cursor-pointer text-xs"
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
                    setConfirmModal((prev) => ({ ...prev, open: false }));
                  }
                }}
                className={`h-9 px-4 font-extrabold uppercase tracking-wide rounded-lg transition-colors cursor-pointer text-xs shadow-xs ${
                  confirmModal.isDanger
                    ? "bg-rose-600 hover:bg-rose-700 text-white"
                    : "bg-[#2CB1C9] hover:bg-[#259eb4] text-[#040D16]"
                }`}
              >
                {confirmModal.confirmText}
              </button>
            </footer>
          </div>
        </div>
      )}

    </div>
  );
}
