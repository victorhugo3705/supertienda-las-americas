import { useState, useRef } from 'react';
import { X, Save, TrendingUp, AlertTriangle, CheckCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Product, Category } from '../types/database';

interface ProductEditModalProps {
  product: Product;
  categories: Category[];
  onClose: () => void;
  onSave: () => void;
  activeStoreId?: string | null;
}

function calcPctFromPrice(price: string, cost: string): string {
  const p = parseFloat(price);
  const c = parseFloat(cost);
  if (!c || c <= 0 || isNaN(p)) return '';
  return (((p - c) / c) * 100).toFixed(2);
}

function calcPriceFromPct(pct: string, cost: string): string {
  const c = parseFloat(cost);
  const g = parseFloat(pct);
  if (!c || c <= 0 || isNaN(g)) return '';
  return (c * (1 + g / 100)).toFixed(4);
}

function GainBadge({ price, cost }: { price: string; cost: string }) {
  const p = parseFloat(price);
  const c = parseFloat(cost);
  if (!c || c <= 0 || isNaN(p) || p <= 0) return null;
  const pct = ((p - c) / c) * 100;
  const gain = p - c;
  const color = pct < 0 ? 'bg-red-100 text-red-700' : pct < 10 ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700';
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full ${color}`}>
      <TrendingUp className="w-3 h-3" />
      {pct >= 0 ? '+' : ''}{pct.toFixed(1)}% · ${gain >= 0 ? '+' : ''}{gain.toFixed(4)}/u
    </span>
  );
}

export default function ProductEditModal({
  product,
  categories,
  onClose,
  onSave,
  activeStoreId,
}: ProductEditModalProps) {
  const [formData, setFormData] = useState({
    name: product.name,
    description: product.description || '',
    category_id: product.category_id,
    barcode: product.barcode || '',
    price: product.price.toString(),
    price_pv: product.price_pv?.toString() || product.price.toString(),
    price_pv_sta: product.price_pv_sta?.toString() || '0',
    price_wholesale: product.price_wholesale?.toString() || '0',
    price_special: product.price_special?.toString() || '0',
    price_box: (product as any).price_box?.toString() || '0',
    unit_cost: product.unit_cost?.toString() || '0',
    stock_warehouse: product.stock_warehouse.toString(),
    stock_exhibition: product.stock_exhibition.toString(),
    min_stock: product.min_stock.toString(),
    expiration_date: product.expiration_date || '',
  });

  const [pctPv, setPctPv] = useState(() => calcPctFromPrice(formData.price_pv, formData.unit_cost));
  const [pctPvSta, setPctPvSta] = useState(() => calcPctFromPrice(formData.price_pv_sta, formData.unit_cost));
  const [pctWholesale, setPctWholesale] = useState(() => calcPctFromPrice(formData.price_wholesale, formData.unit_cost));
  const [pctSpecial, setPctSpecial] = useState(() => calcPctFromPrice(formData.price_special, formData.unit_cost));
  const [pctBox, setPctBox] = useState(() => calcPctFromPrice(formData.price_box, formData.unit_cost));
  const [soldByWeight, setSoldByWeight] = useState((product as any).sold_by_weight || false);
  const [saving, setSaving] = useState(false);
  const [barcodeConflict, setBarcodeConflict] = useState<{ id: string; name: string; price: number } | null>(null);
  const [checkingBarcode, setCheckingBarcode] = useState(false);
  const barcodeCheckTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCostChange = (val: string) => {
    setFormData(f => ({ ...f, unit_cost: val }));
    setPctPv(calcPctFromPrice(formData.price_pv, val));
    setPctPvSta(calcPctFromPrice(formData.price_pv_sta, val));
    setPctWholesale(calcPctFromPrice(formData.price_wholesale, val));
    setPctSpecial(calcPctFromPrice(formData.price_special, val));
    setPctBox(calcPctFromPrice(formData.price_box, val));
  };

  const handlePvChange = (val: string) => {
    setFormData(f => ({ ...f, price_pv: val, price: val }));
    setPctPv(calcPctFromPrice(val, formData.unit_cost));
  };

  const handlePvPctChange = (val: string) => {
    setPctPv(val);
    const newPrice = calcPriceFromPct(val, formData.unit_cost);
    if (newPrice) setFormData(f => ({ ...f, price_pv: newPrice, price: newPrice }));
  };

  const handlePvStaChange = (val: string) => {
    setFormData(f => ({ ...f, price_pv_sta: val }));
    setPctPvSta(calcPctFromPrice(val, formData.unit_cost));
  };

  const handlePvStaPctChange = (val: string) => {
    setPctPvSta(val);
    const newPrice = calcPriceFromPct(val, formData.unit_cost);
    if (newPrice) setFormData(f => ({ ...f, price_pv_sta: newPrice }));
  };

  const handleWholesaleChange = (val: string) => {
    setFormData(f => ({ ...f, price_wholesale: val }));
    setPctWholesale(calcPctFromPrice(val, formData.unit_cost));
  };
  const handleWholesalePctChange = (val: string) => {
    setPctWholesale(val);
    const np = calcPriceFromPct(val, formData.unit_cost);
    if (np) setFormData(f => ({ ...f, price_wholesale: np }));
  };

  const handleSpecialChange = (val: string) => {
    setFormData(f => ({ ...f, price_special: val }));
    setPctSpecial(calcPctFromPrice(val, formData.unit_cost));
  };
  const handleSpecialPctChange = (val: string) => {
    setPctSpecial(val);
    const np = calcPriceFromPct(val, formData.unit_cost);
    if (np) setFormData(f => ({ ...f, price_special: np }));
  };

  const handleBoxChange = (val: string) => {
    setFormData(f => ({ ...f, price_box: val }));
    setPctBox(calcPctFromPrice(val, formData.unit_cost));
  };
  const handleBoxPctChange = (val: string) => {
    setPctBox(val);
    const np = calcPriceFromPct(val, formData.unit_cost);
    if (np) setFormData(f => ({ ...f, price_box: np }));
  };

  const handleBarcodeChange = (value: string) => {
    setFormData(f => ({ ...f, barcode: value }));
    setBarcodeConflict(null);
    if (barcodeCheckTimeout.current) clearTimeout(barcodeCheckTimeout.current);
    if (value.trim().length > 3) {
      setCheckingBarcode(true);
      barcodeCheckTimeout.current = setTimeout(async () => {
        const { data } = await supabase
          .from('products')
          .select('id, name, price_pv')
          .eq('barcode', value.trim())
          .neq('id', product.id)
          .maybeSingle();
        setBarcodeConflict(data ? { id: data.id, name: data.name, price: data.price_pv ?? 0 } : null);
        setCheckingBarcode(false);
      }, 400);
    } else {
      setCheckingBarcode(false);
    }
  };

  const handleSave = async () => {
    if (barcodeConflict) {
      alert(`No se puede guardar: el código de barras ya pertenece a "${barcodeConflict.name}"`);
      return;
    }
    setSaving(true);

    const newTotalStock = parseFloat(formData.stock_warehouse) + parseFloat(formData.stock_exhibition);
    const unitCost = parseFloat(formData.unit_cost) || 0;
    const profitPerUnit = parseFloat(formData.price_pv) - unitCost;
    const totalPotentialProfit = profitPerUnit * newTotalStock;

    const updateData: any = {
      name: formData.name,
      description: formData.description,
      barcode: formData.barcode,
      price: parseFloat(formData.price),
      price_pv: parseFloat(formData.price_pv),
      price_pv_sta: parseFloat(formData.price_pv_sta) || 0,
      price_wholesale: parseFloat(formData.price_wholesale) || 0,
      price_special: parseFloat(formData.price_special) || 0,
      price_box: parseFloat(formData.price_box) || 0,
      stock_warehouse: parseFloat(formData.stock_warehouse),
      stock_exhibition: parseFloat(formData.stock_exhibition),
      min_stock: parseFloat(formData.min_stock),
      expiration_date: formData.expiration_date || null,
      unit_cost: unitCost,
      profit_per_unit: profitPerUnit,
      total_potential_profit: totalPotentialProfit,
      sold_by_weight: soldByWeight,
    };

    if (formData.category_id && formData.category_id !== '') {
      updateData.category_id = formData.category_id;
    }

    const { error } = await supabase
      .from('products')
      .update(updateData)
      .eq('id', product.id);

    if (error) {
      setSaving(false);
      alert('Error al actualizar el producto: ' + error.message);
      return;
    }

    // Sync product_store_stock for the active store if applicable
    if (activeStoreId) {
      const { data: existing } = await supabase
        .from('product_store_stock')
        .select('id')
        .eq('product_id', product.id)
        .eq('store_id', activeStoreId)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('product_store_stock')
          .update({
            stock_exhibition: parseFloat(formData.stock_exhibition),
            stock_warehouse: parseFloat(formData.stock_warehouse),
            min_stock: parseFloat(formData.min_stock),
            updated_at: new Date().toISOString(),
          })
          .eq('product_id', product.id)
          .eq('store_id', activeStoreId);
      }
    }

    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-gray-900">Editar Producto</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nombre del Producto *</label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              rows={2}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Categoría *</label>
            <select
              required
              value={formData.category_id}
              onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Seleccionar categoría</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Código de Barras</label>
            <input
              type="text"
              value={formData.barcode}
              onChange={(e) => handleBarcodeChange(e.target.value)}
              className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:border-transparent ${barcodeConflict ? 'border-red-400 focus:ring-red-400 bg-red-50' : 'border-gray-300 focus:ring-blue-500'}`}
            />
            {checkingBarcode && (
              <p className="mt-1 text-xs text-gray-400 flex items-center gap-1">
                <span className="inline-block w-3 h-3 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin" />
                Verificando código...
              </p>
            )}
            {barcodeConflict && (
              <div className="mt-2 flex items-start gap-2 bg-red-50 border border-red-300 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                <div className="text-xs text-red-700">
                  <strong>Codigo duplicado.</strong> Este código ya pertenece a:<br />
                  <span className="font-semibold">{barcodeConflict.name}</span>
                  {barcodeConflict.price > 0 && <span className="ml-1 text-red-500">(PV: ${barcodeConflict.price.toFixed(2)})</span>}
                </div>
              </div>
            )}
            {!barcodeConflict && !checkingBarcode && formData.barcode.trim().length > 3 && (
              <p className="mt-1 text-xs text-green-600 flex items-center gap-1">
                <CheckCircle className="w-3 h-3" /> Código disponible
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Costo Unitario</label>
            <input
              type="number"
              step="0.00001"
              min="0"
              value={formData.unit_cost}
              onChange={(e) => handleCostChange(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Precio PV */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-blue-800">Precio PV</span>
              <GainBadge price={formData.price_pv} cost={formData.unit_cost} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Precio ($)</label>
                <input
                  type="number"
                  required
                  step="0.0001"
                  min="0"
                  value={formData.price_pv}
                  onChange={(e) => handlePvChange(e.target.value)}
                  className="w-full px-3 py-2 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white font-semibold text-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">% Ganancia sobre costo</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    value={pctPv}
                    onChange={(e) => handlePvPctChange(e.target.value)}
                    placeholder="ej: 20"
                    className="w-full px-3 py-2 pr-8 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-bold">%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Precio PV.STA */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-emerald-800">Precio PV.STA</span>
              <GainBadge price={formData.price_pv_sta} cost={formData.unit_cost} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Precio ($)</label>
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={formData.price_pv_sta}
                  onChange={(e) => handlePvStaChange(e.target.value)}
                  className="w-full px-3 py-2 border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white font-semibold text-emerald-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">% Ganancia sobre costo</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    value={pctPvSta}
                    onChange={(e) => handlePvStaPctChange(e.target.value)}
                    placeholder="ej: 15"
                    className="w-full px-3 py-2 pr-8 border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-bold">%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Precio al Por Mayor */}
          <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-orange-800">Precio al Por Mayor</span>
              <GainBadge price={formData.price_wholesale} cost={formData.unit_cost} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Precio ($)</label>
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={formData.price_wholesale}
                  onChange={(e) => handleWholesaleChange(e.target.value)}
                  className="w-full px-3 py-2 border border-orange-300 rounded-lg focus:ring-2 focus:ring-orange-400 bg-white font-semibold text-orange-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">% Ganancia sobre costo</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    value={pctWholesale}
                    onChange={(e) => handleWholesalePctChange(e.target.value)}
                    placeholder="ej: 10"
                    className="w-full px-3 py-2 pr-8 border border-orange-300 rounded-lg focus:ring-2 focus:ring-orange-400 bg-white"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-bold">%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Precio Especial */}
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-rose-800">Precio Especial</span>
              <GainBadge price={formData.price_special} cost={formData.unit_cost} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Precio ($)</label>
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={formData.price_special}
                  onChange={(e) => handleSpecialChange(e.target.value)}
                  className="w-full px-3 py-2 border border-rose-300 rounded-lg focus:ring-2 focus:ring-rose-400 bg-white font-semibold text-rose-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">% Ganancia sobre costo</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    value={pctSpecial}
                    onChange={(e) => handleSpecialPctChange(e.target.value)}
                    placeholder="ej: 5"
                    className="w-full px-3 py-2 pr-8 border border-rose-300 rounded-lg focus:ring-2 focus:ring-rose-400 bg-white"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-bold">%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Precio por Caja / Paquete */}
          <div className="bg-violet-50 border border-violet-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-violet-800">Precio por Caja / Paquete</span>
              <GainBadge price={formData.price_box} cost={formData.unit_cost} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Precio ($)</label>
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={formData.price_box}
                  onChange={(e) => handleBoxChange(e.target.value)}
                  className="w-full px-3 py-2 border border-violet-300 rounded-lg focus:ring-2 focus:ring-violet-400 bg-white font-semibold text-violet-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">% Ganancia sobre costo</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    value={pctBox}
                    onChange={(e) => handleBoxPctChange(e.target.value)}
                    placeholder="ej: 8"
                    className="w-full px-3 py-2 pr-8 border border-violet-300 rounded-lg focus:ring-2 focus:ring-violet-400 bg-white"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-bold">%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Stock Bodega</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={formData.stock_warehouse}
                onChange={(e) => setFormData({ ...formData, stock_warehouse: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Stock Exhibición</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={formData.stock_exhibition}
                onChange={(e) => setFormData({ ...formData, stock_exhibition: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Stock Mínimo</label>
              <input
                type="number"
                min="0"
                value={formData.min_stock}
                onChange={(e) => setFormData({ ...formData, min_stock: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between p-3 bg-orange-50 border border-orange-200 rounded-lg">
            <div>
              <label className="text-sm font-medium text-orange-800">Producto por Peso</label>
              <p className="text-xs text-orange-600 mt-0.5">Permite cantidades decimales en el punto de venta (ej: 1.5 kg)</p>
            </div>
            <button
              type="button"
              onClick={() => setSoldByWeight(!soldByWeight)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${soldByWeight ? 'bg-orange-500' : 'bg-gray-300'}`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${soldByWeight ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Fecha de Vencimiento</label>
            <input
              type="date"
              value={formData.expiration_date}
              onChange={(e) => setFormData({ ...formData, expiration_date: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-300 flex items-center justify-center gap-2"
          >
            <Save className="w-5 h-5" />
            {saving ? 'Guardando...' : 'Guardar Cambios'}
          </button>
        </div>
      </div>
    </div>
  );
}
