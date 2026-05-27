import { useState, useEffect, useRef } from 'react';
import { X, Camera, Upload, AlertCircle, Scan, TrendingUp, AlertTriangle, CheckCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Product, Category } from '../types/database';
import BarcodeScanner from './BarcodeScanner';

function calcPctFromPrice(price: string, cost: number): string {
  const p = parseFloat(price);
  if (!cost || cost <= 0 || isNaN(p) || p <= 0) return '';
  return (((p - cost) / cost) * 100).toFixed(2);
}

function calcPriceFromPct(pct: string, cost: number): string {
  const g = parseFloat(pct);
  if (!cost || cost <= 0 || isNaN(g)) return '';
  return (cost * (1 + g / 100)).toFixed(4);
}

function GainBadge({ price, cost }: { price: string; cost: number }) {
  const p = parseFloat(price);
  if (!cost || cost <= 0 || isNaN(p) || p <= 0) return null;
  const pct = ((p - cost) / cost) * 100;
  const gain = p - cost;
  const color = pct < 0 ? 'bg-red-100 text-red-700' : pct < 10 ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700';
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full ${color}`}>
      <TrendingUp className="w-3 h-3" />
      {pct >= 0 ? '+' : ''}{pct.toFixed(1)}% · ${gain >= 0 ? '+' : ''}{gain.toFixed(4)}/u
    </span>
  );
}

interface ProductModalProps {
  product: Product | null;
  categories: Category[];
  onClose: () => void;
  onSave: () => void;
  preselectedCategory?: string;
  inventoryType?: 'exhibition' | 'warehouse';
  currentUser?: { id: string; first_name: string; last_name: string };
}

interface ProductSuggestion {
  id: string;
  name: string;
  category_id: string;
  price: number;
  iva_percentage: number;
  supplier: string;
  price_pv: number;
  price_pv_sta: number;
  price_wholesale: number;
  price_special: number;
  units_per_box: number;
  barcode: string;
}

export default function ProductModal({
  product,
  categories,
  onClose,
  onSave,
  preselectedCategory,
  currentUser
}: ProductModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    category_id: preselectedCategory || '',
    total_pounds: '',
    invoice_value: '',
    iva_percentage: '15',
    supplier: '',
    invoice_number: '',
    price_pv: '',
    price_pv_sta: '',
    price_wholesale: '',
    price_special: '',
    expiration_date: '',
    barcode: '',
  });

  const [soldByWeight, setSoldByWeight] = useState(false);
  const [costPerPound, setCostPerPound] = useState(0);
  const [saving, setSaving] = useState(false);
  const [invoicePhoto, setInvoicePhoto] = useState<File | null>(null);
  const [invoicePhotoPreview, setInvoicePhotoPreview] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<ProductSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [warehouseNotification, setWarehouseNotification] = useState<{
    show: boolean;
    warehouseStock: number;
    productId: string;
  } | null>(null);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [barcodeConflict, setBarcodeConflict] = useState<{ id: string; name: string; price: number } | null>(null);
  const [checkingBarcode, setCheckingBarcode] = useState(false);
  const barcodeCheckTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [successMessage, setSuccessMessage] = useState<{
    show: boolean;
    productName: string;
    units: number;
    location: string;
  } | null>(null);

  useEffect(() => {
    const pounds = parseFloat(formData.total_pounds) || 0;
    const value = parseFloat(formData.invoice_value) || 0;
    const cost = pounds > 0 && value > 0 ? value / pounds : 0;
    setCostPerPound(isNaN(cost) ? 0 : cost);
  }, [formData.total_pounds, formData.invoice_value]);

  useEffect(() => {
    if (product) {
      setFormData({
        name: product.name,
        description: product.description,
        category_id: product.category_id || '',
        total_pounds: '',
        invoice_value: '',
        iva_percentage: (product as any).iva_percentage?.toString() || '15',
        supplier: (product as any).supplier || '',
        invoice_number: '',
        price_pv: (product as any).price_pv?.toString() || product.price.toString(),
        price_pv_sta: (product as any).price_pv_sta?.toString() || '',
        price_wholesale: (product as any).price_wholesale?.toString() || '',
        price_special: (product as any).price_special?.toString() || '',
        expiration_date: product.expiration_date || '',
        barcode: product.barcode || '',
      });
      setSoldByWeight((product as any).sold_by_weight || false);
    }
  }, [product]);

  const searchSimilarProducts = async (name: string) => {
    if (name.length < 2) {
      setSuggestions([]);
      return;
    }

    const { data } = await supabase
      .from('products')
      .select('id, name, category_id, price, iva_percentage, supplier, price_pv, price_pv_sta, units_per_box, barcode')
      .ilike('name', `%${name}%`)
      .limit(5);

    if (data) {
      setSuggestions(data as ProductSuggestion[]);
      setShowSuggestions(data.length > 0);
    }
  };

  const selectSuggestion = (suggestion: ProductSuggestion) => {
    setFormData({
      ...formData,
      name: suggestion.name,
      category_id: suggestion.category_id,
      iva_percentage: suggestion.iva_percentage?.toString() || '15',
      supplier: suggestion.supplier || '',
      price_pv: suggestion.price_pv?.toString() || suggestion.price.toString(),
      price_pv_sta: suggestion.price_pv_sta?.toString() || '',
      barcode: suggestion.barcode || '',
    });
    setShowSuggestions(false);
  };

  const handleBarcodeChange = (value: string) => {
    setFormData(prev => ({ ...prev, barcode: value }));
    setBarcodeConflict(null);
    if (barcodeCheckTimeout.current) clearTimeout(barcodeCheckTimeout.current);
    if (value.trim().length > 3) {
      setCheckingBarcode(true);
      barcodeCheckTimeout.current = setTimeout(async () => {
        let q = supabase.from('products').select('id, name, price_pv').eq('barcode', value.trim());
        if (product?.id) q = q.neq('id', product.id);
        const { data } = await q.maybeSingle();
        setBarcodeConflict(data ? { id: data.id, name: data.name, price: data.price_pv ?? data.price } : null);
        setCheckingBarcode(false);
      }, 400);
    } else {
      setCheckingBarcode(false);
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setInvoicePhoto(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setInvoicePhotoPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const uploadInvoicePhoto = async (): Promise<string | null> => {
    if (!invoicePhoto) return null;

    const fileExt = invoicePhoto.name.split('.').pop();
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
    const filePath = `${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('invoice-photos')
      .upload(filePath, invoicePhoto);

    if (uploadError) {
      console.error('Error uploading photo:', uploadError);
      return null;
    }

    const { data } = supabase.storage
      .from('invoice-photos')
      .getPublicUrl(filePath);

    return data.publicUrl;
  };

  const checkWarehouseStock = async (productName: string): Promise<{ id: string; stock: number } | null> => {
    const { data } = await supabase
      .from('products')
      .select('id, stock_warehouse')
      .eq('name', productName)
      .maybeSingle();

    if (data && data.stock_warehouse > 0) {
      return { id: data.id, stock: data.stock_warehouse };
    }
    return null;
  };

  const handleTransferFromWarehouse = async () => {
    if (!warehouseNotification) return;

    const { productId, warehouseStock } = warehouseNotification;
    const totalPounds = parseFloat(formData.total_pounds);

    await supabase
      .from('products')
      .update({
        stock_warehouse: 0,
        stock_exhibition: Math.round(warehouseStock + totalPounds),
      })
      .eq('id', productId);

    setWarehouseNotification(null);

    setSuccessMessage({
      show: true,
      productName: formData.name,
      units: warehouseStock + totalPounds,
      location: 'Exhibición'
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (barcodeConflict) {
      alert(`No se puede guardar: el código de barras ya pertenece a "${barcodeConflict.name}"`);
      return;
    }
    setSaving(true);

    try {
      const totalPounds = parseFloat(formData.total_pounds);
      const invoiceValue = parseFloat(formData.invoice_value);

      if (!totalPounds || totalPounds <= 0) {
        alert('Las libras totales deben ser mayor a 0');
        setSaving(false);
        return;
      }

      if (!invoiceValue || invoiceValue <= 0) {
        alert('El valor de la factura debe ser mayor a 0');
        setSaving(false);
        return;
      }

      const pricePV = parseFloat(formData.price_pv);
      if (!pricePV || pricePV <= 0) {
        alert('El precio de venta (PV) debe ser mayor a 0');
        setSaving(false);
        return;
      }

      console.log('Starting product save with data:', formData);

      let invoicePhotoUrl = null;
      if (invoicePhoto) {
        invoicePhotoUrl = await uploadInvoicePhoto();
        console.log('Invoice photo uploaded:', invoicePhotoUrl);
      }

      const warehouseCheck = await checkWarehouseStock(formData.name);
      console.log('Warehouse check result:', warehouseCheck);

      let productId = product?.id;
      let warehouseStockBefore = 0;
      let exhibitionStockBefore = 0;

      if (product) {
        warehouseStockBefore = product.stock_warehouse;
        exhibitionStockBefore = product.stock_exhibition;

        const pricePerPound = parseFloat(formData.price_pv_sta) || parseFloat(formData.price_pv);
        const profitPerPound = pricePerPound - costPerPound;
        const newTotalStock = product.stock_warehouse + totalPounds + product.stock_exhibition;
        const totalPotentialProfit = profitPerPound * newTotalStock;

        const dataToUpdate = {
          name: formData.name,
          description: formData.description,
          category_id: formData.category_id || null,
          price: parseFloat(formData.price_pv),
          stock_warehouse: product.stock_warehouse + totalPounds,
          iva_percentage: Math.round(parseFloat(formData.iva_percentage) || 0),
          supplier: formData.supplier,
          price_pv: parseFloat(formData.price_pv),
          price_pv_sta: parseFloat(formData.price_pv_sta) || 0,
          price_wholesale: parseFloat(formData.price_wholesale) || 0,
          price_special: parseFloat(formData.price_special) || 0,
          units_per_box: 1,
          barcode: formData.barcode || null,
          expiration_date: formData.expiration_date || null,
          unit_cost: costPerPound,
          profit_per_unit: profitPerPound,
          total_potential_profit: totalPotentialProfit,
          sold_by_weight: soldByWeight,
        };

        const { error: updateError } = await supabase
          .from('products')
          .update(dataToUpdate)
          .eq('id', product.id);

        if (updateError) {
          console.error('Error updating product:', updateError);
          throw new Error(`Error al actualizar producto: ${updateError.message}`);
        }
      } else {
        const { data: existingProduct, error: searchError } = await supabase
          .from('products')
          .select('*')
          .eq('name', formData.name)
          .maybeSingle();

        if (searchError) {
          console.error('Error searching product:', searchError);
          throw new Error(`Error al buscar producto: ${searchError.message}`);
        }

        if (existingProduct) {
          productId = existingProduct.id;
          warehouseStockBefore = existingProduct.stock_warehouse;
          exhibitionStockBefore = existingProduct.stock_exhibition;

          const pricePerPound = parseFloat(formData.price_pv_sta) || parseFloat(formData.price_pv);
          const profitPerPound = pricePerPound - costPerPound;
          const newTotalStock = existingProduct.stock_warehouse + totalPounds + existingProduct.stock_exhibition;
          const totalPotentialProfit = profitPerPound * newTotalStock;

          const { error: updateExistingError } = await supabase
            .from('products')
            .update({
              stock_warehouse: existingProduct.stock_warehouse + totalPounds,
              iva_percentage: Math.round(parseFloat(formData.iva_percentage) || 0),
              supplier: formData.supplier,
              price_pv: parseFloat(formData.price_pv),
              price_pv_sta: parseFloat(formData.price_pv_sta) || 0,
              price_wholesale: parseFloat(formData.price_wholesale) || 0,
              price_special: parseFloat(formData.price_special) || 0,
              units_per_box: 1,
              price: parseFloat(formData.price_pv),
              barcode: formData.barcode || existingProduct.barcode || null,
              description: formData.description || existingProduct.description,
              expiration_date: formData.expiration_date || null,
              unit_cost: costPerPound,
              profit_per_unit: profitPerPound,
              total_potential_profit: totalPotentialProfit,
              sold_by_weight: soldByWeight,
            })
            .eq('id', productId);

          if (updateExistingError) {
            console.error('Error updating existing product:', updateExistingError);
            throw new Error(`Error al actualizar producto existente: ${updateExistingError.message}`);
          }
        } else {
          const pricePerPound = parseFloat(formData.price_pv_sta) || parseFloat(formData.price_pv);
          const profitPerPound = pricePerPound - costPerPound;
          const totalPotentialProfit = profitPerPound * totalPounds;

          console.log('Creating new product with data:', {
            name: formData.name,
            barcode: formData.barcode,
            category_id: formData.category_id,
            stock_warehouse: totalPounds
          });

          const { data: newProduct, error: insertError } = await supabase
            .from('products')
            .insert([{
              name: formData.name,
              description: formData.description,
              category_id: formData.category_id || null,
              price: parseFloat(formData.price_pv),
              cost: 0,
              stock_exhibition: 0,
              stock_warehouse: Math.round(totalPounds),
              min_stock: 5,
              sku: null,
              barcode: formData.barcode || null,
              expiration_date: formData.expiration_date || null,
              active: true,
              iva_percentage: Math.round(parseFloat(formData.iva_percentage) || 0),
              supplier: formData.supplier,
              price_pv: parseFloat(formData.price_pv),
              price_pv_sta: parseFloat(formData.price_pv_sta) || 0,
              price_wholesale: parseFloat(formData.price_wholesale) || 0,
              price_special: parseFloat(formData.price_special) || 0,
              units_per_box: 1,
              unit_cost: costPerPound,
              profit_per_unit: profitPerPound,
              total_potential_profit: totalPotentialProfit,
              sold_by_weight: soldByWeight,
            }])
            .select()
            .single();

          if (insertError) {
            console.error('Error inserting product:', insertError);
            throw insertError;
          }

          if (newProduct) {
            productId = newProduct.id;
            console.log('New product created with ID:', productId);
          }
        }
      }

      const categoryName = categories.find(c => c.id === formData.category_id)?.name || '';

      console.log('Inserting product entry...');
      const entryData = {
        product_id: productId,
        product_name: formData.name,
        category: categoryName,
        boxes_or_packs: 1,
        units_per_box: totalPounds,
        total_units: totalPounds,
        iva_percentage: Math.round(parseFloat(formData.iva_percentage) || 0),
        supplier: formData.supplier,
        invoice_number: formData.invoice_number,
        invoice_value: invoiceValue,
        price_pv: parseFloat(formData.price_pv),
        price_pv_sta: parseFloat(formData.price_pv_sta) || 0,
        price_wholesale: parseFloat(formData.price_wholesale) || 0,
        price_special: parseFloat(formData.price_special) || 0,
        invoice_photo_url: invoicePhotoUrl,
        invoice_xml_url: null,
        invoice_pdf_url: null,
        warehouse_stock_before: warehouseStockBefore,
        exhibition_stock_before: exhibitionStockBefore,
        warehouse_stock_after: warehouseStockBefore + totalPounds,
        exhibition_stock_after: exhibitionStockBefore,
        user_id: currentUser?.id,
        user_name: currentUser ? `${currentUser.first_name} ${currentUser.last_name}` : '',
      };

      console.log('Entry data to insert:', entryData);
      const { data: insertedEntry, error: entryError } = await supabase
        .from('product_entries')
        .insert([entryData])
        .select();

      if (entryError) {
        console.error('Error inserting product entry:', entryError);
        alert(`Error al guardar el registro de entrada: ${entryError.message}`);
        throw entryError;
      }

      console.log('Product entry saved successfully:', insertedEntry);

      console.log('Product and entry saved successfully!');

      if (warehouseCheck && warehouseCheck.stock > 0) {
        setWarehouseNotification({
          show: true,
          warehouseStock: warehouseCheck.stock,
          productId: warehouseCheck.id,
        });
      } else {
        setSuccessMessage({
          show: true,
          productName: formData.name,
          units: totalPounds,
          location: 'Bodega'
        });
      }
    } catch (error) {
      console.error('Error saving product:', error);

      let errorMessage = 'Error desconocido';
      if (error instanceof Error) {
        errorMessage = error.message;
      } else if (typeof error === 'object' && error !== null) {
        errorMessage = JSON.stringify(error);
      }

      alert(`Error al guardar el producto: ${errorMessage}`);
    } finally {
      setSaving(false);
    }
  };

  if (successMessage?.show) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center">
              <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-gray-900">Producto Guardado con Éxito</h2>
            <div className="space-y-2 w-full bg-gray-50 rounded-lg p-4">
              <p className="text-gray-700">
                <span className="font-semibold">Producto:</span> {successMessage.productName}
              </p>
              <p className="text-gray-700">
                <span className="font-semibold">Cantidad:</span> {successMessage.units} libras
              </p>
              <p className="text-gray-700">
                <span className="font-semibold">Ubicación:</span>{' '}
                <span className="font-bold text-blue-600">Inventario {successMessage.location}</span>
              </p>
            </div>
            <button
              onClick={() => {
                setSuccessMessage(null);
                onSave();
              }}
              className="w-full px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-semibold"
            >
              Aceptar
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (warehouseNotification?.show) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
          <div className="flex items-center space-x-3 mb-4">
            <AlertCircle className="w-8 h-8 text-amber-500" />
            <h2 className="text-xl font-bold text-gray-900">Transferencia de Bodega</h2>
          </div>
          <p className="text-gray-700 mb-4">
            Hay <span className="font-bold">{warehouseNotification.warehouseStock} libras</span> de este producto en bodega.
          </p>
          <p className="text-gray-700 mb-6">
            Total después de transferir: <span className="font-bold">{warehouseNotification.warehouseStock + parseFloat(formData.total_pounds || '0')} libras en Exhibición</span>
          </p>
          <div className="flex space-x-3">
            <button
              onClick={() => {
                setWarehouseNotification(null);
                setSuccessMessage({
                  show: true,
                  productName: formData.name,
                  units: totalUnits,
                  location: 'Bodega'
                });
              }}
              className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
            >
              Dejar en Bodega
            </button>
            <button
              onClick={handleTransferFromWarehouse}
              className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              Transferir a Exhibición
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center p-6 border-b border-gray-200 sticky top-0 bg-white z-10">
          <h2 className="text-2xl font-bold text-gray-900">
            {product ? 'Agregar Stock por Peso' : 'Nuevo Producto por Peso'}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
            <p className="text-sm text-blue-800">
              <strong>Productos por Peso:</strong> Sistema especial para pollo, carne y otros productos que se venden por libra.
              Ingresa las libras totales y el valor de la factura, el sistema calculará automáticamente el costo por libra.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="col-span-full relative">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Nombre del Producto *
              </label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => {
                  setFormData({ ...formData, name: e.target.value });
                  searchSimilarProducts(e.target.value);
                }}
                onFocus={() => formData.name.length >= 2 && setShowSuggestions(true)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute z-20 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion.id}
                      type="button"
                      onClick={() => selectSuggestion(suggestion)}
                      className="w-full px-4 py-2 text-left hover:bg-blue-50 border-b border-gray-100 last:border-b-0"
                    >
                      <div className="font-medium text-gray-900">{suggestion.name}</div>
                      <div className="text-sm text-gray-500">
                        {categories.find(c => c.id === suggestion.category_id)?.name} - ${suggestion.price_pv || suggestion.price}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="col-span-full">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Descripción
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Categoría *</label>
              <select
                required
                value={formData.category_id}
                onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="">Seleccionar categoría</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Libras Totales *
              </label>
              <input
                type="number"
                required
                step="0.01"
                min="0"
                value={formData.total_pounds}
                onChange={(e) => setFormData({ ...formData, total_pounds: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                placeholder="Ej: 80"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Valor Total de Factura *
              </label>
              <input
                type="number"
                required
                step="0.01"
                min="0"
                value={formData.invoice_value}
                onChange={(e) => setFormData({ ...formData, invoice_value: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                placeholder="Ej: 80"
              />
            </div>

            <div className="col-span-full">
              <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                <p className="text-sm text-green-800">
                  <strong>Costo por Libra (Automático):</strong> ${costPerPound.toFixed(2)}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                IVA (%) *
              </label>
              <input
                type="number"
                required
                step="0.01"
                min="0"
                value={formData.iva_percentage}
                onChange={(e) => setFormData({ ...formData, iva_percentage: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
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
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Proveedor *
              </label>
              <input
                type="text"
                required
                value={formData.supplier}
                onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Número de Factura *
              </label>
              <input
                type="text"
                required
                value={formData.invoice_number}
                onChange={(e) => setFormData({ ...formData, invoice_number: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            {/* PV */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-gray-700">Precio Venta por Libra (PV) *</label>
                <GainBadge price={formData.price_pv} cost={costPerPound} />
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  required
                  step="0.01"
                  min="0"
                  value={formData.price_pv}
                  onChange={(e) => setFormData({ ...formData, price_pv: e.target.value })}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0.00"
                />
                <div className="relative w-24">
                  <input
                    type="number"
                    step="0.1"
                    value={calcPctFromPrice(formData.price_pv, costPerPound)}
                    onChange={(e) => {
                      const p = calcPriceFromPct(e.target.value, costPerPound);
                      if (p) setFormData({ ...formData, price_pv: p });
                    }}
                    className="w-full pl-2 pr-6 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="%"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">%</span>
                </div>
              </div>
            </div>

            {/* PV.STA */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-gray-700">Precio PV.STA por Libra</label>
                <GainBadge price={formData.price_pv_sta} cost={costPerPound} />
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.price_pv_sta}
                  onChange={(e) => setFormData({ ...formData, price_pv_sta: e.target.value })}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0.00"
                />
                <div className="relative w-24">
                  <input
                    type="number"
                    step="0.1"
                    value={calcPctFromPrice(formData.price_pv_sta, costPerPound)}
                    onChange={(e) => {
                      const p = calcPriceFromPct(e.target.value, costPerPound);
                      if (p) setFormData({ ...formData, price_pv_sta: p });
                    }}
                    className="w-full pl-2 pr-6 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="%"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">%</span>
                </div>
              </div>
            </div>

            {/* Precio Mayor */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-gray-700">Precio al por Mayor</label>
                <GainBadge price={formData.price_wholesale} cost={costPerPound} />
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.price_wholesale}
                  onChange={(e) => setFormData({ ...formData, price_wholesale: e.target.value })}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0.00"
                />
                <div className="relative w-24">
                  <input
                    type="number"
                    step="0.1"
                    value={calcPctFromPrice(formData.price_wholesale, costPerPound)}
                    onChange={(e) => {
                      const p = calcPriceFromPct(e.target.value, costPerPound);
                      if (p) setFormData({ ...formData, price_wholesale: p });
                    }}
                    className="w-full pl-2 pr-6 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="%"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">%</span>
                </div>
              </div>
            </div>

            {/* Precio Especial */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-gray-700">Precio Especial</label>
                <GainBadge price={formData.price_special} cost={costPerPound} />
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.price_special}
                  onChange={(e) => setFormData({ ...formData, price_special: e.target.value })}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0.00"
                />
                <div className="relative w-24">
                  <input
                    type="number"
                    step="0.1"
                    value={calcPctFromPrice(formData.price_special, costPerPound)}
                    onChange={(e) => {
                      const p = calcPriceFromPct(e.target.value, costPerPound);
                      if (p) setFormData({ ...formData, price_special: p });
                    }}
                    className="w-full pl-2 pr-6 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="%"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">%</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Fecha de Caducidad
              </label>
              <input
                type="date"
                value={formData.expiration_date}
                onChange={(e) => setFormData({ ...formData, expiration_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Código de Barra
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={formData.barcode}
                  onChange={(e) => handleBarcodeChange(e.target.value)}
                  className={`flex-1 px-3 py-2 border rounded-lg focus:ring-2 focus:border-transparent ${barcodeConflict ? 'border-red-400 focus:ring-red-400 bg-red-50' : 'border-gray-300 focus:ring-blue-500'}`}
                  placeholder="Escanear o ingresar código de barras"
                />
                <button
                  type="button"
                  onClick={() => setShowBarcodeScanner(true)}
                  className="flex items-center px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                  title="Escanear con cámara"
                >
                  <Scan className="w-5 h-5" />
                </button>
              </div>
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

            <div className="col-span-full border-t border-gray-200 pt-4">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Foto de Factura</h3>
              <p className="text-sm text-gray-600 mb-3">
                Los archivos XML y PDF pueden ser subidos desde el panel de Administración
              </p>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Foto de Factura
                  </label>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-2 px-4 py-2 bg-gray-100 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-200 transition-colors">
                      <Camera className="w-5 h-5 text-gray-600" />
                      <span className="text-sm text-gray-700">Tomar Foto</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handlePhotoChange}
                        className="hidden"
                      />
                    </label>
                    <label className="flex items-center space-x-2 px-4 py-2 bg-gray-100 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-200 transition-colors">
                      <Upload className="w-5 h-5 text-gray-600" />
                      <span className="text-sm text-gray-700">Subir Foto</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {invoicePhotoPreview && (
                    <div className="mt-4">
                      <img
                        src={invoicePhotoPreview}
                        alt="Vista previa de factura"
                        className="max-w-xs rounded-lg border border-gray-300"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-4 border-t border-gray-200">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Guardar Producto'}
            </button>
          </div>
        </form>
      </div>

      {showBarcodeScanner && (
        <BarcodeScanner
          onScan={(barcode) => {
            handleBarcodeChange(barcode);
            setShowBarcodeScanner(false);
          }}
          onClose={() => setShowBarcodeScanner(false)}
        />
      )}
    </div>
  );
}
