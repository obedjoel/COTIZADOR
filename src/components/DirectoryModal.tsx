import React, { useEffect, useMemo, useState } from "react";
import {
  Search,
  X,
  Plus,
  Pencil,
  Trash2,
  Check,
  Users,
  FilterX,
  Edit2,
} from "lucide-react";
import { ClientData } from "../types";
import { filterClients } from "../searchUtils";
import { getClientStableId } from "../syncService";

interface DirectoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  clients: ClientData[];
  trashedClientsCount: number;
  onSelectClient: (client: ClientData) => void;
  onSaveClient: (
    client: ClientData,
    originalClient?: ClientData | null
  ) => Promise<void> | void;
  onTrashClient: (client: ClientData) => void;
  onClearDirectory: () => void;
  onSeedExamples: () => void;
  onOpenTrash: () => void;
}

const EMPTY_FORM: ClientData = {
  nombre: "",
  ruc: "",
  contacto: "",
  telefono: "",
};

export const DirectoryModal: React.FC<DirectoryModalProps> = ({
  isOpen,
  onClose,
  clients,
  trashedClientsCount,
  onSelectClient,
  onSaveClient,
  onTrashClient,
  onClearDirectory,
  onSeedExamples,
  onOpenTrash,
}) => {
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingOriginal, setEditingOriginal] = useState<ClientData | null>(null);
  const [formData, setFormData] = useState<ClientData>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const filteredClients = useMemo(
    () => filterClients(clients, query),
    [clients, query]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const openAddForm = () => {
    setEditingOriginal(null);
    setFormData(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (client: ClientData) => {
    setEditingOriginal(client);
    setFormData({
      id: client.id,
      nombre: client.nombre || "",
      ruc: client.ruc || "",
      contacto: client.contacto || "",
      telefono: client.telefono || "",
      createdAt: client.createdAt,
      updatedAt: client.updatedAt,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingOriginal(null);
    setFormData(EMPTY_FORM);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nombre.trim()) {
      setFormError("Ingresa el nombre o razón social del cliente.");
      return;
    }
    setFormError(null);
    await onSaveClient(
      {
        ...formData,
        nombre: formData.nombre.trim(),
        ruc: (formData.ruc || "").trim(),
        contacto: (formData.contacto || "").trim(),
        telefono: (formData.telefono || "").trim(),
      },
      editingOriginal
    );
    closeForm();
  };

  return (
    <div
      className="no-print print:hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="directory-modal-title"
    >
      <div className="bg-white w-full max-w-4xl h-[90vh] sm:h-[85vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Encabezado original oscuro con ícono cian y pill contador */}
        <header className="bg-[#040D16] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-[#2CB1C9]/20 text-[#2CB1C9] rounded-xl border border-[#2CB1C9]/30 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="directory-modal-title"
                  className="text-xs sm:text-sm font-black uppercase tracking-wider text-white"
                >
                  Directorio de Clientes
                </h2>
                <span className="text-[10px] font-black bg-[#2CB1C9] text-[#040D16] px-2 py-0.5 rounded-full tabular-nums">
                  {clients.length} {clients.length === 1 ? "cliente" : "clientes"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 hidden sm:block">
                Elige un cliente para cargar automáticamente su Razón Social, RUC, contacto y teléfono.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={formOpen && !editingOriginal ? closeForm : openAddForm}
              className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-black rounded-lg bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm active:scale-95"
            >
              <Plus size={14} className="stroke-[3]" />
              <span>{formOpen && !editingOriginal ? "Cerrar formulario" : "Nuevo Cliente"}</span>
            </button>

            <button
              type="button"
              onClick={onOpenTrash}
              className={`h-8 inline-flex items-center gap-1.5 px-3 text-xs font-bold rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                trashedClientsCount > 0
                  ? "border-rose-500/40 bg-rose-950/50 hover:bg-rose-900/60 text-rose-200"
                  : "border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300"
              }`}
              title="Abrir Papelera de clientes"
            >
              <Trash2 size={13} className={trashedClientsCount > 0 ? "text-rose-400" : "text-slate-400"} />
              <span className="hidden sm:inline">Papelera</span>
              {trashedClientsCount > 0 && (
                <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full tabular-nums">
                  {trashedClientsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar directorio de clientes"
              className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Formulario oscuro original para agregar / editar cliente */}
        {formOpen && (
          <form
            onSubmit={handleSubmit}
            className={`px-4 sm:px-6 py-4 bg-slate-900 text-white border-b-2 shrink-0 space-y-3 ${
              editingOriginal ? "border-amber-500/70" : "border-[#2CB1C9]/60"
            }`}
          >
            <div className="flex items-center justify-between">
              <h3
                className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
                  editingOriginal ? "text-amber-400" : "text-[#2CB1C9]"
                }`}
              >
                {editingOriginal ? (
                  <>
                    <Edit2 size={14} />
                    <span>Editar Cliente del Directorio</span>
                  </>
                ) : (
                  <>
                    <Plus size={14} className="stroke-[3]" />
                    <span>Registrar Nuevo Cliente en Directorio</span>
                  </>
                )}
              </h3>
              <button
                type="button"
                onClick={closeForm}
                className="text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">
                  Razón social o nombre comercial *
                </label>
                <input
                  type="text"
                  autoFocus
                  value={formData.nombre}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, nombre: e.target.value }))
                  }
                  placeholder="Ej. Constructora Andina S.A.C."
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-950 border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#2CB1C9]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">
                  RUC / DNI
                </label>
                <input
                  type="text"
                  value={formData.ruc}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, ruc: e.target.value }))
                  }
                  placeholder="Ej. 20601234567"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-950 border border-slate-700 rounded-lg text-white placeholder:text-slate-500 font-mono tabular-nums focus:outline-none focus:border-[#2CB1C9]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">
                  Persona de contacto
                </label>
                <input
                  type="text"
                  value={formData.contacto}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, contacto: e.target.value }))
                  }
                  placeholder="Ej. María Fernández"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-950 border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#2CB1C9]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">
                  Teléfono / WhatsApp
                </label>
                <input
                  type="text"
                  value={formData.telefono}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, telefono: e.target.value }))
                  }
                  placeholder="Ej. 987 654 321"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-950 border border-slate-700 rounded-lg text-white placeholder:text-slate-500 tabular-nums focus:outline-none focus:border-[#2CB1C9]"
                />
              </div>
            </div>

            {formError && (
              <p className="text-xs font-bold text-rose-400">{formError}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeForm}
                className="h-8 px-3.5 text-xs font-bold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={`h-8 inline-flex items-center gap-1.5 px-4 text-xs font-black uppercase rounded-lg transition-all cursor-pointer shadow-sm ${
                  editingOriginal
                    ? "bg-amber-500 hover:bg-amber-400 text-slate-950"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white"
                }`}
              >
                <Check size={14} className="stroke-[3]" />
                {editingOriginal ? "Guardar Cambios" : "Guardar Cliente"}
              </button>
            </div>
          </form>
        )}

        {/* Buscador */}
        <div className="bg-slate-100/80 border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#2CB1C9] pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por razón social, RUC, contacto o teléfono..."
              aria-label="Buscar cliente en el directorio"
              className="w-full pl-9 pr-9 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 font-medium focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/25 transition-all shadow-2xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Limpiar búsqueda de clientes"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-slate-600 shrink-0">
            <span className="font-bold tabular-nums">
              {query.trim()
                ? `${filteredClients.length} de ${clients.length}`
                : `${clients.length} ${clients.length === 1 ? "registro" : "registros"}`}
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

        {/* Cabeceras de columnas */}
        {filteredClients.length > 0 && (
          <div className="hidden md:grid md:grid-cols-[minmax(0,1.2fr)_140px_minmax(0,1fr)_205px] gap-4 px-6 py-2.5 bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 shrink-0">
            <div>Razón social</div>
            <div>RUC / DNI</div>
            <div>Contacto y teléfono</div>
            <div className="text-right">Acciones</div>
          </div>
        )}

        {/* Lista */}
        <div className="flex-1 overflow-y-auto bg-white">
          {clients.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
              <Users size={30} className="text-slate-300 mb-3" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                Tu directorio está vacío
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Registra tus clientes frecuentes para completar cotizaciones en un clic.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={openAddForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-black uppercase rounded-lg bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 transition-colors cursor-pointer shadow-sm"
                >
                  <Plus size={14} className="stroke-[3]" />
                  Agregar Cliente
                </button>
                <button
                  type="button"
                  onClick={onSeedExamples}
                  className="px-3.5 py-2 text-xs font-bold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
                >
                  + Ejemplos
                </button>
              </div>
            </div>
          ) : filteredClients.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
              <Search size={26} className="text-slate-300 mb-3" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                No se encontraron clientes
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Ningún cliente coincide con "{query}".
              </p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 transition-colors cursor-pointer"
              >
                <FilterX size={13} />
                Limpiar búsqueda
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {filteredClients.map((client) => {
                const stableKey = getClientStableId(client);
                const isBeingEdited =
                  editingOriginal &&
                  getClientStableId(editingOriginal) === stableKey;

                return (
                  <li
                    key={stableKey}
                    className={`px-4 sm:px-6 py-3.5 transition-colors ${
                      isBeingEdited ? "bg-amber-50/70" : "hover:bg-cyan-50/35"
                    }`}
                  >
                    <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.2fr)_140px_minmax(0,1fr)_205px] gap-2 md:gap-4 md:items-center">
                      {/* Razón social */}
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">
                          {client.nombre}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums md:hidden mt-0.5">
                          {client.ruc ? `RUC ${client.ruc}` : "Sin RUC"}
                        </div>
                      </div>

                      {/* RUC */}
                      <div className="hidden md:block text-xs font-mono font-semibold text-slate-600 tabular-nums truncate">
                        {client.ruc || <span className="text-slate-400">—</span>}
                      </div>

                      {/* Contacto & Teléfono */}
                      <div className="text-xs text-slate-600 min-w-0 truncate">
                        {client.contacto || client.telefono ? (
                          <span>
                            <span className="font-medium text-slate-700">
                              {client.contacto || "Sin contacto"}
                            </span>
                            {client.telefono && (
                              <>
                                <span className="text-slate-300 mx-1.5">·</span>
                                <span className="tabular-nums text-slate-500">
                                  {client.telefono}
                                </span>
                              </>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400">Sin datos de contacto</span>
                        )}
                      </div>

                      {/* Acciones cromáticas */}
                      <div className="flex items-center justify-end gap-1.5 pt-1 md:pt-0">
                        <button
                          type="button"
                          onClick={() => onSelectClient(client)}
                          className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-extrabold rounded-lg border border-[#2CB1C9] bg-[#040D16] hover:bg-black text-[#2CB1C9] transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-95"
                        >
                          <Check size={13} className="stroke-[3]" />
                          <span>Cargar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditForm(client)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-amber-200 bg-amber-50/80 hover:bg-amber-100 text-amber-700 transition-all shrink-0 cursor-pointer"
                          title="Editar cliente"
                          aria-label={`Editar ${client.nombre}`}
                        >
                          <Pencil size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => onTrashClient(client)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-rose-200/80 bg-rose-50/50 hover:bg-rose-600 text-rose-500 hover:text-white transition-all shrink-0 cursor-pointer"
                          title="Enviar a la papelera"
                          aria-label={`Enviar ${client.nombre} a la papelera`}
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
        <footer className="bg-slate-100 border-t border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 text-xs">
            {clients.length > 0 && (
              <button
                type="button"
                onClick={onClearDirectory}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg border border-rose-200 transition-colors cursor-pointer"
                title="Enviar todos los clientes a la papelera (las cotizaciones históricas no se modifican)"
              >
                <Trash2 size={13} />
                Vaciar directorio
              </button>
            )}
            {clients.length > 0 && (
              <button
                type="button"
                onClick={onSeedExamples}
                className="text-[11px] font-bold text-[#2CB1C9] hover:underline cursor-pointer"
              >
                + Ejemplos
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 text-xs font-extrabold uppercase tracking-wider rounded-lg bg-slate-800 hover:bg-slate-900 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
};
