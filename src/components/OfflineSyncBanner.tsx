import { useState, useEffect, useCallback } from 'react';
import { WifiOff, Wifi, RefreshCw, CheckCircle, AlertTriangle, X, ChevronDown, ChevronUp } from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  getOfflineQueue,
  markSaleSynced,
  markSaleError,
  clearSyncedSales,
  getPendingCount,
  type OfflineSale,
} from '../utils/offlineQueue';

interface Props {
  onSyncComplete?: () => void;
}

export default function OfflineSyncBanner({ onSyncComplete }: Props) {
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(getPendingCount());
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{ success: number; failed: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [queue, setQueue] = useState<OfflineSale[]>([]);

  const refreshQueue = useCallback(() => {
    const q = getOfflineQueue();
    setQueue(q);
    setPendingCount(q.filter(s => !s.synced).length);
  }, []);

  useEffect(() => {
    refreshQueue();
    const interval = setInterval(refreshQueue, 3000);
    return () => clearInterval(interval);
  }, [refreshQueue]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      refreshQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshQueue]);

  const syncSale = async (sale: OfflineSale): Promise<boolean> => {
    try {
      const { data: saleData, error: saleError } = await supabase
        .from('sales')
        .insert([{
          subtotal: sale.subtotal,
          tax: sale.tax,
          total: sale.total,
          discount: 0,
          payment_method: sale.payment_method,
          status: 'completed',
          amount_received: sale.amount_received,
          change_given: sale.change_given,
          payment_proof_url: null,
          created_by: sale.created_by,
          register_number: sale.register_number ?? 1,
          customer_type: sale.customer_type,
          customer_name: sale.customer_name,
          customer_identification: sale.customer_identification,
        }])
        .select()
        .maybeSingle();

      if (saleError || !saleData) throw saleError || new Error('Sin datos');

      const saleItems = sale.items.map(item => ({
        sale_id: saleData.id,
        product_id: item.product_id,
        product_name: item.product_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        unit_cost: item.unit_cost ?? 0,
        subtotal: item.subtotal,
      }));

      const { error: itemsError } = await supabase.from('sale_items').insert(saleItems);
      if (itemsError) throw itemsError;

      for (const upd of sale.stock_updates) {
        await supabase
          .from('products')
          .update({
            stock_exhibition: upd.new_stock_exhibition,
            total_potential_profit: upd.total_potential_profit,
          })
          .eq('id', upd.product_id);
      }

      markSaleSynced(sale.id);
      return true;
    } catch (err) {
      markSaleError(sale.id, err instanceof Error ? err.message : 'Error desconocido');
      return false;
    }
  };

  const handleSync = async () => {
    if (syncing || !isOnline) return;
    setSyncing(true);
    setSyncResult(null);

    const pending = getOfflineQueue().filter(s => !s.synced);
    let success = 0;
    let failed = 0;

    for (const sale of pending) {
      const ok = await syncSale(sale);
      if (ok) success++; else failed++;
    }

    clearSyncedSales();
    refreshQueue();
    setSyncResult({ success, failed });
    setSyncing(false);

    if (success > 0) onSyncComplete?.();

    setTimeout(() => setSyncResult(null), 6000);
  };

  const totalInQueue = queue.length;
  const syncedCount = queue.filter(s => s.synced).length;

  if (!isOnline && pendingCount === 0 && totalInQueue === 0) {
    return (
      <div className="flex items-center gap-2 bg-red-600 text-white px-4 py-2 text-sm font-medium">
        <WifiOff className="w-4 h-4 shrink-0" />
        <span>Sin conexion - Las ventas se guardaran localmente al cobrar</span>
      </div>
    );
  }

  if (!isOnline && pendingCount > 0) {
    return (
      <div className="bg-red-600 text-white text-sm">
        <div className="flex items-center gap-2 px-4 py-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span className="font-semibold">{pendingCount} venta{pendingCount !== 1 ? 's' : ''} pendiente{pendingCount !== 1 ? 's' : ''} por sincronizar</span>
          <span className="text-red-200 text-xs ml-1">- Sin internet, cobros registrados localmente</span>
          <button
            onClick={() => setExpanded(e => !e)}
            className="ml-auto text-red-200 hover:text-white transition-colors"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
        {expanded && (
          <div className="border-t border-red-500 px-4 py-3 space-y-1 max-h-40 overflow-y-auto">
            {queue.filter(s => !s.synced).map(sale => (
              <div key={sale.id} className="flex items-center justify-between text-xs bg-red-700 rounded px-2 py-1">
                <span>{new Date(sale.timestamp).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
                <span>${sale.total.toFixed(2)} - {sale.items.length} producto{sale.items.length !== 1 ? 's' : ''}</span>
                <span className="text-red-300">{sale.payment_method === 'cash' ? 'Efectivo' : sale.payment_method === 'card' ? 'Tarjeta' : 'Transferencia'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (isOnline && pendingCount > 0) {
    return (
      <div className="bg-amber-500 text-white text-sm">
        <div className="flex items-center gap-2 px-4 py-2">
          <Wifi className="w-4 h-4 shrink-0" />
          <span className="font-semibold">Conexion restaurada</span>
          <span className="text-amber-100 text-xs">- {pendingCount} venta{pendingCount !== 1 ? 's' : ''} pendiente{pendingCount !== 1 ? 's' : ''} de sincronizar</span>
          <button
            onClick={handleSync}
            disabled={syncing}
            className="ml-auto flex items-center gap-1.5 bg-white text-amber-700 hover:bg-amber-50 px-3 py-1 rounded-full font-semibold text-xs transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Sincronizando...' : 'Sincronizar ahora'}
          </button>
          <button
            onClick={() => setExpanded(e => !e)}
            className="text-amber-100 hover:text-white transition-colors ml-1"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
        {expanded && (
          <div className="border-t border-amber-400 px-4 py-3 space-y-1 max-h-48 overflow-y-auto">
            {queue.filter(s => !s.synced).map(sale => (
              <div key={sale.id} className="flex items-center justify-between text-xs bg-amber-600 rounded px-2 py-1">
                <span>{new Date(sale.timestamp).toLocaleString('es-ES', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</span>
                <span className="font-semibold">${sale.total.toFixed(2)}</span>
                <span>{sale.items.length} prod.</span>
                <span>{sale.payment_method === 'cash' ? 'Efectivo' : sale.payment_method === 'card' ? 'Tarjeta' : 'Transferencia'}</span>
                {sale.sync_error && <span className="text-red-300 truncate max-w-24" title={sale.sync_error}>Error</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (syncResult) {
    return (
      <div className={`flex items-center gap-2 px-4 py-2 text-sm font-medium ${syncResult.failed > 0 ? 'bg-amber-500 text-white' : 'bg-green-600 text-white'}`}>
        {syncResult.failed > 0 ? (
          <AlertTriangle className="w-4 h-4 shrink-0" />
        ) : (
          <CheckCircle className="w-4 h-4 shrink-0" />
        )}
        <span>
          {syncResult.success > 0 && `${syncResult.success} venta${syncResult.success !== 1 ? 's' : ''} sincronizada${syncResult.success !== 1 ? 's' : ''} correctamente`}
          {syncResult.failed > 0 && ` - ${syncResult.failed} con error`}
        </span>
        <button onClick={() => setSyncResult(null)} className="ml-auto opacity-70 hover:opacity-100">
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return null;
}
