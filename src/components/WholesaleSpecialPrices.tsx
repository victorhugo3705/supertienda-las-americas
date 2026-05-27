import { useState, useEffect } from 'react';
import { DollarSign, Package, TrendingUp, Calculator, CreditCard as Edit2, Save, X, Box } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Product, SystemSettings } from '../types/database';

interface ProductWithRealCost extends Product {
  real_unit_cost: number;
  total_pacas: number;
  iva_percentage: number | null;
}

export default function WholesaleSpecialPrices() {
  const [products, setProducts] = useState<ProductWithRealCost[]>([]);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingProduct, setEditingProduct] = useState<string | null>(null);
  const [customWholesale, setCustomWholesale] = useState<number | null>(null);
  const [customSpecial, setCustomSpecial] = useState<number | null>(null);
  const [wholesalePriceInput, setWholesalePriceInput] = useState<string>('');
  const [specialPriceInput, setSpecialPriceInput] = useState<string>('');
  const [editUnitsPerBox, setEditUnitsPerBox] = useState<number>(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel('wholesale-special-prices')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_entries' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoice_product_items' }, () => {
        loadData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const loadData = async () => {
    setLoading(true);

    const [productsResult, settingsResult, entriesResult] = await Promise.all([
      supabase
        .from('products')
        .select('*')
        .eq('active', true)
        .order('name'),
      supabase
        .from('system_settings')
        .select('*')
        .single(),
      supabase
        .from('product_entries')
        .select('*')
        .order('entry_date', { ascending: false })
    ]);

    if (productsResult.data && entriesResult.data) {
      // Use product.unit_cost directly (already updated by trigger)
      const productsWithCost = productsResult.data.map(product => {
        const productEntries = entriesResult.data.filter(entry => entry.product_id === product.id);

        let totalPacas = 0;
        let lastIva = product.iva_percentage || null;

        // Count total boxes/packs and get IVA from latest entry
        productEntries.forEach(entry => {
          totalPacas += entry.boxes_or_packs;
        });

        // Get IVA from the most recent entry if available
        if (productEntries.length > 0) {
          const sortedEntries = [...productEntries].sort((a, b) => {
            const dateA = new Date(a.entry_date || a.created_at);
            const dateB = new Date(b.entry_date || b.created_at);
            return dateB.getTime() - dateA.getTime();
          });
          lastIva = sortedEntries[0].iva_percentage;
        }

        return {
          ...product,
          real_unit_cost: product.unit_cost || 0,
          total_pacas: totalPacas,
          iva_percentage: lastIva
        };
      });

      setProducts(productsWithCost);
    }

    if (settingsResult.data) {
      setSettings(settingsResult.data);
    }

    setLoading(false);
  };

  const calculatePrice = (cost: number, percentage: number) => {
    return cost * (1 + percentage / 100);
  };

  const calculateProfit = (cost: number, percentage: number) => {
    return cost * (percentage / 100);
  };

  const handleEditClick = (product: ProductWithRealCost) => {
    setEditingProduct(product.id);
    setCustomWholesale(product.custom_wholesale_profit_percentage ?? null);
    setCustomSpecial(product.custom_special_profit_percentage ?? null);
    setWholesalePriceInput(product.price_wholesale?.toString() || '');
    setSpecialPriceInput(product.price_special?.toString() || '');
    setEditUnitsPerBox((product as any).units_per_box || 1);
  };

  const handleCancelEdit = () => {
    setEditingProduct(null);
    setCustomWholesale(null);
    setCustomSpecial(null);
    setWholesalePriceInput('');
    setSpecialPriceInput('');
    setEditUnitsPerBox(1);
  };

  const handleSaveCustomPercentages = async (productId: string) => {
    setSaving(true);

    const updateData: any = {
      custom_wholesale_profit_percentage: customWholesale,
      custom_special_profit_percentage: customSpecial,
    };
    if (wholesalePriceInput) updateData.price_wholesale = parseFloat(wholesalePriceInput) || 0;
    if (specialPriceInput) updateData.price_special = parseFloat(specialPriceInput) || 0;

    const { error } = await supabase
      .from('products')
      .update(updateData)
      .eq('id', productId);

    if (error) {
      alert('Error al guardar: ' + error.message);
    } else {
      await loadData();
      handleCancelEdit();
    }

    setSaving(false);
  };

  const getEffectivePercentage = (customPercentage: number | null | undefined, defaultPercentage: number) => {
    return customPercentage ?? defaultPercentage;
  };

  const filteredProducts = products.filter(product => {
    const searchLower = searchTerm.toLowerCase();
    if (product.name.toLowerCase().includes(searchLower)) return true;
    if (product.sku && product.sku.toLowerCase().includes(searchLower)) return true;
    if (product.barcode) {
      const barcodes = product.barcode.split(',').map(b => b.trim().toLowerCase());
      return barcodes.some(b => b.includes(searchLower));
    }
    return false;
  });

  if (loading) {
    return <div className="text-center py-12">Cargando datos...</div>;
  }

  if (!settings) {
    return (
      <div className="text-center py-12 text-red-600">
        No se pudo cargar la configuración del sistema.
      </div>
    );
  }

  const wholesalePercentage = settings.wholesale_profit_percentage;
  const specialPercentage = settings.special_profit_percentage;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <DollarSign className="w-8 h-8 text-green-600" />
          <h2 className="text-2xl font-bold text-gray-900">
            Precios al Por Mayor y Especiales
          </h2>
        </div>
      </div>

      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-center gap-3 p-4 bg-blue-50 rounded-lg border border-blue-200">
            <TrendingUp className="w-6 h-6 text-blue-600" />
            <div>
              <p className="text-sm text-gray-600">Ganancia al Por Mayor</p>
              <p className="text-2xl font-bold text-blue-600">{wholesalePercentage}%</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-4 bg-purple-50 rounded-lg border border-purple-200">
            <Calculator className="w-6 h-6 text-purple-600" />
            <div>
              <p className="text-sm text-gray-600">Ganancia Especial</p>
              <p className="text-2xl font-bold text-purple-600">{specialPercentage}%</p>
            </div>
          </div>
        </div>
        <p className="text-sm text-gray-500 mt-4">
          Los porcentajes se pueden modificar en Configuración del Sistema
        </p>
      </div>

      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="mb-4">
          <input
            type="text"
            placeholder="Buscar por nombre, código de barras o SKU..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
          />
        </div>

        {filteredProducts.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            <Package className="w-16 h-16 mx-auto mb-4 opacity-50" />
            <p>No se encontraron productos</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Producto</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Código</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-gray-700">Costo/Ud</th>
                  <th className="text-center py-3 px-4 text-sm font-semibold text-gray-700">% Mayor</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-gray-700">
                    Ganancia/Ud<br/>
                    <span className="text-xs font-normal text-gray-500">Por Mayor</span>
                  </th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-gray-700">
                    P. Venta<br/>
                    <span className="text-xs font-normal text-gray-500">Por Mayor</span>
                  </th>
                  <th className="text-center py-3 px-4 text-sm font-semibold text-gray-700">% Especial</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-gray-700">
                    Ganancia/Ud<br/>
                    <span className="text-xs font-normal text-gray-500">Especial</span>
                  </th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-gray-700">
                    P. Venta<br/>
                    <span className="text-xs font-normal text-gray-500">Especial</span>
                  </th>
                  <th className="text-center py-3 px-4 text-sm font-semibold text-gray-700">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => {
                  const unitCost = product.real_unit_cost;
                  const isEditing = editingProduct === product.id;

                  const effectiveWholesalePercentage = isEditing
                    ? (customWholesale ?? wholesalePercentage)
                    : getEffectivePercentage(product.custom_wholesale_profit_percentage, wholesalePercentage);

                  const effectiveSpecialPercentage = isEditing
                    ? (customSpecial ?? specialPercentage)
                    : getEffectivePercentage(product.custom_special_profit_percentage, specialPercentage);

                  const wholesalePrice = calculatePrice(unitCost, effectiveWholesalePercentage);
                  const wholesaleProfit = calculateProfit(unitCost, effectiveWholesalePercentage);
                  const specialPrice = calculatePrice(unitCost, effectiveSpecialPercentage);
                  const specialProfit = calculateProfit(unitCost, effectiveSpecialPercentage);

                  const hasCustomWholesale = product.custom_wholesale_profit_percentage != null;
                  const hasCustomSpecial = product.custom_special_profit_percentage != null;

                  const liveWholesalePrice = parseFloat(wholesalePriceInput) || wholesalePrice;
                  const liveSpecialPrice = parseFloat(specialPriceInput) || specialPrice;
                  const liveWholesalePct = unitCost > 0 ? ((liveWholesalePrice - unitCost) / unitCost * 100) : 0;
                  const liveSpecialPct = unitCost > 0 ? ((liveSpecialPrice - unitCost) / unitCost * 100) : 0;
                  const liveWholesaleProfit = liveWholesalePrice - unitCost;
                  const liveSpecialProfit = liveSpecialPrice - unitCost;
                  const costPerBox = unitCost * editUnitsPerBox;
                  const wholesalePricePerBox = liveWholesalePrice * editUnitsPerBox;
                  const specialPricePerBox = liveSpecialPrice * editUnitsPerBox;

                  return (
                    <>
                    <tr key={product.id} className={`border-b border-gray-100 ${isEditing ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-gray-900">{product.name}</div>
                        {product.description && (
                          <div className="text-sm text-gray-500">{product.description}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-sm text-gray-600">
                        {product.barcode || product.sku || '-'}
                      </td>
                      <td className="py-3 px-4 text-right text-sm font-medium text-gray-900">
                        ${unitCost.toFixed(4)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`inline-block px-2 py-1 rounded-md font-medium text-sm ${
                          hasCustomWholesale
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-gray-100 text-gray-600'
                        }`}>
                          {effectiveWholesalePercentage.toFixed(2)}%
                          {hasCustomWholesale && ' *'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-sm text-green-600 font-medium">
                        +${wholesaleProfit.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right text-sm font-semibold text-blue-600">
                        ${wholesalePrice.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`inline-block px-2 py-1 rounded-md font-medium text-sm ${
                          hasCustomSpecial
                            ? 'bg-green-100 text-green-700'
                            : 'bg-gray-100 text-gray-600'
                        }`}>
                          {effectiveSpecialPercentage.toFixed(2)}%
                          {hasCustomSpecial && ' *'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-sm text-green-600 font-medium">
                        +${specialProfit.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right text-sm font-semibold text-green-700">
                        ${specialPrice.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => handleEditClick(product)}
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="Editar precios y porcentajes"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                    {isEditing && (
                      <tr key={`edit-${product.id}`} className="border-b-2 border-blue-300">
                        <td colSpan={10} className="p-0">
                          <div className="bg-blue-50 p-5 space-y-4">
                            <div className="flex items-center justify-between">
                              <h4 className="font-bold text-blue-900">Editar: {product.name}</h4>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => handleSaveCustomPercentages(product.id)}
                                  disabled={saving}
                                  className="flex items-center gap-1.5 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 text-sm font-medium"
                                >
                                  <Save className="w-4 h-4" />
                                  {saving ? 'Guardando...' : 'Guardar'}
                                </button>
                                <button
                                  onClick={handleCancelEdit}
                                  disabled={saving}
                                  className="flex items-center gap-1.5 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 disabled:opacity-50 text-sm font-medium"
                                >
                                  <X className="w-4 h-4" />
                                  Cancelar
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
                                <p className="text-xs font-semibold text-gray-500 uppercase mb-3">Costo</p>
                                <div className="space-y-2">
                                  <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">Costo/Unidad:</span>
                                    <span className="font-bold text-gray-900">${unitCost.toFixed(5)}</span>
                                  </div>
                                  <div className="flex items-center gap-2 mt-2">
                                    <Box className="w-4 h-4 text-amber-600 flex-shrink-0" />
                                    <span className="text-xs text-gray-500">Uds/caja:</span>
                                    <input
                                      type="number"
                                      min="1"
                                      step="1"
                                      value={editUnitsPerBox}
                                      onChange={e => setEditUnitsPerBox(Math.max(1, parseInt(e.target.value) || 1))}
                                      className="w-16 px-2 py-1 text-sm border border-gray-300 rounded text-center focus:ring-2 focus:ring-blue-500"
                                    />
                                  </div>
                                  {editUnitsPerBox > 1 && (
                                    <div className="flex justify-between text-sm bg-amber-50 border border-amber-200 rounded p-2 mt-1">
                                      <span className="text-amber-700">Costo/Caja ({editUnitsPerBox} uds):</span>
                                      <span className="font-bold text-amber-800">${costPerBox.toFixed(2)}</span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                                <p className="text-xs font-semibold text-blue-600 uppercase mb-3">Precio Mayor</p>
                                <div className="space-y-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-gray-600 w-14 flex-shrink-0">Precio:</span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={wholesalePriceInput}
                                      onChange={e => {
                                        setWholesalePriceInput(e.target.value);
                                        const price = parseFloat(e.target.value) || 0;
                                        if (unitCost > 0 && price > 0) {
                                          setCustomWholesale(parseFloat(((price - unitCost) / unitCost * 100).toFixed(2)));
                                        }
                                      }}
                                      className="flex-1 px-2 py-1.5 text-sm border border-blue-300 rounded-lg text-center focus:ring-2 focus:ring-blue-500 font-bold"
                                      placeholder="0.00"
                                    />
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-gray-600 w-14 flex-shrink-0">% Gan.:</span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={customWholesale ?? ''}
                                      onChange={e => {
                                        const pct = e.target.value ? Number(e.target.value) : null;
                                        setCustomWholesale(pct);
                                        if (pct !== null && unitCost > 0) {
                                          setWholesalePriceInput((unitCost * (1 + pct / 100)).toFixed(2));
                                        }
                                      }}
                                      placeholder={wholesalePercentage.toString()}
                                      className="flex-1 px-2 py-1.5 text-sm border border-blue-300 rounded-lg text-center focus:ring-2 focus:ring-blue-500"
                                    />
                                  </div>
                                  <div className={`rounded-lg p-2 text-center text-sm font-bold ${liveWholesalePct >= 10 ? 'bg-green-100 text-green-700' : liveWholesalePct >= 0 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                                    {liveWholesalePct >= 0 ? '+' : ''}{liveWholesalePct.toFixed(1)}% · +${liveWholesaleProfit.toFixed(2)}/ud
                                  </div>
                                  {editUnitsPerBox > 1 && (
                                    <div className="text-xs text-blue-600 text-center">
                                      Por caja: ${wholesalePricePerBox.toFixed(2)} vs costo ${costPerBox.toFixed(2)}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                                <p className="text-xs font-semibold text-green-600 uppercase mb-3">Precio Especial</p>
                                <div className="space-y-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-gray-600 w-14 flex-shrink-0">Precio:</span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={specialPriceInput}
                                      onChange={e => {
                                        setSpecialPriceInput(e.target.value);
                                        const price = parseFloat(e.target.value) || 0;
                                        if (unitCost > 0 && price > 0) {
                                          setCustomSpecial(parseFloat(((price - unitCost) / unitCost * 100).toFixed(2)));
                                        }
                                      }}
                                      className="flex-1 px-2 py-1.5 text-sm border border-green-300 rounded-lg text-center focus:ring-2 focus:ring-green-500 font-bold"
                                      placeholder="0.00"
                                    />
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-gray-600 w-14 flex-shrink-0">% Gan.:</span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={customSpecial ?? ''}
                                      onChange={e => {
                                        const pct = e.target.value ? Number(e.target.value) : null;
                                        setCustomSpecial(pct);
                                        if (pct !== null && unitCost > 0) {
                                          setSpecialPriceInput((unitCost * (1 + pct / 100)).toFixed(2));
                                        }
                                      }}
                                      placeholder={specialPercentage.toString()}
                                      className="flex-1 px-2 py-1.5 text-sm border border-green-300 rounded-lg text-center focus:ring-2 focus:ring-green-500"
                                    />
                                  </div>
                                  <div className={`rounded-lg p-2 text-center text-sm font-bold ${liveSpecialPct >= 5 ? 'bg-green-100 text-green-700' : liveSpecialPct >= 0 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                                    {liveSpecialPct >= 0 ? '+' : ''}{liveSpecialPct.toFixed(1)}% · +${liveSpecialProfit.toFixed(2)}/ud
                                  </div>
                                  {editUnitsPerBox > 1 && (
                                    <div className="text-xs text-green-600 text-center">
                                      Por caja: ${specialPricePerBox.toFixed(2)} vs costo ${costPerBox.toFixed(2)}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
          <p className="text-sm text-blue-800">
            <strong>Nota:</strong> Los porcentajes marcados con <strong>*</strong> son personalizados para ese producto.
            Para editar, haz clic en el botón <Edit2 className="w-3 h-3 inline" /> de editar. Si dejas el campo vacío, se usará el porcentaje global.
          </p>
        </div>

        <div className="mt-6 p-4 bg-gray-50 rounded-lg border border-gray-200">
          <h4 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
            <Calculator className="w-5 h-5" />
            Resumen Total
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-gray-600">Costo Total Inventario:</p>
              <p className="text-lg font-bold text-gray-900">
                ${filteredProducts.reduce((sum, p) => sum + (p.real_unit_cost * (p.stock_exhibition + p.stock_warehouse)), 0).toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-gray-600">Ganancia Potencial (Por Mayor):</p>
              <p className="text-lg font-bold text-blue-600">
                ${filteredProducts.reduce((sum, p) => sum + (calculateProfit(p.real_unit_cost, wholesalePercentage) * (p.stock_exhibition + p.stock_warehouse)), 0).toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-gray-600">Ganancia Potencial (Especial):</p>
              <p className="text-lg font-bold text-purple-600">
                ${filteredProducts.reduce((sum, p) => sum + (calculateProfit(p.real_unit_cost, specialPercentage) * (p.stock_exhibition + p.stock_warehouse)), 0).toFixed(2)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
