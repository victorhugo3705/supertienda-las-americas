import { useState, useEffect, useRef } from 'react';
import { X, Wallet, Plus, Trash2, CheckCircle, RefreshCw, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';
import { useAuth } from '../contexts/AuthContext';

interface WithdrawalEntry {
  id: string;
  amount: string;
  reason: string;
}

interface Withdrawal {
  id: string;
  amount: number;
  reason: string;
  created_by: string;
  created_at: string;
  register_number: number;
}

interface Props {
  onClose: () => void;
}

export default function CashboxWithdrawalModal({ onClose }: Props) {
  const { activeStore } = useStore();
  const { adminUser, getModuleSession } = useAuth();

  const [entries, setEntries] = useState<WithdrawalEntry[]>([
    { id: crypto.randomUUID(), amount: '', reason: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [todayRecords, setTodayRecords] = useState<Withdrawal[]>([]);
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

  useEffect(() => {
    loadTodayRecords();
    firstInputRef.current?.focus();
  }, []);

  const loadTodayRecords = async () => {
    setLoadingRecords(true);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const { data } = await supabase
      .from('cashbox_withdrawals')
      .select('*')
      .gte('created_at', today.toISOString())
      .order('created_at', { ascending: false });
    if (data) setTodayRecords(data);
    setLoadingRecords(false);
  };

  const addEntry = () => {
    setEntries((prev) => [
      ...prev,
      { id: crypto.randomUUID(), amount: '', reason: '' },
    ]);
  };

  const updateEntry = (id: string, field: keyof WithdrawalEntry, value: string) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, [field]: value } : e)));
  };

  const removeEntry = (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const totalNuevo = entries.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
  const totalHoy = todayRecords.reduce((s, r) => s + Number(r.amount), 0);

  const handleSave = async () => {
    const valid = entries.filter((e) => parseFloat(e.amount) > 0 && e.reason.trim());
    if (valid.length === 0) {
      setErrorMsg('Cada retiro debe tener un monto mayor a 0 y un motivo');
      return;
    }
    const missing = entries.find((e) => parseFloat(e.amount) > 0 && !e.reason.trim());
    if (missing) {
      setErrorMsg('Todos los retiros con monto deben tener un motivo');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const rows = valid.map((e) => ({
        amount: parseFloat(e.amount),
        reason: e.reason.trim(),
        store_id: activeStore?.id || null,
        created_by: currentUser,
        register_number: currentRegister,
      }));
      const { error } = await supabase.from('cashbox_withdrawals').insert(rows);
      if (error) throw error;
      setSuccessMsg(`${rows.length} retiro${rows.length > 1 ? 's' : ''} registrado${rows.length > 1 ? 's' : ''} correctamente`);
      setEntries([{ id: crypto.randomUUID(), amount: '', reason: '' }]);
      loadTodayRecords();
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    await supabase.from('cashbox_withdrawals').delete().eq('id', id);
    loadTodayRecords();
  };

  const formatTime = (d: string) =>
    new Date(d).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });

  const registerLabel = (n: number) => n > 0 ? `Caja ${n}` : 'Admin';

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-red-600 to-red-700 text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-white/20 rounded-xl flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-lg">Retiros de Caja</h2>
              <p className="text-red-100 text-xs">
                Pagos varios · Shift+RC · {registerLabel(currentRegister)} · {currentUser}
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

          <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl">
            <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700">Este registro es solo para control interno. No afecta las ventas ni el cierre de caja automático.</p>
          </div>

          {/* Entry rows */}
          <div className="space-y-2">
            {entries.map((entry, idx) => (
              <div key={entry.id} className="flex items-center gap-2 p-3 bg-gray-50 rounded-xl border border-gray-200">
                <div className="relative w-32">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-semibold">$</span>
                  <input
                    ref={idx === 0 ? firstInputRef : undefined}
                    type="number"
                    min="0"
                    step="0.01"
                    value={entry.amount}
                    onChange={(e) => updateEntry(entry.id, 'amount', e.target.value)}
                    placeholder="0.00"
                    className="w-full pl-7 pr-2 py-2 border border-gray-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-red-400"
                  />
                </div>
                <input
                  type="text"
                  value={entry.reason}
                  onChange={(e) => updateEntry(entry.id, 'reason', e.target.value)}
                  placeholder="Motivo del retiro *"
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-red-400"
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
            className="flex items-center gap-2 text-sm text-red-600 hover:text-red-800 font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            Agregar otro retiro
          </button>

          {/* Totals */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-center">
              <p className="text-xs font-semibold text-red-600 mb-1">Este registro</p>
              <p className="text-2xl font-black text-red-700">${totalNuevo.toFixed(2)}</p>
            </div>
            <div className="bg-gray-900 rounded-xl p-3 text-center">
              <p className="text-xs font-semibold text-gray-300 mb-1">TOTAL DEL DÍA</p>
              <p className="text-2xl font-black text-white">${(totalHoy + totalNuevo).toFixed(2)}</p>
            </div>
          </div>

          {/* Save button */}
          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full flex items-center justify-center gap-2 py-3 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl font-bold text-sm transition-colors"
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            {saving ? 'Guardando...' : 'Registrar retiro(s)'}
          </button>

          {/* Today's records */}
          <div className="border-t border-gray-200 pt-4">
            <button
              onClick={() => { setShowHistory(!showHistory); if (!showHistory) loadTodayRecords(); }}
              className="w-full flex items-center justify-between text-sm font-semibold text-gray-700 hover:text-gray-900 transition-colors"
            >
              <span>Retiros de hoy ({todayRecords.length})</span>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                  Total: ${totalHoy.toFixed(2)}
                </span>
                {showHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </button>

            {showHistory && (
              <div className="mt-3 space-y-1.5">
                {loadingRecords && <p className="text-xs text-gray-400 text-center py-2">Cargando...</p>}
                {!loadingRecords && todayRecords.length === 0 && (
                  <p className="text-xs text-gray-400 text-center py-2">Sin retiros hoy</p>
                )}
                {todayRecords.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 bg-gray-50 rounded-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-black text-red-700 flex-shrink-0">${Number(r.amount).toFixed(2)}</span>
                      <span className="text-sm text-gray-700 truncate">{r.reason}</span>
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

                {todayRecords.length > 0 && (
                  <div className="flex justify-end pt-1">
                    <span className="text-xs font-bold text-red-700 bg-red-50 px-3 py-1 rounded-full border border-red-200">
                      Total del día: ${totalHoy.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
