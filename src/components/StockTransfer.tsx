import { useState, useEffect, useRef } from 'react';
import {
  ArrowRightLeft, Search, Trash2, CheckCircle,
  Package, DollarSign, TrendingUp, X, ChevronDown, Eye, RefreshCw,
  ArrowRight, Boxes, History, Pencil, Save, Camera
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';
import { useAuth } from '../contexts/AuthContext';
import BarcodeScanner from './BarcodeScanner';

interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  unit_cost: number;
  price_pv_sta: number;
  price_pv: number;
  stock_exhibition: number;
  stock_warehouse: number;
  category_id: string;
}

interface TransferItem {
  product: Product;
  quantity: number;
  fromStockType: 'warehouse' | 'exhibition';
  toStockType: 'warehouse' | 'exhibition';
  capitalCost: number;
  potentialGain: number;
}

interface Transfer {
  id: string;
  transfer_number: string;
  from_store_id: string;
  to_store_id: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  notes: string;
  total_capital_cost: number;
  total_potential_gain: number;
  total_items: number;
  total_units: number;
  created_by: string;
  confirmed_by: string;
  confirmed_at: string | null;
  created_at: string;
}

type ViewTab = 'new' | 'history';

export default function StockTransfer() {
  const { stores, activeStore, principalStore, sucursalStore } = useStore();
  const { adminUser } = useAuth();

  const DRAFT_KEY = 'stock_transfer_draft';

  const [tab, setTab] = useState<ViewTab>('new');
  const [fromStoreId, setFromStoreId] = useState('');
  const [toStoreId, setToStoreId] = useState('');
  const [notes, setNotes] = useState(() => {
    try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}').notes || ''; } catch { return ''; }
  });
  const [items, setItems] = useState<TransferItem[]>(() => {
    try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}').items || []; } catch { return []; }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [searching, setSearching] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const barcodeBufferRef = useRef('');
  const lastScanTimeRef = useRef(0);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'pending' | 'confirmed'>('all');
  const [expandedTransfer, setExpandedTransfer] = useState<string | null>(null);
  const [transferItems, setTransferItems] = useState<Record<string, any[]>>({});

  // Editing a pending transfer
  const [editingTransferId, setEditingTransferId] = useState<string | null>(null);
  const [editingItems, setEditingItems] = useState<any[]>([]);
  const [editingNotes, setEditingNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  // Product search inside edit mode
  const [editSearchQuery, setEditSearchQuery] = useState('');
  const [editSearchResults, setEditSearchResults] = useState<Product[]>([]);
  const [editSearching, setEditSearching] = useState(false);
  const [editFromStoreId, setEditFromStoreId] = useState('');
  const editSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Which item row is being swapped (index), null = adding new
  const [replacingIdx, setReplacingIdx] = useState<number | null>(null);

  const searchRef = useRef<HTMLDivElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (stores.length >= 2) {
      const p = principalStore?.id || stores[0].id;
      const s = sucursalStore?.id || stores[1].id;
      if (activeStore?.id === s) {
        setFromStoreId(s);
        setToStoreId(p);
      } else {
        setFromStoreId(p);
        setToStoreId(s);
      }
    }
  }, [stores, activeStore]);

  // Refresh stock for all items already in the draft list
  const refreshItemsStock = async (storeId: string, currentItems: TransferItem[]) => {
    if (currentItems.length === 0 || !storeId) return;
    const ids = currentItems.map((i) => i.product.id);
    const { data: stockData } = await supabase
      .from('product_store_stock')
      .select('product_id, stock_exhibition, stock_warehouse')
      .eq('store_id', storeId)
      .in('product_id', ids);
    const { data: prodData } = await supabase
      .from('products')
      .select('id, stock_exhibition, stock_warehouse')
      .in('id', ids);
    const stockMap: Record<string, { stock_exhibition: number; stock_warehouse: number }> = {};
    (prodData || []).forEach((p: any) => {
      stockMap[p.id] = { stock_exhibition: p.stock_exhibition ?? 0, stock_warehouse: p.stock_warehouse ?? 0 };
    });
    (stockData || []).forEach((s: any) => {
      stockMap[s.product_id] = { stock_exhibition: s.stock_exhibition ?? 0, stock_warehouse: s.stock_warehouse ?? 0 };
    });
    setItems((prev) =>
      prev.map((item) => {
        const fresh = stockMap[item.product.id];
        if (!fresh) return item;
        return {
          ...item,
          product: {
            ...item.product,
            stock_exhibition: fresh.stock_exhibition,
            stock_warehouse: fresh.stock_warehouse,
          },
        };
      })
    );
  };

  // Persist draft to localStorage so navigation away doesn't lose items
  useEffect(() => {
    if (items.length > 0 || notes) {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ items, notes }));
    } else {
      localStorage.removeItem(DRAFT_KEY);
    }
  }, [items, notes]);

  // Refresh stock of draft items whenever fromStoreId is set or tab switches to 'new'
  useEffect(() => {
    if (tab === 'new' && fromStoreId) {
      refreshItemsStock(fromStoreId, items);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromStoreId, tab]);

  useEffect(() => {
    if (tab === 'history') loadTransfers();
  }, [tab]);

  const getStoreName = (id: string) => stores.find((s) => s.id === id)?.name || id;
  const getStoreCode = (id: string) => stores.find((s) => s.id === id)?.code || '';

  // Physical barcode scanner (USB/HID) — captures keydown for GT-9800 and similar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.length > 1 && e.key !== 'Enter') return;
      const now = Date.now();
      const diff = now - lastScanTimeRef.current;

      if (e.key === 'Enter') {
        const code = barcodeBufferRef.current.trim();
        if (code.length > 2) handleSearch(code);
        barcodeBufferRef.current = '';
        lastScanTimeRef.current = now;
        return;
      }

      if (diff > 80) barcodeBufferRef.current = e.key;
      else barcodeBufferRef.current += e.key;
      lastScanTimeRef.current = now;
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fromStoreId]);

  // Search products with stock from the fromStore
  const handleSearch = (q: string) => {
    setSearchQuery(q);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!q.trim() || !fromStoreId) { setSearchResults([]); return; }
    searchTimer.current = setTimeout(() => doSearch(q), 300);
  };

  const doSearch = async (q: string) => {
    setSearching(true);
    const { data } = await supabase
      .from('products')
      .select('id, name, sku, barcode, unit_cost, price_pv_sta, price_pv, stock_exhibition, stock_warehouse, category_id')
      .eq('active', true)
      .or(`name.ilike.%${q}%,barcode.ilike.%${q}%,sku.ilike.%${q}%`)
      .limit(8);

    if (data) {
      // Get stock for fromStore
      const ids = data.map((p: any) => p.id);
      const { data: stockData } = await supabase
        .from('product_store_stock')
        .select('product_id, stock_exhibition, stock_warehouse')
        .eq('store_id', fromStoreId)
        .in('product_id', ids);

      const stockMap: Record<string, { stock_exhibition: number; stock_warehouse: number }> = {};
      (stockData || []).forEach((s: any) => {
        stockMap[s.product_id] = { stock_exhibition: s.stock_exhibition, stock_warehouse: s.stock_warehouse };
      });

      const products = data.map((p: any) => ({
        ...p,
        stock_exhibition: stockMap[p.id]?.stock_exhibition ?? p.stock_exhibition ?? 0,
        stock_warehouse: stockMap[p.id]?.stock_warehouse ?? p.stock_warehouse ?? 0,
      }));

      setSearchResults(products.filter((p: Product) =>
        !items.some((i) => i.product.id === p.id)
      ));
    }
    setSearching(false);
  };

  const addItem = (product: Product) => {
    const unitCost = product.unit_cost || 0;
    const unitPrice = product.price_pv_sta || product.price_pv || 0;
    const profitPerUnit = Math.max(0, unitPrice - unitCost);
    setItems((prev) => [
      {
        product,
        quantity: 1,
        fromStockType: product.stock_warehouse > 0 ? 'warehouse' : 'exhibition',
        toStockType: 'warehouse',
        capitalCost: unitCost,
        potentialGain: profitPerUnit,
      },
      ...prev,
    ]);
    setSearchQuery('');
    setSearchResults([]);
  };

  const updateItem = (idx: number, field: keyof TransferItem, value: any) => {
    setItems((prev) => {
      const next = [...prev];
      const item = { ...next[idx], [field]: value };
      const unitCost = item.product.unit_cost || 0;
      const unitPrice = item.product.price_pv_sta || item.product.price_pv || 0;
      item.capitalCost = (item.quantity || 0) * unitCost;
      item.potentialGain = (item.quantity || 0) * Math.max(0, unitPrice - unitCost);
      next[idx] = item;
      return next;
    });
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const totalCapital = items.reduce((s, i) => s + i.capitalCost, 0);
  const totalGain = items.reduce((s, i) => s + i.potentialGain, 0);
  const totalUnits = items.reduce((s, i) => s + (i.quantity || 0), 0);

  const swapStores = () => {
    setFromStoreId(toStoreId);
    setToStoreId(fromStoreId);
    setItems([]);
    setNotes('');
    setSearchResults([]);
    setSearchQuery('');
    localStorage.removeItem(DRAFT_KEY);
  };

  const handleSave = async () => {
    if (!fromStoreId || !toStoreId || items.length === 0) return;
    setErrorMsg('');
    setSaving(true);
    try {
      const { data: transfer, error } = await supabase
        .from('stock_transfers')
        .insert({
          from_store_id: fromStoreId,
          to_store_id: toStoreId,
          notes,
          total_capital_cost: totalCapital,
          total_potential_gain: totalGain,
          total_items: items.length,
          total_units: totalUnits,
          created_by: adminUser ? `${adminUser.first_name} ${adminUser.last_name}`.trim() : 'Admin',
          status: 'pending',
        })
        .select()
        .single();

      if (error || !transfer) throw error || new Error('No se pudo crear la transferencia');

      const transferLines = items.map((item) => ({
        transfer_id: transfer.id,
        product_id: item.product.id,
        product_name: item.product.name,
        quantity: item.quantity,
        unit_cost: item.product.unit_cost || 0,
        unit_price: item.product.price_pv_sta || item.product.price_pv || 0,
        profit_per_unit: Math.max(0, (item.product.price_pv_sta || item.product.price_pv || 0) - (item.product.unit_cost || 0)),
        capital_cost: item.capitalCost,
        potential_gain: item.potentialGain,
        from_stock_type: item.fromStockType,
        to_stock_type: item.toStockType,
      }));

      const { error: itemsError } = await supabase.from('stock_transfer_items').insert(transferLines);
      if (itemsError) throw itemsError;

      setSuccessMsg(`Transferencia ${transfer.transfer_number} creada exitosamente`);
      setItems([]);
      setNotes('');
      localStorage.removeItem(DRAFT_KEY);
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al crear la transferencia');
    } finally {
      setSaving(false);
    }
  };

  const confirmTransfer = async (transferId: string) => {
    setConfirming(transferId);
    setErrorMsg('');
    try {
      const { data, error } = await supabase.rpc('confirm_stock_transfer', {
        p_transfer_id: transferId,
        p_confirmed_by: adminUser ? `${adminUser.first_name} ${adminUser.last_name}`.trim() : 'Admin',
      });

      if (error) throw error;
      const result = data as { success: boolean; error?: string; transfer_number?: string };
      if (!result.success) throw new Error(result.error || 'Error al confirmar');

      setSuccessMsg(`Transferencia ${result.transfer_number} confirmada. Stock actualizado en ambas tiendas.`);
      setTimeout(() => setSuccessMsg(''), 5000);
      loadTransfers();
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al confirmar la transferencia');
    } finally {
      setConfirming(null);
    }
  };

  const loadTransfers = async () => {
    setLoadingHistory(true);
    const { data } = await supabase
      .from('stock_transfers')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    if (data) setTransfers(data);
    setLoadingHistory(false);
  };

  const loadTransferItems = async (transferId: string) => {
    if (transferItems[transferId]) {
      setExpandedTransfer(expandedTransfer === transferId ? null : transferId);
      return;
    }
    const { data } = await supabase
      .from('stock_transfer_items')
      .select('*')
      .eq('transfer_id', transferId);
    if (data) {
      setTransferItems((prev) => ({ ...prev, [transferId]: data }));
    }
    setExpandedTransfer(transferId);
  };

  const filteredTransfers = transfers.filter((t) =>
    historyFilter === 'all' ? true : t.status === historyFilter
  );

  const startEditTransfer = async (transfer: Transfer) => {
    const items = transferItems[transfer.id] || [];
    let loaded = items;
    if (!transferItems[transfer.id]) {
      const { data } = await supabase
        .from('stock_transfer_items')
        .select('*')
        .eq('transfer_id', transfer.id);
      loaded = data || [];
      setTransferItems((prev) => ({ ...prev, [transfer.id]: loaded }));
    }
    setEditingItems(loaded.map((i: any) => ({ ...i })));
    setEditingNotes(transfer.notes || '');
    setEditingTransferId(transfer.id);
    setEditFromStoreId(transfer.from_store_id);
    setExpandedTransfer(transfer.id);
    setEditSearchQuery('');
    setEditSearchResults([]);
    setReplacingIdx(null);
  };

  const handleEditSearch = (q: string) => {
    setEditSearchQuery(q);
    if (editSearchTimer.current) clearTimeout(editSearchTimer.current);
    if (!q.trim()) { setEditSearchResults([]); return; }
    editSearchTimer.current = setTimeout(() => doEditSearch(q), 300);
  };

  const doEditSearch = async (q: string) => {
    setEditSearching(true);
    const { data } = await supabase
      .from('products')
      .select('id, name, sku, barcode, unit_cost, price_pv_sta, price_pv, stock_exhibition, stock_warehouse, category_id')
      .eq('active', true)
      .or(`name.ilike.%${q}%,barcode.ilike.%${q}%,sku.ilike.%${q}%`)
      .limit(8);

    if (data) {
      const ids = data.map((p: any) => p.id);
      const { data: stockData } = await supabase
        .from('product_store_stock')
        .select('product_id, stock_exhibition, stock_warehouse')
        .eq('store_id', editFromStoreId)
        .in('product_id', ids);

      const stockMap: Record<string, { stock_exhibition: number; stock_warehouse: number }> = {};
      (stockData || []).forEach((s: any) => {
        stockMap[s.product_id] = { stock_exhibition: s.stock_exhibition, stock_warehouse: s.stock_warehouse };
      });

      setEditSearchResults(
        data.map((p: any) => ({
          ...p,
          stock_exhibition: stockMap[p.id]?.stock_exhibition ?? p.stock_exhibition ?? 0,
          stock_warehouse: stockMap[p.id]?.stock_warehouse ?? p.stock_warehouse ?? 0,
        }))
      );
    }
    setEditSearching(false);
  };

  // Replace a specific item row with a new product, or add new product
  const selectEditProduct = (product: Product) => {
    const unitCost = product.unit_cost || 0;
    const unitPrice = product.price_pv_sta || product.price_pv || 0;
    const qty = 1;
    const newRow = {
      product_id: product.id,
      product_name: product.name,
      quantity: qty,
      unit_cost: unitCost,
      unit_price: unitPrice,
      profit_per_unit: Math.max(0, unitPrice - unitCost),
      capital_cost: qty * unitCost,
      potential_gain: qty * Math.max(0, unitPrice - unitCost),
      from_stock_type: product.stock_warehouse > 0 ? 'warehouse' : 'exhibition',
      to_stock_type: 'warehouse',
      _product: product,
    };

    if (replacingIdx !== null) {
      setEditingItems((prev) => {
        const next = [...prev];
        next[replacingIdx] = newRow;
        return next;
      });
      setReplacingIdx(null);
    } else {
      // Only add if not already in list — new items go to the top
      if (!editingItems.some((i: any) => i.product_id === product.id)) {
        setEditingItems((prev) => [newRow, ...prev]);
      }
    }
    setEditSearchQuery('');
    setEditSearchResults([]);
  };

  const updateEditingItem = (idx: number, field: string, value: any) => {
    setEditingItems((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      const q = Number(next[idx].quantity) || 0;
      next[idx].capital_cost = q * Number(next[idx].unit_cost || 0);
      next[idx].potential_gain = q * Math.max(0, Number(next[idx].unit_price || 0) - Number(next[idx].unit_cost || 0));
      return next;
    });
  };

  const removeEditingItem = (idx: number) => {
    setEditingItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const saveEditTransfer = async (transferId: string) => {
    if (editingItems.length === 0) {
      setErrorMsg('Debe haber al menos un producto en la transferencia');
      return;
    }
    setSavingEdit(true);
    setErrorMsg('');
    try {
      const totalCapitalNew = editingItems.reduce((s: number, i: any) => s + Number(i.capital_cost || 0), 0);
      const totalGainNew = editingItems.reduce((s: number, i: any) => s + Number(i.potential_gain || 0), 0);
      const totalUnitsNew = editingItems.reduce((s: number, i: any) => s + Number(i.quantity || 0), 0);

      // Delete existing items and reinsert
      await supabase.from('stock_transfer_items').delete().eq('transfer_id', transferId);
      const newItems = editingItems.map((i: any) => ({
        transfer_id: transferId,
        product_id: i.product_id,
        product_name: i.product_name,
        quantity: Number(i.quantity),
        unit_cost: Number(i.unit_cost || 0),
        unit_price: Number(i.unit_price || 0),
        profit_per_unit: Math.max(0, Number(i.unit_price || 0) - Number(i.unit_cost || 0)),
        capital_cost: Number(i.capital_cost || 0),
        potential_gain: Number(i.potential_gain || 0),
        from_stock_type: i.from_stock_type,
        to_stock_type: i.to_stock_type,
      }));
      const { error: insertErr } = await supabase.from('stock_transfer_items').insert(newItems);
      if (insertErr) throw insertErr;

      await supabase.from('stock_transfers').update({
        notes: editingNotes,
        total_items: editingItems.length,
        total_units: totalUnitsNew,
        total_capital_cost: totalCapitalNew,
        total_potential_gain: totalGainNew,
      }).eq('id', transferId);

      setTransferItems((prev) => ({ ...prev, [transferId]: newItems.map((i, idx) => ({ ...i, id: `tmp-${idx}` })) }));
      setTransfers((prev) => prev.map((t) => t.id === transferId ? {
        ...t,
        notes: editingNotes,
        total_items: editingItems.length,
        total_units: totalUnitsNew,
        total_capital_cost: totalCapitalNew,
        total_potential_gain: totalGainNew,
      } : t));
      setEditingTransferId(null);
      setSuccessMsg('Transferencia actualizada correctamente');
      setTimeout(() => setSuccessMsg(''), 4000);
      loadTransfers();
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al guardar cambios');
    } finally {
      setSavingEdit(false);
    }
  };

  const storeTagColor = (code: string) =>
    code === 'principal' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700';

  const formatDate = (d: string) =>
    new Date(d).toLocaleString('es-EC', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Transferencias de Inventario</h2>
          <p className="text-sm text-gray-500 mt-0.5">Mueve productos entre tiendas con control de capital y ganancia</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit">
        <button
          onClick={() => setTab('new')}
          className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all ${tab === 'new' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
        >
          <ArrowRightLeft className="w-4 h-4" />
          Nueva Transferencia
        </button>
        <button
          onClick={() => setTab('history')}
          className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all ${tab === 'history' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
        >
          <History className="w-4 h-4" />
          Historial
        </button>
      </div>

      {/* Messages */}
      {successMsg && (
        <div className="flex items-center gap-3 p-4 bg-green-50 border border-green-200 rounded-xl">
          <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
          <p className="text-sm font-medium text-green-800">{successMsg}</p>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-3 p-4 bg-red-50 border border-red-200 rounded-xl">
          <X className="w-5 h-5 text-red-600 flex-shrink-0" />
          <p className="text-sm font-medium text-red-800">{errorMsg}</p>
          <button onClick={() => setErrorMsg('')} className="ml-auto text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* NEW TRANSFER TAB */}
      {tab === 'new' && (
        <div className="space-y-5">
          {/* Draft restored banner */}
          {items.length > 0 && (
            <div className="flex items-center gap-3 px-4 py-3 bg-amber-50 border border-amber-300 rounded-xl">
              <span className="text-amber-600 flex-shrink-0">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
              </span>
              <p className="text-sm text-amber-800 font-medium flex-1">
                Transferencia en borrador con <strong>{items.length} producto{items.length !== 1 ? 's' : ''}</strong> — lista restaurada, puedes continuar desde donde la dejaste.
              </p>
              <button
                onClick={() => { setItems([]); setNotes(''); localStorage.removeItem(DRAFT_KEY); }}
                className="text-xs text-amber-600 hover:text-amber-800 font-semibold border border-amber-300 rounded-lg px-2 py-1 hover:bg-amber-100 transition-colors flex-shrink-0"
              >
                Limpiar
              </button>
            </div>
          )}
          {/* Store direction */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
            <p className="text-sm font-semibold text-gray-700 mb-4">Dirección de la transferencia</p>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex-1 min-w-[180px]">
                <label className="text-xs text-gray-500 mb-1 block">Tienda Origen</label>
                <select
                  value={fromStoreId}
                  onChange={(e) => { setFromStoreId(e.target.value); setItems([]); setNotes(''); localStorage.removeItem(DRAFT_KEY); }}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-blue-500"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              <button
                onClick={swapStores}
                className="mt-5 p-2.5 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                title="Intercambiar tiendas"
              >
                <ArrowRightLeft className="w-5 h-5 text-gray-600" />
              </button>

              <div className="flex-1 min-w-[180px]">
                <label className="text-xs text-gray-500 mb-1 block">Tienda Destino</label>
                <select
                  value={toStoreId}
                  onChange={(e) => setToStoreId(e.target.value)}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-blue-500"
                >
                  {stores.filter((s) => s.id !== fromStoreId).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              {/* Direction indicator */}
              {fromStoreId && toStoreId && (
                <div className="flex items-center gap-2 mt-5 flex-wrap">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${storeTagColor(getStoreCode(fromStoreId))}`}>
                    {getStoreName(fromStoreId)}
                  </span>
                  <ArrowRight className="w-4 h-4 text-gray-400" />
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${storeTagColor(getStoreCode(toStoreId))}`}>
                    {getStoreName(toStoreId)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Product search */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
            <p className="text-sm font-semibold text-gray-700 mb-3">Agregar productos</p>
            <div className="relative" ref={searchRef}>
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Buscar producto por nombre, código o SKU..."
                className="w-full pl-10 pr-12 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                disabled={!fromStoreId}
              />
              {searching ? (
                <RefreshCw className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
              ) : (
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  title="Escanear código de barras"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                >
                  <Camera className="w-4 h-4" />
                </button>
              )}

              {searchResults.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-20 overflow-hidden">
                  {searchResults.map((product) => {
                    const totalStock = (product.stock_warehouse || 0) + (product.stock_exhibition || 0);
                    return (
                      <button
                        key={product.id}
                        onClick={() => addItem(product)}
                        className="w-full flex items-center justify-between px-4 py-3 hover:bg-blue-50 transition-colors text-left border-b border-gray-100 last:border-0"
                      >
                        <div>
                          <p className="text-sm font-semibold text-gray-900">{product.name}</p>
                          <p className="text-xs text-gray-500">Costo: ${(product.unit_cost || 0).toFixed(2)}</p>
                        </div>
                        <div className="text-right ml-4">
                          <p className={`text-xs font-bold ${totalStock > 0 ? 'text-green-700' : 'text-red-600'}`}>
                            Stock: {totalStock}
                          </p>
                          <p className="text-xs text-gray-400">Bod: {product.stock_warehouse} · Exh: {product.stock_exhibition}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Items list */}
          {items.length > 0 && (
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-700">{items.length} producto{items.length !== 1 ? 's' : ''} a transferir</p>
                <button
                  onClick={() => refreshItemsStock(fromStoreId, items)}
                  title="Actualizar stock disponible"
                  className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-blue-600 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Actualizar stock
                </button>
              </div>
              <div className="divide-y divide-gray-100">
                {items.map((item, idx) => {
                  const maxStock = item.fromStockType === 'warehouse'
                    ? item.product.stock_warehouse
                    : item.product.stock_exhibition;
                  return (
                    <div key={item.product.id} className="p-4">
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-900 truncate">{item.product.name}</p>
                          <p className="text-xs text-gray-500">Costo: ${(item.product.unit_cost || 0).toFixed(2)} · PV: ${(item.product.price_pv_sta || item.product.price_pv || 0).toFixed(2)}</p>
                        </div>
                        <button onClick={() => removeItem(idx)} className="text-gray-400 hover:text-red-500 transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3">
                        <div>
                          <label className="text-xs text-gray-500 mb-1 block">Cantidad</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={item.quantity}
                            onChange={(e) => {
                              const raw = e.target.value.replace(/[^0-9]/g, '');
                              updateItem(idx, 'quantity', raw === '' ? '' as any : Math.min(maxStock, Number(raw)));
                            }}
                            onBlur={(e) => {
                              const val = Number(e.target.value);
                              updateItem(idx, 'quantity', Math.max(1, isNaN(val) || val < 1 ? 1 : Math.min(maxStock, val)));
                            }}
                            onFocus={(e) => e.target.select()}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-center font-bold focus:ring-2 focus:ring-blue-500"
                          />
                          <p className="text-xs text-gray-400 mt-0.5">Máx: {maxStock}</p>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500 mb-1 block">Origen</label>
                          <select
                            value={item.fromStockType}
                            onChange={(e) => updateItem(idx, 'fromStockType', e.target.value)}
                            className="w-full px-2 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="warehouse">Bodega ({item.product.stock_warehouse})</option>
                            <option value="exhibition">Exhibición ({item.product.stock_exhibition})</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500 mb-1 block">Destino</label>
                          <select
                            value={item.toStockType}
                            onChange={(e) => updateItem(idx, 'toStockType', e.target.value)}
                            className="w-full px-2 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="warehouse">Bodega</option>
                            <option value="exhibition">Exhibición</option>
                          </select>
                        </div>
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-2 text-center">
                          <p className="text-xs text-amber-600">Capital enviado</p>
                          <p className="text-sm font-bold text-amber-800">${item.capitalCost.toFixed(2)}</p>
                          <p className="text-xs text-green-600">+${item.potentialGain.toFixed(2)} ganancia</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Totals */}
              <div className="bg-gray-50 border-t border-gray-200 px-5 py-4">
                <div className="grid grid-cols-3 gap-4 mb-4">
                  <div className="text-center">
                    <p className="text-xs text-gray-500">Productos</p>
                    <p className="text-xl font-black text-gray-900">{items.length}</p>
                  </div>
                  <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 text-center">
                    <p className="text-xs text-orange-600 font-semibold">Capital en Costo</p>
                    <p className="text-xl font-black text-orange-700">${totalCapital.toFixed(2)}</p>
                    <p className="text-xs text-gray-400">{totalUnits} unidades</p>
                  </div>
                  <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-center">
                    <p className="text-xs text-green-600 font-semibold">Ganancia Potencial</p>
                    <p className="text-xl font-black text-green-700">${totalGain.toFixed(2)}</p>
                    <p className="text-xs text-gray-400">si se vende todo</p>
                  </div>
                </div>

                <div className="mb-3">
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">Notas (opcional)</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej: Reabastecimiento semanal, pedido especial..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <button
                  onClick={handleSave}
                  disabled={saving || items.length === 0}
                  className="w-full flex items-center justify-center gap-2 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-sm transition-colors"
                >
                  {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowRightLeft className="w-4 h-4" />}
                  {saving ? 'Guardando...' : `Crear Transferencia a ${getStoreName(toStoreId)}`}
                </button>
                <p className="text-xs text-gray-400 text-center mt-2">
                  La transferencia quedará pendiente hasta ser confirmada. El stock se actualiza al confirmar.
                </p>
              </div>
            </div>
          )}

          {items.length === 0 && (
            <div className="bg-white rounded-2xl border-2 border-dashed border-gray-200 p-12 text-center">
              <Boxes className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 font-medium">Busca productos para agregar a la transferencia</p>
              <p className="text-sm text-gray-400 mt-1">Usa el campo de búsqueda de arriba</p>
            </div>
          )}
        </div>
      )}

      {/* HISTORY TAB */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex gap-2">
              {(['all', 'pending', 'confirmed'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setHistoryFilter(f)}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${historyFilter === f ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                >
                  {f === 'all' ? 'Todas' : f === 'pending' ? 'Pendientes' : 'Confirmadas'}
                </button>
              ))}
            </div>
            <button
              onClick={loadTransfers}
              disabled={loadingHistory}
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loadingHistory ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>

          {loadingHistory && (
            <div className="text-center py-12 text-gray-400">Cargando transferencias...</div>
          )}

          {!loadingHistory && filteredTransfers.length === 0 && (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
              <ArrowRightLeft className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">No hay transferencias registradas</p>
            </div>
          )}

          {filteredTransfers.map((transfer) => {
            const fromCode = getStoreCode(transfer.from_store_id);
            const toCode = getStoreCode(transfer.to_store_id);
            const isExpanded = expandedTransfer === transfer.id;
            const isPending = transfer.status === 'pending';

            return (
              <div key={transfer.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${isPending ? 'border-amber-200' : 'border-green-200'}`}>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-2">
                        <span className="font-black text-gray-900 font-mono">{transfer.transfer_number}</span>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${isPending ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>
                          {isPending ? 'Pendiente' : 'Confirmada'}
                        </span>
                        <span className="text-xs text-gray-400">{formatDate(transfer.created_at)}</span>
                      </div>

                      <div className="flex items-center gap-2 mb-3 flex-wrap">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${storeTagColor(fromCode)}`}>
                          {getStoreName(transfer.from_store_id)}
                        </span>
                        <ArrowRight className="w-4 h-4 text-gray-400" />
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${storeTagColor(toCode)}`}>
                          {getStoreName(transfer.to_store_id)}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-4">
                        <div className="flex items-center gap-1.5 text-sm">
                          <Package className="w-4 h-4 text-gray-400" />
                          <span className="text-gray-600">{transfer.total_items} prod · {transfer.total_units} uds</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-sm">
                          <DollarSign className="w-4 h-4 text-orange-400" />
                          <span className="font-semibold text-orange-700">Capital: ${transfer.total_capital_cost.toFixed(2)}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-sm">
                          <TrendingUp className="w-4 h-4 text-green-500" />
                          <span className="font-semibold text-green-700">Ganancia pot.: ${transfer.total_potential_gain.toFixed(2)}</span>
                        </div>
                      </div>

                      {transfer.notes && (
                        <p className="text-xs text-gray-500 mt-2 italic">"{transfer.notes}"</p>
                      )}
                      {transfer.confirmed_at && (
                        <p className="text-xs text-gray-400 mt-1">
                          Confirmada por {transfer.confirmed_by} · {formatDate(transfer.confirmed_at)}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        onClick={() => loadTransferItems(transfer.id)}
                        className="flex items-center gap-1.5 px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                      >
                        <Eye className="w-4 h-4" />
                        {isExpanded ? 'Ocultar' : 'Ver detalle'}
                        <ChevronDown className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                      {isPending && editingTransferId !== transfer.id && (
                        <button
                          onClick={() => startEditTransfer(transfer)}
                          className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-semibold transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                          Editar
                        </button>
                      )}
                      {isPending && editingTransferId !== transfer.id && (
                        <button
                          onClick={() => confirmTransfer(transfer.id)}
                          disabled={confirming === transfer.id}
                          className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg text-sm font-semibold transition-colors"
                        >
                          {confirming === transfer.id ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle className="w-4 h-4" />
                          )}
                          {confirming === transfer.id ? 'Confirmando...' : 'Confirmar y mover stock'}
                        </button>
                      )}
                      {isPending && editingTransferId === transfer.id && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => saveEditTransfer(transfer.id)}
                            disabled={savingEdit}
                            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-semibold transition-colors"
                          >
                            {savingEdit ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                            {savingEdit ? 'Guardando...' : 'Guardar cambios'}
                          </button>
                          <button
                            onClick={() => setEditingTransferId(null)}
                            className="flex items-center gap-1.5 px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-semibold transition-colors"
                          >
                            <X className="w-4 h-4" />
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Expanded items — view mode */}
                  {isExpanded && transferItems[transfer.id] && editingTransferId !== transfer.id && (
                    <div className="mt-4 border-t border-gray-100 pt-4 overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-xs text-gray-500 border-b border-gray-100">
                            <th className="text-left pb-2">Producto</th>
                            <th className="text-right pb-2">Cant.</th>
                            <th className="text-right pb-2">Costo</th>
                            <th className="text-right pb-2">PV</th>
                            <th className="text-right pb-2">Capital</th>
                            <th className="text-right pb-2">Ganancia</th>
                            <th className="text-center pb-2">Ruta</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {transferItems[transfer.id].map((item: any) => (
                            <tr key={item.id} className="hover:bg-gray-50">
                              <td className="py-2 font-medium text-gray-800 max-w-[200px] truncate">{item.product_name}</td>
                              <td className="py-2 text-right text-gray-700">{item.quantity}</td>
                              <td className="py-2 text-right text-gray-600">${Number(item.unit_cost).toFixed(2)}</td>
                              <td className="py-2 text-right text-gray-600">${Number(item.unit_price).toFixed(2)}</td>
                              <td className="py-2 text-right font-semibold text-orange-700">${Number(item.capital_cost).toFixed(2)}</td>
                              <td className="py-2 text-right font-semibold text-green-700">${Number(item.potential_gain).toFixed(2)}</td>
                              <td className="py-2 text-center text-xs text-gray-500">
                                {item.from_stock_type === 'warehouse' ? 'Bod' : 'Exh'}
                                <ArrowRight className="w-3 h-3 inline mx-1" />
                                {item.to_stock_type === 'warehouse' ? 'Bod' : 'Exh'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                          <tr>
                            <td colSpan={4} className="py-2 text-right text-xs font-bold text-gray-600">TOTALES</td>
                            <td className="py-2 text-right font-black text-orange-700">${transfer.total_capital_cost.toFixed(2)}</td>
                            <td className="py-2 text-right font-black text-green-700">${transfer.total_potential_gain.toFixed(2)}</td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}

                  {/* Edit mode */}
                  {editingTransferId === transfer.id && (
                    <div className="mt-4 border-t border-amber-200 pt-4">
                      <p className="text-xs font-semibold text-amber-700 mb-3 flex items-center gap-1">
                        <Pencil className="w-3.5 h-3.5" /> Editando transferencia pendiente
                      </p>

                      <div className="mb-3">
                        <label className="text-xs font-semibold text-gray-600 mb-1 block">Notas</label>
                        <input
                          type="text"
                          value={editingNotes}
                          onChange={(e) => setEditingNotes(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400"
                          placeholder="Notas opcionales..."
                        />
                      </div>

                      <div className="space-y-2">
                        {editingItems.map((item: any, idx: number) => (
                          <div key={idx} className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                            {/* Product name row with replace button */}
                            {replacingIdx === idx ? (
                              <div className="relative mb-2">
                                <div className="flex items-center gap-2 p-2 bg-white border-2 border-amber-400 rounded-lg">
                                  <Search className="w-4 h-4 text-amber-500 flex-shrink-0" />
                                  <input
                                    autoFocus
                                    type="text"
                                    value={editSearchQuery}
                                    onChange={(e) => handleEditSearch(e.target.value)}
                                    placeholder="Buscar producto de reemplazo..."
                                    className="flex-1 text-sm outline-none bg-transparent"
                                  />
                                  {editSearching && <RefreshCw className="w-3.5 h-3.5 text-gray-400 animate-spin" />}
                                  <button onClick={() => { setReplacingIdx(null); setEditSearchQuery(''); setEditSearchResults([]); }} className="text-gray-400 hover:text-red-500">
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                                {editSearchResults.length > 0 && (
                                  <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-30 overflow-hidden">
                                    {editSearchResults.map((product) => (
                                      <button
                                        key={product.id}
                                        onClick={() => selectEditProduct(product)}
                                        className="w-full flex items-center justify-between px-4 py-3 hover:bg-amber-50 transition-colors text-left border-b border-gray-100 last:border-0"
                                      >
                                        <div>
                                          <p className="text-sm font-semibold text-gray-900">{product.name}</p>
                                          <p className="text-xs text-gray-500">Costo: ${(product.unit_cost || 0).toFixed(2)}</p>
                                        </div>
                                        <div className="text-right ml-4 text-xs text-gray-400">
                                          Bod: {product.stock_warehouse} · Exh: {product.stock_exhibition}
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center justify-between mb-2">
                                <div>
                                  <p className="text-sm font-semibold text-gray-900">{item.product_name}</p>
                                  <p className="text-xs text-gray-500">Costo: ${Number(item.unit_cost).toFixed(2)}</p>
                                </div>
                                <button
                                  onClick={() => { setReplacingIdx(idx); setEditSearchQuery(''); setEditSearchResults([]); }}
                                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-700 bg-amber-100 hover:bg-amber-200 rounded-lg transition-colors"
                                  title="Cambiar producto"
                                >
                                  <ArrowRightLeft className="w-3 h-3" />
                                  Cambiar
                                </button>
                              </div>
                            )}

                            {/* Controls row */}
                            <div className="flex items-center gap-2 flex-wrap">
                              <div>
                                <label className="text-xs text-gray-500 block mb-0.5">Cantidad</label>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={item.quantity}
                                  onChange={(e) => {
                                    const raw = e.target.value.replace(/[^0-9]/g, '');
                                    updateEditingItem(idx, 'quantity', raw === '' ? '' as any : Number(raw));
                                  }}
                                  onBlur={(e) => {
                                    const val = Number(e.target.value);
                                    updateEditingItem(idx, 'quantity', Math.max(1, isNaN(val) || val < 1 ? 1 : val));
                                  }}
                                  onFocus={(e) => e.target.select()}
                                  className="w-20 px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-center font-bold focus:ring-2 focus:ring-amber-400"
                                />
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 block mb-0.5">Origen</label>
                                <select
                                  value={item.from_stock_type}
                                  onChange={(e) => updateEditingItem(idx, 'from_stock_type', e.target.value)}
                                  className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-amber-400"
                                >
                                  <option value="warehouse">Bodega</option>
                                  <option value="exhibition">Exhibición</option>
                                </select>
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 block mb-0.5">Destino</label>
                                <select
                                  value={item.to_stock_type}
                                  onChange={(e) => updateEditingItem(idx, 'to_stock_type', e.target.value)}
                                  className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-amber-400"
                                >
                                  <option value="warehouse">Bodega</option>
                                  <option value="exhibition">Exhibición</option>
                                </select>
                              </div>
                              <div className="flex-1 text-right">
                                <p className="text-xs text-orange-600">Capital</p>
                                <p className="text-sm font-bold text-orange-700">${Number(item.capital_cost).toFixed(2)}</p>
                              </div>
                              <button
                                onClick={() => removeEditingItem(idx)}
                                className="text-red-400 hover:text-red-600 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {editingItems.length === 0 && (
                        <p className="text-center text-sm text-red-500 py-4">
                          No quedan productos. Agrega al menos uno o cancela la edición.
                        </p>
                      )}

                      {/* Add new product to transfer */}
                      <div className="mt-3 relative">
                        <div className="flex items-center gap-2 p-2.5 bg-white border border-dashed border-gray-300 rounded-lg">
                          <Search className="w-4 h-4 text-gray-400 flex-shrink-0" />
                          <input
                            type="text"
                            value={replacingIdx === null ? editSearchQuery : ''}
                            onChange={(e) => { setReplacingIdx(null); handleEditSearch(e.target.value); }}
                            onFocus={() => setReplacingIdx(null)}
                            placeholder="+ Agregar otro producto a la transferencia..."
                            className="flex-1 text-sm outline-none text-gray-600 placeholder:text-gray-400 bg-transparent"
                          />
                          {editSearching && replacingIdx === null && <RefreshCw className="w-3.5 h-3.5 text-gray-400 animate-spin" />}
                        </div>
                        {replacingIdx === null && editSearchResults.length > 0 && (
                          <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-30 overflow-hidden">
                            {editSearchResults.map((product) => (
                              <button
                                key={product.id}
                                onClick={() => selectEditProduct(product)}
                                className="w-full flex items-center justify-between px-4 py-3 hover:bg-blue-50 transition-colors text-left border-b border-gray-100 last:border-0"
                              >
                                <div>
                                  <p className="text-sm font-semibold text-gray-900">{product.name}</p>
                                  <p className="text-xs text-gray-500">Costo: ${(product.unit_cost || 0).toFixed(2)}</p>
                                </div>
                                <div className="text-right ml-4 text-xs text-gray-400">
                                  Bod: {product.stock_warehouse} · Exh: {product.stock_exhibition}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between text-sm font-semibold text-gray-700 bg-gray-50 rounded-lg px-4 py-2">
                        <span>{editingItems.length} productos · {editingItems.reduce((s: number, i: any) => s + Number(i.quantity || 0), 0)} uds</span>
                        <span className="text-orange-700">Capital: ${editingItems.reduce((s: number, i: any) => s + Number(i.capital_cost || 0), 0).toFixed(2)}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showScanner && (
        <BarcodeScanner
          onScan={(code) => {
            setShowScanner(false);
            handleSearch(code);
          }}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
