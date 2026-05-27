import { useState, useEffect, useRef } from 'react';
import { X, Zap, Search, ScanLine, CheckCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Category } from '../types/database';
import BarcodeScanner from './BarcodeScanner';

interface Props {
  onClose: () => void;
  onSave: () => void;
  currentUser?: { id: string; first_name: string; last_name: string };
}

interface FormData {
  name: string;
  barcode: string;
  price: string;
  stock: string;
  category_id: string;
}

export default function QuickProductEntry({ onClose, onSave, currentUser }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState<FormData>({
    name: '',
    barcode: '',
    price: '',
    stock: '1',
    category_id: '',
  });
  const [loading, setLoading] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [successProduct, setSuccessProduct] = useState<string | null>(null);
  const [barcodeExists, setBarcodeExists] = useState<boolean>(false);
  const [checkingBarcode, setCheckingBarcode] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const barcodeCheckTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadCategories();
    nameRef.current?.focus();
  }, []);

  const loadCategories = async () => {
    const { data } = await supabase.from('categories').select('*').order('name');
    if (data) setCategories(data);
  };

  const handleBarcodeChange = (value: string) => {
    setForm(f => ({ ...f, barcode: value }));
    setBarcodeExists(false);
    if (barcodeCheckTimeout.current) clearTimeout(barcodeCheckTimeout.current);
    if (value.trim().length > 3) {
      setCheckingBarcode(true);
      barcodeCheckTimeout.current = setTimeout(async () => {
        const { data } = await supabase
          .from('products')
          .select('id, name')
          .eq('barcode', value.trim())
          .maybeSingle();
        setBarcodeExists(!!data);
        setCheckingBarcode(false);
      }, 400);
    } else {
      setCheckingBarcode(false);
    }
  };

  const handleScan = (barcode: string) => {
    setShowScanner(false);
    handleBarcodeChange(barcode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return alert('El nombre del producto es obligatorio');
    if (!form.price || parseFloat(form.price) <= 0) return alert('El precio de venta debe ser mayor a 0');
    if (barcodeExists) return alert('Ya existe un producto con ese código de barras');

    setLoading(true);
    try {
      const price = parseFloat(form.price);
      const stock = parseFloat(form.stock) || 1;
      const unitCost = Math.max(0, price - 0.02);

      const { error } = await supabase.from('products').insert({
        name: form.name.trim(),
        barcode: form.barcode.trim() || null,
        price: price,
        price_pv: price,
        price_pv_sta: price,
        price_wholesale: price,
        price_special: price,
        price_box: price,
        cost: unitCost,
        unit_cost: unitCost,
        profit_per_unit: price - unitCost,
        total_potential_profit: stock * (price - unitCost),
        stock_exhibition: stock,
        stock_warehouse: 0,
        min_stock: 1,
        units_per_box: 1,
        iva_percentage: 15,
        has_iva: false,
        category_id: form.category_id || null,
        supplier: null,
        active: true,
        sold_by_weight: false,
        needs_review: true,
      });

      if (error) throw error;

      setSuccessProduct(form.name.trim());
      setForm({ name: '', barcode: '', price: '', stock: '1', category_id: form.category_id });
      setBarcodeExists(false);
      setTimeout(() => setSuccessProduct(null), 3000);
      onSave();
      nameRef.current?.focus();
    } catch (err: unknown) {
      console.error(err);
      alert('Error al guardar el producto');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="bg-amber-100 rounded-xl p-2">
              <Zap className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Registro Rápido</h2>
              <p className="text-xs text-gray-500">Producto sin factura para cobrar ya</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {successProduct && (
            <div className="flex items-center gap-2 bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-xl text-sm font-medium">
              <CheckCircle className="w-4 h-4 text-green-600 shrink-0" />
              <span>"{successProduct}" guardado y disponible en Punto de Venta</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">
              Nombre del Producto <span className="text-red-500">*</span>
            </label>
            <input
              ref={nameRef}
              type="text"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none text-sm"
              placeholder="Ej: Detergente Roma 500g"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">
              Código de Barras <span className="text-gray-400 font-normal">(opcional)</span>
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={form.barcode}
                  onChange={e => handleBarcodeChange(e.target.value)}
                  className={`w-full px-3 py-2.5 border rounded-xl focus:ring-2 focus:border-transparent outline-none text-sm pr-8 ${
                    barcodeExists
                      ? 'border-red-400 focus:ring-red-300 bg-red-50'
                      : 'border-gray-200 focus:ring-amber-400'
                  }`}
                  placeholder="Escanear o escribir..."
                />
                {checkingBarcode && (
                  <div className="absolute right-2 top-1/2 -translate-y-1/2">
                    <div className="w-4 h-4 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="px-3 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl transition-colors"
                title="Escanear código"
              >
                <ScanLine className="w-4 h-4" />
              </button>
            </div>
            {barcodeExists && (
              <p className="text-xs text-red-600 mt-1">Ya existe un producto con este código de barras</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Precio de Venta ($) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={form.price}
                onChange={e => setForm(f => ({ ...f, price: e.target.value }))}
                onWheel={e => e.currentTarget.blur()}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none text-sm"
                placeholder="0.00"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Unidades en Exhibición
              </label>
              <input
                type="number"
                step="1"
                min="1"
                value={form.stock}
                onChange={e => setForm(f => ({ ...f, stock: e.target.value }))}
                onWheel={e => e.currentTarget.blur()}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">
              Categoría <span className="text-gray-400 font-normal">(opcional)</span>
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
              <select
                value={form.category_id}
                onChange={e => setForm(f => ({ ...f, category_id: e.target.value }))}
                className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none text-sm appearance-none bg-white"
              >
                <option value="">Sin categoría</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
            <strong>Registro rápido:</strong> El producto quedará disponible inmediatamente en Punto de Venta para ser cobrado. Sin factura, sin proveedor. Puede editar los detalles completos desde Inventario.
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-50 transition-colors text-sm font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || barcodeExists}
              className="flex-1 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-white rounded-xl transition-colors text-sm font-semibold flex items-center justify-center gap-2"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Zap className="w-4 h-4" />
              )}
              {loading ? 'Guardando...' : 'Guardar y Cobrar'}
            </button>
          </div>
        </form>
      </div>

      {showScanner && (
        <BarcodeScanner
          onScan={handleScan}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
