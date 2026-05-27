import React, { useState, useRef, useEffect } from 'react';
import { X, Plus, Trash2, Search, Save, FileText, ChevronDown } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface NotaVentaItem {
  id: string; // local UUID for key
  product_id: string | null;
  product_name: string;
  category: string;
  qty: number;
  unit_cost: number;
  price_pv: number;
  price_pv_sta: number;
  price_wholesale: number;
  price_special: number;
  price_box: number;
  pv_pct: number;
  iva_percentage: number;
  isNew: boolean; // true = create new product
  // search state (transient)
  searchQuery: string;
  searchResults: any[];
  searchOpen: boolean;
  searchLoading: boolean;
}

interface Props {
  onClose: () => void;
  onSaved: () => void;
}

const CATEGORIES = [
  'Bebidas',
  'Bebidas Alcohólicas',
  'Calzado',
  'Confitería',
  'Ferretería',
  'Frutas y Verduras',
  'Higiene Personal',
  'Juguetería',
  'Panadería',
  'Papelería',
  'Plásticos',
  'Productos de Limpieza',
  'Productos de Primera Necesidad',
  'Productos Fríos',
  'Snacks',
];

function newItem(): NotaVentaItem {
  return {
    id: crypto.randomUUID(),
    product_id: null,
    product_name: '',
    category: '',
    qty: 1,
    unit_cost: 0,
    price_pv: 0,
    price_pv_sta: 0,
    price_wholesale: 0,
    price_special: 0,
    price_box: 0,
    pv_pct: 0,
    iva_percentage: 15,
    isNew: false,
    searchQuery: '',
    searchResults: [],
    searchOpen: false,
    searchLoading: false,
  };
}

function formatNoteNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const padded = digits.padStart(7, '0');
  return `001-001-${padded}`;
}

export default function NotaVentaModal({ onClose, onSaved }: Props) {
  const [noteNumberRaw, setNoteNumberRaw] = useState('');
  const [authNumber, setAuthNumber] = useState('');
  const [supplier, setSupplier] = useState('');
  const [supplierRuc, setSupplierRuc] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [totalValue, setTotalValue] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'transfer' | 'credit'>('cash');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<NotaVentaItem[]>([newItem()]);
  const [saving, setSaving] = useState(false);
  const searchTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const noteNumber = formatNoteNumber(noteNumberRaw);

  const updateItem = (id: string, patch: Partial<NotaVentaItem>) => {
    setItems(prev => prev.map(it => it.id === id ? { ...it, ...patch } : it));
  };

  const searchProducts = (itemId: string, query: string) => {
    updateItem(itemId, { searchQuery: query, searchOpen: true, searchLoading: true });
    clearTimeout(searchTimers.current[itemId]);
    if (query.trim().length < 2) {
      updateItem(itemId, { searchResults: [], searchOpen: false, searchLoading: false });
      return;
    }
    searchTimers.current[itemId] = setTimeout(async () => {
      const { data } = await supabase
        .from('products')
        .select('id, name, price_pv, price_pv_sta, price_wholesale, price_special, price_box, unit_cost, barcode, category_id, categories(name), iva_percentage')
        .ilike('name', `%${query.trim()}%`)
        .eq('active', true)
        .order('name')
        .limit(10);
      updateItem(itemId, { searchResults: data || [], searchOpen: true, searchLoading: false });
    }, 280);
  };

  const selectProduct = (itemId: string, prod: any) => {
    const pv = Number(prod.price_pv || 0);
    const cost = Number(prod.unit_cost || 0);
    const pct = cost > 0 && pv > 0 ? ((pv - cost) / cost) * 100 : 0;
    updateItem(itemId, {
      product_id: prod.id,
      product_name: prod.name,
      category: prod.categories?.name || '',
      unit_cost: cost,
      price_pv: pv,
      price_pv_sta: Number(prod.price_pv_sta || pv),
      price_wholesale: Number(prod.price_wholesale || 0),
      price_special: Number(prod.price_special || 0),
      price_box: Number(prod.price_box || 0),
      pv_pct: pct,
      iva_percentage: Number(prod.iva_percentage ?? 15),
      isNew: false,
      searchQuery: prod.name,
      searchResults: [],
      searchOpen: false,
    });
  };

  const recalcPvFromPct = (itemId: string, pct: number, cost: number) => {
    if (cost > 0) {
      const pv = parseFloat((cost * (1 + pct / 100)).toFixed(2));
      updateItem(itemId, { price_pv: pv, price_pv_sta: pv, pv_pct: pct });
    } else {
      updateItem(itemId, { pv_pct: pct });
    }
  };

  const recalcPctFromPv = (itemId: string, pv: number, cost: number) => {
    const pct = cost > 0 ? ((pv - cost) / cost) * 100 : 0;
    updateItem(itemId, { price_pv: pv, price_pv_sta: pv, pv_pct: pct });
  };

  const total = items.reduce((s, it) => s + (it.unit_cost * it.qty), 0);

  const handleSave = async () => {
    if (!noteNumber || !supplier.trim()) {
      alert('Ingresa el número de nota de venta y el proveedor/emisor.');
      return;
    }
    if (items.some(it => !it.product_name.trim())) {
      alert('Todos los productos deben tener nombre.');
      return;
    }
    if (items.some(it => it.isNew && !it.category)) {
      alert('Los productos nuevos deben tener categoría.');
      return;
    }
    setSaving(true);
    try {
      const totalOfc = parseFloat(totalValue) > 0 ? parseFloat(totalValue) : null;
      for (const item of items) {
        let productId = item.product_id;

        // If new product, create it
        if (item.isNew || !productId) {
          if (item.isNew && item.product_name.trim()) {
            const catRes = await supabase.from('categories').select('id').ilike('name', item.category).maybeSingle();
            const catId = catRes.data?.id || null;
            const { data: newProd, error: prodErr } = await supabase.from('products').insert({
              name: item.product_name.trim().toUpperCase(),
              category_id: catId,
              price_pv: item.price_pv,
              price_pv_sta: item.price_pv_sta,
              price_wholesale: item.price_wholesale || 0,
              price_special: item.price_special || 0,
              price_box: item.price_box || 0,
              unit_cost: item.unit_cost,
              iva_percentage: item.iva_percentage,
              stock_warehouse: item.qty,
              stock_exhibition: 0,
              active: true,
            }).select('id').maybeSingle();
            if (prodErr) throw prodErr;
            productId = newProd?.id || null;
          }
        } else {
          // Update prices on existing product
          await supabase.from('products').update({
            price_pv: item.price_pv,
            price_pv_sta: item.price_pv_sta,
            ...(item.price_wholesale > 0 && { price_wholesale: item.price_wholesale }),
            ...(item.price_special > 0 && { price_special: item.price_special }),
            ...(item.price_box > 0 && { price_box: item.price_box }),
            unit_cost: item.unit_cost,
          }).eq('id', productId);

          // Add to stock
          const { data: cur } = await supabase.from('products').select('stock_warehouse').eq('id', productId).maybeSingle();
          const curStock = Number(cur?.stock_warehouse || 0);
          await supabase.from('products').update({ stock_warehouse: curStock + item.qty }).eq('id', productId);
        }

        // Insert product_entry
        await supabase.from('product_entries').insert({
          product_id: productId,
          product_name: item.product_name.trim().toUpperCase(),
          category: item.category || 'nota-venta',
          supplier: supplier.trim(),
          supplier_ruc: supplierRuc.trim() || null,
          invoice_number: noteNumber,
          invoice_value: parseFloat((item.unit_cost * item.qty).toFixed(2)),
          invoice_total_oficial: totalOfc,
          entry_date: date,
          boxes_or_packs: item.qty,
          units_per_box: 1,
          total_units: item.qty,
          iva_percentage: item.iva_percentage,
          price_pv: item.price_pv,
          price_pv_sta: item.price_pv_sta,
          price_wholesale: item.price_wholesale || 0,
          price_special: item.price_special || 0,
          price_box: item.price_box || 0,
          unit_cost: item.unit_cost,
          entry_type: 'nota_venta',
          payment_status: paymentMethod === 'credit' ? 'pending' : 'paid',
          payment_method: paymentMethod,
          amount_paid: paymentMethod !== 'credit' ? parseFloat((item.unit_cost * item.qty).toFixed(2)) : 0,
        });
      }
      onSaved();
    } catch (err: any) {
      alert('Error al guardar: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-start justify-center overflow-y-auto py-6 px-2">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-orange-100 rounded-xl flex items-center justify-center">
              <FileText className="w-5 h-5 text-orange-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Registrar Nota de Venta</h2>
              <p className="text-xs text-gray-500">Facturas físicas de proveedores locales</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Datos de la nota */}
          <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-orange-800">Datos de la Nota de Venta</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Número (corto) <span className="text-gray-400">— se auto-completa</span>
                </label>
                <input
                  type="text"
                  value={noteNumberRaw}
                  onChange={e => setNoteNumberRaw(e.target.value)}
                  placeholder="ej: 313"
                  className="w-full px-3 py-2 border-2 border-orange-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 font-mono"
                />
                {noteNumber && (
                  <p className="mt-1 text-xs font-mono text-orange-700 font-semibold">{noteNumber}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">No. Autorización SRI</label>
                <input
                  type="text"
                  value={authNumber}
                  onChange={e => setAuthNumber(e.target.value)}
                  placeholder="ej: 1133248748"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-orange-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Proveedor / Emisor</label>
                <input
                  type="text"
                  value={supplier}
                  onChange={e => setSupplier(e.target.value)}
                  placeholder="ej: TECNO AUTO WM"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-orange-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  RUC / Cédula del emisor
                  <span className="ml-1 text-orange-500 font-normal">(requerido para ATS)</span>
                </label>
                <input
                  type="text"
                  value={supplierRuc}
                  onChange={e => setSupplierRuc(e.target.value.replace(/\D/g, '').slice(0, 13))}
                  placeholder="ej: 0102030405001"
                  className={`w-full px-3 py-2 border rounded-lg text-sm font-mono focus:ring-2 focus:ring-orange-400 ${!supplierRuc ? 'border-orange-300 bg-orange-50' : 'border-gray-300'}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Fecha</label>
                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-orange-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Total de la nota ($)</label>
                <input
                  type="number" step="0.01" min="0"
                  value={totalValue}
                  onChange={e => setTotalValue(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-orange-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Forma de Pago</label>
                <select
                  value={paymentMethod}
                  onChange={e => setPaymentMethod(e.target.value as any)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-orange-400"
                >
                  <option value="cash">Efectivo</option>
                  <option value="transfer">Transferencia</option>
                  <option value="credit">Crédito (pendiente)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Productos */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-800">Productos</h3>
              <button
                type="button"
                onClick={() => setItems(prev => [...prev, newItem()])}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar producto
              </button>
            </div>

            {items.map((item, idx) => (
              <ItemRow
                key={item.id}
                item={item}
                idx={idx}
                onUpdate={(patch) => updateItem(item.id, patch)}
                onSearch={(q) => searchProducts(item.id, q)}
                onSelect={(prod) => selectProduct(item.id, prod)}
                onBlurSearch={() => setTimeout(() => updateItem(item.id, { searchOpen: false }), 160)}
                onRecalcPv={(pv) => recalcPctFromPv(item.id, pv, item.unit_cost)}
                onRecalcPct={(pct) => recalcPvFromPct(item.id, pct, item.unit_cost)}
                onRemove={items.length > 1 ? () => setItems(prev => prev.filter(i => i.id !== item.id)) : undefined}
              />
            ))}
          </div>

          {/* Totales */}
          <div className="bg-gray-50 rounded-xl p-4 flex items-center justify-between">
            <span className="text-sm text-gray-600">Total calculado (costo):</span>
            <span className="text-xl font-bold text-gray-900">${total.toFixed(2)}</span>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-gray-200">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 border border-gray-300 rounded-lg text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !noteNumber || !supplier.trim()}
              className="flex items-center gap-2 px-6 py-2.5 bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white rounded-lg text-sm font-semibold transition-colors"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Guardando...' : 'Guardar Nota de Venta'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Item Row ────────────────────────────────────────────────────────────────

interface ItemRowProps {
  item: NotaVentaItem;
  idx: number;
  onUpdate: (patch: Partial<NotaVentaItem>) => void;
  onSearch: (q: string) => void;
  onSelect: (prod: any) => void;
  onBlurSearch: () => void;
  onRecalcPv: (pv: number) => void;
  onRecalcPct: (pct: number) => void;
  onRemove?: () => void;
}

function ItemRow({ item, idx, onUpdate, onSearch, onSelect, onBlurSearch, onRecalcPv, onRecalcPct, onRemove }: ItemRowProps) {
  const [showPrices, setShowPrices] = useState(false);
  const cost = item.unit_cost;

  return (
    <div className="border-2 border-gray-200 rounded-xl overflow-hidden">
      {/* Row header */}
      <div className="bg-gray-50 px-3 py-2 flex items-center gap-2">
        <span className="w-6 h-6 bg-orange-600 text-white text-xs font-bold rounded-full flex items-center justify-center flex-shrink-0">{idx + 1}</span>
        {item.product_id && !item.isNew && (
          <span className="text-xs bg-green-100 text-green-700 font-semibold px-2 py-0.5 rounded-full">Producto vinculado</span>
        )}
        {item.isNew && (
          <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full">Nuevo producto</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdate({ isNew: !item.isNew, product_id: null, searchQuery: '', searchResults: [], searchOpen: false })}
            className={`text-xs px-2 py-1 rounded-lg font-medium transition-colors ${item.isNew ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-600 hover:bg-gray-300'}`}
          >
            {item.isNew ? 'Creando nuevo' : 'Buscar existente'}
          </button>
          {onRemove && (
            <button type="button" onClick={onRemove} className="text-red-400 hover:text-red-600 transition-colors">
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-3 space-y-3">
        {/* Product search or new name */}
        {!item.isNew ? (
          <div className="relative">
            <label className="block text-xs font-medium text-gray-700 mb-1">
              <Search className="w-3 h-3 inline mr-1" />
              Buscar producto del inventario
            </label>
            <input
              type="text"
              value={item.searchQuery}
              onChange={e => onSearch(e.target.value)}
              onBlur={onBlurSearch}
              placeholder="Escribe el nombre del producto..."
              className="w-full px-3 py-2 border-2 border-blue-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            {item.searchLoading && (
              <div className="absolute right-3 top-8">
                <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
            {item.searchOpen && item.searchResults.length > 0 && (
              <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border-2 border-blue-200 rounded-xl shadow-2xl max-h-52 overflow-y-auto">
                {item.searchResults.map((prod: any) => (
                  <button
                    key={prod.id}
                    type="button"
                    onMouseDown={() => onSelect(prod)}
                    className="w-full text-left px-3 py-2.5 hover:bg-blue-50 transition-colors border-b border-gray-100 last:border-0"
                  >
                    <div className="font-semibold text-gray-900 text-sm">{prod.name}</div>
                    <div className="flex gap-3 mt-0.5 text-xs text-gray-500">
                      <span>Costo: <strong>${Number(prod.unit_cost || 0).toFixed(2)}</strong></span>
                      <span>PV: <strong className="text-blue-700">${Number(prod.price_pv || 0).toFixed(2)}</strong></span>
                      {Number(prod.price_box || 0) > 0 && <span>Caja: <strong className="text-teal-700">${Number(prod.price_box).toFixed(2)}</strong></span>}
                    </div>
                  </button>
                ))}
              </div>
            )}
            {item.searchOpen && !item.searchLoading && item.searchResults.length === 0 && item.searchQuery.length >= 2 && (
              <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border-2 border-gray-200 rounded-xl shadow-xl px-3 py-3 text-sm text-gray-500 text-center">
                Sin resultados —
                <button type="button" onMouseDown={() => onUpdate({ isNew: true, product_name: item.searchQuery, searchOpen: false })} className="ml-1 text-blue-600 underline font-semibold">crear como nuevo producto</button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Nombre del nuevo producto</label>
              <input
                type="text"
                value={item.product_name}
                onChange={e => onUpdate({ product_name: e.target.value })}
                placeholder="Nombre del producto..."
                className="w-full px-3 py-2 border-2 border-blue-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Categoría</label>
              <select
                value={item.category}
                onChange={e => onUpdate({ category: e.target.value })}
                className="w-full px-3 py-2 border-2 border-blue-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-400"
              >
                <option value="">— Seleccionar —</option>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
        )}

        {/* Qty + Cost */}
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Cantidad / Unidades</label>
            <input
              type="number" min="0.01" step="0.01"
              value={item.qty || ''}
              onChange={e => onUpdate({ qty: parseFloat(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-orange-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Costo unitario ($)</label>
            <input
              type="number" min="0" step="0.01"
              value={item.unit_cost || ''}
              onChange={e => {
                const c = parseFloat(e.target.value) || 0;
                const pv = c > 0 && item.pv_pct ? parseFloat((c * (1 + item.pv_pct / 100)).toFixed(2)) : item.price_pv;
                onUpdate({ unit_cost: c, price_pv: pv, price_pv_sta: pv });
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-orange-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Subtotal <span className="text-gray-400 font-normal">(editable)</span>
            </label>
            <input
              type="number" min="0" step="0.01"
              value={(item.unit_cost * item.qty) || ''}
              onChange={e => {
                const sub = parseFloat(e.target.value) || 0;
                const qty = item.qty > 0 ? item.qty : 1;
                const newCost = parseFloat((sub / qty).toFixed(4));
                const pv = newCost > 0 && item.pv_pct ? parseFloat((newCost * (1 + item.pv_pct / 100)).toFixed(2)) : item.price_pv;
                onUpdate({ unit_cost: newCost, price_pv: pv, price_pv_sta: pv });
              }}
              className="w-full px-3 py-2 border-2 border-orange-300 rounded-lg text-sm font-bold text-gray-800 focus:ring-2 focus:ring-orange-400 bg-orange-50"
            />
          </div>
        </div>

        {/* PV + % */}
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="block text-xs font-medium text-gray-700 mb-1">Precio de Venta (PV)</label>
            <input
              type="number" min="0" step="0.01"
              value={item.price_pv || ''}
              onChange={e => onRecalcPv(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 border-2 border-green-400 rounded-lg text-sm focus:ring-2 focus:ring-green-500 font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">% Ganancia</label>
            <input
              type="number" step="0.1"
              value={item.pv_pct ? item.pv_pct.toFixed(1) : ''}
              onChange={e => onRecalcPct(parseFloat(e.target.value) || 0)}
              placeholder="0.0"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-green-400 text-center"
            />
          </div>
        </div>

        {/* Extra prices toggle */}
        <button
          type="button"
          onClick={() => setShowPrices(!showPrices)}
          className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showPrices ? 'rotate-180' : ''}`} />
          {showPrices ? 'Ocultar' : 'Ver'} precios adicionales (mayor, especial, caja)
        </button>

        {showPrices && (
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">P. Mayor</label>
              <input
                type="number" min="0" step="0.01"
                value={item.price_wholesale || ''}
                onChange={e => onUpdate({ price_wholesale: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-400"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">P. Especial</label>
              <input
                type="number" min="0" step="0.01"
                value={item.price_special || ''}
                onChange={e => onUpdate({ price_special: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-400"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">P. Caja</label>
              <input
                type="number" min="0" step="0.01"
                value={item.price_box || ''}
                onChange={e => onUpdate({ price_box: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-400"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">IVA %</label>
              <input
                type="number" min="0" step="1"
                value={item.iva_percentage}
                onChange={e => onUpdate({ iva_percentage: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-400"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
