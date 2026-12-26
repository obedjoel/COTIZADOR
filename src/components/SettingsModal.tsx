import React, { useEffect, useState } from "react";
import { Check, Database, Landmark, Palette, RotateCcw, SlidersHorizontal, X } from "lucide-react";

const THEME_COLOR_PRESETS = [
  { hex: "#2CB1C9", name: "Cian ONE (Original)" },
  { hex: "#0284C7", name: "Azul Corporativo" },
  { hex: "#059669", name: "Esmeralda" },
  { hex: "#4F46E5", name: "Índigo" },
  { hex: "#D97706", name: "Ámbar" },
  { hex: "#E11D48", name: "Carmesí" },
  { hex: "#040D16", name: "Negro Gráfico" },
];

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  // Document settings
  moneda: string;
  onChangeMoneda: (val: string) => void;
  discountPercentage: number;
  onChangeDiscount: (val: number) => void;
  taxRate: number;
  onChangeTaxRate: (val: number) => void;
  currentQuoteStatus: "pendiente" | "aprobada" | "rechazada";
  onChangeQuoteStatus: (val: "pendiente" | "aprobada" | "rechazada") => void;
  themeColor: string;
  onChangeThemeColor: (val: string) => void;
  // Bank accounts
  bancoSoles: string;
  onChangeBancoSoles: (val: string) => void;
  cciSoles: string;
  onChangeCciSoles: (val: string) => void;
  bancoDolares: string;
  onChangeBancoDolares: (val: string) => void;
  cciDolares: string;
  onChangeCciDolares: (val: string) => void;
  detracciones: string;
  onChangeDetracciones: (val: string) => void;
  // Legacy / Technical settings
  authorizedEmail: string;
  defaultProjectId: string;
  defaultApiKey: string;
  defaultAuthDomain: string;
  dbSource: "gdrive" | "offline" | "firebase" | "server";
  onSelectServerChannel: () => void;
  firebaseConfigStr: string;
  onChangeFirebaseConfigStr: (val: string) => void;
  onResetFirebaseConfig: () => void;
  onSaveFirebaseConfig: () => void;
}

type SettingsTab = "documento" | "cuentas" | "tecnico";

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  moneda,
  onChangeMoneda,
  discountPercentage,
  onChangeDiscount,
  taxRate,
  onChangeTaxRate,
  currentQuoteStatus,
  onChangeQuoteStatus,
  themeColor,
  onChangeThemeColor,
  bancoSoles,
  onChangeBancoSoles,
  cciSoles,
  onChangeCciSoles,
  bancoDolares,
  onChangeBancoDolares,
  cciDolares,
  onChangeCciDolares,
  detracciones,
  onChangeDetracciones,
  authorizedEmail,
  defaultProjectId,
  defaultApiKey,
  defaultAuthDomain,
  dbSource,
  onSelectServerChannel,
  firebaseConfigStr,
  onChangeFirebaseConfigStr,
  onResetFirebaseConfig,
  onSaveFirebaseConfig,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>("documento");

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="no-print print:hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Encabezado original oscuro con ícono cian */}
        <header className="bg-[#040D16] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-[#2CB1C9]/20 text-[#2CB1C9] rounded-xl border border-[#2CB1C9]/30 shrink-0">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="settings-modal-title"
                className="text-xs sm:text-sm font-black uppercase tracking-wider text-white"
              >
                Configuración y Apariencia
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Color de acento, moneda, descuentos, cuentas bancarias y canales técnicos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Pestañas */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 pt-2.5 flex items-center gap-5 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("documento")}
            className={`inline-flex items-center gap-1.5 pb-2.5 text-xs font-extrabold uppercase tracking-wide border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "documento"
                ? "border-[#2CB1C9] text-[#040D16]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Palette className="w-3.5 h-3.5 text-[#2CB1C9]" />
            <span>Documento y Color</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("cuentas")}
            className={`inline-flex items-center gap-1.5 pb-2.5 text-xs font-extrabold uppercase tracking-wide border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "cuentas"
                ? "border-[#2CB1C9] text-[#040D16]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Landmark className="w-3.5 h-3.5 text-emerald-600" />
            <span>Cuentas Bancarias</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("tecnico")}
            className={`inline-flex items-center gap-1.5 pb-2.5 text-xs font-extrabold uppercase tracking-wide border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "tecnico"
                ? "border-[#2CB1C9] text-[#040D16]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Database className="w-3.5 h-3.5 text-amber-600" />
            <span>Canales Técnicos</span>
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-5 bg-slate-50/70 space-y-5">
          {activeTab === "documento" && (
            <div className="space-y-4">
              {/* Color de acento personalizable (themeColor) */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5 text-[#2CB1C9]" />
                      <span>Color de Acento del Cotizador (themeColor)</span>
                    </label>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Se aplica en encabezados, barras de sección, número de cotización, total final y PDF.
                    </p>
                  </div>
                  {themeColor.toUpperCase() !== "#2CB1C9" && (
                    <button
                      type="button"
                      onClick={() => onChangeThemeColor("#2CB1C9")}
                      className="text-[10.5px] font-bold text-[#2CB1C9] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restaurar Cian ONE</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {THEME_COLOR_PRESETS.map((preset) => {
                    const isSelected = themeColor.toUpperCase() === preset.hex.toUpperCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => onChangeThemeColor(preset.hex)}
                        title={`${preset.name} (${preset.hex})`}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                          isSelected
                            ? "border-[#040D16] bg-slate-100 text-slate-900 ring-2 ring-[#2CB1C9]/40"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 shrink-0 inline-flex items-center justify-center"
                          style={{ backgroundColor: preset.hex }}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5 text-white stroke-[3]" />}
                        </span>
                        <span className="hidden sm:inline">{preset.name}</span>
                      </button>
                    );
                  })}

                  <label className="flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-300 bg-white cursor-pointer text-[11px] font-bold text-slate-700 hover:border-[#2CB1C9]">
                    <input
                      type="color"
                      value={themeColor}
                      onChange={(e) => onChangeThemeColor(e.target.value)}
                      className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                      aria-label="Seleccionar color de acento personalizado"
                    />
                    <span className="font-mono uppercase">{themeColor}</span>
                  </label>
                </div>
              </div>

              {/* Moneda y Estado comercial */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-2">
                    Moneda del Documento
                  </label>
                  <div className="inline-flex bg-slate-100 p-1 rounded-lg border border-slate-200">
                    {[
                      { value: "S/", label: "Soles (S/)" },
                      { value: "$", label: "Dólares ($)" },
                      { value: "€", label: "Euros (€)" },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangeMoneda(opt.value)}
                        className={`h-8 px-3 rounded-md text-xs font-extrabold transition-all cursor-pointer ${
                          moneda === opt.value
                            ? "bg-[#2CB1C9] text-slate-950 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-2">
                    Estado Comercial
                  </label>
                  <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-lg border border-slate-200 gap-0.5">
                    {(
                      [
                        { value: "pendiente", label: "Pendiente", active: "bg-amber-500 text-white shadow-xs" },
                        { value: "aprobada", label: "Aprobada", active: "bg-emerald-600 text-white shadow-xs" },
                        { value: "rechazada", label: "Rechazada", active: "bg-rose-600 text-white shadow-xs" },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.value}
                        type="button"
                        onClick={() => onChangeQuoteStatus(st.value)}
                        className={`h-8 px-2.5 rounded-md text-xs font-extrabold transition-all cursor-pointer ${
                          currentQuoteStatus === st.value
                            ? st.active
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Descuento e IGV */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 shadow-2xs">
                <div>
                  <label
                    htmlFor="settings-discount"
                    className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5"
                  >
                    Descuento Comercial (%)
                  </label>
                  <input
                    id="settings-discount"
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={discountPercentage}
                    onChange={(e) =>
                      onChangeDiscount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                    }
                    className="w-full h-10 px-3 text-sm font-bold bg-white border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-[#2CB1C9]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Déjalo en 0 si no aplica descuento en esta cotización.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="settings-tax"
                    className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5"
                  >
                    Tasa de IGV (%)
                  </label>
                  <input
                    id="settings-tax"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={taxRate}
                    onChange={(e) =>
                      onChangeTaxRate(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                    }
                    className="w-full h-10 px-3 text-sm font-bold bg-white border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-[#2CB1C9]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Valor estándar en Perú: 18%.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "cuentas" && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-2xs">
              <p className="text-xs text-slate-600">
                Estas cuentas aparecen en el pie de página del documento y en los PDF generados.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                    BCP Soles (N.° de cuenta)
                  </label>
                  <input
                    type="text"
                    value={bancoSoles}
                    onChange={(e) => onChangeBancoSoles(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:border-[#2CB1C9]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                    BCP Soles (CCI)
                  </label>
                  <input
                    type="text"
                    value={cciSoles}
                    onChange={(e) => onChangeCciSoles(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:border-[#2CB1C9]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                    Scotiabank Dólares (N.° de cuenta)
                  </label>
                  <input
                    type="text"
                    value={bancoDolares}
                    onChange={(e) => onChangeBancoDolares(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:border-[#2CB1C9]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                    Scotiabank Dólares (CCI)
                  </label>
                  <input
                    type="text"
                    value={cciDolares}
                    onChange={(e) => onChangeCciDolares(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:border-[#2CB1C9]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                    Cuenta de Detracciones (Banco de la Nación)
                  </label>
                  <input
                    type="text"
                    value={detracciones}
                    onChange={(e) => onChangeDetracciones(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:border-[#2CB1C9]"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === "tecnico" && (
            <div className="space-y-4">
              <div className="bg-slate-900 text-white border border-slate-800 rounded-xl p-4 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div>
                    <span className="text-slate-400 font-semibold">Cuenta autorizada:</span>{" "}
                    <span className="font-mono text-[#2CB1C9] font-bold">{authorizedEmail}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold">Proyecto:</span>{" "}
                    <span className="font-mono text-slate-200">{defaultProjectId}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSelectServerChannel}
                  className={`h-8 px-3 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                    dbSource === "server"
                      ? "bg-emerald-600 text-white border-emerald-500"
                      : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white"
                  }`}
                >
                  Usar Servidor API (Legado)
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 shadow-2xs">
                <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-700">
                  Configuración personalizada de Firestore (opcional)
                </label>
                <p className="text-xs text-slate-500">
                  Úsalo solo si necesitas leer o migrar historial desde un proyecto Firebase distinto al predeterminado.
                </p>
                <textarea
                  value={firebaseConfigStr}
                  onChange={(e) => onChangeFirebaseConfigStr(e.target.value)}
                  rows={5}
                  placeholder={`{\n  "apiKey": "${defaultApiKey}",\n  "projectId": "${defaultProjectId}",\n  "authDomain": "${defaultAuthDomain}"\n}`}
                  className="w-full p-3 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 font-mono text-xs focus:outline-none focus:border-[#2CB1C9]"
                />
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onResetFirebaseConfig}
                    className="h-8 px-3 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Restablecer predeterminada
                  </button>
                  <button
                    type="button"
                    onClick={onSaveFirebaseConfig}
                    className="h-8 px-3.5 rounded-lg bg-[#2CB1C9] hover:bg-[#259eb4] text-slate-950 text-xs font-black uppercase inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                    <span>Guardar configuración</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Pie */}
        <footer className="bg-slate-100 border-t border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500 font-medium">
            Los cambios de apariencia, documento y cuentas se guardan automáticamente.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Listo
          </button>
        </footer>
      </div>
    </div>
  );
};
