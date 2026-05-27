import { useState, useEffect, useMemo, useCallback, memo } from 'react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';
import {
  Package, AlertTriangle, TrendingDown, RefreshCw, Search,
  ChevronDown, ChevronUp, ShoppingCart, Truck, X, DollarSign, TrendingUp, Pencil, Check,
  ClipboardList, Plus, Minus, Calendar, Trash2, ChevronRight
} from 'lucide-react';

interface ProductStock {
  id: string;
  name: string;
  barcode: string | null;
  sku: string | null;
  stock_exhibition: number;
  stock_warehouse: number;
  min_stock: number;
  unit_cost: number;
  price_pv: number;
  supplier: string | null;
  supplier_id: string | null;
  category_name: string | null;
  units_today: number;
  revenue_today: number;
  profit_today: number;
  units_week: number;
  revenue_week: number;
  profit_week: number;
  units_month: number;
  revenue_month: number;
  profit_month: number;
  units_custom: number;
  revenue_custom: number;
  profit_custom: number;
  // pre-computed
  total_stock: number;
  stock_status: 'out' | 'low' | 'ok';
}

type SortField = 'name' | 'total_stock' | 'units_period' | 'stock_status';
type SortDir = 'asc' | 'desc';
type FilterStatus = 'all' | 'low' | 'out' | 'ok';
type Period = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

const LOW_STOCK_THRESHOLD = 15;
const PAGE_SIZE_TABLE = 100;

// Isolated edit input — never re-renders the whole table
const StockEditInput = memo(({
  value,
  onChange,
  onSave,
  onCancel,
}: {
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) => (
  <div className="flex items-center justify-center gap-1">
    <input
      type="number"
      autoFocus
      value={value}
      onChange={e => onChange(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') onSave(); if (e.key === 'Escape') onCancel(); }}
      className="w-16 text-center px-1 py-0.5 border border-blue-400 rounded text-sm font-semibold focus:outline-none focus:ring-1 focus:ring-blue-500"
    />
    <button onClick={onSave} className="text-green-600 hover:text-green-800"><Check className="w-3.5 h-3.5" /></button>
  </div>
));

export default function StockControl() {
  const { activeStore, isConsolidatedView } = useStore();
  const [products, setProducts] = useState<ProductStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('stock_status');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [period, setPeriod] = useState<Period>('week');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [page, setPage] = useState(0);

  const [supplierModal, setSupplierModal] = useState<{ name: string; id: string | null; products: ProductStock[] } | null>(null);

  // Pedidos (purchase orders)
  // orderQtys: productId → qty string mientras el modal de proveedor está abierto
  const [orderQtys, setOrderQtys] = useState<Record<string, string>>({});
  const [savingOrder, setSavingOrder] = useState(false);

  // Panel de pedidos (Shift+P)
  interface PurchaseOrderItem { id: string; product_name: string; supplier: string; qty_to_order: number; unit_cost: number; }
  interface PurchaseOrder { id: string; order_date: string; notes: string; status: string; supplier_name: string; items: PurchaseOrderItem[]; }
  const [ordersPanel, setOrdersPanel] = useState(false);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersFilter, setOrdersFilter] = useState(new Date().toISOString().split('T')[0]);
  const [ordersShowAll, setOrdersShowAll] = useState(false);
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [markingReceivedId, setMarkingReceivedId] = useState<string | null>(null);

  type StockField = 'stock_exhibition' | 'stock_warehouse';
  const [editingStock, setEditingStock] = useState<{ id: string; field: StockField; value: string } | null>(null);
  const [stockSaveError, setStockSaveError] = useState<string | null>(null);

  const startEditStock = useCallback((id: string, field: StockField, current: number) => {
    setEditingStock({ id, field, value: current.toString() });
  }, []);

  const cancelEditStock = useCallback(() => setEditingStock(null), []);

  const saveEditStock = useCallback(async () => {
    if (!editingStock) return;
    const newVal = parseFloat(editingStock.value);
    if (isNaN(newVal) || newVal < 0) { setEditingStock(null); return; }
    setStockSaveError(null);
    // Optimistic update immediately — no waiting for DB
    const snapshot = editingStock;
    const updater = (p: ProductStock) => {
      if (p.id !== snapshot.id) return p;
      const updated = { ...p, [snapshot.field]: newVal };
      updated.total_stock = updated.stock_exhibition + updated.stock_warehouse;
      updated.stock_status = updated.total_stock <= 0 ? 'out' : updated.total_stock < LOW_STOCK_THRESHOLD ? 'low' : 'ok';
      return updated;
    };
    setProducts(prev => prev.map(updater));
    setSupplierModal(prev => prev ? { ...prev, products: prev.products.map(updater) } : prev);
    setEditingStock(null);
    // DB write in background
    try {
      if (activeStore && !isConsolidatedView) {
        const { data: existing } = await supabase
          .from('product_store_stock')
          .select('id')
          .eq('product_id', snapshot.id)
          .eq('store_id', activeStore.id)
          .maybeSingle();
        if (existing) {
          await supabase.from('product_store_stock')
            .update({ [snapshot.field]: newVal })
            .eq('product_id', snapshot.id)
            .eq('store_id', activeStore.id);
        } else {
          await supabase.from('product_store_stock').insert({
            product_id: snapshot.id,
            store_id: activeStore.id,
            [snapshot.field]: newVal,
          });
        }
      } else {
        await supabase.from('products')
          .update({ [snapshot.field]: newVal })
          .eq('id', snapshot.id);
      }
    } catch (err: any) {
      console.error('Error updating stock:', err);
      setStockSaveError(err.message || 'Error al guardar');
    }
  }, [editingStock, activeStore, isConsolidatedView]);

  const loadData = async () => {
    setLoading(true);
    try {
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const todayEnd = new Date(todayStart.getTime() + 86400000);
      const yesterdayStart = new Date(todayStart.getTime() - 86400000);
      const weekStart = new Date(todayStart.getTime() - 7 * 86400000);
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      const FETCH_SIZE = 1000;

      // Load products (paginated)
      let allRawProds: any[] = [];
      let pg = 0;
      while (true) {
        const { data, error } = await supabase
          .from('products')
          .select('id, name, barcode, sku, stock_exhibition, stock_warehouse, min_stock, unit_cost, price_pv, supplier, supplier_id, category_id, product_store_stock!left(stock_exhibition, stock_warehouse, store_id)')
          .eq('active', true)
          .order('name')
          .range(pg * FETCH_SIZE, (pg + 1) * FETCH_SIZE - 1);
        if (error || !data || data.length === 0) break;
        allRawProds = allRawProds.concat(data);
        if (data.length < FETCH_SIZE) break;
        pg++;
      }
      if (!allRawProds.length) { setLoading(false); return; }

      // Load sale items from month start (paginated) — and yesterday in parallel
      const [saleResult, ydResult, catsResult] = await Promise.all([
        (async () => {
          let all: any[] = [];
          let p2 = 0;
          while (true) {
            const { data } = await supabase
              .from('sale_items')
              .select('product_id, quantity, unit_price, unit_cost, created_at')
              .gte('created_at', monthStart.toISOString())
              .range(p2 * FETCH_SIZE, (p2 + 1) * FETCH_SIZE - 1);
            if (!data || data.length === 0) break;
            all = all.concat(data);
            if (data.length < FETCH_SIZE) break;
            p2++;
          }
          return all;
        })(),
        supabase
          .from('sale_items')
          .select('product_id, quantity, unit_price, unit_cost')
          .gte('created_at', yesterdayStart.toISOString())
          .lt('created_at', todayStart.toISOString()),
        supabase.from('categories').select('id, name'),
      ]);

      const catMap: Record<string, string> = {};
      (catsResult.data || []).forEach((c: any) => { catMap[c.id] = c.name; });

      type Agg = { units: number; revenue: number; profit: number };
      const todayMap: Record<string, Agg> = {};
      const weekMap: Record<string, Agg> = {};
      const monthMap: Record<string, Agg> = {};
      const yesterdayMap: Record<string, Agg> = {};

      const acc = (map: Record<string, Agg>, pid: string, qty: number, rev: number, prof: number) => {
        if (!map[pid]) map[pid] = { units: 0, revenue: 0, profit: 0 };
        map[pid].units += qty;
        map[pid].revenue += rev;
        map[pid].profit += prof;
      };

      const todayISO = todayStart.toISOString();
      const todayEndISO = todayEnd.toISOString();
      const weekISO = weekStart.toISOString();

      for (const item of saleResult) {
        const pid = item.product_id;
        if (!pid) continue;
        const qty = parseFloat(item.quantity) || 0;
        const price = parseFloat(item.unit_price) || 0;
        const cost = parseFloat(item.unit_cost) || 0;
        const rev = qty * price;
        const prof = qty * (price - cost);
        const ts = item.created_at;
        acc(monthMap, pid, qty, rev, prof);
        if (ts >= weekISO) acc(weekMap, pid, qty, rev, prof);
        if (ts >= todayISO && ts < todayEndISO) acc(todayMap, pid, qty, rev, prof);
      }

      for (const item of (ydResult.data || [])) {
        const pid = item.product_id;
        if (!pid) continue;
        const qty = parseFloat(item.quantity) || 0;
        const price = parseFloat(item.unit_price) || 0;
        const cost = parseFloat(item.unit_cost) || 0;
        acc(yesterdayMap, pid, qty * price, qty * (price - cost), qty);
        // fix: correct order
        if (!yesterdayMap[pid]) yesterdayMap[pid] = { units: 0, revenue: 0, profit: 0 };
        yesterdayMap[pid].units += qty;
        yesterdayMap[pid].revenue += qty * price;
        yesterdayMap[pid].profit += qty * (price - cost);
      }

      const result: ProductStock[] = allRawProds.map((p: any) => {
        let ex = p.stock_exhibition || 0;
        let wh = p.stock_warehouse || 0;
        if (!isConsolidatedView && activeStore?.id) {
          const ss = Array.isArray(p.product_store_stock)
            ? p.product_store_stock.find((s: any) => s.store_id === activeStore.id) || null
            : null;
          ex = ss ? ss.stock_exhibition : ex;
          wh = ss ? ss.stock_warehouse : wh;
        } else if (Array.isArray(p.product_store_stock) && p.product_store_stock.length > 0) {
          ex = p.product_store_stock.reduce((s: number, ps: any) => s + (ps.stock_exhibition || 0), 0);
          wh = p.product_store_stock.reduce((s: number, ps: any) => s + (ps.stock_warehouse || 0), 0);
        }
        const total = ex + wh;
        const status: ProductStock['stock_status'] = total <= 0 ? 'out' : total < LOW_STOCK_THRESHOLD ? 'low' : 'ok';
        return {
          id: p.id,
          name: p.name,
          barcode: p.barcode,
          sku: p.sku,
          stock_exhibition: ex,
          stock_warehouse: wh,
          total_stock: total,
          stock_status: status,
          min_stock: p.min_stock || 0,
          unit_cost: p.unit_cost || 0,
          price_pv: p.price_pv || 0,
          supplier: p.supplier || null,
          supplier_id: p.supplier_id || null,
          category_name: p.category_id ? (catMap[p.category_id] || null) : null,
          units_today: todayMap[p.id]?.units || 0,
          revenue_today: todayMap[p.id]?.revenue || 0,
          profit_today: todayMap[p.id]?.profit || 0,
          units_week: weekMap[p.id]?.units || 0,
          revenue_week: weekMap[p.id]?.revenue || 0,
          profit_week: weekMap[p.id]?.profit || 0,
          units_month: monthMap[p.id]?.units || 0,
          revenue_month: monthMap[p.id]?.revenue || 0,
          profit_month: monthMap[p.id]?.profit || 0,
          units_custom: yesterdayMap[p.id]?.units || 0,
          revenue_custom: yesterdayMap[p.id]?.revenue || 0,
          profit_custom: yesterdayMap[p.id]?.profit || 0,
        };
      });

      setProducts(result);
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
    }
  };

  const loadCustomPeriod = async () => {
    if (!customFrom || !customTo) return;
    const from = new Date(customFrom).toISOString();
    const to = new Date(new Date(customTo).getTime() + 86400000).toISOString();
    const { data: items } = await supabase
      .from('sale_items')
      .select('product_id, quantity, unit_price, unit_cost')
      .gte('created_at', from)
      .lt('created_at', to);
    type Agg = { units: number; revenue: number; profit: number };
    const map: Record<string, Agg> = {};
    for (const item of (items || [])) {
      const pid = item.product_id;
      if (!pid) continue;
      const qty = parseFloat(item.quantity) || 0;
      const price = parseFloat(item.unit_price) || 0;
      const cost = parseFloat(item.unit_cost) || 0;
      if (!map[pid]) map[pid] = { units: 0, revenue: 0, profit: 0 };
      map[pid].units += qty;
      map[pid].revenue += qty * price;
      map[pid].profit += qty * (price - cost);
    }
    setProducts(prev => prev.map(p => ({
      ...p,
      units_custom: map[p.id]?.units || 0,
      revenue_custom: map[p.id]?.revenue || 0,
      profit_custom: map[p.id]?.profit || 0,
    })));
  };

  const getPeriodStats = useCallback((p: ProductStock) => {
    if (period === 'today') return { units: p.units_today, revenue: p.revenue_today, profit: p.profit_today };
    if (period === 'yesterday') return { units: p.units_custom, revenue: p.revenue_custom, profit: p.profit_custom };
    if (period === 'week') return { units: p.units_week, revenue: p.revenue_week, profit: p.profit_week };
    if (period === 'month') return { units: p.units_month, revenue: p.revenue_month, profit: p.profit_month };
    return { units: p.units_custom, revenue: p.revenue_custom, profit: p.profit_custom };
  }, [period]);

  const normalize = useCallback((s: string) =>
    s.toLowerCase()
     .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
     .replace(/[-_]/g, ' ')
     .replace(/\s+/g, ' ')
     .trim(), []);

  // Pre-compute counts from products array (not filtered)
  const { outCount, lowCount, okCount } = useMemo(() => {
    let out = 0, low = 0, ok = 0;
    for (const p of products) {
      if (p.stock_status === 'out') out++;
      else if (p.stock_status === 'low') low++;
      else ok++;
    }
    return { outCount: out, lowCount: low, okCount: ok };
  }, [products]);

  const filtered = useMemo(() => {
    const words = search.trim() ? normalize(search).split(' ').filter(Boolean) : null;
    return products.filter(p => {
      if (words) {
        const haystack = [p.name, p.barcode || '', p.sku || '', p.supplier || '', p.category_name || '']
          .map(normalize).join(' ');
        if (!words.every(w => haystack.includes(w))) return false;
      }
      return filterStatus === 'all' || filterStatus === p.stock_status;
    });
  }, [products, search, filterStatus, normalize]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    const statusOrder = { out: 2, low: 1, ok: 0 };
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortField === 'total_stock') cmp = a.total_stock - b.total_stock;
      else if (sortField === 'units_period') {
        cmp = getPeriodStats(a).units - getPeriodStats(b).units;
      } else {
        cmp = statusOrder[a.stock_status] - statusOrder[b.stock_status];
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });
    return arr;
  }, [filtered, sortField, sortDir, getPeriodStats]);

  // Paginated slice
  const totalPages = Math.ceil(sorted.length / PAGE_SIZE_TABLE);
  const paginated = useMemo(() => sorted.slice(page * PAGE_SIZE_TABLE, (page + 1) * PAGE_SIZE_TABLE), [sorted, page]);

  // Footer totals for current page (pre-computed)
  const pageTotals = useMemo(() => {
    let units = 0, revenue = 0, profit = 0;
    for (const p of sorted) {
      const s = getPeriodStats(p);
      units += s.units;
      revenue += s.revenue;
      profit += s.profit;
    }
    return { units, revenue, profit };
  }, [sorted, getPeriodStats]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  };

  const openSupplierModal = useCallback((p: ProductStock) => {
    if (!p.supplier) return;
    const supplierProds = products.filter(pr => pr.supplier === p.supplier);
    setOrderQtys({});
    setSupplierModal({ name: p.supplier, id: p.supplier_id, products: supplierProds });
  }, [products]);

  const loadOrders = useCallback(async (dateFilter: string, showAll = false) => {
    setOrdersLoading(true);
    try {
      let q = supabase.from('purchase_orders').select('id, order_date, notes, status, supplier_name, created_at').order('order_date', { ascending: false }).order('created_at', { ascending: false });
      if (dateFilter) q = q.eq('order_date', dateFilter);
      if (!showAll) q = q.eq('status', 'pending');
      const { data: ordersData } = await q;
      if (!ordersData) { setOrders([]); return; }
      const ids = ordersData.map((o: any) => o.id);
      if (ids.length === 0) { setOrders([]); return; }
      const { data: itemsData } = await supabase.from('purchase_order_items').select('id, order_id, product_name, supplier, qty_to_order, unit_cost').in('order_id', ids);
      const itemsByOrder: Record<string, PurchaseOrderItem[]> = {};
      for (const item of (itemsData || [])) {
        if (!itemsByOrder[item.order_id]) itemsByOrder[item.order_id] = [];
        itemsByOrder[item.order_id].push(item);
      }
      setOrders(ordersData.map((o: any) => ({ ...o, items: itemsByOrder[o.id] || [] })));
      if (ordersData.length > 0) setExpandedOrder(ordersData[0].id);
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const saveOrderFromModal = useCallback(async () => {
    if (!supplierModal) return;
    const lines = Object.entries(orderQtys).filter(([, v]) => parseFloat(v) > 0);
    if (lines.length === 0) return;
    setSavingOrder(true);
    try {
      const today = new Date().toISOString().split('T')[0];
      const { data: order, error: oErr } = await supabase.from('purchase_orders').insert({ order_date: today, notes: '', supplier_name: supplierModal.name, status: 'pending' }).select('id').single();
      if (oErr || !order) throw new Error(oErr?.message || 'Error creando pedido');
      const items = lines.map(([pid, qty]) => {
        const prod = supplierModal.products.find(p => p.id === pid)!;
        return { order_id: order.id, product_id: pid, product_name: prod.name, supplier: supplierModal.name, supplier_id: supplierModal.id, qty_to_order: parseFloat(qty), unit_cost: prod.unit_cost };
      });
      const { error: iErr } = await supabase.from('purchase_order_items').insert(items);
      if (iErr) throw new Error(iErr.message);
      setOrderQtys({});
      setSupplierModal(null);
      // Open panel to show the new order
      setOrdersFilter(today);
      await loadOrders(today, false);
      setOrdersPanel(true);
    } catch (err: any) {
      alert('Error guardando pedido: ' + err.message);
    } finally {
      setSavingOrder(false);
    }
  }, [supplierModal, orderQtys, loadOrders]);

  const deleteOrder = useCallback(async (orderId: string) => {
    setDeletingOrderId(orderId);
    try {
      await supabase.from('purchase_orders').delete().eq('id', orderId);
      setOrders(prev => prev.filter(o => o.id !== orderId));
    } finally {
      setDeletingOrderId(null);
    }
  }, []);

  const markOrderReceived = useCallback(async (orderId: string) => {
    setMarkingReceivedId(orderId);
    try {
      await supabase.from('purchase_orders').update({ status: 'received', received_at: new Date().toISOString() }).eq('id', orderId);
      setOrders(prev => ordersShowAll ? prev.map(o => o.id === orderId ? { ...o, status: 'received' } : o) : prev.filter(o => o.id !== orderId));
    } finally {
      setMarkingReceivedId(null);
    }
  }, [ordersShowAll]);

  useEffect(() => {
    loadData();
  }, [activeStore?.id, isConsolidatedView]);

  // Shift+P shortcut to open orders panel (also handled globally in App.tsx)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key === 'P') {
        e.preventDefault();
        const today = new Date().toISOString().split('T')[0];
        setOrdersFilter(today);
        loadOrders(today, false);
        setOrdersPanel(p => !p);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [loadOrders]);

  // Reset to page 0 on filter/search/sort changes
  useEffect(() => { setPage(0); }, [search, filterStatus, sortField, sortDir, period]);

  const periodLabel: Record<Period, string> = {
    today: 'Hoy', yesterday: 'Ayer', week: 'Semana', month: 'Mes', custom: 'Periodo',
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ChevronDown className="w-3 h-3 text-gray-400 inline ml-1" />;
    return sortDir === 'desc'
      ? <ChevronDown className="w-3 h-3 text-blue-600 inline ml-1" />
      : <ChevronUp className="w-3 h-3 text-blue-600 inline ml-1" />;
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <Package className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Control de Stock</h2>
              {lastUpdated && <p className="text-xs text-gray-400">Actualizado: {lastUpdated.toLocaleTimeString('es-EC')}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { const t = new Date().toISOString().split('T')[0]; setOrdersFilter(t); loadOrders(t, false); setOrdersPanel(true); }}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm"
              title="Ver pedidos (Shift+P)"
            >
              <ClipboardList className="w-4 h-4" />
              Pedidos
              <span className="text-xs bg-emerald-500 px-1.5 py-0.5 rounded font-mono">⇧P</span>
            </button>
            <button
              onClick={loadData}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mt-4">
          <button
            onClick={() => setFilterStatus(filterStatus === 'out' ? 'all' : 'out')}
            className={`rounded-xl p-3 border-2 text-left transition-all ${filterStatus === 'out' ? 'border-red-400 bg-red-50' : 'border-red-200 bg-red-50 hover:border-red-400'}`}
          >
            <p className="text-xs text-red-600 font-medium flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Sin Stock</p>
            <p className="text-2xl font-bold text-red-700">{outCount}</p>
            <p className="text-xs text-red-500">productos</p>
          </button>
          <button
            onClick={() => setFilterStatus(filterStatus === 'low' ? 'all' : 'low')}
            className={`rounded-xl p-3 border-2 text-left transition-all ${filterStatus === 'low' ? 'border-amber-400 bg-amber-50' : 'border-amber-200 bg-amber-50 hover:border-amber-400'}`}
          >
            <p className="text-xs text-amber-600 font-medium flex items-center gap-1"><TrendingDown className="w-3 h-3" />Stock Bajo (&lt;{LOW_STOCK_THRESHOLD})</p>
            <p className="text-2xl font-bold text-amber-700">{lowCount}</p>
            <p className="text-xs text-amber-500">productos</p>
          </button>
          <button
            onClick={() => setFilterStatus(filterStatus === 'ok' ? 'all' : 'ok')}
            className={`rounded-xl p-3 border-2 text-left transition-all ${filterStatus === 'ok' ? 'border-green-400 bg-green-50' : 'border-green-200 bg-green-50 hover:border-green-400'}`}
          >
            <p className="text-xs text-green-600 font-medium flex items-center gap-1"><Package className="w-3 h-3" />Stock OK</p>
            <p className="text-2xl font-bold text-green-700">{okCount}</p>
            <p className="text-xs text-green-500">productos</p>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 flex flex-wrap gap-3 items-end">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por nombre, código, proveedor..."
            className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
          {(['today', 'yesterday', 'week', 'month', 'custom'] as Period[]).map(p => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${period === p ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              {periodLabel[p]}
            </button>
          ))}
        </div>

        {period === 'custom' && (
          <div className="flex items-center gap-2">
            <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
              className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500" />
            <span className="text-gray-400 text-xs">a</span>
            <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
              className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500" />
            <button onClick={loadCustomPeriod}
              className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700">
              Buscar
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 text-center">
            <RefreshCw className="w-8 h-8 text-blue-400 animate-spin mx-auto mb-3" />
            <p className="text-gray-500 text-sm">Cargando inventario...</p>
          </div>
        ) : sorted.length === 0 ? (
          <div className="py-16 text-center">
            <Package className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-400">No hay productos que coincidan</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {stockSaveError && (
              <div className="mx-4 mb-2 flex items-center gap-2 bg-red-50 border border-red-300 text-red-700 text-sm px-4 py-2 rounded-lg">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>{stockSaveError}</span>
                <button onClick={() => setStockSaveError(null)} className="ml-auto text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
              </div>
            )}
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => toggleSort('name')} className="font-semibold text-gray-700 hover:text-blue-600 flex items-center">
                      Producto <SortIcon field="name" />
                    </button>
                  </th>
                  <th className="px-3 py-3 text-center">
                    <button onClick={() => toggleSort('stock_status')} className="font-semibold text-gray-700 hover:text-blue-600 flex items-center mx-auto">
                      Estado <SortIcon field="stock_status" />
                    </button>
                  </th>
                  <th className="px-3 py-3 text-center font-semibold text-gray-700">Exhib.</th>
                  <th className="px-3 py-3 text-center font-semibold text-gray-700">Bodega</th>
                  <th className="px-3 py-3 text-center">
                    <button onClick={() => toggleSort('total_stock')} className="font-semibold text-gray-700 hover:text-blue-600 flex items-center mx-auto">
                      Total <SortIcon field="total_stock" />
                    </button>
                  </th>
                  <th className="px-3 py-3 text-center" colSpan={3}>
                    <button onClick={() => toggleSort('units_period')} className="font-semibold text-gray-700 hover:text-blue-600 flex items-center mx-auto">
                      Ventas ({periodLabel[period]}) <SortIcon field="units_period" />
                    </button>
                  </th>
                  <th className="px-3 py-3 text-center font-semibold text-gray-700">Mín.</th>
                </tr>
                <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-400">
                  <th colSpan={5}></th>
                  <th className="px-3 pb-2 text-center font-medium text-gray-500">Unidades</th>
                  <th className="px-3 pb-2 text-center font-medium text-gray-500">Ingresos $</th>
                  <th className="px-3 pb-2 text-center font-medium text-gray-500">Utilidad $</th>
                  <th></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paginated.map(p => {
                  const stats = getPeriodStats(p);
                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-gray-50 transition-colors ${p.stock_status === 'out' ? 'bg-red-50/40' : p.stock_status === 'low' ? 'bg-amber-50/30' : ''}`}
                    >
                      <td className="px-4 py-3 max-w-[220px]">
                        <p className="font-medium text-gray-900 leading-tight truncate">{p.name}</p>
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {p.barcode && <span className="text-xs text-gray-400 font-mono bg-gray-100 px-1 rounded">{p.barcode}</span>}
                          {p.sku && <span className="text-xs text-gray-400 font-mono bg-gray-100 px-1 rounded">SKU: {p.sku}</span>}
                          {p.category_name && <span className="text-xs text-blue-500 bg-blue-50 px-1 rounded">{p.category_name}</span>}
                        </div>
                        {p.supplier ? (
                          <button
                            onClick={() => openSupplierModal(p)}
                            className="mt-0.5 flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded-full transition-colors font-medium"
                          >
                            <Truck className="w-3 h-3" />
                            {p.supplier}
                          </button>
                        ) : (
                          <span className="text-xs text-gray-300 mt-0.5">Sin proveedor</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {p.stock_status === 'out' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-xs font-semibold">
                            <AlertTriangle className="w-3 h-3" /> Sin stock
                          </span>
                        )}
                        {p.stock_status === 'low' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-semibold">
                            <TrendingDown className="w-3 h-3" /> Bajo
                          </span>
                        )}
                        {p.stock_status === 'ok' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-semibold">
                            <Package className="w-3 h-3" /> OK
                          </span>
                        )}
                      </td>
                      {/* Exhib. editable */}
                      <td className="px-3 py-3 text-center">
                        {editingStock?.id === p.id && editingStock.field === 'stock_exhibition' ? (
                          <StockEditInput
                            value={editingStock.value}
                            onChange={v => setEditingStock(e => e ? { ...e, value: v } : e)}
                            onSave={saveEditStock}
                            onCancel={cancelEditStock}
                          />
                        ) : (
                          <button
                            onClick={() => startEditStock(p.id, 'stock_exhibition', p.stock_exhibition)}
                            className={`group inline-flex items-center gap-1 font-semibold hover:text-blue-600 transition-colors ${p.stock_exhibition <= 0 ? 'text-red-500' : 'text-gray-800'}`}
                          >
                            {p.stock_exhibition}
                            <Pencil className="w-3 h-3 opacity-0 group-hover:opacity-60 transition-opacity" />
                          </button>
                        )}
                      </td>
                      {/* Bodega editable */}
                      <td className="px-3 py-3 text-center">
                        {editingStock?.id === p.id && editingStock.field === 'stock_warehouse' ? (
                          <StockEditInput
                            value={editingStock.value}
                            onChange={v => setEditingStock(e => e ? { ...e, value: v } : e)}
                            onSave={saveEditStock}
                            onCancel={cancelEditStock}
                          />
                        ) : (
                          <button
                            onClick={() => startEditStock(p.id, 'stock_warehouse', p.stock_warehouse)}
                            className={`group inline-flex items-center gap-1 font-semibold hover:text-blue-600 transition-colors ${p.stock_warehouse <= 0 ? 'text-gray-400' : 'text-gray-700'}`}
                          >
                            {p.stock_warehouse}
                            <Pencil className="w-3 h-3 opacity-0 group-hover:opacity-60 transition-opacity" />
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className={`text-base font-bold ${p.stock_status === 'out' ? 'text-red-600' : p.stock_status === 'low' ? 'text-amber-600' : 'text-gray-900'}`}>
                          {p.total_stock}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        {stats.units > 0 ? (
                          <span className="flex items-center justify-center gap-1 text-sm font-semibold text-blue-700">
                            <ShoppingCart className="w-3 h-3" />
                            {stats.units % 1 === 0 ? stats.units : stats.units.toFixed(2)}
                          </span>
                        ) : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {stats.revenue > 0 ? (
                          <span className="flex items-center justify-center gap-1 text-sm font-semibold text-gray-800">
                            <DollarSign className="w-3 h-3 text-gray-400" />
                            {stats.revenue.toFixed(2)}
                          </span>
                        ) : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {stats.profit !== 0 ? (
                          <span className={`flex items-center justify-center gap-1 text-sm font-bold ${stats.profit > 0 ? 'text-green-700' : 'text-red-600'}`}>
                            <TrendingUp className="w-3 h-3" />
                            {stats.profit > 0 ? '+' : ''}{stats.profit.toFixed(2)}
                          </span>
                        ) : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className="text-xs text-gray-500">{p.min_stock}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {sorted.length > 0 && (
          <div className="px-4 py-2 border-t border-gray-100 bg-gray-50 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <p className="text-xs text-gray-400">{sorted.length} productos de {products.length} total</p>
              {totalPages > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPage(p => Math.max(0, p - 1))}
                    disabled={page === 0}
                    className="px-2 py-0.5 text-xs border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-40"
                  >
                    ‹
                  </button>
                  <span className="text-xs text-gray-600 px-1">{page + 1} / {totalPages}</span>
                  <button
                    onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                    disabled={page >= totalPages - 1}
                    className="px-2 py-0.5 text-xs border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-40"
                  >
                    ›
                  </button>
                </div>
              )}
            </div>
            {pageTotals.units > 0 && (
              <div className="flex items-center gap-4 text-xs font-semibold">
                <span className="text-blue-700">{pageTotals.units % 1 === 0 ? pageTotals.units : pageTotals.units.toFixed(1)} uds vendidas</span>
                <span className="text-gray-700">${pageTotals.revenue.toFixed(2)} ingresos</span>
                <span className="text-green-700">+${pageTotals.profit.toFixed(2)} utilidad</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Supplier modal */}
      {supplierModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
                  <Truck className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900">{supplierModal.name}</h3>
                  <p className="text-xs text-gray-500">{supplierModal.products.length} productos</p>
                </div>
              </div>
              <button onClick={() => setSupplierModal(null)} className="text-gray-400 hover:text-gray-700 transition-colors">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-gray-50">
                  <tr className="border-b border-gray-200">
                    <th className="px-4 py-3 text-left font-semibold text-gray-700">Producto</th>
                    <th className="px-3 py-3 text-center font-semibold text-gray-700">Estado</th>
                    <th className="px-3 py-3 text-center font-semibold text-gray-700 text-xs">Exhib.</th>
                    <th className="px-3 py-3 text-center font-semibold text-gray-700 text-xs">Bodega</th>
                    <th className="px-3 py-3 text-center font-semibold text-gray-700">Costo</th>
                    <th className="px-3 py-3 text-center font-semibold text-gray-700">PV</th>
                    <th className="px-3 py-3 text-center font-semibold text-gray-700">Ventas</th>
                    <th className="px-3 py-3 text-center font-semibold text-gray-700">Utilidad</th>
                    <th className="px-3 py-3 text-center font-semibold text-emerald-700 text-xs bg-emerald-50">Pedir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {supplierModal.products.map(p => {
                    const stats = getPeriodStats(p);
                    const pct = p.unit_cost > 0 ? ((p.price_pv - p.unit_cost) / p.unit_cost * 100) : 0;
                    return (
                      <tr key={p.id} className={`hover:bg-gray-50 ${p.stock_status === 'out' ? 'bg-red-50/40' : p.stock_status === 'low' ? 'bg-amber-50/30' : ''}`}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-900 leading-tight">{p.name}</p>
                          {p.barcode && <span className="text-xs text-gray-400 font-mono">{p.barcode}</span>}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {p.stock_status === 'out' && <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-xs font-semibold">Sin stock</span>}
                          {p.stock_status === 'low' && <span className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-semibold">Bajo</span>}
                          {p.stock_status === 'ok' && <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-semibold">OK</span>}
                        </td>
                        {/* Exhib. editable */}
                        <td className="px-3 py-3 text-center">
                          {editingStock?.id === p.id && editingStock.field === 'stock_exhibition' ? (
                            <StockEditInput
                              value={editingStock.value}
                              onChange={v => setEditingStock(e => e ? { ...e, value: v } : e)}
                              onSave={saveEditStock}
                              onCancel={cancelEditStock}
                            />
                          ) : (
                            <button
                              onClick={() => startEditStock(p.id, 'stock_exhibition', p.stock_exhibition)}
                              className={`group inline-flex items-center gap-1 font-semibold hover:text-blue-600 transition-colors ${p.stock_exhibition <= 0 ? 'text-red-500' : 'text-gray-800'}`}
                            >
                              {p.stock_exhibition}
                              <Pencil className="w-3 h-3 opacity-0 group-hover:opacity-60 transition-opacity" />
                            </button>
                          )}
                        </td>
                        {/* Bodega editable */}
                        <td className="px-3 py-3 text-center">
                          {editingStock?.id === p.id && editingStock.field === 'stock_warehouse' ? (
                            <StockEditInput
                              value={editingStock.value}
                              onChange={v => setEditingStock(e => e ? { ...e, value: v } : e)}
                              onSave={saveEditStock}
                              onCancel={cancelEditStock}
                            />
                          ) : (
                            <button
                              onClick={() => startEditStock(p.id, 'stock_warehouse', p.stock_warehouse)}
                              className={`group inline-flex items-center gap-1 font-semibold hover:text-blue-600 transition-colors ${p.stock_warehouse <= 0 ? 'text-gray-400' : 'text-gray-700'}`}
                            >
                              {p.stock_warehouse}
                              <Pencil className="w-3 h-3 opacity-0 group-hover:opacity-60 transition-opacity" />
                            </button>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center text-xs text-gray-600">${p.unit_cost.toFixed(4)}</td>
                        <td className="px-3 py-3 text-center">
                          <span className="font-semibold text-gray-900">${p.price_pv.toFixed(2)}</span>
                          {pct > 0 && <span className="block text-xs text-green-600">+{pct.toFixed(0)}%</span>}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {stats.units > 0 ? (
                            <span className="text-blue-700 font-semibold">{stats.units % 1 === 0 ? stats.units : stats.units.toFixed(2)} uds · ${stats.revenue.toFixed(2)}</span>
                          ) : <span className="text-gray-300">—</span>}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {stats.profit > 0 ? (
                            <span className="text-green-700 font-bold">+${stats.profit.toFixed(2)}</span>
                          ) : <span className="text-gray-300">—</span>}
                        </td>
                        {/* Pedir column */}
                        <td className="px-2 py-2 text-center bg-emerald-50/40">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => setOrderQtys(prev => {
                                const cur = Math.max(0, parseInt(prev[p.id] || '0') - 1);
                                if (cur === 0) { const next = { ...prev }; delete next[p.id]; return next; }
                                return { ...prev, [p.id]: String(cur) };
                              })}
                              className="w-5 h-5 rounded bg-gray-200 hover:bg-gray-300 flex items-center justify-center text-gray-600 transition-colors"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min="0"
                              value={orderQtys[p.id] || ''}
                              onChange={e => {
                                const v = e.target.value;
                                if (!v || v === '0') { setOrderQtys(prev => { const next = { ...prev }; delete next[p.id]; return next; }); return; }
                                setOrderQtys(prev => ({ ...prev, [p.id]: v }));
                              }}
                              placeholder="0"
                              className={`w-12 text-center px-1 py-0.5 border rounded text-sm font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-colors ${orderQtys[p.id] ? 'border-emerald-400 bg-emerald-50 text-emerald-800' : 'border-gray-300 bg-white text-gray-500'}`}
                            />
                            <button
                              onClick={() => setOrderQtys(prev => ({ ...prev, [p.id]: String(parseInt(prev[p.id] || '0') + 1) }))}
                              className="w-5 h-5 rounded bg-emerald-500 hover:bg-emerald-600 flex items-center justify-center text-white transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-3 border-t border-gray-200 bg-gray-50 rounded-b-2xl">
              {(() => {
                let units = 0, revenue = 0, profit = 0;
                for (const p of supplierModal.products) {
                  const s = getPeriodStats(p);
                  units += s.units; revenue += s.revenue; profit += s.profit;
                }
                const orderCount = Object.values(orderQtys).filter(v => parseFloat(v) > 0).length;
                const orderLines = Object.entries(orderQtys).filter(([, v]) => parseFloat(v) > 0);
                return (
                  <div className="space-y-2">
                    <div className="flex items-center gap-6 text-sm font-semibold">
                      <span className="text-blue-700">{units % 1 === 0 ? units : units.toFixed(1)} uds vendidas</span>
                      <span className="text-gray-700">${revenue.toFixed(2)} ingresos</span>
                      <span className="text-green-700">+${profit.toFixed(2)} utilidad total</span>
                    </div>
                    {orderCount > 0 && (
                      <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2">
                        <div className="text-sm text-emerald-800 font-semibold">
                          <ShoppingCart className="w-4 h-4 inline mr-1.5" />
                          {orderCount} producto{orderCount > 1 ? 's' : ''} en pedido
                          <span className="ml-2 text-xs text-emerald-600 font-normal">
                            ({orderLines.map(([pid, qty]) => {
                              const prod = supplierModal.products.find(p => p.id === pid);
                              return `${prod?.name?.split(' ').slice(0,2).join(' ')}: ${qty}`;
                            }).join(' · ')})
                          </span>
                        </div>
                        <button
                          onClick={saveOrderFromModal}
                          disabled={savingOrder}
                          className="ml-4 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold rounded-lg transition-colors flex items-center gap-1.5"
                        >
                          <ClipboardList className="w-4 h-4" />
                          {savingOrder ? 'Guardando...' : 'Guardar Pedido'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Orders Panel (Shift+P) */}
      {ordersPanel && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
                  <ClipboardList className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Pedidos a Proveedores</h3>
                  <p className="text-xs text-gray-500">Historial de productos a pedir</p>
                </div>
              </div>
              <button onClick={() => setOrdersPanel(false)} className="text-gray-400 hover:text-gray-700"><X className="w-6 h-6" /></button>
            </div>

            {/* Date filter */}
            <div className="px-6 py-3 border-b border-gray-100 bg-gray-50 space-y-2">
              <div className="flex items-center gap-3 flex-wrap">
                <Calendar className="w-4 h-4 text-gray-500" />
                <label className="text-sm font-semibold text-gray-700">Fecha:</label>
                <input
                  type="date"
                  value={ordersFilter}
                  onChange={e => { setOrdersFilter(e.target.value); loadOrders(e.target.value, ordersShowAll); }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  onClick={() => { const t = new Date().toISOString().split('T')[0]; setOrdersFilter(t); loadOrders(t, ordersShowAll); }}
                  className="px-3 py-1.5 text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg font-semibold transition-colors"
                >
                  Hoy
                </button>
                <button
                  onClick={() => { setOrdersFilter(''); loadOrders('', ordersShowAll); }}
                  className="px-3 py-1.5 text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg font-semibold transition-colors"
                >
                  Todos
                </button>
                {ordersLoading && <RefreshCw className="w-4 h-4 text-emerald-500 animate-spin ml-auto" />}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => { const next = !ordersShowAll; setOrdersShowAll(next); loadOrders(ordersFilter, next); }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors border ${ordersShowAll ? 'bg-gray-700 text-white border-gray-700' : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'}`}
                >
                  {ordersShowAll ? 'Mostrando todos' : 'Solo pendientes'}
                </button>
                <span className="text-xs text-gray-400">{ordersShowAll ? 'Incluye pedidos ya recibidos' : 'Oculta pedidos que ya llegaron'}</span>
              </div>
            </div>

            {/* Orders list */}
            <div className="overflow-y-auto flex-1 px-4 py-3 space-y-3">
              {!ordersLoading && orders.length === 0 && (
                <div className="py-12 text-center">
                  <ClipboardList className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-400 text-sm">No hay pedidos para esta fecha</p>
                  <p className="text-gray-400 text-xs mt-1">Abre el modal de un proveedor, pon cantidades en la columna "Pedir" y guarda el pedido</p>
                </div>
              )}
              {orders.map(order => {
                const isExpanded = expandedOrder === order.id;
                const isReceived = order.status === 'received';
                // Group items by supplier
                const bySupplier: Record<string, PurchaseOrderItem[]> = {};
                for (const item of order.items) {
                  if (!bySupplier[item.supplier]) bySupplier[item.supplier] = [];
                  bySupplier[item.supplier].push(item);
                }
                const suppliers = Object.keys(bySupplier);
                // Supplier name: from supplier_name field, or from items
                const displaySupplier = order.supplier_name || suppliers[0] || '';
                const dateLabel = new Date(order.order_date + 'T12:00:00').toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
                return (
                  <div key={order.id} className={`border rounded-xl overflow-hidden ${isReceived ? 'border-green-200 bg-green-50/30' : 'border-gray-200'}`}>
                    {/* Order header */}
                    <div
                      className={`flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-gray-100 transition-colors ${isReceived ? 'bg-green-50' : 'bg-gray-50'}`}
                      onClick={() => setExpandedOrder(isExpanded ? null : order.id)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ChevronRight className={`w-4 h-4 text-gray-500 flex-shrink-0 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                        <div className="min-w-0">
                          {/* Supplier name — prominently visible */}
                          {displaySupplier && (
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <Truck className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                              <span className="text-sm font-black text-emerald-800 uppercase tracking-wide truncate">{displaySupplier}</span>
                              {suppliers.length > 1 && <span className="text-xs text-gray-400">+{suppliers.length - 1} más</span>}
                            </div>
                          )}
                          <p className="text-xs text-gray-500 capitalize">{dateLabel}</p>
                          <p className="text-xs text-gray-400">{order.items.length} producto{order.items.length !== 1 ? 's' : ''}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {isReceived ? (
                          <span className="flex items-center gap-1 px-2.5 py-1 bg-green-200 text-green-800 rounded-full text-xs font-bold">
                            <Check className="w-3 h-3" /> Llegó
                          </span>
                        ) : (
                          <button
                            onClick={e => { e.stopPropagation(); markOrderReceived(order.id); }}
                            disabled={markingReceivedId === order.id}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-60"
                            title="Marcar como recibido"
                          >
                            {markingReceivedId === order.id
                              ? <RefreshCw className="w-3 h-3 animate-spin" />
                              : <Check className="w-3 h-3" />}
                            Pedido llegó
                          </button>
                        )}
                        <button
                          onClick={e => { e.stopPropagation(); if (confirm('¿Eliminar este pedido?')) deleteOrder(order.id); }}
                          disabled={deletingOrderId === order.id}
                          className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title="Eliminar pedido"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Order items grouped by supplier */}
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
                                  <div className="flex items-center gap-3 text-sm">
                                    {item.unit_cost > 0 && <span className="text-xs text-gray-400">Costo: ${item.unit_cost.toFixed(4)}</span>}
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
      )}
    </div>
  );
}
