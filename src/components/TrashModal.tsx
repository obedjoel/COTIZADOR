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

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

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
      className="no-print print:hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trash-modal-title"
    >
      <div className="bg-white w-full max-w-5xl h-[90vh] sm:h-[85vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Encabezado oscuro con ícono rose y pill contador */}
        <header className="bg-[#040D16] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-rose-500/20 text-rose-400 rounded-xl border border-rose-500/30 shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="trash-modal-title"
                  className="text-xs sm:text-sm font-black uppercase tracking-wider text-white"
                >
                  Papelera de Reciclaje
                </h2>
                <span className="text-[10px] font-black bg-rose-500 text-white px-2 py-0.5 rounded-full tabular-nums">
                  {totalCount} {totalCount === 1 ? "elemento" : "elementos"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 hidden sm:block">
                Restaura registros eliminados con todos sus datos o bórralos de forma definitiva.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {totalCount > 0 && (
              <button
                type="button"
                onClick={() => onEmptyTrash("all")}
                className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-extrabold uppercase rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
              >
                <Trash2 size={13} />
                <span>Vaciar Papelera</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar papelera"
              className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Pestañas y buscador */}
        <div className="bg-slate-100/80 border-b border-slate-200 px-4 sm:px-6 pt-2.5 pb-3.5 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200">
            <div className="flex items-center gap-5" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "quotes"}
                onClick={() => setActiveTab("quotes")}
                className={`inline-flex items-center gap-2 pb-2.5 text-xs font-extrabold uppercase tracking-wide border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === "quotes"
                    ? "border-[#2CB1C9] text-[#040D16]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <FileText size={14} className={activeTab === "quotes" ? "text-[#2CB1C9]" : ""} />
                <span>Cotizaciones</span>
                <span className="bg-slate-200 text-slate-700 text-[10px] font-black px-1.5 py-0.2 rounded-full tabular-nums">
                  {quotesCount}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "clients"}
                onClick={() => setActiveTab("clients")}
                className={`inline-flex items-center gap-2 pb-2.5 text-xs font-extrabold uppercase tracking-wide border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === "clients"
                    ? "border-[#2CB1C9] text-[#040D16]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Users size={14} className={activeTab === "clients" ? "text-[#2CB1C9]" : ""} />
                <span>Clientes</span>
                <span className="bg-slate-200 text-slate-700 text-[10px] font-black px-1.5 py-0.2 rounded-full tabular-nums">
                  {clientsCount}
                </span>
              </button>
            </div>

            {currentTotal > 0 && (
              <button
                type="button"
                onClick={() =>
                  onEmptyTrash(activeTab === "quotes" ? "quotes" : "clients")
                }
                className="pb-2 text-xs font-bold text-rose-600 hover:text-rose-800 transition-colors whitespace-nowrap hidden sm:inline-block cursor-pointer"
              >
                Vaciar {activeTab === "quotes" ? "cotizaciones" : "clientes"}
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#2CB1C9] pointer-events-none"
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
                className="w-full pl-9 pr-9 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 font-medium focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/25 shadow-2xs"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Limpiar búsqueda en papelera"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-slate-600 shrink-0">
              <span className="font-bold tabular-nums">
                {query.trim()
                  ? `${currentMatches} de ${currentTotal}`
                  : `${currentTotal} ${currentTotal === 1 ? "registro" : "registros"}`}
              </span>
              {query.trim() && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="inline-flex items-center gap-1 font-extrabold text-[#2CB1C9] hover:text-[#040D16] whitespace-nowrap cursor-pointer"
                >
                  <FilterX size={13} />
                  Limpiar
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Lista */}
        <div className="flex-1 overflow-y-auto bg-white">
          {activeTab === "quotes" ? (
            quotesCount === 0 ? (
              <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
                <Trash2 size={28} className="text-slate-300 mb-3" />
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  No hay cotizaciones en la papelera
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Las cotizaciones que elimines desde el historial aparecerán aquí para poder restaurarlas.
                </p>
              </div>
            ) : filteredQuotes.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
                <Search size={26} className="text-slate-300 mb-3" />
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Sin coincidencias en cotizaciones eliminadas
                </h3>
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-[#2CB1C9] text-slate-950 cursor-pointer"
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
                      className="px-4 sm:px-6 py-4 hover:bg-rose-50/25 transition-colors"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-baseline gap-2.5 flex-wrap">
                            <span className="text-sm font-black text-[#2CB1C9] tabular-nums">
                              {q.id}
                            </span>
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {q.cliente?.nombre || "Sin cliente"}
                            </span>
                            {q.cliente?.ruc && (
                              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                                RUC {q.cliente.ruc}
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap">
                            <span className="truncate font-medium">
                              {q.proyecto || "Sin referencia de proyecto"}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="font-extrabold text-slate-900 tabular-nums">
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

                          <div className="text-[11px] font-semibold text-rose-600/90 tabular-nums">
                            Eliminada el {formatDeletionDate(entry.deletedAt)}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end">
                          <button
                            type="button"
                            onClick={() => onRestoreQuote(entry.id)}
                            className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-extrabold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-xs active:scale-95"
                          >
                            <RotateCcw size={13} />
                            Restaurar
                          </button>

                          <button
                            type="button"
                            onClick={() => onPermanentDeleteQuote(entry)}
                            className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-bold rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white transition-all whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Trash2 size={13} />
                            Eliminar definitivo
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
              <Users size={28} className="text-slate-300 mb-3" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                No hay clientes en la papelera
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Los clientes eliminados del directorio se conservan aquí sin afectar ninguna cotización histórica.
              </p>
            </div>
          ) : filteredClients.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
              <Search size={26} className="text-slate-300 mb-3" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                Sin coincidencias en clientes eliminados
              </h3>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-[#2CB1C9] text-slate-950 cursor-pointer"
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
                    className="px-4 sm:px-6 py-4 hover:bg-rose-50/25 transition-colors"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-baseline gap-2.5 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {c.nombre}
                          </span>
                          {c.ruc && (
                            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                              RUC {c.ruc}
                            </span>
                          )}
                        </div>

                        {(c.contacto || c.telefono) && (
                          <div className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium">{c.contacto || "Sin contacto"}</span>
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

                        <div className="text-[11px] font-semibold text-rose-600/90 tabular-nums">
                          Eliminado el {formatDeletionDate(entry.deletedAt)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end">
                        <button
                          type="button"
                          onClick={() => onRestoreClient(entry.id)}
                          className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-extrabold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-xs active:scale-95"
                        >
                          <RotateCcw size={13} />
                          Restaurar
                        </button>

                        <button
                          type="button"
                          onClick={() => onPermanentDeleteClient(entry)}
                          className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-bold rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white transition-all whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Trash2 size={13} />
                          Eliminar definitivo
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
        <footer className="bg-slate-100 border-t border-slate-200 px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <AlertTriangle size={14} className="text-amber-500 shrink-0" />
            <span>
              Los elementos se conservan indefinidamente hasta su eliminación definitiva. Eliminar clientes no afecta cotizaciones históricas.
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 text-xs font-extrabold uppercase tracking-wider rounded-lg bg-slate-800 hover:bg-slate-900 text-white transition-colors whitespace-nowrap shrink-0 self-end sm:self-auto cursor-pointer"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
};
