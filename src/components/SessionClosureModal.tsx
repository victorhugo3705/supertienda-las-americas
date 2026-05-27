import { useState, useEffect } from 'react';
import { X, DollarSign, ShoppingBag, CreditCard, Banknote, Smartphone, CheckCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface SessionClosureModalProps {
  sessionId: string;
  employeeName: string;
  loginTime: string;
  onClose: () => void;
  onConfirmClose: () => void;
}

interface SessionSummary {
  totalSales: number;
  totalCash: number;
  totalCard: number;
  totalTransfer: number;
  salesCount: number;
}

export default function SessionClosureModal({
  sessionId,
  employeeName,
  loginTime,
  onClose,
  onConfirmClose
}: SessionClosureModalProps) {
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [cashInRegister, setCashInRegister] = useState('');
  const [difference, setDifference] = useState(0);
  const [notes, setNotes] = useState('');
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    loadSessionSummary();
  }, [sessionId]);

  useEffect(() => {
    if (summary) {
      const entered = parseFloat(cashInRegister) || 0;
      setDifference(entered - summary.totalCash);
    }
  }, [cashInRegister, summary]);

  const loadSessionSummary = async () => {
    try {
      const { data: sales, error } = await supabase
        .from('sales')
        .select('total, payment_method')
        .gte('created_at', loginTime)
        .eq('status', 'completed');

      if (error) throw error;

      const totalSales = sales?.reduce((sum, sale) => sum + Number(sale.total), 0) || 0;
      const totalCash = sales?.filter(s => s.payment_method === 'cash').reduce((sum, sale) => sum + Number(sale.total), 0) || 0;
      const totalCard = sales?.filter(s => s.payment_method === 'card').reduce((sum, sale) => sum + Number(sale.total), 0) || 0;
      const totalTransfer = sales?.filter(s => s.payment_method === 'transfer').reduce((sum, sale) => sum + Number(sale.total), 0) || 0;
      const salesCount = sales?.length || 0;

      setSummary({
        totalSales,
        totalCash,
        totalCard,
        totalTransfer,
        salesCount
      });
    } catch (error) {
      console.error('Error loading session summary:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmClosure = async () => {
    if (!cashInRegister) {
      alert('Por favor ingresa el monto de efectivo en caja');
      return;
    }

    setConfirming(true);

    try {
      const closureData = {
        session_id: sessionId,
        total_sales: summary?.totalSales || 0,
        total_cash: summary?.totalCash || 0,
        total_card: summary?.totalCard || 0,
        total_transfer: summary?.totalTransfer || 0,
        sales_count: summary?.salesCount || 0,
        cash_in_register: parseFloat(cashInRegister),
        difference: difference,
        notes: notes || null,
        closed_at: new Date().toISOString()
      };

      await supabase
        .from('session_closures')
        .insert([closureData]);

      onConfirmClose();
    } catch (error) {
      console.error('Error closing session:', error);
      alert('Error al cerrar la sesión. Por favor intenta de nuevo.');
    } finally {
      setConfirming(false);
    }
  };

  const loginDate = new Date(loginTime);
  const currentDate = new Date();
  const duration = Math.floor((currentDate.getTime() - loginDate.getTime()) / (1000 * 60));
  const hours = Math.floor(duration / 60);
  const minutes = duration % 60;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center p-6 border-b border-gray-200">
          <h2 className="text-2xl font-bold text-gray-900">
            Cierre de Sesión
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-semibold text-blue-900">Información de Sesión</h3>
            </div>
            <div className="space-y-1 text-sm text-blue-800">
              <p><span className="font-medium">Empleado:</span> {employeeName}</p>
              <p><span className="font-medium">Inicio:</span> {loginDate.toLocaleString('es-EC')}</p>
              <p><span className="font-medium">Duración:</span> {hours}h {minutes}m</p>
            </div>
          </div>

          {loading ? (
            <div className="text-center py-8">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
              <p className="text-gray-600 mt-2">Calculando resumen...</p>
            </div>
          ) : (
            <>
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-6">
                <h3 className="text-lg font-bold text-gray-900 mb-4">Resumen de Ventas</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                  <div className="bg-white rounded-lg p-4 border border-gray-200">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-gray-600">Total Vendido</p>
                        <p className="text-2xl font-bold text-green-600">
                          ${summary?.totalSales.toFixed(2)}
                        </p>
                      </div>
                      <DollarSign className="w-10 h-10 text-green-600 opacity-20" />
                    </div>
                  </div>

                  <div className="bg-white rounded-lg p-4 border border-gray-200">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-gray-600">Número de Ventas</p>
                        <p className="text-2xl font-bold text-blue-600">
                          {summary?.salesCount}
                        </p>
                      </div>
                      <ShoppingBag className="w-10 h-10 text-blue-600 opacity-20" />
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="font-semibold text-gray-900 text-sm">Desglose por Método de Pago:</h4>

                  <div className="flex items-center justify-between p-3 bg-white rounded-lg border border-gray-200">
                    <div className="flex items-center">
                      <Banknote className="w-5 h-5 text-green-600 mr-3" />
                      <span className="text-gray-700">Efectivo</span>
                    </div>
                    <span className="font-semibold text-gray-900">
                      ${summary?.totalCash.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-white rounded-lg border border-gray-200">
                    <div className="flex items-center">
                      <CreditCard className="w-5 h-5 text-blue-600 mr-3" />
                      <span className="text-gray-700">Tarjeta</span>
                    </div>
                    <span className="font-semibold text-gray-900">
                      ${summary?.totalCard.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-white rounded-lg border border-gray-200">
                    <div className="flex items-center">
                      <Smartphone className="w-5 h-5 text-purple-600 mr-3" />
                      <span className="text-gray-700">Transferencia</span>
                    </div>
                    <span className="font-semibold text-gray-900">
                      ${summary?.totalTransfer.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6">
                <h3 className="text-lg font-bold text-gray-900 mb-4">Cuadre de Caja</h3>

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Efectivo esperado en caja: <span className="text-green-600 font-bold">${summary?.totalCash.toFixed(2)}</span>
                    </label>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Efectivo real en caja *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={cashInRegister}
                      onChange={(e) => setCashInRegister(e.target.value)}
                      onWheel={(e) => e.currentTarget.blur()}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="0.00"
                      required
                    />
                  </div>

                  {cashInRegister && (
                    <div className={`p-4 rounded-lg ${
                      Math.abs(difference) < 0.01
                        ? 'bg-green-50 border border-green-200'
                        : 'bg-red-50 border border-red-200'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className={`font-semibold ${
                          Math.abs(difference) < 0.01 ? 'text-green-900' : 'text-red-900'
                        }`}>
                          Diferencia:
                        </span>
                        <span className={`text-xl font-bold ${
                          Math.abs(difference) < 0.01 ? 'text-green-600' : 'text-red-600'
                        }`}>
                          {difference > 0 ? '+' : ''}${difference.toFixed(2)}
                        </span>
                      </div>
                      {Math.abs(difference) < 0.01 && (
                        <div className="flex items-center mt-2 text-green-700">
                          <CheckCircle className="w-5 h-5 mr-2" />
                          <span className="text-sm">¡Caja cuadrada!</span>
                        </div>
                      )}
                      {Math.abs(difference) >= 0.01 && (
                        <p className="text-sm text-red-700 mt-2">
                          {difference > 0 ? 'Hay más efectivo del esperado' : 'Falta efectivo en caja'}
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Notas o comentarios (opcional)
                    </label>
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={3}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="Ej: Diferencia por redondeo, faltante explicado, etc."
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-medium transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleConfirmClosure}
                  disabled={!cashInRegister || confirming}
                  className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center"
                >
                  {confirming ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      Cerrando...
                    </>
                  ) : (
                    'Confirmar Cierre de Sesión'
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
