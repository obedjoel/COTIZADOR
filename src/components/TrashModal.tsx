import React, { useEffect, useMemo, useState } from "react";
import {
  Search,
  X,
  RotateCcw,
  Trash2,
  FileText,
  Users,
  FilterX,
  AlertTriangle,
} from "lucide-react";
import { TrashedClient, TrashedQuote } from "../types";
import {
  filterTrashedClients,
  filterTrashedQuotes,
  formatDeletionDate,
} from "../searchUtils";

export type TrashTab = "quotes" | "clients";

interface TrashModalProps {
  isOpen: boolean;
  initialTab?: TrashTab;
  onClose: () => void;
  trashedQuotes: Record<string, TrashedQuote>;
  trashedClients: Record<string, TrashedClient>;
  onRestoreQuote: (id: string) => void;
  onPermanentDeleteQuote: (entry: TrashedQuote) => void;
  onRestoreClient: (id: string) => void;
  onPermanentDeleteClient: (entry: TrashedClient) => void;
  onEmptyTrash: (scope: "all" | "quotes" | "clients") => void;
  formatCurrency: (val: number, symbol?: string) => string;
}

export const TrashModal: React.FC<TrashModalProps> = ({
  isOpen,
  initialTab = "quotes",
  onClose,
  trashedQuotes,
  trashedClients,
  onRestoreQuote,
  onPermanentDeleteQuote,
  onRestoreClient,
  onPermanentDeleteClient,
  onEmptyTrash,
  formatCurrency,
}) => {
  const [activeTab, setActiveTab] = useState<TrashTab>(initialTab);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const quotesCount = Object.keys(trashedQuotes || {}).length;
  const clientsCount = Object.keys(trashedClients || {}).length;
  const totalCount = quotesCount + clientsCount;

  const filteredQuotes = useMemo(
    () => filterTrashedQuotes(trashedQuotes, query),
    [trashedQuotes, query]
  );

  const filteredClients = useMemo(
    () => filterTrashedClients(trashedClients, query),
    [trashedClients, query]
  );

  if (!isOpen) return null;

  const currentTotal = activeTab === "quotes" ? quotesCount : clientsCount;
  const currentMatches =
    activeTab === "quotes" ? filteredQuotes.length : filteredClients.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trash-modal-title"
    >
      <div className="bg-white w-full max-w-5xl h-[90vh] sm:h-[85vh] rounded-lg border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <header className="bg-[#040D16] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h2
                id="trash-modal-title"
                className="text-base sm:text-lg font-bold tracking-tight text-white"
              >
                Papelera
              </h2>
              <span className="text-xs font-medium text-slate-400 tabular-nums">
                {totalCount} {totalCount === 1 ? "elemento" : "elementos"}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 hidden sm:block">
              Restaura registros eliminados o bórralos de forma definitiva.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {totalCount > 0 && (
              <button
                type="button"
                onClick={() => onEmptyTrash("all")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-red-400/40 bg-red-950/40 hover:bg-red-900/60 text-red-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Vaciar papelera</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar papelera"
              className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Category Tabs + Search */}
        <div className="bg-slate-50/70 border-b border-slate-200 px-4 sm:px-6 pt-2 pb-3.5 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200">
            <div className="flex items-center gap-5" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "quotes"}
                onClick={() => setActiveTab("quotes")}
                className={`inline-flex items-center gap-2 pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === "quotes"
                    ? "border-[#2CB1C9] text-[#040D16]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <FileText size={14} />
                <span>Cotizaciones</span>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  ({quotesCount})
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "clients"}
                onClick={() => setActiveTab("clients")}
                className={`inline-flex items-center gap-2 pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === "clients"
                    ? "border-[#2CB1C9] text-[#040D16]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Users size={14} />
                <span>Clientes</span>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  ({clientsCount})
                </span>
              </button>
            </div>

            {currentTotal > 0 && (
              <button
                type="button"
                onClick={() =>
                  onEmptyTrash(activeTab === "quotes" ? "quotes" : "clients")
                }
                className="pb-2 text-xs font-medium text-red-700 hover:text-red-800 transition-colors whitespace-nowrap hidden sm:inline-block cursor-pointer"
              >
                Vaciar {activeTab === "quotes" ? "cotizaciones" : "clientes"}
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  activeTab === "quotes"
                    ? "Buscar por número de cotización, cliente, RUC o proyecto..."
                    : "Buscar cliente eliminado por razón social, RUC o contacto..."
                }
                aria-label="Buscar en la papelera"
                className="w-full pl-9 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Limpiar búsqueda en papelera"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-slate-600 shrink-0">
              <span className="font-medium tabular-nums">
                {query.trim()
                  ? `${currentMatches} de ${currentTotal}`
                  : `${currentTotal} ${currentTotal === 1 ? "registro" : "registros"}`}
              </span>
              {query.trim() && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="inline-flex items-center gap-1 font-medium text-[#1b8ea3] hover:text-[#040D16] whitespace-nowrap cursor-pointer"
                >
                  <FilterX size={13} />
                  Limpiar
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto bg-white">
          {activeTab === "quotes" ? (
            quotesCount === 0 ? (
              <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
                <Trash2 size={26} className="text-slate-300 mb-3" />
                <h3 className="text-sm font-semibold text-slate-800">
                  No hay cotizaciones en la papelera
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Las cotizaciones que elimines desde el historial aparecerán aquí para poder restaurarlas.
                </p>
              </div>
            ) : filteredQuotes.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
                <Search size={24} className="text-slate-300 mb-3" />
                <h3 className="text-sm font-semibold text-slate-800">
                  Sin coincidencias en cotizaciones eliminadas
                </h3>
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                >
                  <FilterX size={13} />
                  Limpiar búsqueda
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200">
                {filteredQuotes.map((entry) => {
                  const q = entry.quote;
                  return (
                    <li
                      key={entry.id}
                      className="px-4 sm:px-6 py-4 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-baseline gap-2.5 flex-wrap">
                            <span className="text-sm font-bold text-[#040D16] tabular-nums">
                              {q.id}
                            </span>
                            <span className="text-sm font-semibold text-slate-800 truncate">
                              {q.cliente?.nombre || "Sin cliente"}
                            </span>
                            {q.cliente?.ruc && (
                              <span className="text-xs text-slate-500 tabular-nums">
                                RUC {q.cliente.ruc}
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap">
                            <span className="truncate">
                              {q.proyecto || "Sin referencia de proyecto"}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="font-semibold text-slate-800 tabular-nums">
                              {formatCurrency(q.total || 0, q.moneda || "S/")}
                            </span>
                            {q.fecha && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="text-slate-500 tabular-nums">
                                  Emitida {q.fecha}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="text-[11px] font-medium text-slate-500 tabular-nums">
                            Eliminada el {formatDeletionDate(entry.deletedAt)}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 justify-end">
                          <button
                            type="button"
                            onClick={() => onRestoreQuote(entry.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[#2CB1C9]/50 bg-[#2CB1C9]/10 hover:bg-[#2CB1C9] text-[#0b687a] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <RotateCcw size={13} />
                            Restaurar
                          </button>

                          <button
                            type="button"
                            onClick={() => onPermanentDeleteQuote(entry)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-red-200 bg-white hover:bg-red-50 text-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Trash2 size={13} />
                            Eliminar definitivamente
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          ) : clientsCount === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
              <Users size={26} className="text-slate-300 mb-3" />
              <h3 className="text-sm font-semibold text-slate-800">
                No hay clientes en la papelera
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Los clientes eliminados del directorio se conservan aquí sin afectar ninguna cotización histórica.
              </p>
            </div>
          ) : filteredClients.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
              <Search size={24} className="text-slate-300 mb-3" />
              <h3 className="text-sm font-semibold text-slate-800">
                Sin coincidencias en clientes eliminados
              </h3>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              >
                <FilterX size={13} />
                Limpiar búsqueda
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {filteredClients.map((entry) => {
                const c = entry.client;
                return (
                  <li
                    key={entry.id}
                    className="px-4 sm:px-6 py-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-baseline gap-2.5 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {c.nombre}
                          </span>
                          {c.ruc && (
                            <span className="text-xs text-slate-500 tabular-nums">
                              RUC {c.ruc}
                            </span>
                          )}
                        </div>

                        {(c.contacto || c.telefono) && (
                          <div className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap">
                            <span>{c.contacto || "Sin contacto"}</span>
                            {c.telefono && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="tabular-nums text-slate-500">
                                  {c.telefono}
                                </span>
                              </>
                            )}
                          </div>
                        )}

                        <div className="text-[11px] font-medium text-slate-500 tabular-nums">
                          Eliminado el {formatDeletionDate(entry.deletedAt)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 justify-end">
                        <button
                          type="button"
                          onClick={() => onRestoreClient(entry.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[#2CB1C9]/50 bg-[#2CB1C9]/10 hover:bg-[#2CB1C9] text-[#0b687a] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <RotateCcw size={13} />
                          Restaurar
                        </button>

                        <button
                          type="button"
                          onClick={() => onPermanentDeleteClient(entry)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-red-200 bg-white hover:bg-red-50 text-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Trash2 size={13} />
                          Eliminar definitivamente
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
        <footer className="bg-slate-50 border-t border-slate-200 px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <AlertTriangle size={13} className="text-slate-400 shrink-0" />
            <span>
              Los elementos se conservan indefinidamente hasta su eliminación definitiva. Eliminar clientes no afecta cotizaciones históricas.
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 transition-colors whitespace-nowrap shrink-0 self-end sm:self-auto cursor-pointer"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
};
