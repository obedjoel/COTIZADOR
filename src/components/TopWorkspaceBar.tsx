import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  ChevronDown,
  Clock,
  Cloud,
  Database,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  History,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Table2,
  Trash2,
  Upload,
  Users,
  WifiOff,
  Wrench,
  X,
} from "lucide-react";
import { SyncMetadata, SyncStatus } from "../types";

export interface TopWorkspaceBarProps {
  authorizedEmail: string;
  authUser: { email: string; displayName: string | null; photoURL: string | null } | null;
  hasWorkspaceAccess: boolean;
  isAuthenticating: boolean;
  isOnline: boolean;
  loading: boolean;
  syncStatus: SyncStatus;
  pendingSyncCount: number;
  syncMeta: SyncMetadata;
  dbSource: "gdrive" | "offline" | "firebase" | "server";
  isRebuildingSheets: boolean;
  historyCount: number;
  clientsCount: number;
  trashedTotalCount: number;
  authError: string | null;
  syncErrorDetail: string | null;
  sheetsWarning: string | null;
  onDismissAuthError: () => void;
  onDismissSyncError: () => void;
  onGoogleSignIn: (opts?: { forceConsent?: boolean }) => void;
  onGoogleLogout: () => void;
  onChangeDbSource: (source: "gdrive" | "offline" | "firebase") => void;
  onSyncNow: () => void;
  onOpenHistory: () => void;
  onOpenDirectory: () => void;
  onOpenTrash: () => void;
  onRebuildSheets: () => void;
  onOpenMigration: () => void;
  onExportBackupJson: () => void;
  onImportBackupJson: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onExportCsv: () => void;
  newQuoteTabUrl: string;
  onNewQuoteTabClick: () => void;
  onCapturePng: () => void;
  onOpenSettings: () => void;
}

export const TopWorkspaceBar: React.FC<TopWorkspaceBarProps> = ({
  authorizedEmail,
  authUser,
  hasWorkspaceAccess,
  isAuthenticating,
  isOnline,
  loading,
  syncStatus,
  pendingSyncCount,
  syncMeta,
  dbSource,
  isRebuildingSheets,
  historyCount,
  clientsCount,
  trashedTotalCount,
  authError,
  syncErrorDetail,
  sheetsWarning,
  onDismissAuthError,
  onDismissSyncError,
  onGoogleSignIn,
  onGoogleLogout,
  onChangeDbSource,
  onSyncNow,
  onOpenHistory,
  onOpenDirectory,
  onOpenTrash,
  onRebuildSheets,
  onOpenMigration,
  onExportBackupJson,
  onImportBackupJson,
  onExportCsv,
  newQuoteTabUrl,
  onNewQuoteTabClick,
  onCapturePng,
  onOpenSettings,
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toolsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setToolsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [toolsOpen]);

  const syncVisual = (() => {
    if (!isOnline) {
      return {
        dot: <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
        label: pendingSyncCount > 0 ? `Sin conexión (${pendingSyncCount} pend.)` : "Sin conexión",
        textClass: "text-amber-300",
        pillBorder: "border-amber-500/35",
      };
    }
    if (syncStatus === "syncing") {
      return {
        dot: <Loader2 className="w-3.5 h-3.5 text-[#2CB1C9] animate-spin shrink-0" />,
        label: "Sincronizando...",
        textClass: "text-cyan-300",
        pillBorder: "border-cyan-500/40",
      };
    }
    if (syncStatus === "error") {
      return {
        dot: <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />,
        label: "Error de sync",
        textClass: "text-rose-300",
        pillBorder: "border-rose-500/40",
      };
    }
    if (syncStatus === "synced" && pendingSyncCount === 0) {
      return {
        dot: (
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
        ),
        label: "Sincronizado",
        textClass: "text-emerald-400",
        pillBorder: "border-emerald-500/35",
      };
    }
    return {
      dot: <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
      label: pendingSyncCount > 0 ? `Pendiente (${pendingSyncCount})` : "Pendiente",
      textClass: "text-amber-300",
      pillBorder: "border-amber-500/35",
    };
  })();

  const formattedLastSync = syncMeta.lastSyncedAt
    ? new Date(syncMeta.lastSyncedAt).toLocaleTimeString("es-PE", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="no-print print:hidden max-w-[920px] w-full mx-auto mb-5 select-none">
      <div className="bg-slate-900 text-white rounded-xl shadow-md border border-slate-800">
        {/* Fila 1: Identidad original + Estado de sincronización compacto + Cuenta Google */}
        <div className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <Database className="w-4 h-4 text-[#2CB1C9] shrink-0" />
              <span className="font-extrabold uppercase tracking-wider text-slate-100 text-[11px] whitespace-nowrap">
                ONE Estudio Gráfico
              </span>
            </div>

            <div
              className={`inline-flex items-center gap-2 bg-slate-950/90 px-3 py-1 rounded-full border text-[11px] font-mono ${syncVisual.pillBorder}`}
              title={
                syncMeta.lastSyncedAt
                  ? `Última sincronización confirmada: ${new Date(syncMeta.lastSyncedAt).toLocaleString("es-PE")}`
                  : "Aún no se ha completado una sincronización con Google Drive"
              }
            >
              {syncVisual.dot}
              <span className={`${syncVisual.textClass} font-bold whitespace-nowrap tabular-nums`}>
                {syncVisual.label}
              </span>
              {formattedLastSync && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-400 tabular-nums whitespace-nowrap">
                    {formattedLastSync}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Controles de cuenta Google */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!authUser ? (
              <button
                type="button"
                disabled={isAuthenticating}
                onClick={() => onGoogleSignIn()}
                className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-900 text-xs font-bold inline-flex items-center gap-2 transition-all whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer shadow-sm active:scale-95"
                title={`Iniciar sesión con Google (${authorizedEmail}) para sincronizar con Drive y Sheets`}
              >
                {isAuthenticating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                ) : (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                )}
                <span>Conectar Google</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 px-2.5 py-1 rounded-full text-[11px] text-slate-300">
                  <ShieldCheck
                    className={`w-3.5 h-3.5 shrink-0 ${
                      hasWorkspaceAccess ? "text-emerald-400" : "text-amber-400"
                    }`}
                  />
                  <span className="truncate max-w-[185px] font-medium" title={authUser.email}>
                    {authUser.email}
                  </span>
                </div>

                {!hasWorkspaceAccess && (
                  <button
                    type="button"
                    disabled={isAuthenticating}
                    onClick={() => onGoogleSignIn({ forceConsent: false })}
                    className="h-8 px-3 rounded-lg bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 text-[11px] font-black uppercase inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer shadow-sm active:scale-95"
                    title="Renovar permiso temporal de Google Drive y Sheets"
                  >
                    {isAuthenticating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Cloud className="w-3.5 h-3.5" />
                    )}
                    <span>Autorizar Drive</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onGoogleLogout}
                  className="h-8 w-8 rounded-lg border border-slate-700 bg-slate-800 hover:bg-rose-600 hover:border-rose-500 text-slate-300 hover:text-white inline-flex items-center justify-center transition-all shrink-0 cursor-pointer"
                  title="Cerrar sesión de Google"
                  aria-label="Cerrar sesión de Google"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Fila 2: Agrupación funcional (Almacenamiento | Sincronización | Historial | Herramientas) */}
        <div className="px-4 sm:px-5 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Izquierda: Almacenamiento + Sincronización */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Grupo 1: Almacenamiento (con colores contextuales originales) */}
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-400 text-[11px] hidden sm:inline">
                Modo:
              </span>
              <div
                className="inline-flex items-center bg-slate-950 p-1 rounded-lg border border-slate-800"
                role="group"
                aria-label="Modo de almacenamiento"
              >
                <button
                  type="button"
                  onClick={() => onChangeDbSource("gdrive")}
                  className={`h-7 px-2.5 rounded text-[11px] font-bold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    dbSource === "gdrive"
                      ? "bg-cyan-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                  title="Almacenamiento principal en Google Drive e índice en Google Sheets"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Drive + Sheets</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeDbSource("offline")}
                  className={`h-7 px-2.5 rounded text-[11px] font-bold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    dbSource === "offline"
                      ? "bg-amber-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                  title="Guardar solo en este navegador"
                >
                  <WifiOff className="w-3 h-3" />
                  <span>Local</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeDbSource("firebase")}
                  className={`h-7 px-2.5 rounded text-[11px] font-bold transition-all whitespace-nowrap cursor-pointer ${
                    dbSource === "firebase"
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                  title="Acceso al canal legado Firestore"
                >
                  Firestore
                </button>
              </div>
            </div>

            {/* Grupo 2: Sincronización */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onSyncNow}
                disabled={loading || syncStatus === "syncing"}
                className="h-8 px-3 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 text-[11px] font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer active:scale-95"
                title="Sincronizar cotizaciones, clientes y papelera con Google Drive y Sheets"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncStatus === "syncing" ? "animate-spin" : ""}`}
                />
                <span className="tabular-nums">
                  Sincronizar{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ""}
                </span>
              </button>

              {syncMeta.driveFolderUrl && (
                <a
                  href={syncMeta.driveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-2.5 rounded-lg border border-sky-500/35 bg-sky-600/15 hover:bg-sky-600/25 text-sky-300 hover:text-sky-200 text-[11px] font-bold inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0"
                  title="Abrir carpeta ONE Estudio Gráfico - Cotizaciones en Google Drive"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Drive</span>
                </a>
              )}

              {syncMeta.spreadsheetUrl && (
                <a
                  href={syncMeta.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-2.5 rounded-lg border border-emerald-500/35 bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-300 hover:text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0"
                  title="Abrir hoja índice de cotizaciones en Google Sheets"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Sheets</span>
                </a>
              )}
            </div>
          </div>

          {/* Derecha: Nueva cotización + Historial / Directorio / Papelera + Herramientas */}
          <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
            <a
              href={newQuoteTabUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onNewQuoteTabClick}
              className="h-8 px-3 rounded-lg bg-[#22C2DC] hover:bg-[#1cb0c8] text-[#10273F] text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm active:scale-95"
              title="Abrir una nueva cotización vacía en otra pestaña sin perder el trabajo actual"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
              <span>Nueva cotización</span>
            </a>

            {/* Grupo 3: Navegación de registros */}
            <button
              type="button"
              onClick={onOpenHistory}
              className="h-8 px-2.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-95"
              title="Abrir Historial de Cotizaciones"
            >
              <History className="w-3.5 h-3.5 text-[#2CB1C9]" />
              <span>Historial</span>
              {historyCount > 0 && (
                <span className="bg-[#2CB1C9] text-[#040D16] text-[10px] font-black px-1.5 py-0.2 rounded-full tabular-nums leading-tight">
                  {historyCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenDirectory}
              className="h-8 px-2.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-95"
              title="Abrir Directorio de Clientes"
            >
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              <span>Clientes</span>
              {clientsCount > 0 && (
                <span className="bg-slate-700 text-cyan-300 text-[10px] font-bold px-1.5 py-0.2 rounded-full tabular-nums leading-tight">
                  {clientsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenTrash}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-95 ${
                trashedTotalCount > 0
                  ? "border-rose-500/40 bg-rose-950/50 hover:bg-rose-900/60 text-rose-200"
                  : "border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
              }`}
              title="Abrir Papelera de Cotizaciones y Clientes"
            >
              <Trash2 className={`w-3.5 h-3.5 ${trashedTotalCount > 0 ? "text-rose-400" : "text-slate-400"}`} />
              <span className="hidden sm:inline">Papelera</span>
              {trashedTotalCount > 0 && (
                <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full tabular-nums leading-tight">
                  {trashedTotalCount}
                </span>
              )}
            </button>

            {/* Grupo 4: Herramientas */}
            <div className="relative" ref={toolsRef}>
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                aria-expanded={toolsOpen}
                aria-haspopup="menu"
                className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  toolsOpen
                    ? "border-[#2CB1C9] bg-[#040D16] text-[#2CB1C9]"
                    : "border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white"
                }`}
                title="Herramientas de respaldo, migración y configuración"
              >
                <Wrench className="w-3.5 h-3.5 text-[#2CB1C9]" />
                <span>Herramientas</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                    toolsOpen ? "rotate-180 text-[#2CB1C9]" : ""
                  }`}
                />
              </button>

              {toolsOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white text-slate-800 border border-slate-200 shadow-xl py-1.5 z-50"
                >
                  <div className="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Sincronización y migración
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isRebuildingSheets}
                    onClick={() => {
                      setToolsOpen(false);
                      onRebuildSheets();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-cyan-50/70 hover:text-slate-900 flex items-center gap-2.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Table2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      {isRebuildingSheets ? "Reconstruyendo Sheets..." : "Reconstruir índice Sheets"}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenMigration();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-cyan-50/70 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5 text-[#2CB1C9] shrink-0" />
                    <span>Migrar datos a Drive</span>
                  </button>

                  <div className="my-1.5 border-t border-slate-100" />
                  <div className="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Respaldos y reportes
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onExportBackupJson();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    <span>Respaldo JSON</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      importInputRef.current?.click();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Restaurar JSON</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onExportCsv();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Excel (CSV)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onCapturePng();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-cyan-50/70 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#22C2DC] shrink-0" />
                    <span>Exportar imagen PNG</span>
                  </button>

                  <div className="my-1.5 border-t border-slate-100" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-bold text-[#040D16] hover:bg-cyan-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#2CB1C9] shrink-0" />
                    <span>Configuración y apariencia</span>
                  </button>
                </div>
              )}

              {/* Input oculto para importar respaldo JSON */}
              <input
                ref={importInputRef}
                type="file"
                accept=".json"
                onChange={onImportBackupJson}
                className="hidden"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        {/* Avisos contextuales reales (errores / advertencias) */}
        {(authError || syncErrorDetail || sheetsWarning) && (
          <div className="px-4 sm:px-5 pb-3 space-y-2 border-t border-slate-800 pt-2.5">
            {authError && (
              <div className="bg-rose-950/70 border border-rose-500/40 text-rose-100 rounded-lg px-3 py-2 flex items-start justify-between gap-2 text-xs">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
                <button
                  type="button"
                  onClick={onDismissAuthError}
                  aria-label="Cerrar aviso de autenticación"
                  className="text-rose-300 hover:text-white p-0.5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {syncErrorDetail && (
              <div className="bg-rose-950/70 border border-rose-500/40 text-rose-100 rounded-lg px-3 py-2 flex items-start justify-between gap-2 text-xs">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{syncErrorDetail}</span>
                </div>
                <button
                  type="button"
                  onClick={onDismissSyncError}
                  aria-label="Cerrar aviso de sincronización"
                  className="text-rose-300 hover:text-white p-0.5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {sheetsWarning && (
              <div className="bg-amber-950/60 border border-amber-500/40 text-amber-100 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-start gap-2 flex-1 min-w-0">
                  <Table2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>{sheetsWarning}</span>
                </div>
                <button
                  type="button"
                  disabled={isRebuildingSheets}
                  onClick={onRebuildSheets}
                  className="h-7 px-3 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] uppercase whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  Reconstruir Sheets
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
