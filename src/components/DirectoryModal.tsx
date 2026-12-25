import React, { useMemo, useState } from "react";
import {
  Search,
  X,
  Plus,
  Pencil,
  Trash2,
  Check,
  Users,
  FilterX,
  UserPlus,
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
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="directory-modal-title"
    >
      <div className="bg-white w-full max-w-4xl h-[90vh] sm:h-[85vh] rounded-lg border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <header className="bg-[#040D16] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h2
                id="directory-modal-title"
                className="text-base sm:text-lg font-bold tracking-tight text-white"
              >
                Directorio de Clientes
              </h2>
              <span className="text-xs font-medium text-slate-400 tabular-nums">
                {clients.length} {clients.length === 1 ? "cliente" : "clientes"}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 hidden sm:block">
              Selecciona, registra o actualiza los datos comerciales de tus clientes.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={formOpen && !editingOriginal ? closeForm : openAddForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#2CB1C9] hover:bg-[#239bb0] text-[#040D16] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={14} />
              <span>Nuevo cliente</span>
            </button>

            <button
              type="button"
              onClick={onOpenTrash}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Abrir Papelera de Clientes"
            >
              <Trash2 size={13} className="text-slate-400" />
              <span className="hidden sm:inline">Papelera</span>
              {trashedClientsCount > 0 && (
                <span className="text-[11px] font-semibold text-[#2CB1C9] tabular-nums">
                  ({trashedClientsCount})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar directorio de clientes"
              className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Search Toolbar */}
        <div className="bg-slate-50/70 border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por razón social, RUC, contacto o teléfono..."
              aria-label="Buscar cliente en el directorio"
              className="w-full pl-9 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/20 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Limpiar búsqueda de clientes"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-slate-600 shrink-0">
            <span className="font-medium tabular-nums">
              {query.trim()
                ? `${filteredClients.length} de ${clients.length}`
                : `${clients.length} ${clients.length === 1 ? "registro" : "registros"}`}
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

        {/* Add / Edit Client Form Drawer */}
        {formOpen && (
          <form
            onSubmit={handleSubmit}
            className="bg-slate-50 border-b border-slate-200 px-4 sm:px-6 py-4 shrink-0"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <UserPlus size={15} className="text-[#1b8ea3]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  {editingOriginal ? "Editar cliente" : "Registrar nuevo cliente"}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeForm}
                className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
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
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  RUC / DNI
                </label>
                <input
                  type="text"
                  value={formData.ruc}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, ruc: e.target.value }))
                  }
                  placeholder="Ej. 20601234567"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 tabular-nums focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Persona de contacto
                </label>
                <input
                  type="text"
                  value={formData.contacto}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, contacto: e.target.value }))
                  }
                  placeholder="Ej. María Fernández"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Teléfono / WhatsApp
                </label>
                <input
                  type="text"
                  value={formData.telefono}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, telefono: e.target.value }))
                  }
                  placeholder="Ej. 987 654 321"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 tabular-nums focus:outline-none focus:border-[#2CB1C9] focus:ring-2 focus:ring-[#2CB1C9]/20"
                />
              </div>
            </div>

            {formError && (
              <p className="text-xs font-medium text-red-600 mt-2">{formError}</p>
            )}

            <div className="mt-3.5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeForm}
                className="px-3.5 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded bg-[#040D16] hover:bg-slate-800 text-white transition-colors cursor-pointer"
              >
                <Check size={14} className="text-[#2CB1C9]" />
                {editingOriginal ? "Guardar cambios" : "Guardar cliente"}
              </button>
            </div>
          </form>
        )}

        {/* Desktop Column Headers */}
        {filteredClients.length > 0 && (
          <div className="hidden md:grid md:grid-cols-[minmax(0,1.2fr)_140px_minmax(0,1fr)_190px] gap-4 px-6 py-2 bg-white border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">
            <div>Razón social</div>
            <div>RUC / DNI</div>
            <div>Contacto / Teléfono</div>
            <div className="text-right">Acciones</div>
          </div>
        )}

        {/* Scrollable Client List */}
        <div className="flex-1 overflow-y-auto bg-white">
          {clients.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
              <Users size={28} className="text-slate-300 mb-3" />
              <h3 className="text-sm font-semibold text-slate-800">
                Tu directorio está vacío
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Registra tus clientes frecuentes para completar cotizaciones en un clic.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={openAddForm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded bg-[#040D16] hover:bg-slate-800 text-white transition-colors cursor-pointer"
                >
                  <Plus size={14} className="text-[#2CB1C9]" />
                  Agregar cliente
                </button>
                <button
                  type="button"
                  onClick={onSeedExamples}
                  className="px-3.5 py-2 text-xs font-medium rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
                >
                  Cargar ejemplos
                </button>
              </div>
            </div>
          ) : filteredClients.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 px-4 text-center max-w-sm mx-auto">
              <Search size={24} className="text-slate-300 mb-3" />
              <h3 className="text-sm font-semibold text-slate-800">
                No se encontraron clientes
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Ningún cliente coincide con "{query}".
              </p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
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
                      isBeingEdited ? "bg-[#2CB1C9]/5" : "hover:bg-slate-50/80"
                    }`}
                  >
                    <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.2fr)_140px_minmax(0,1fr)_190px] gap-2 md:gap-4 md:items-center">
                      {/* Razón social */}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {client.nombre}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums md:hidden mt-0.5">
                          {client.ruc ? `RUC ${client.ruc}` : "Sin RUC"}
                        </div>
                      </div>

                      {/* RUC (desktop) */}
                      <div className="hidden md:block text-xs text-slate-600 tabular-nums truncate">
                        {client.ruc || <span className="text-slate-400">—</span>}
                      </div>

                      {/* Contacto & Teléfono */}
                      <div className="text-xs text-slate-600 min-w-0 truncate">
                        {client.contacto || client.telefono ? (
                          <span>
                            {client.contacto || "Sin contacto"}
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

                      {/* Actions */}
                      <div className="flex items-center justify-end gap-1.5 pt-1 md:pt-0">
                        <button
                          type="button"
                          onClick={() => onSelectClient(client)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#2CB1C9]/40 bg-[#2CB1C9]/10 hover:bg-[#2CB1C9] text-[#0b687a] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Check size={13} />
                          <span>Seleccionar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditForm(client)}
                          className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors shrink-0 cursor-pointer"
                          title="Editar cliente"
                          aria-label={`Editar ${client.nombre}`}
                        >
                          <Pencil size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => onTrashClient(client)}
                          className="p-1.5 rounded border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-600 transition-colors shrink-0 cursor-pointer"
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

        {/* Footer */}
        <footer className="bg-slate-50 border-t border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 text-xs text-slate-500">
            {clients.length > 0 && (
              <button
                type="button"
                onClick={onClearDirectory}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-800 transition-colors cursor-pointer"
                title="Enviar todos los clientes a la papelera (las cotizaciones históricas no se modifican)"
              >
                <Trash2 size={13} />
                Vaciar directorio de clientes
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
};
