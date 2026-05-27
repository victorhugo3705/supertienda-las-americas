import { useState, useEffect, useRef } from 'react';
import { X, CreditCard, Smartphone, Plus, Trash2, CheckCircle, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';
import { useAuth } from '../contexts/AuthContext';

interface CardRechargeEntry {
  id: string;
  type: 'tarjeta' | 'recarga';
  value: string;
  notes: string;
}

interface CardRechargeSale {
  id: string;
  type: 'tarjeta' | 'recarga';
  value: number;
  notes: string;
  created_by: string;
  created_at: string;
  register_number: number;
}

interface Props {
  onClose: () => void;
}

export default function CardRechargeModal({ onClose }: Props) {
  const { activeStore } = useStore();
  const { adminUser, getModuleSession } = useAuth();

  const [entries, setEntries] = useState<CardRechargeEntry[]>([
    { id: crypto.randomUUID(), type: 'tarjeta', value: '', notes: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [todayRecords, setTodayRecords] = useState<CardRechargeSale[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const firstInputRef = useRef<HTMLInputElement>(null);

  const currentUser = (() => {
    if (adminUser) return `${adminUser.first_name} ${adminUser.last_name}`.trim();
    const pos = getModuleSession('pos');
    if (pos?.employee) return `${pos.employee.first_name} ${pos.employee.last_name}`.trim();
    return 'Usuario';
  })();

  const currentRegister = (() => {
    const stored = localStorage.getItem('pos_register_number');
    return stored ? parseInt(stored, 10) : 0;
  })();

  const registerLabel = (n: number) => n > 0 ? `Caja ${n}` : 'Admin';

  useEffect(() => {
    loadTodayRecords();
    firstInputRef.current?.focus();
  }, []);

  const loadTodayRecords = async () => {
    setLoadingRecords(true);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const { data } = await supabase
      .from('card_recharge_sales')
      .select('*')
      .gte('created_at', today.toISOString())
      .order('created_at', { ascending: false });
    if (data) setTodayRecords(data);
    setLoadingRecords(false);
  };

  const addEntry = () => {
    setEntries((prev) => [
      ...prev,
      { id: crypto.randomUUID(), type: 'tarjeta', value: '', notes: '' },
    ]);
  };

  const updateEntry = (id: string, field: keyof CardRechargeEntry, value: string) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, [field]: value } : e)));
  };

  const removeEntry = (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const totalTarjetas = entries
    .filter((e) => e.type === 'tarjeta')
    .reduce((s, e) => s + (parseFloat(e.value) || 0), 0);
  const totalRecargas = entries
    .filter((e) => e.type === 'recarga')
    .reduce((s, e) => s + (parseFloat(e.value) || 0), 0);
  const totalGeneral = totalTarjetas + totalRecargas;

  const todayTarjetas = todayRecords
    .filter((r) => r.type === 'tarjeta')
    .reduce((s, r) => s + Number(r.value), 0);
  const todayRecargas = todayRecords
    .filter((r) => r.type === 'recarga')
    .reduce((s, r) => s + Number(r.value), 0);
  const todayTotal = todayTarjetas + todayRecargas;

  const handleSave = async () => {
    const valid = entries.filter((e) => parseFloat(e.value) > 0);
    if (valid.length === 0) {
      setErrorMsg('Ingresa al menos un valor mayor a 0');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const rows = valid.map((e) => ({
        type: e.type,
        value: parseFloat(e.value),
        notes: e.notes.trim(),
        store_id: activeStore?.id || null,
        created_by: currentUser,
        register_number: currentRegister,
      }));
      const { error } = await supabase.from('card_recharge_sales').insert(rows);
      if (error) throw error;
      setSuccessMsg(`${rows.length} registro${rows.length > 1 ? 's' : ''} guardado${rows.length > 1 ? 's' : ''} correctamente`);
      setEntries([{ id: crypto.randomUUID(), type: 'tarjeta', value: '', notes: '' }]);
      loadTodayRecords();
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    await supabase.from('card_recharge_sales').delete().eq('id', id);
    loadTodayRecords();
  };

  const formatTime = (d: string) =>
    new Date(d).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-blue-600 to-blue-700 text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-white/20 rounded-xl flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-lg">Tarjetas y Recargas</h2>
              <p className="text-blue-100 text-xs">
                Registro independiente · Shift+TR · {registerLabel(currentRegister)} · {currentUser}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/20 rounded-lg transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Messages */}
          {successMsg && (
            <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-xl text-sm text-green-800">
              <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" />
              {successMsg}
            </div>
          )}
          {errorMsg && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
              <X className="w-4 h-4 text-red-500 flex-shrink-0" />
              {errorMsg}
            </div>
          )}

          {/* Entry rows */}
          <div className="space-y-2">
            {entries.map((entry, idx) => (
              <div key={entry.id} className="flex items-center gap-2 p-3 bg-gray-50 rounded-xl border border-gray-200">
                <select
                  value={entry.type}
                  onChange={(e) => updateEntry(entry.id, 'type', e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="tarjeta">T - Tarjeta</option>
                  <option value="recarga">R - Recarga</option>
                </select>
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-semibold">$</span>
                  <input
                    ref={idx === 0 ? firstInputRef : undefined}
                    type="number"
                    min="0"
                    step="0.01"
                    value={entry.value}
                    onChange={(e) => updateEntry(entry.id, 'value', e.target.value)}
                    placeholder="0.00"
                    className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <input
                  type="text"
                  value={entry.notes}
                  onChange={(e) => updateEntry(entry.id, 'notes', e.target.value)}
                  placeholder="Nota (opcional)"
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                />
                {entries.length > 1 && (
                  <button onClick={() => removeEntry(entry.id)} className="text-gray-400 hover:text-red-500 transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            onClick={addEntry}
            className="flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800 font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            Agregar otro item
          </button>

          {/* Totals */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                <p className="text-xs font-semibold text-blue-600">Tarjetas</p>
              </div>
              <p className="text-xl font-black text-blue-700">${totalTarjetas.toFixed(2)}</p>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                <p className="text-xs font-semibold text-emerald-600">Recargas</p>
              </div>
              <p className="text-xl font-black text-emerald-700">${totalRecargas.toFixed(2)}</p>
            </div>
            <div className="bg-gray-900 rounded-xl p-3 text-center">
              <p className="text-xs font-semibold text-gray-300 mb-1">TOTAL</p>
              <p className="text-xl font-black text-white">${totalGeneral.toFixed(2)}</p>
            </div>
          </div>

          {/* Save button */}
          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full flex items-center justify-center gap-2 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-sm transition-colors"
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            {saving ? 'Guardando...' : 'Guardar registros'}
          </button>

          {/* Today's records */}
          <div className="border-t border-gray-200 pt-4">
            <button
              onClick={() => { setShowHistory(!showHistory); if (!showHistory) loadTodayRecords(); }}
              className="w-full flex items-center justify-between text-sm font-semibold text-gray-700 hover:text-gray-900 transition-colors"
            >
              <span>Registros de hoy</span>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">
                  T: ${todayTarjetas.toFixed(2)} · R: ${todayRecargas.toFixed(2)} · Total: ${todayTotal.toFixed(2)}
                </span>
                {showHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </button>

            {showHistory && (
              <div className="mt-3 space-y-1.5">
                {loadingRecords && <p className="text-xs text-gray-400 text-center py-2">Cargando...</p>}
                {!loadingRecords && todayRecords.length === 0 && (
                  <p className="text-xs text-gray-400 text-center py-2">Sin registros hoy</p>
                )}
                {todayRecords.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 bg-gray-50 rounded-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${r.type === 'tarjeta' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {r.type === 'tarjeta' ? 'T' : 'R'}
                      </span>
                      <span className="text-sm font-bold text-gray-900 flex-shrink-0">${Number(r.value).toFixed(2)}</span>
                      {r.notes && <span className="text-xs text-gray-500 italic truncate">"{r.notes}"</span>}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-xs font-semibold text-white bg-gray-700 px-2 py-0.5 rounded-full">
                        {registerLabel(r.register_number)}
                      </span>
                      <span className="text-xs text-gray-400">{formatTime(r.created_at)} · {r.created_by}</span>
                      <button onClick={() => handleDeleteRecord(r.id)} className="text-gray-300 hover:text-red-500 transition-colors">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
