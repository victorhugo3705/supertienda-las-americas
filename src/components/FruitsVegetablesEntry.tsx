import { useState, useEffect } from 'react';
import { X, Plus, Trash2, Package, DollarSign, ShoppingBag } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Product {
  id: string;
  name: string;
  barcode: string;
  stock_warehouse: number;
  stock_exhibition: number;
  price: number;
  price_wholesale: number;
  price_special: number;
  category_id?: string;
  categories?: {
    name: string;
  };
}

interface SelectedProduct {
  product: Product;
  units: number;
  unitCost: number;
  salePrice: number;
  subtotal?: number;
}

interface Props {
  onClose: () => void;
  onSuccess: () => void;
}

export default function FruitsVegetablesEntry({ onClose, onSuccess }: Props) {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProducts, setSelectedProducts] = useState<SelectedProduct[]>([]);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceValue, setInvoiceValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [autoCalculateMode, setAutoCalculateMode] = useState(false);
  const [calculationMode, setCalculationMode] = useState<'manual' | 'equal' | 'subtotal'>('manual');
  const [fundasQty1, setFundasQty1] = useState(0);
  const [fundasQty2, setFundasQty2] = useState(0);
  const [fundasCost1, setFundasCost1] = useState('');
  const [fundasCost2, setFundasCost2] = useState('');
  const [profitPct, setProfitPct] = useState('30');

  useEffect(() => {
    loadProducts();
  }, []);

  const loadProducts = async () => {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*, categories(name)')
        .eq('supplier', 'FRUTAS Y VERDURAS')
        .order('name');

      if (error) throw error;
      setProducts(data || []);
    } catch (error) {
      console.error('Error loading products:', error);
      alert('Error al cargar productos');
    }
  };

  const addProduct = (product: Product) => {
    if (selectedProducts.find(sp => sp.product.id === product.id)) {
      alert('Este producto ya está agregado');
      return;
    }

    const newProduct: SelectedProduct = {
      product,
      units: 0,
      unitCost: 0,
      salePrice: product.price,
      subtotal: 0
    };

    setSelectedProducts([...selectedProducts, newProduct]);
    setSearchTerm('');
  };

  const applyProfitPct = (products: SelectedProduct[], pct: string) => {
    const p = parseFloat(pct) || 0;
    if (p <= 0) return products;
    return products.map(sp => ({
      ...sp,
      salePrice: sp.unitCost > 0 ? parseFloat((sp.unitCost * (1 + p / 100)).toFixed(2)) : sp.salePrice,
    }));
  };

  const handleProfitPctChange = (value: string) => {
    setProfitPct(value);
    setSelectedProducts(prev => applyProfitPct(prev, value));
  };

  const updateProduct = (index: number, field: keyof SelectedProduct, value: number) => {
    const updated = [...selectedProducts];
    updated[index] = { ...updated[index], [field]: value };

    if (calculationMode === 'subtotal' && (field === 'subtotal' || field === 'units')) {
      if (updated[index].subtotal && updated[index].subtotal! > 0 && updated[index].units > 0) {
        updated[index].unitCost = updated[index].subtotal! / updated[index].units;
      }
      // auto-apply profit to updated cost
      const pct = parseFloat(profitPct) || 0;
      if (pct > 0 && updated[index].unitCost > 0) {
        updated[index].salePrice = parseFloat((updated[index].unitCost * (1 + pct / 100)).toFixed(2));
      }
      setSelectedProducts(updated);
    } else if (calculationMode === 'equal' && field === 'units') {
      recalculateEqualCosts(updated);
    } else {
      // if unit cost changed manually, recalculate salePrice
      if (field === 'unitCost') {
        const pct = parseFloat(profitPct) || 0;
        if (pct > 0 && value > 0) {
          updated[index].salePrice = parseFloat((value * (1 + pct / 100)).toFixed(2));
        }
      }
      setSelectedProducts(updated);
    }
  };

  const removeProduct = (index: number) => {
    const updated = selectedProducts.filter((_, i) => i !== index);
    if (calculationMode === 'equal') {
      recalculateEqualCosts(updated);
    } else {
      setSelectedProducts(updated);
    }
  };

  const calculateTotalCost = () => {
    return selectedProducts.reduce((sum, sp) => sum + (sp.units * sp.unitCost), 0);
  };

  const calculateTotalUnits = (products: SelectedProduct[]) => {
    return products.reduce((sum, sp) => sum + sp.units, 0);
  };

  const calculateTotalSubtotals = () => {
    return selectedProducts.reduce((sum, sp) => sum + (sp.subtotal || 0), 0);
  };

  const recalculateEqualCosts = (products: SelectedProduct[]) => {
    const totalInvoice = parseFloat(invoiceValue) || 0;
    const totalUnits = calculateTotalUnits(products);
    const pct = parseFloat(profitPct) || 0;

    if (totalInvoice > 0 && totalUnits > 0) {
      const costPerUnit = totalInvoice / totalUnits;
      const updated = products.map(sp => ({
        ...sp,
        unitCost: costPerUnit,
        subtotal: sp.units * costPerUnit,
        salePrice: pct > 0 ? parseFloat((costPerUnit * (1 + pct / 100)).toFixed(2)) : sp.salePrice,
      }));
      setSelectedProducts(updated);
    } else {
      setSelectedProducts(products);
    }
  };

  const changeCalculationMode = (mode: 'manual' | 'equal' | 'subtotal') => {
    setCalculationMode(mode);
    setAutoCalculateMode(mode !== 'manual');

    if (mode === 'equal') {
      recalculateEqualCosts(selectedProducts);
    } else if (mode === 'subtotal') {
      const updated = selectedProducts.map(sp => ({
        ...sp,
        subtotal: sp.units * sp.unitCost
      }));
      setSelectedProducts(updated);
    }
  };

  const handleInvoiceValueChange = (value: string) => {
    setInvoiceValue(value);

    if (calculationMode === 'equal') {
      const totalInvoice = parseFloat(value) || 0;
      const totalUnits = calculateTotalUnits(selectedProducts);
      const pct = parseFloat(profitPct) || 0;

      if (totalInvoice > 0 && totalUnits > 0) {
        const costPerUnit = totalInvoice / totalUnits;
        const updated = selectedProducts.map(sp => ({
          ...sp,
          unitCost: costPerUnit,
          subtotal: sp.units * costPerUnit,
          salePrice: pct > 0 ? parseFloat((costPerUnit * (1 + pct / 100)).toFixed(2)) : sp.salePrice,
        }));
        setSelectedProducts(updated);
      }
    }
  };

  const handleSubmit = async () => {
    if (!invoiceNumber.trim()) {
      alert('Por favor ingrese el número de factura (puede usar S/N)');
      return;
    }

    if (calculationMode === 'equal' && (!invoiceValue || parseFloat(invoiceValue) <= 0)) {
      alert('En modo división igual debe ingresar el valor total de la factura');
      return;
    }

    if (calculationMode === 'subtotal') {
      const hasInvalidSubtotals = selectedProducts.some(sp => !sp.subtotal || sp.subtotal <= 0);
      if (hasInvalidSubtotals) {
        alert('En modo subtotal debe ingresar el subtotal de cada producto');
        return;
      }
    }

    if (selectedProducts.length === 0) {
      alert('Por favor seleccione al menos un producto');
      return;
    }

    const hasInvalidUnits = selectedProducts.some(sp => sp.units <= 0);
    if (hasInvalidUnits) {
      alert('Todos los productos deben tener unidades mayores a 0');
      return;
    }

    const hasInvalidCosts = selectedProducts.some(sp => sp.unitCost <= 0);
    if (hasInvalidCosts) {
      alert('Todos los productos deben tener un costo unitario mayor a 0');
      return;
    }

    const totalCost = calculateTotalCost();
    const invoiceTotal = parseFloat(invoiceValue) || 0;

    if (calculationMode === 'manual' && invoiceValue && Math.abs(totalCost - invoiceTotal) > 0.01) {
      const confirmSave = confirm(
        `ATENCIÓN: El total calculado ($${totalCost.toFixed(2)}) NO coincide con el valor de factura ($${invoiceTotal.toFixed(2)}).\n\n¿Desea continuar de todas formas?`
      );
      if (!confirmSave) return;
    }

    if (calculationMode === 'subtotal') {
      const totalSubtotals = calculateTotalSubtotals();
      if (invoiceValue && Math.abs(totalSubtotals - invoiceTotal) > 0.01) {
        const confirmSave = confirm(
          `ATENCIÓN: La suma de subtotales ($${totalSubtotals.toFixed(2)}) NO coincide con el valor de factura ($${invoiceTotal.toFixed(2)}).\n\n¿Desea continuar de todas formas?`
        );
        if (!confirmSave) return;
      }
    }

    setLoading(true);

    try {
      for (const sp of selectedProducts) {
        const newWarehouseStock = sp.product.stock_warehouse + sp.units;
        const newExhibitionStock = sp.product.stock_exhibition;

        const { error: updateError } = await supabase
          .from('products')
          .update({
            stock_warehouse: Math.round(newWarehouseStock),
            stock_exhibition: Math.round(newExhibitionStock),
            unit_cost: sp.unitCost,
            price: sp.salePrice,
            price_pv: sp.salePrice,
            price_pv_sta: sp.salePrice,
            has_iva: false,
            updated_at: new Date().toISOString()
          })
          .eq('id', sp.product.id);

        if (updateError) throw updateError;

        const { error: entryError } = await supabase
          .from('product_entries')
          .insert({
            product_id: sp.product.id,
            product_name: sp.product.name,
            category: sp.product.categories?.name || 'Frutas y Verduras',
            boxes_or_packs: 1,
            units_per_box: sp.units,
            total_units: sp.units,
            iva_percentage: 0,
            supplier: 'FRUTAS Y VERDURAS',
            invoice_number: invoiceNumber,
            invoice_value: totalCost,
            price_pv: sp.salePrice,
            price_pv_sta: sp.salePrice,
            warehouse_stock_before: sp.product.stock_warehouse,
            warehouse_stock_after: newWarehouseStock,
            exhibition_stock_before: sp.product.stock_exhibition,
            exhibition_stock_after: newExhibitionStock,
            user_id: null,
            user_name: 'Sistema',
            entry_type: 'warehouse'
          });

        if (entryError) throw entryError;
      }

      if (fundasQty1 > 0 || fundasQty2 > 0) {
        const fundasToUpdate = [
          { name: 'FUNDA FRUTAS Y VERDURAS $1.00', qty: fundasQty1, cost: parseFloat(fundasCost1) || 0 },
          { name: 'FUNDA FRUTAS Y VERDURAS $2.00', qty: fundasQty2, cost: parseFloat(fundasCost2) || 0 },
        ].filter(f => f.qty > 0);

        for (const funda of fundasToUpdate) {
          const { data: fundaProduct } = await supabase
            .from('products')
            .select('id, stock_exhibition, stock_warehouse')
            .eq('name', funda.name)
            .maybeSingle();

          if (fundaProduct) {
            const newExhibition = fundaProduct.stock_exhibition + funda.qty;
            const updateData: Record<string, unknown> = { stock_exhibition: newExhibition, updated_at: new Date().toISOString() };
            if (funda.cost > 0) updateData.unit_cost = funda.cost;
            await supabase
              .from('products')
              .update(updateData)
              .eq('id', fundaProduct.id);
          }
        }
      }

      alert('Productos registrados exitosamente');
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Error saving products:', error);

      let errorMessage = 'Error desconocido';
      if (error instanceof Error) {
        errorMessage = error.message;
      } else if (typeof error === 'object' && error !== null) {
        errorMessage = JSON.stringify(error);
      }

      alert(`Error al guardar los productos: ${errorMessage}`);
    } finally {
      setLoading(false);
    }
  };

  const filteredProducts = products.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) &&
    !selectedProducts.find(sp => sp.product.id === p.id)
  );

  const totalCalculated = calculateTotalCost();
  const totalInvoice = parseFloat(invoiceValue) || 0;
  const matchesInvoice = !invoiceValue || Math.abs(totalCalculated - totalInvoice) < 0.01;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="bg-gradient-to-r from-green-600 to-green-700 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold">Ingreso Frutas y Verduras</h2>
            <p className="text-green-100 text-sm">Sistema especial sin factura formal</p>
          </div>
          <button onClick={onClose} className="text-white hover:bg-green-800 p-2 rounded-lg">
            <X size={24} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Número de Factura
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value.toUpperCase())}
                placeholder="Ej: S/N o número de factura"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Valor Total de Factura ($)
              </label>
              <input
                type="number"
                step="0.01"
                value={invoiceValue}
                onChange={(e) => handleInvoiceValueChange(e.target.value)}
                placeholder="500.00"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                % Utilidad (aplica PV automático)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="999"
                  value={profitPct}
                  onChange={(e) => handleProfitPctChange(e.target.value)}
                  placeholder="30"
                  className="w-full px-4 py-2 pr-10 border-2 border-green-400 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent bg-green-50 font-bold text-green-800 text-lg"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-green-600 font-bold text-lg">%</span>
              </div>
              {parseFloat(profitPct) > 0 && (
                <p className="text-xs text-green-600 mt-1 font-medium">
                  PV = Costo × {(1 + parseFloat(profitPct) / 100).toFixed(2)} — se aplica a todos los productos
                </p>
              )}
            </div>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-3">
              Modo de Cálculo de Costos
            </label>
            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => changeCalculationMode('manual')}
                className={`px-4 py-3 rounded-lg border-2 transition-all ${
                  calculationMode === 'manual'
                    ? 'bg-gray-50 border-gray-500 text-gray-900'
                    : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
                }`}
              >
                <div className="font-semibold text-sm">Manual</div>
                <div className="text-xs mt-1">Ingreso directo</div>
              </button>

              <button
                type="button"
                onClick={() => changeCalculationMode('equal')}
                className={`px-4 py-3 rounded-lg border-2 transition-all ${
                  calculationMode === 'equal'
                    ? 'bg-blue-50 border-blue-500 text-blue-900'
                    : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
                }`}
              >
                <div className="font-semibold text-sm">División Igual</div>
                <div className="text-xs mt-1">Costo parejo</div>
              </button>

              <button
                type="button"
                onClick={() => changeCalculationMode('subtotal')}
                className={`px-4 py-3 rounded-lg border-2 transition-all ${
                  calculationMode === 'subtotal'
                    ? 'bg-green-50 border-green-500 text-green-900'
                    : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
                }`}
              >
                <div className="font-semibold text-sm">Por Subtotal</div>
                <div className="text-xs mt-1">Costo real</div>
              </button>
            </div>

            {calculationMode === 'manual' && (
              <div className="mt-3 p-3 bg-gray-50 border border-gray-200 rounded text-sm text-gray-700">
                Ingresa manualmente el costo unitario de cada producto
              </div>
            )}
            {calculationMode === 'equal' && (
              <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded text-sm text-blue-700">
                <strong>División igual:</strong> El total se divide entre todas las unidades. Todos los productos tendrán el mismo costo unitario.
              </div>
            )}
            {calculationMode === 'subtotal' && (
              <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded text-sm text-green-700">
                <strong>Por subtotal (RECOMENDADO):</strong> Ingresa cuánto pagaste por cada producto y el sistema calcula el costo unitario exacto.
              </div>
            )}
          </div>

          {selectedProducts.length > 0 && (
            <div className={`${matchesInvoice || calculationMode !== 'manual' ? 'bg-green-50 border-green-200' : 'bg-orange-50 border-orange-200'} border rounded-lg p-4 mb-6`}>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4 text-sm">
                    <div className="flex items-center gap-2">
                      <Package className={matchesInvoice || calculationMode !== 'manual' ? 'text-green-600' : 'text-orange-600'} size={20} />
                      <span className={`font-semibold ${matchesInvoice || calculationMode !== 'manual' ? 'text-green-900' : 'text-orange-900'}`}>
                        Total: ${totalCalculated.toFixed(2)}
                      </span>
                    </div>
                    {invoiceValue && (
                      <div className="flex items-center gap-2">
                        <DollarSign className={matchesInvoice || calculationMode !== 'manual' ? 'text-green-600' : 'text-orange-600'} size={20} />
                        <span className={`font-semibold ${matchesInvoice || calculationMode !== 'manual' ? 'text-green-900' : 'text-orange-900'}`}>
                          Factura: ${totalInvoice.toFixed(2)}
                        </span>
                      </div>
                    )}
                  </div>
                  {!matchesInvoice && invoiceValue && calculationMode === 'manual' && (
                    <span className="text-sm font-semibold text-orange-700">
                      Diferencia: ${Math.abs(totalCalculated - totalInvoice).toFixed(2)}
                    </span>
                  )}
                </div>
                {calculationMode === 'equal' && invoiceValue && (
                  <div className="text-xs text-blue-700 bg-blue-100 px-3 py-2 rounded">
                    <strong>División igual:</strong> ${totalInvoice.toFixed(2)} ÷ {calculateTotalUnits(selectedProducts)} unidades = ${(totalInvoice / calculateTotalUnits(selectedProducts)).toFixed(4)} por unidad
                  </div>
                )}
                {calculationMode === 'subtotal' && (
                  <div className="text-xs text-green-700 bg-green-100 px-3 py-2 rounded">
                    <strong>Subtotales:</strong> {selectedProducts.map(sp => `${sp.product.name}: $${(sp.subtotal || 0).toFixed(2)}`).join(' + ')} = ${calculateTotalSubtotals().toFixed(2)}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <ShoppingBag size={20} className="text-green-600" />
              <label className="block text-sm font-semibold text-gray-800">
                Fundas Frutas y Verduras
              </label>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-green-50 border-2 border-green-200 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="font-bold text-green-800 text-base">Funda $1.00</p>
                    <p className="text-xs text-green-600">Funda pequeña</p>
                  </div>
                  <span className="text-2xl font-bold text-green-700">$1</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFundasQty1(Math.max(0, fundasQty1 - 1))}
                    className="w-9 h-9 rounded-lg bg-white border-2 border-green-300 text-green-700 font-bold text-lg hover:bg-green-100 flex items-center justify-center"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={fundasQty1 || ''}
                    onChange={(e) => setFundasQty1(Math.max(0, parseInt(e.target.value) || 0))}
                    placeholder="0"
                    className="flex-1 text-center px-2 py-2 border-2 border-green-300 rounded-lg font-bold text-lg focus:ring-2 focus:ring-green-500 focus:border-transparent bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setFundasQty1(fundasQty1 + 1)}
                    className="w-9 h-9 rounded-lg bg-green-600 text-white font-bold text-lg hover:bg-green-700 flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
                <div className="mt-3">
                  <label className="block text-xs font-medium text-green-700 mb-1">Precio Costo</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-green-600 font-bold text-sm">$</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={fundasCost1}
                      onChange={(e) => setFundasCost1(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-7 pr-3 py-2 border-2 border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-transparent bg-white"
                    />
                  </div>
                </div>
                {fundasQty1 > 0 && (
                  <p className="text-xs text-green-600 mt-2 text-center font-medium">
                    {fundasQty1} fundas ingresadas
                  </p>
                )}
              </div>

              <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="font-bold text-blue-800 text-base">Funda $2.00</p>
                    <p className="text-xs text-blue-600">Funda grande</p>
                  </div>
                  <span className="text-2xl font-bold text-blue-700">$2</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFundasQty2(Math.max(0, fundasQty2 - 1))}
                    className="w-9 h-9 rounded-lg bg-white border-2 border-blue-300 text-blue-700 font-bold text-lg hover:bg-blue-100 flex items-center justify-center"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={fundasQty2 || ''}
                    onChange={(e) => setFundasQty2(Math.max(0, parseInt(e.target.value) || 0))}
                    placeholder="0"
                    className="flex-1 text-center px-2 py-2 border-2 border-blue-300 rounded-lg font-bold text-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setFundasQty2(fundasQty2 + 1)}
                    className="w-9 h-9 rounded-lg bg-blue-600 text-white font-bold text-lg hover:bg-blue-700 flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
                <div className="mt-3">
                  <label className="block text-xs font-medium text-blue-700 mb-1">Precio Costo</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-600 font-bold text-sm">$</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={fundasCost2}
                      onChange={(e) => setFundasCost2(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-7 pr-3 py-2 border-2 border-blue-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white"
                    />
                  </div>
                </div>
                {fundasQty2 > 0 && (
                  <p className="text-xs text-blue-600 mt-2 text-center font-medium">
                    {fundasQty2} fundas ingresadas
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Buscar y Agregar Productos
            </label>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar producto..."
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent mb-2"
            />

            {searchTerm && filteredProducts.length > 0 && (
              <div className="border border-gray-200 rounded-lg max-h-48 overflow-y-auto">
                {filteredProducts.map(product => (
                  <button
                    key={product.id}
                    onClick={() => addProduct(product)}
                    className="w-full text-left px-4 py-2 hover:bg-green-50 flex items-center justify-between"
                  >
                    <span className="font-medium">{product.name}</span>
                    <Plus size={20} className="text-green-600" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {selectedProducts.length > 0 && (
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <div className="bg-gray-50 px-4 py-3 border-b border-gray-200">
                <h3 className="font-semibold text-gray-900">Productos Seleccionados</h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">
                        Producto
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">
                        Unidades
                      </th>
                      {calculationMode === 'subtotal' && (
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">
                          Subtotal Pagado
                        </th>
                      )}
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">
                        Costo Unit.
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">
                        PV.STA / Utilidad
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">
                        Total Costo
                      </th>
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {selectedProducts.map((sp, index) => (
                      <tr key={sp.product.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-medium text-gray-900">
                          {sp.product.name}
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            value={sp.units || ''}
                            onChange={(e) => updateProduct(index, 'units', parseInt(e.target.value) || 0)}
                            placeholder="0"
                            className="w-24 px-3 py-1 border border-gray-300 rounded focus:ring-2 focus:ring-green-500 focus:border-transparent"
                          />
                        </td>
                        {calculationMode === 'subtotal' && (
                          <td className="px-4 py-3">
                            <input
                              type="number"
                              step="0.01"
                              value={sp.subtotal || ''}
                              onChange={(e) => updateProduct(index, 'subtotal', parseFloat(e.target.value) || 0)}
                              placeholder="0.00"
                              className="w-28 px-3 py-1 border border-green-300 rounded focus:ring-2 focus:ring-green-500 focus:border-transparent bg-green-50"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3">
                          {calculationMode !== 'manual' ? (
                            <span className={`font-semibold px-3 py-1 rounded ${
                              calculationMode === 'equal' ? 'text-blue-700 bg-blue-50' : 'text-green-700 bg-green-50'
                            }`}>
                              ${sp.unitCost.toFixed(4)}
                            </span>
                          ) : (
                            <input
                              type="number"
                              step="0.01"
                              value={sp.unitCost || ''}
                              onChange={(e) => updateProduct(index, 'unitCost', parseFloat(e.target.value) || 0)}
                              placeholder="0.00"
                              className="w-28 px-3 py-1 border border-gray-300 rounded focus:ring-2 focus:ring-green-500 focus:border-transparent"
                            />
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1">
                            <input
                              type="number"
                              step="0.01"
                              value={sp.salePrice || ''}
                              onChange={(e) => updateProduct(index, 'salePrice', parseFloat(e.target.value) || 0)}
                              placeholder="0.00"
                              className="w-28 px-3 py-1 border border-blue-300 rounded focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-blue-50 font-semibold"
                            />
                            {sp.unitCost > 0 && sp.salePrice > 0 && (
                              <span className="text-xs font-bold text-green-700 bg-green-100 px-2 py-0.5 rounded text-center">
                                +{(((sp.salePrice - sp.unitCost) / sp.unitCost) * 100).toFixed(1)}%
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-gray-900">
                            ${(sp.units * sp.unitCost).toFixed(2)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => removeProduct(index)}
                            className="text-red-600 hover:bg-red-50 p-2 rounded"
                          >
                            <Trash2 size={18} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 border-t-2 border-gray-300">
                    <tr>
                      <td colSpan={4} className="px-4 py-3 text-right font-bold text-gray-900">
                        TOTAL CALCULADO:
                      </td>
                      <td className="px-4 py-3 font-bold text-lg text-green-700">
                        ${totalCalculated.toFixed(2)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-gray-200 px-6 py-4 bg-gray-50 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-6 py-2 border border-gray-300 rounded-lg hover:bg-gray-100 font-medium"
          >
            Cancelar
          </button>
          <button
            onClick={handleSubmit}
            disabled={loading || selectedProducts.length === 0}
            className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {loading ? (
              <>
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                Guardando...
              </>
            ) : (
              'Guardar Ingreso'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
