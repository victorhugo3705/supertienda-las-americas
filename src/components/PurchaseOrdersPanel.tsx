import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import {
  ClipboardList, X, Calendar, Truck, Trash2, RefreshCw,
  ChevronRight, Check,
} from 'lucide-react';

interface PurchaseOrderItem {
  id: string;
  product_name: string;
  supplier: string;
  qty_to_order: number;
  unit_cost: number;
}

interface PurchaseOrder {
  id: string;
  order_date: string;
  notes: string;
  status: string;
  supplier_name: string;
  items: PurchaseOrderItem[];
}

export default function PurchaseOrdersPanel() {
  const [open, setOpen] = useState(false);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [dateFilter, setDateFilter] = useState(new Date().toISOString().split('T')[0]);
  const [showAll, setShowAll] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [receivingId, setReceivingId] = useState<string | null>(null);

  const loadOrders = useCallback(async (date: string, all: boolean) => {
    setLoading(true);
    try {
      let q = supabase
        .from('purchase_orders')
        .select('id, order_date, notes, status, supplier_name, created_at')
        .order('order_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (date) q = q.eq('order_date', date);
      if (!all) q = q.eq('status', 'pending');
      const { data: ordersData } = await q;
      if (!ordersData || ordersData.length === 0) { setOrders([]); return; }
      const ids = ordersData.map((o: any) => o.id);
      const { data: itemsData } = await supabase
        .from('purchase_order_items')
        .select('id, order_id, product_name, supplier, qty_to_order, unit_cost')
        .in('order_id', ids);
      const byOrder: Record<string, PurchaseOrderItem[]> = {};
      for (const item of (itemsData || [])) {
        if (!byOrder[item.order_id]) byOrder[item.order_id] = [];
        byOrder[item.order_id].push(item);
      }
      const mapped = ordersData.map((o: any) => ({ ...o, items: byOrder[o.id] || [] }));
      setOrders(mapped);
      if (mapped.length > 0) setExpandedId(mapped[0].id);
    } finally {
      setLoading(false);
    }
  }, []);

  // Global Shift+P handler
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Don't trigger when typing in inputs/textareas
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      if (e.shiftKey && e.key === 'P') {
        e.preventDefault();
        const today = new Date().toISOString().split('T')[0];
        setDateFilter(today);
        loadOrders(today, false);
        setOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [loadOrders]);

  const deleteOrder = async (id: string) => {
    setDeletingId(id);
    try {
      await supabase.from('purchase_orders').delete().eq('id', id);
      setOrders(prev => prev.filter(o => o.id !== id));
    } finally {
      setDeletingId(null);
    }
  };

  const markReceived = async (id: string) => {
    setReceivingId(id);
    try {
      await supabase.from('purchase_orders').update({ status: 'received', received_at: new Date().toISOString() }).eq('id', id);
      if (showAll) {
        setOrders(prev => prev.map(o => o.id === id ? { ...o, status: 'received' } : o));
      } else {
        setOrders(prev => prev.filter(o => o.id !== id));
      }
    } finally {
      setReceivingId(null);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              <ClipboardList className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900">Pedidos a Proveedores</h3>
              <p className="text-xs text-gray-500">Shift+P para abrir en cualquier pantalla</p>
            </div>
          </div>
          <button onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-700 transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Filters */}
        <div className="px-6 py-3 border-b border-gray-100 bg-gray-50 space-y-2.5">
          <div className="flex items-center gap-3 flex-wrap">
            <Calendar className="w-4 h-4 text-gray-500" />
            <label className="text-sm font-semibold text-gray-700">Fecha:</label>
            <input
              type="date"
              value={dateFilter}
              onChange={e => { setDateFilter(e.target.value); loadOrders(e.target.value, showAll); }}
              className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
            />
            <button
              onClick={() => { const t = new Date().toISOString().split('T')[0]; setDateFilter(t); loadOrders(t, showAll); }}
              className="px-3 py-1.5 text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg font-semibold transition-colors"
            >
              Hoy
            </button>
            <button
              onClick={() => { setDateFilter(''); loadOrders('', showAll); }}
              className="px-3 py-1.5 text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg font-semibold transition-colors"
            >
              Todos
            </button>
            {loading && <RefreshCw className="w-4 h-4 text-emerald-500 animate-spin ml-auto" />}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { const next = !showAll; setShowAll(next); loadOrders(dateFilter, next); }}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors border ${
                showAll
                  ? 'bg-gray-700 text-white border-gray-700'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              {showAll ? 'Mostrando todos' : 'Solo pendientes'}
            </button>
            <span className="text-xs text-gray-400">
              {showAll ? 'Incluye pedidos ya recibidos' : 'Oculta pedidos que ya llegaron'}
            </span>
          </div>
        </div>

        {/* Order list */}
        <div className="overflow-y-auto flex-1 px-4 py-3 space-y-3">
          {!loading && orders.length === 0 && (
            <div className="py-12 text-center">
              <ClipboardList className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 font-medium">No hay pedidos pendientes</p>
              <p className="text-gray-400 text-xs mt-1">
                {showAll ? 'No hay pedidos para esta fecha' : 'Todos los pedidos han llegado o no hay pedidos para esta fecha'}
              </p>
            </div>
          )}

          {orders.map(order => {
            const isExpanded = expandedId === order.id;
            const isReceived = order.status === 'received';
            const bySupplier: Record<string, PurchaseOrderItem[]> = {};
            for (const item of order.items) {
              if (!bySupplier[item.supplier]) bySupplier[item.supplier] = [];
              bySupplier[item.supplier].push(item);
            }
            const suppliers = Object.keys(bySupplier);
            const displaySupplier = order.supplier_name || suppliers[0] || '';
            const dateLabel = new Date(order.order_date + 'T12:00:00').toLocaleDateString('es-EC', {
              weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
            });

            return (
              <div key={order.id} className={`border rounded-xl overflow-hidden ${isReceived ? 'border-green-200' : 'border-gray-200'}`}>
                {/* Order header row */}
                <div
                  className={`flex items-center justify-between px-4 py-3 cursor-pointer transition-colors ${isReceived ? 'bg-green-50 hover:bg-green-100' : 'bg-gray-50 hover:bg-gray-100'}`}
                  onClick={() => setExpandedId(isExpanded ? null : order.id)}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ChevronRight className={`w-4 h-4 text-gray-500 flex-shrink-0 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                    <div className="min-w-0">
                      {/* Supplier name — large and prominent */}
                      {displaySupplier && (
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <Truck className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                          <span className="text-sm font-black text-emerald-800 uppercase tracking-wide truncate">
                            {displaySupplier}
                          </span>
                          {suppliers.length > 1 && (
                            <span className="text-xs text-gray-400 flex-shrink-0">+{suppliers.length - 1} más</span>
                          )}
                        </div>
                      )}
                      <p className="text-xs text-gray-500 capitalize">{dateLabel}</p>
                      <p className="text-xs text-gray-400">
                        {order.items.length} producto{order.items.length !== 1 ? 's' : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {isReceived ? (
                      <span className="flex items-center gap-1 px-2.5 py-1 bg-green-200 text-green-800 rounded-full text-xs font-bold">
                        <Check className="w-3 h-3" /> Llegó
                      </span>
                    ) : (
                      <button
                        onClick={e => { e.stopPropagation(); markReceived(order.id); }}
                        disabled={receivingId === order.id}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-60"
                      >
                        {receivingId === order.id
                          ? <RefreshCw className="w-3 h-3 animate-spin" />
                          : <Check className="w-3 h-3" />}
                        Pedido llegó
                      </button>
                    )}
                    <button
                      onClick={e => { e.stopPropagation(); if (confirm('¿Eliminar este pedido?')) deleteOrder(order.id); }}
                      disabled={deletingId === order.id}
                      className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Items expandable */}
                {isExpanded && (
                  <div className="divide-y divide-gray-100">
                    {Object.entries(bySupplier).map(([supplier, items]) => (
                      <div key={supplier} className="px-4 py-3">
                        <div className="flex items-center gap-2 mb-2">
                          <Truck className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                          <span className="text-xs font-bold text-emerald-800 uppercase tracking-wide">{supplier}</span>
                        </div>
                        <div className="space-y-1.5 pl-5">
                          {items.map(item => (
                            <div key={item.id} className="flex items-center justify-between">
                              <span className="text-sm text-gray-800 font-medium">{item.product_name}</span>
                              <div className="flex items-center gap-3">
                                {item.unit_cost > 0 && (
                                  <span className="text-xs text-gray-400">Costo: ${item.unit_cost.toFixed(4)}</span>
                                )}
                                <span className="bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full text-xs">
                                  {item.qty_to_order} {item.qty_to_order === 1 ? 'unidad' : 'unidades'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
