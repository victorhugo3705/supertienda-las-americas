import { useState, useEffect } from 'react';
import { X, DollarSign, ShoppingBag, CreditCard, Banknote, Smartphone, CheckCircle, AlertCircle, Coins } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';

interface DenominationState {
  coins_1c: number;
  coins_5c: number;
  coins_10c: number;
  coins_25c: number;
  coins_50c: number;
  coins_1d: number;
  bills_1: number;
  bills_5: number;
  bills_10: number;
  bills_20: number;
}

interface SessionSummary {
  totalSales: number;
  totalCash: number;
  totalCard: number;
  totalTransfer: number;
  salesCount: number;
}

interface CashRegisterModalProps {
  type: 'apertura' | 'cierre';
  sessionId: string | null;
  employeeName: string;
  loginTime?: string;
  openingAmount?: number;
  registerNumber?: number;
  storeId?: string | null;
  onClose: () => void;
  onConfirm: (totalAmount: number) => void;
}

const COINS: { key: keyof DenominationState; label: string; value: number; color: string }[] = [
  { key: 'coins_1c', label: '1 centavo', value: 0.01, color: 'bg-amber-50 border-amber-200' },
  { key: 'coins_5c', label: '5 centavos', value: 0.05, color: 'bg-amber-50 border-amber-200' },
  { key: 'coins_10c', label: '10 centavos', value: 0.10, color: 'bg-amber-50 border-amber-200' },
  { key: 'coins_25c', label: '25 centavos', value: 0.25, color: 'bg-amber-50 border-amber-200' },
  { key: 'coins_50c', label: '50 centavos', value: 0.50, color: 'bg-amber-50 border-amber-200' },
  { key: 'coins_1d', label: '$1.00 moneda', value: 1.00, color: 'bg-amber-50 border-amber-200' },
];

const BILLS: { key: keyof DenominationState; label: string; value: number; color: string }[] = [
  { key: 'bills_1', label: 'Billete $1', value: 1, color: 'bg-green-50 border-green-200' },
  { key: 'bills_5', label: 'Billete $5', value: 5, color: 'bg-green-50 border-green-200' },
  { key: 'bills_10', label: 'Billete $10', value: 10, color: 'bg-green-50 border-green-200' },
  { key: 'bills_20', label: 'Billete $20', value: 20, color: 'bg-green-50 border-green-200' },
];

const emptyDenominations: DenominationState = {
  coins_1c: 0, coins_5c: 0, coins_10c: 0, coins_25c: 0, coins_50c: 0, coins_1d: 0,
  bills_1: 0, bills_5: 0, bills_10: 0, bills_20: 0,
};

export default function CashRegisterModal({
  type,
  sessionId,
  employeeName,
  loginTime,
  openingAmount,
  registerNumber = 1,
  storeId,
  onClose,
  onConfirm,
}: CashRegisterModalProps) {
  const { activeStore } = useStore();
  // Use explicit storeId prop when provided, fall back to context
  const effectiveStoreId = storeId !== undefined ? storeId : activeStore?.id;
  const [denominations, setDenominations] = useState<DenominationState>(emptyDenominations);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const totalCoins = COINS.reduce((sum, c) => sum + (denominations[c.key] * c.value), 0);
  const totalBills = BILLS.reduce((sum, b) => sum + (denominations[b.key] * b.value), 0);
  const totalAmount = totalCoins + totalBills;

  const expectedCash = type === 'cierre' ? (openingAmount || 0) + (summary?.totalCash || 0) : 0;
  const difference = type === 'cierre' ? totalAmount - expectedCash : 0;

  useEffect(() => {
    if (type === 'cierre' && loginTime) {
      loadSessionSummary();
    }
  }, [type, loginTime]);

  const loadSessionSummary = async () => {
    if (!loginTime) return;
    setLoadingSummary(true);
    try {
      let salesQ = supabase
        .from('sales')
        .select('total, payment_method')
        .gte('created_at', loginTime)
        .eq('status', 'completed')
        .eq('register_number', registerNumber);
      if (effectiveStoreId) salesQ = salesQ.eq('store_id', effectiveStoreId);
      const { data: sales } = await salesQ;

      const totalSales = sales?.reduce((sum, s) => sum + Number(s.total), 0) || 0;
      const totalCash = sales?.filter(s => s.payment_method === 'cash').reduce((sum, s) => sum + Number(s.total), 0) || 0;
      const totalCard = sales?.filter(s => s.payment_method === 'card').reduce((sum, s) => sum + Number(s.total), 0) || 0;
      const totalTransfer = sales?.filter(s => s.payment_method === 'transfer').reduce((sum, s) => sum + Number(s.total), 0) || 0;

      setSummary({ totalSales, totalCash, totalCard, totalTransfer, salesCount: sales?.length || 0 });
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleChange = (key: keyof DenominationState, value: string) => {
    const num = Math.max(0, parseInt(value) || 0);
    setDenominations(prev => ({ ...prev, [key]: num }));
  };

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const record: any = {
        session_id: sessionId,
        employee_name: employeeName,
        type,
        register_number: registerNumber,
        store_id: effectiveStoreId || null,
        ...denominations,
        total_coins: Math.round(totalCoins * 100) / 100,
        total_bills: Math.round(totalBills * 100) / 100,
        total_amount: Math.round(totalAmount * 100) / 100,
        notes: notes || null,
        opened_at: new Date().toISOString(),
      };

      if (type === 'cierre') {
        record.closed_at = new Date().toISOString();
        record.total_sales = summary?.totalSales || 0;
        record.total_cash_sales = summary?.totalCash || 0;
        record.total_card_sales = summary?.totalCard || 0;
        record.total_transfer_sales = summary?.totalTransfer || 0;
        record.sales_count = summary?.salesCount || 0;
        record.opening_amount = openingAmount || 0;
        record.expected_amount = Math.round(expectedCash * 100) / 100;
        record.difference = Math.round(difference * 100) / 100;
      }

      await supabase.from('cash_register_sessions').insert([record]);
      onConfirm(Math.round(totalAmount * 100) / 100);
    } catch (err) {
      console.error('Error saving cash register session:', err);
      alert('Error al guardar. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const isApertura = type === 'apertura';
  const headerColor = isApertura ? 'from-green-600 to-green-700' : 'from-red-600 to-red-700';
  const title = isApertura ? 'Apertura de Caja' : 'Cierre de Caja';

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[95vh] overflow-y-auto">

        <div className={`bg-gradient-to-r ${headerColor} p-5 rounded-t-2xl flex items-center justify-between`}>
          <div className="flex items-center gap-3">
            <div className="bg-white/20 p-2 rounded-lg">
              <DollarSign className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-white">{title}</h2>
                <span className="bg-white/20 text-white text-xs font-bold px-2 py-0.5 rounded-full">Caja {registerNumber}</span>
              </div>
              <p className="text-sm text-white/80">{employeeName} · {new Date().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-5 space-y-5">

          {type === 'cierre' && (
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
              <h3 className="font-bold text-gray-800 mb-3 flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-blue-600" />
                Resumen de Ventas del Turno
              </h3>
              {loadingSummary ? (
                <div className="flex items-center justify-center py-4">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
                  <span className="ml-2 text-sm text-gray-500">Cargando...</span>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white border rounded-lg p-3">
                    <p className="text-xs text-gray-500">Total Ventas</p>
                    <p className="text-xl font-bold text-green-600">${summary?.totalSales.toFixed(2) || '0.00'}</p>
                    <p className="text-xs text-gray-400">{summary?.salesCount || 0} ventas</p>
                  </div>
                  <div className="bg-white border rounded-lg p-3">
                    <p className="text-xs text-gray-500">Apertura de Caja</p>
                    <p className="text-xl font-bold text-blue-600">${(openingAmount || 0).toFixed(2)}</p>
                  </div>
                  <div className="bg-white border rounded-lg p-3 flex items-center gap-2">
                    <Banknote className="w-4 h-4 text-green-600 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-gray-500">Efectivo</p>
                      <p className="text-base font-bold text-gray-800">${summary?.totalCash.toFixed(2) || '0.00'}</p>
                    </div>
                  </div>
                  <div className="bg-white border rounded-lg p-3 flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-blue-600 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-gray-500">Tarjeta</p>
                      <p className="text-base font-bold text-gray-800">${summary?.totalCard.toFixed(2) || '0.00'}</p>
                    </div>
                  </div>
                  <div className="bg-white border rounded-lg p-3 flex items-center gap-2 col-span-2">
                    <Smartphone className="w-4 h-4 text-gray-600 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-gray-500">Transferencia</p>
                      <p className="text-base font-bold text-gray-800">${summary?.totalTransfer.toFixed(2) || '0.00'}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <h3 className="font-bold text-gray-800 mb-3 flex items-center gap-2">
              <Coins className="w-4 h-4 text-amber-600" />
              Monedas
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {COINS.map(coin => (
                <div key={coin.key} className={`border rounded-xl p-3 ${coin.color}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-gray-700">{coin.label}</span>
                    <span className="text-xs text-amber-700 font-bold">
                      =${(denominations[coin.key] * coin.value).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleChange(coin.key, String(Math.max(0, denominations[coin.key] - 1)))}
                      className="w-7 h-7 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-800 font-bold text-lg leading-none flex items-center justify-center transition-colors"
                    >−</button>
                    <input
                      type="number"
                      min="0"
                      value={denominations[coin.key] === 0 ? '' : denominations[coin.key]}
                      onChange={e => handleChange(coin.key, e.target.value)}
                      placeholder="0"
                      className="flex-1 text-center text-lg font-bold border-2 border-amber-300 rounded-lg px-1 py-1 outline-none focus:border-amber-500 bg-white"
                    />
                    <button
                      onClick={() => handleChange(coin.key, String(denominations[coin.key] + 1))}
                      className="w-7 h-7 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-800 font-bold text-lg leading-none flex items-center justify-center transition-colors"
                    >+</button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="font-bold text-gray-800 mb-3 flex items-center gap-2">
              <Banknote className="w-4 h-4 text-green-600" />
              Billetes
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {BILLS.map(bill => (
                <div key={bill.key} className={`border rounded-xl p-3 ${bill.color}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-gray-700">{bill.label}</span>
                    <span className="text-xs text-green-700 font-bold">
                      =${(denominations[bill.key] * bill.value).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleChange(bill.key, String(Math.max(0, denominations[bill.key] - 1)))}
                      className="w-7 h-7 rounded-lg bg-green-200 hover:bg-green-300 text-green-800 font-bold text-lg leading-none flex items-center justify-center transition-colors"
                    >−</button>
                    <input
                      type="number"
                      min="0"
                      value={denominations[bill.key] === 0 ? '' : denominations[bill.key]}
                      onChange={e => handleChange(bill.key, e.target.value)}
                      placeholder="0"
                      className="flex-1 text-center text-lg font-bold border-2 border-green-300 rounded-lg px-1 py-1 outline-none focus:border-green-500 bg-white"
                    />
                    <button
                      onClick={() => handleChange(bill.key, String(denominations[bill.key] + 1))}
                      className="w-7 h-7 rounded-lg bg-green-200 hover:bg-green-300 text-green-800 font-bold text-lg leading-none flex items-center justify-center transition-colors"
                    >+</button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-gray-900 rounded-xl p-4 text-white">
            <h3 className="text-sm font-bold text-gray-300 uppercase tracking-wide mb-3">Resumen de Conteo</h3>
            <div className="space-y-2 mb-3">
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Total Monedas:</span>
                <span className="font-semibold text-amber-400">${totalCoins.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Total Billetes:</span>
                <span className="font-semibold text-green-400">${totalBills.toFixed(2)}</span>
              </div>
              <div className="border-t border-gray-700 pt-2 flex justify-between">
                <span className="font-bold text-white">TOTAL EN CAJA:</span>
                <span className="text-2xl font-black text-white">${totalAmount.toFixed(2)}</span>
              </div>
            </div>

            {type === 'cierre' && !loadingSummary && (
              <div className={`rounded-lg p-3 mt-2 ${Math.abs(difference) < 0.01 ? 'bg-green-800' : 'bg-red-800'}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-white/70">Efectivo esperado (apertura + ventas efectivo):</p>
                    <p className="text-sm font-bold text-white">${expectedCash.toFixed(2)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-white/70">Diferencia:</p>
                    <p className={`text-xl font-black ${Math.abs(difference) < 0.01 ? 'text-green-300' : 'text-red-300'}`}>
                      {difference >= 0 ? '+' : ''}${difference.toFixed(2)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 mt-1">
                  {Math.abs(difference) < 0.01 ? (
                    <><CheckCircle className="w-4 h-4 text-green-400" /><span className="text-sm text-green-300 font-semibold">Caja cuadrada</span></>
                  ) : (
                    <><AlertCircle className="w-4 h-4 text-red-400" /><span className="text-sm text-red-300">{difference > 0 ? 'Sobrante en caja' : 'Faltante en caja'}</span></>
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notas (opcional)</label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={2}
              placeholder="Observaciones, diferencias, etc."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none text-sm"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              onClick={onClose}
              className="flex-1 px-4 py-3 border-2 border-gray-300 rounded-xl text-gray-700 hover:bg-gray-50 font-semibold transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleConfirm}
              disabled={saving}
              className={`flex-2 px-6 py-3 rounded-xl text-white font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${isApertura ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}`}
              style={{ flex: 2 }}
            >
              {saving ? (
                <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div> Guardando...</>
              ) : (
                <>{isApertura ? 'Confirmar Apertura' : 'Confirmar Cierre de Caja'} — ${totalAmount.toFixed(2)}</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
