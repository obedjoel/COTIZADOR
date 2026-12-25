import React, { useMemo, useState } from "react";
import {
  Search,
  X,
  RefreshCw,
  Trash2,
  Copy,
  FileDown,
  FolderOpen,
  ExternalLink,
  Calendar,
  FilterX,
  FileText,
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
  onDownloadPdf: (quote: Cotizacion) => void;
  onTrashQuote: (quote: Cotizacion) => void;
  formatCurrency: (val: number, symbol?: string) => string;
}

const STATUS_TABS: Array<{ value: HistoryStatusFilter; label: string }> = [
  { value: "todas", label: "Todas" },
  { value: "pendiente", label: "Pendiente" },
  { value: "aprobada", label: "Aprobada" },
  { value: "rechazada", label: "Rechazada" },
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

  if (!isOpen) return null;

  const statusMeta = (status?: string) => {
    if (status === "aprobada") {
      return { label: "Aprobada", className: "text-emerald-700" };
    }
    if (status === "rechazada") {
      return { label: "Rechazada", className: "text-red-700" };
    }
    return { label: "Pendiente", className: "text-amber-700" };
  };

  const syncLabel = (q: Cotizacion) => {
    if (q.syncState === "pending") {
      return { text: "Pendiente de sync", className: "text-amber-700" };
    }
    if (q.syncState === "error") {
      return { text: "Error de sync", className: "text-red-700" };
    }
    return null;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
    >
      <div className="bg-white w-full max-w-6xl h-[92vh] sm:h-[88vh] rounded-lg border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header — ONE Estudio Gráfico identity */}
        <header className="bg-[#040D16] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h2
                id="history-modal-title"
                className="text-base sm:text-lg font-bold tracking-tight text-white"
              >
                Historial de Cotizaciones
              </h2>
              <span className="text-xs font-medium text-slate-400 tabular-nums">
                {quotations.length}{" "}
                {quotations.length === 1 ? "registro" : "registros"}
                {pendingSyncCount > 0
                  ? ` · ${pendingSyncCount} pendiente${pendingSyncCount > 1 ? "s" : ""}`
                  : ""}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 hidden sm:block">
              Consulta, filtra y gestiona todas las cotizaciones almacenadas.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSyncNow}
              disabled={syncStatus === "syncing"}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Sincronizar con Google Drive y Sheets"
            >
              <RefreshCw
                size={13}
                className={syncStatus === "syncing" ? "animate-spin text-[#2CB1C9]" : "text-[#2CB1C9]"}
              />
              <span className="hidden sm:inline">
                {syncStatus === "syncing" ? "Sincronizando..." : "Sincronizar"}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenTrash}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Abrir Papelera de Cotizaciones"
            >
              <Trash2 size={13} className="text-slate-400" />
              <span className="hidden sm:inline">Papelera</span>
              {trashedQuotesCount > 0 && (
                <span className="text-[11px] font-semibold text-[#2CB1C9] tabular-nums">
                  ({trashedQuotesCount})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar historial"
              className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Search & Filters Toolbar */}
        <div className="bg-slate-50/70 border-b border-slate-200 px-4 sm:px-6 py-3.5 space-y-3 shrink-0">
          {/* Global real-time search input */}
          <div className="relative">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por cliente, RUC, número, proyecto, fecha (día, mes o año) o producto/servicio..."
              aria-label="Buscar en historial de cotizaciones"
              className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/20 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Limpiar texto de búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Secondary filters row: Status tabs + Date range + Counter & Reset */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Status segmented control */}
              <div
                className="inline-flex items-center bg-white border border-slate-200 rounded-md p-0.5"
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
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? "bg-[#040D16] text-white"
                          : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Date range inputs */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                <Calendar size={13} className="text-slate-400 hidden sm:block" />
                <label className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2 py-1">
                  <span className="text-slate-400 text-[11px] font-medium">Desde</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    aria-label="Fecha desde"
                    className="text-xs text-slate-700 bg-transparent focus:outline-none tabular-nums"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2 py-1">
                  <span className="text-slate-400 text-[11px] font-medium">Hasta</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    aria-label="Fecha hasta"
                    className="text-xs text-slate-700 bg-transparent focus:outline-none tabular-nums"
                  />
                </label>
              </div>
            </div>

            {/* Match count & clear button */}
            <div className="flex items-center justify-between lg:justify-end gap-3 text-xs">
              <span className="text-slate-600 font-medium tabular-nums">
                {hasActiveFilters
                  ? `${filteredQuotes.length} ${filteredQuotes.length === 1 ? "coincidencia" : "coincidencias"} de ${quotations.length}`
                  : `${quotations.length} ${quotations.length === 1 ? "cotización" : "cotizaciones"}`}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1b8ea3] hover:text-[#040D16] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FilterX size={13} />
                  Limpiar búsqueda
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Desktop Column Headers */}
        {!isLoading && filteredQuotes.length > 0 && (
          <div className="hidden md:grid md:grid-cols-[155px_minmax(0,1fr)_100px_125px_215px] gap-4 px-6 py-2 bg-white border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">
            <div>Número / Fecha</div>
            <div>Cliente / Proyecto</div>
            <div>Estado</div>
            <div className="text-right">Importe</div>
            <div className="text-right">Acciones</div>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto bg-white">
          {isLoading ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center">
              <RefreshCw size={22} className="animate-spin text-[#2CB1C9] mb-3" />
              <p className="text-sm font-medium text-slate-700">
                Cargando historial de cotizaciones...
              </p>
            </div>
          ) : quotations.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
              <FileText size={28} className="text-slate-300 mb-3" />
              <h3 className="text-sm font-semibold text-slate-800">
                Aún no hay cotizaciones guardadas
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Guarda tu primera cotización desde el editor para consultarla aquí y sincronizarla entre dispositivos.
              </p>
            </div>
          ) : filteredQuotes.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-md mx-auto">
              <Search size={26} className="text-slate-300 mb-3" />
              <h3 className="text-sm font-semibold text-slate-800">
                Sin coincidencias para tu búsqueda
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Prueba con otro término (cliente, RUC, fecha, número o nombre de producto) o ajusta los filtros aplicados.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 transition-colors cursor-pointer"
              >
                <FilterX size={14} />
                Restablecer filtros y ver todas ({quotations.length})
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {filteredQuotes.map((q) => {
                const st = statusMeta(q.status);
                const syncInfo = syncLabel(q);
                const matchedItem = getMatchingItemSnippet(q, query);
                const itemCount = Array.isArray(q.items) ? q.items.length : 0;

                return (
                  <li
                    key={q.id}
                    className="px-4 sm:px-6 py-3.5 hover:bg-slate-50/80 transition-colors"
                  >
                    {/* Responsive row: compact 5-column grid on md+, structured stack on mobile */}
                    <div className="grid grid-cols-1 md:grid-cols-[155px_minmax(0,1fr)_100px_125px_215px] gap-2.5 md:gap-4 md:items-center">
                      {/* 1. Number & Date */}
                      <div className="flex items-baseline justify-between md:block min-w-0">
                        <div className="font-semibold text-sm text-[#040D16] tabular-nums truncate">
                          {q.id}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums md:mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>{q.fecha || "Sin fecha"}</span>
                          {syncInfo && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className={`font-medium ${syncInfo.className}`}>
                                {syncInfo.text}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* 2. Client, RUC, Project & Item Match */}
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {q.cliente?.nombre || "Sin cliente especificado"}
                          </span>
                          {q.cliente?.ruc && (
                            <span className="text-xs text-slate-500 tabular-nums shrink-0">
                              RUC {q.cliente.ruc}
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="truncate max-w-full">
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
                          <span className="text-slate-400 tabular-nums shrink-0">
                            {itemCount} {itemCount === 1 ? "servicio" : "servicios"}
                          </span>
                        </div>

                        {matchedItem && (
                          <div className="text-[11px] text-[#177f93] mt-1 truncate">
                            Coincidencia en ítem: {matchedItem}
                          </div>
                        )}
                      </div>

                      {/* 3 & 4. Status + Total (side-by-side on mobile, separate cols on desktop) */}
                      <div className="flex items-center justify-between md:contents pt-1 md:pt-0 border-t border-slate-100 md:border-0">
                        <div className={`text-xs font-semibold ${st.className}`}>
                          {st.label}
                        </div>
                        <div className="text-sm font-bold text-[#040D16] tabular-nums md:text-right">
                          {formatCurrency(q.total || 0, q.moneda || "S/")}
                        </div>
                      </div>

                      {/* 5. Actions */}
                      <div className="flex items-center justify-end gap-1.5 pt-1 md:pt-0">
                        <button
                          type="button"
                          onClick={() => onOpenQuote(q)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#2CB1C9]/40 bg-[#2CB1C9]/10 hover:bg-[#2CB1C9] text-[#0b687a] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          title="Abrir y editar cotización"
                        >
                          <FolderOpen size={13} />
                          <span>Abrir</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onCloneQuote(q)}
                          className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors shrink-0 cursor-pointer"
                          title="Clonar como nueva cotización"
                          aria-label={`Clonar cotización ${q.id}`}
                        >
                          <Copy size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDownloadPdf(q)}
                          className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors shrink-0 cursor-pointer"
                          title="Descargar PDF"
                          aria-label={`Descargar PDF de ${q.id}`}
                        >
                          <FileDown size={14} />
                        </button>

                        {q.driveWebViewLink && (
                          <a
                            href={q.driveWebViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors shrink-0"
                            title="Ver archivo en Google Drive"
                            aria-label={`Ver ${q.id} en Google Drive`}
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => onTrashQuote(q)}
                          className="p-1.5 rounded border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-600 transition-colors shrink-0 cursor-pointer"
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

        {/* Footer */}
        <footer className="bg-slate-50 border-t border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0 text-xs text-slate-500">
          <span className="truncate">
            Ordenado por fecha de emisión (más recientes primero)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
};
