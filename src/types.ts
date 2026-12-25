export interface CotizacionItem {
  id: string;
  producto: string;
  cantidad: number;
  unidad: string;
  valorUnitario: number;
  confirmed: boolean;
}

export interface ClientData {
  id?: string; // Stable client identifier for trash & cross-device sync
  nombre: string;
  ruc: string;
  contacto: string;
  telefono: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BankAccount {
  banco: string;
  cuenta: string;
  cci: string;
}

export type SyncStatus = "synced" | "pending" | "syncing" | "error";

export interface Cotizacion {
  id: string; // Unified unique identifier (e.g. 2026-12-00005)
  numero: string; // The suffix part (00005)
  prefix: string; // Prefix (YYYY-MM-)
  fecha: string;
  cliente: ClientData;
  proyecto: string;
  observaciones: string;
  igvActivo: boolean;
  items: CotizacionItem[];
  subtotal: number;
  igv: number;
  total: number;
  createdAt?: string;
  updatedAt?: string;

  // Cloud storage metadata (Google Drive primary + Sheets index)
  driveFileId?: string;
  driveWebViewLink?: string;
  syncState?: SyncStatus;
  lastSyncedAt?: string;

  // Advanced customization fields for branding and flexible billing
  moneda?: string;             // Currency symbol e.g., "S/" or "$"
  discountPercentage?: number; // Discount rate (0-100)
  discountAmount?: number;     // Processed discount deduction 
  themeColor?: string;         // Brand hexadecimal color accent
  bancoSoles?: string;         // Bank account 1 details 
  cciSoles?: string;           // CCI 1 details
  bancoDolares?: string;       // Bank account 2 details
  cciDolares?: string;         // CCI 2 details
  detracciones?: string;       // Detracciones bank details or note
  brandName?: string;          // Name of the brand (e.g. ONE ESTUDIO GRÁFICO)
  brandSubtitle?: string;      // Subtitle of the brand
  emisorNombre?: string;       // Name of the issuer (e.g. OBED GUEVARA)
  emisorRuc?: string;          // RUC of the issuer
  emisorTelefono?: string;     // WhatsApp/tel of the issuer
  emisorEmail?: string;        // Email of the issuer
  emisorDireccion?: string;    // Address of the issuer
  taxRate?: number;            // Applied custom tax rate %
  status?: "pendiente" | "aprobada" | "rechazada"; // Pipeline state for sales tracking
  leadNotes?: string;          // Follow-up notes
}

export interface TrashedQuote {
  id: string;
  quote: Cotizacion;
  deletedAt: string;
}

export interface TrashedClient {
  id: string;
  client: ClientData;
  deletedAt: string;
}

export interface PendingSyncOperation {
  id: string;
  action: "upsert" | "delete" | "trash" | "restore" | "purge";
  timestamp: string;
  baseRemoteUpdatedAt?: string;
}

export interface TombstoneEntry {
  id: string;
  deletedAt: string;
  driveFileId?: string;
  permanent?: boolean; // true = permanently purged from Trash; false/undefined = in Trash or legacy delete
  restoredAt?: string; // populated when restored so stale devices don't re-delete
}

export interface ClientTombstoneEntry {
  id: string;
  deletedAt: string;
  permanent?: boolean;
  restoredAt?: string;
}

export interface DriveClientsPayload {
  version: number;
  updatedAt: string;
  clients: ClientData[];
  trashedClients: Record<string, TrashedClient>;
  tombstones: Record<string, ClientTombstoneEntry>;
}

export interface LocalSafetySnapshot {
  version: number;
  createdAt: string;
  quotesCount: number;
  clientsCount: number;
  quoteIds: string[];
  clientNames: string[];
  quotes: Cotizacion[];
  clients: ClientData[];
}

export interface SyncMetadata {
  lastSyncedAt: string | null;
  driveFolderId: string | null;
  driveFolderUrl: string | null;
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
  migratedAt: string | null;
}

export interface SheetIndexRow {
  rowNumber: number;
  id: string;
  correlativo: string;
  fecha: string;
  cliente: string;
  ruc: string;
  proyecto: string;
  moneda: string;
  subtotal: number;
  igv: number;
  total: number;
  estado: string;
  fechaModificacion: string;
  driveFileId: string;
}
