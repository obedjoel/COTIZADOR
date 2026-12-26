import React, { useEffect, useMemo, useState } from "react";
import {
  Search,
  X,
  RefreshCw,
  Trash2,
  Copy,
  Eye,
  FileDown,
  FolderOpen,
  ExternalLink,
  Calendar,
  FilterX,
  FileText,
  History,
} from "lucide-react";
import { Cotizacion, SyncStatus } from "../types";
import {
  filterAndSortQuotations,
  getMatchingItemSnippet,
  HistoryStatusFilter,
} from "../searchUtils";

interface HistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  quotations: Cotizacion[];
  isLoading: boolean;
  syncStatus: SyncStatus;
  pendingSyncCount: number;
  trashedQuotesCount: number;
  onSyncNow: () => void;
  onOpenTrash: () => void;
  onOpenQuote: (quote: Cotizacion) => void;
  onCloneQuote: (quote: Cotizacion) => void;
  onPreviewPdf: (quote: Cotizacion) => void;
  onDownloadPdf: (quote: Cotizacion) => void;
  onTrashQuote: (quote: Cotizacion) => void;
  formatCurrency: (val: number, symbol?: string) => string;
}

const STATUS_TABS: Array<{
  value: HistoryStatusFilter;
  label: string;
  activeClass: string;
}> = [
  { value: "todas", label: "Todas", activeClass: "bg-[#040D16] text-[#2CB1C9]" },
  { value: "pendiente", label: "Pendiente", activeClass: "bg-amber-500 text-white" },
  { value: "aprobada", label: "Aprobada", activeClass: "bg-emerald-600 text-white" },
  { value: "rechazada", label: "Rechazada", activeClass: "bg-rose-600 text-white" },
];

export const HistoryModal: React.FC<HistoryModalProps> = ({
  isOpen,
  onClose,
  quotations,
  isLoading,
  syncStatus,
  pendingSyncCount,
  trashedQuotesCount,
  onSyncNow,
  onOpenTrash,
  onOpenQuote,
  onCloneQuote,
  onPreviewPdf,
  onDownloadPdf,
  onTrashQuote,
  formatCurrency,
}) => {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<HistoryStatusFilter>("todas");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const hasActiveFilters = Boolean(
    query.trim() || statusFilter !== "todas" || dateFrom || dateTo
  );

  const filteredQuotes = useMemo(
    () =>
      filterAndSortQuotations(quotations, {
        query,
        status: statusFilter,
        dateFrom,
        dateTo,
      }),
    [quotations, query, statusFilter, dateFrom, dateTo]
  );

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("todas");
    setDateFrom("");
    setDateTo("");
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const statusMeta = (status?: string) => {
    if (status === "aprobada") {
      return {
        label: "Aprobada",
        pillClass: "bg-emerald-100 text-emerald-800 border border-emerald-200",
        dotClass: "bg-emerald-500",
      };
    }
    if (status === "rechazada") {
      return {
        label: "Rechazada",
        pillClass: "bg-rose-100 text-rose-800 border border-rose-200",
        dotClass: "bg-rose-500",
      };
    }
    return {
      label: "Pendiente",
      pillClass: "bg-amber-100 text-amber-800 border border-amber-200",
      dotClass: "bg-amber-500",
    };
  };

  const syncLabel = (q: Cotizacion) => {
    if (q.syncState === "pending") {
      return { text: "Pendiente de sync", className: "bg-amber-50 text-amber-700 border-amber-200" };
    }
    if (q.syncState === "error") {
      return { text: "Error de sync", className: "bg-rose-50 text-rose-700 border-rose-200" };
    }
    return null;
  };

  return (
    <div
      className="no-print print:hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
    >
      <div className="bg-white w-full max-w-6xl h-[92vh] sm:h-[88vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Encabezado original oscuro con ícono cian y pill contador */}
        <header className="bg-[#040D16] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-[#2CB1C9]/20 text-[#2CB1C9] rounded-xl border border-[#2CB1C9]/30 shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="history-modal-title"
                  className="text-xs sm:text-sm font-black uppercase tracking-wider text-white"
                >
                  Historial de Cotizaciones
                </h2>
                <span className="text-[10px] font-black bg-[#2CB1C9] text-[#040D16] px-2 py-0.5 rounded-full tabular-nums">
                  {quotations.length} {quotations.length === 1 ? "registro" : "registros"}
                </span>
                {pendingSyncCount > 0 && (
                  <span className="text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full tabular-nums">
                    {pendingSyncCount} pendiente{pendingSyncCount > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 hidden sm:block">
                Busca, filtra y gestiona todas tus cotizaciones en tiempo real.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSyncNow}
              disabled={syncStatus === "syncing"}
              className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-bold rounded-lg border border-cyan-500/40 bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 disabled:opacity-50 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              title="Sincronizar con Google Drive y Sheets"
            >
              <RefreshCw
                size={13}
                className={syncStatus === "syncing" ? "animate-spin" : ""}
              />
              <span className="hidden sm:inline">
                {syncStatus === "syncing" ? "Sincronizando..." : "Sincronizar"}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenTrash}
              className={`h-8 inline-flex items-center gap-1.5 px-3 text-xs font-bold rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                trashedQuotesCount > 0
                  ? "border-rose-500/40 bg-rose-950/50 hover:bg-rose-900/60 text-rose-200"
                  : "border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300"
              }`}
              title="Abrir Papelera de cotizaciones"
            >
              <Trash2 size={13} className={trashedQuotesCount > 0 ? "text-rose-400" : "text-slate-400"} />
              <span className="hidden sm:inline">Papelera</span>
              {trashedQuotesCount > 0 && (
                <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full tabular-nums">
                  {trashedQuotesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar historial"
              className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Buscador avanzado y filtros */}
        <div className="bg-slate-100/80 border-b border-slate-200 px-4 sm:px-6 py-3.5 space-y-3 shrink-0">
          <div className="relative">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#2CB1C9] pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por cliente, RUC, número, proyecto, fecha (día, mes o año) o producto/servicio..."
              aria-label="Buscar en historial de cotizaciones"
              className="w-full pl-10 pr-10 py-2.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 font-medium focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/25 transition-all shadow-2xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Limpiar texto de búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Filtros de estado con diferenciación cromática */}
              <div
                className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-1 shadow-2xs gap-0.5"
                role="group"
                aria-label="Filtrar por estado comercial"
              >
                {STATUS_TABS.map((tab) => {
                  const active = statusFilter === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      onClick={() => setStatusFilter(tab.value)}
                      className={`px-2.5 py-1 text-[11px] font-extrabold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? `${tab.activeClass} shadow-xs`
                          : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Rango de fechas */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                <Calendar size={13} className="text-[#2CB1C9] hidden sm:block" />
                <label className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1 shadow-2xs">
                  <span className="text-slate-400 text-[10px] font-extrabold uppercase">Desde</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    aria-label="Fecha desde"
                    className="text-xs font-semibold text-slate-700 bg-transparent focus:outline-none tabular-nums"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1 shadow-2xs">
                  <span className="text-slate-400 text-[10px] font-extrabold uppercase">Hasta</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    aria-label="Fecha hasta"
                    className="text-xs font-semibold text-slate-700 bg-transparent focus:outline-none tabular-nums"
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between lg:justify-end gap-3 text-xs">
              <span className="text-slate-600 font-bold tabular-nums">
                {hasActiveFilters
                  ? `${filteredQuotes.length} ${filteredQuotes.length === 1 ? "coincidencia" : "coincidencias"} de ${quotations.length}`
                  : `${quotations.length} ${quotations.length === 1 ? "cotización" : "cotizaciones"}`}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[#2CB1C9] hover:text-[#040D16] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FilterX size={13} />
                  Limpiar búsqueda
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Cabecera de columnas escritorio */}
        {!isLoading && filteredQuotes.length > 0 && (
          <div className="hidden md:grid md:grid-cols-[160px_minmax(0,1fr)_110px_130px_270px] gap-4 px-6 py-2.5 bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 shrink-0">
            <div>Número y fecha</div>
            <div>Cliente y proyecto</div>
            <div>Estado</div>
            <div className="text-right">Importe</div>
            <div className="text-right">Acciones</div>
          </div>
        )}

        {/* Lista con desplazamiento */}
        <div className="flex-1 overflow-y-auto bg-slate-50/40">
          {isLoading ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center">
              <RefreshCw size={26} className="animate-spin text-[#2CB1C9] mb-3" />
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Cargando base de datos...
              </p>
            </div>
          ) : quotations.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
              <FileText size={30} className="text-slate-300 mb-3" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                No hay cotizaciones guardadas
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Guarda tu primera cotización desde el editor para consultarla aquí y sincronizarla entre dispositivos.
              </p>
            </div>
          ) : filteredQuotes.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-md mx-auto">
              <Search size={28} className="text-slate-300 mb-3" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                Sin coincidencias para tu búsqueda
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Prueba con otro término (cliente, RUC, fecha, número o nombre de producto) o ajusta los filtros aplicados.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 transition-colors cursor-pointer shadow-xs"
              >
                <FilterX size={14} />
                Restablecer filtros ({quotations.length})
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 bg-white">
              {filteredQuotes.map((q) => {
                const st = statusMeta(q.status);
                const syncInfo = syncLabel(q);
                const matchedItem = getMatchingItemSnippet(q, query);
                const itemCount = Array.isArray(q.items) ? q.items.length : 0;

                return (
                  <li
                    key={q.id}
                    className="px-4 sm:px-6 py-3.5 hover:bg-cyan-50/35 transition-colors group"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-[160px_minmax(0,1fr)_110px_130px_270px] gap-2.5 md:gap-4 md:items-center">
                      {/* 1. Número y fecha */}
                      <div className="flex items-baseline justify-between md:block min-w-0">
                        <div className="font-black text-sm text-[#2CB1C9] tabular-nums truncate">
                          {q.id}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums md:mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-semibold">
                            {q.fecha || "Sin fecha"}
                          </span>
                          {syncInfo && (
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${syncInfo.className}`}>
                              {syncInfo.text}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 2. Cliente, RUC, proyecto y coincidencia */}
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {q.cliente?.nombre || "Sin cliente especificado"}
                          </span>
                          {q.cliente?.ruc && (
                            <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                              RUC {q.cliente.ruc}
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="truncate max-w-full font-medium">
                            {q.proyecto || "Sin referencia de proyecto"}
                          </span>
                          {q.cliente?.contacto && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="text-slate-500 truncate">
                                {q.cliente.contacto}
                              </span>
                            </>
                          )}
                          <span className="text-slate-300">·</span>
                          <span className="text-[#17879c] font-bold tabular-nums shrink-0">
                            {itemCount} {itemCount === 1 ? "ítem" : "ítems"}
                          </span>
                        </div>

                        {matchedItem && (
                          <div className="text-[11px] font-semibold text-cyan-800 bg-cyan-50 border border-cyan-200/80 rounded px-2 py-0.5 mt-1 inline-block max-w-full truncate">
                            Ítem: {matchedItem}
                          </div>
                        )}
                      </div>

                      {/* 3 & 4. Estado + Importe */}
                      <div className="flex items-center justify-between md:contents pt-1.5 md:pt-0 border-t border-slate-100 md:border-0">
                        <div>
                          <span
                            className={`inline-flex items-center gap-1.5 text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full ${st.pillClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                            {st.label}
                          </span>
                        </div>
                        <div className="text-sm font-black text-[#040D16] tabular-nums md:text-right">
                          {formatCurrency(q.total || 0, q.moneda || "S/")}
                        </div>
                      </div>

                      {/* 5. Acciones diferenciadas cromáticamente */}
                      <div className="flex items-center justify-end gap-1.5 pt-1 md:pt-0">
                        <button
                          type="button"
                          onClick={() => onOpenQuote(q)}
                          className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-extrabold rounded-lg border border-[#2CB1C9] bg-[#040D16] hover:bg-black text-[#2CB1C9] transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-95"
                          title="Abrir y editar cotización"
                        >
                          <FolderOpen size={13} />
                          <span>Abrir</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onCloneQuote(q)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-cyan-200 bg-cyan-50/70 hover:bg-cyan-100 text-cyan-700 hover:text-cyan-900 transition-all shrink-0 cursor-pointer"
                          title="Clonar como nueva cotización"
                          aria-label={`Clonar cotización ${q.id}`}
                        >
                          <Copy size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => onPreviewPdf(q)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#22C2DC]/50 bg-[#10273F]/10 hover:bg-[#10273F] text-[#10273F] hover:text-[#22C2DC] transition-all shrink-0 cursor-pointer"
                          title="Vista previa del PDF sin modificar el editor"
                          aria-label={`Vista previa PDF de ${q.id}`}
                        >
                          <Eye size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDownloadPdf(q)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-600 text-emerald-700 hover:text-white transition-all shrink-0 cursor-pointer"
                          title="Descargar PDF directamente"
                          aria-label={`Descargar PDF de ${q.id}`}
                        >
                          <FileDown size={14} />
                        </button>

                        {q.driveWebViewLink && (
                          <a
                            href={q.driveWebViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-sky-200 bg-sky-50/70 hover:bg-sky-100 text-sky-700 transition-all shrink-0"
                            title="Ver archivo en Google Drive"
                            aria-label={`Ver ${q.id} en Google Drive`}
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => onTrashQuote(q)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-rose-200/80 bg-rose-50/50 hover:bg-rose-600 text-rose-500 hover:text-white transition-all shrink-0 cursor-pointer"
                          title="Enviar a la papelera"
                          aria-label={`Enviar cotización ${q.id} a la papelera`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Pie */}
        <footer className="bg-slate-100 border-t border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0 text-xs text-slate-500">
          <span className="truncate font-medium">
            Ordenado por fecha de emisión (más recientes primero)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-extrabold uppercase tracking-wider text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
};
