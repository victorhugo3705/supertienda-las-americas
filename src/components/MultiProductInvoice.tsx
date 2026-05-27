import { useState, useEffect, useRef } from 'react';
import { X, Plus, Save, Trash2, Package, FileText, Camera, Upload, CheckCircle, Search, Scan, Pencil } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Category } from '../types/database';
import BarcodeScanner from './BarcodeScanner';

interface MultiProductInvoiceProps {
  categories: Category[];
  onClose: () => void;
  onSave: () => void;
}

interface Supplier {
  id: string;
  name: string;
  ruc: string;
  phone?: string;
  email?: string;
  address?: string;
}

interface Product {
  id: string;
  barcode: string;
  name: string;
  category_id: string;
  unit_cost: number;
  price_pv: number;
  price_pv_sta: number;
  price_wholesale: number;
  price_special: number;
  has_iva: boolean;
}

interface InvoiceProduct {
  product_id: string;
  product_barcode: string;
  product_name: string;
  category_id: string;
  boxes_or_packs: number;
  units_per_box: number;
  total_units: number;
  unit_cost: number;
  item_total_value: number;
  iva_percentage: number;
  price_pv: number;
  price_pv_sta: number;
  price_wholesale: number;
  price_special: number;
  expiration_date: string;
  isNew?: boolean;
}

export default function MultiProductInvoice({ categories, onClose, onSave }: MultiProductInvoiceProps) {
  const [step, setStep] = useState<'supplier' | 'invoice' | 'products'>('supplier');

  const [supplierRuc, setSupplierRuc] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [showNewSupplierForm, setShowNewSupplierForm] = useState(false);

  const [newSupplier, setNewSupplier] = useState({
    name: '',
    ruc: '',
    phone: '',
    email: '',
    address: ''
  });

  const [documentType, setDocumentType] = useState<'factura' | 'nota_venta'>('factura');

  const [invoiceData, setInvoiceData] = useState({
    invoice_number: '',
    invoice_date: new Date().toISOString().split('T')[0],
    total_value: '',
  });

  const [invoicePhoto, setInvoicePhoto] = useState<File | null>(null);
  const [invoicePhotoPreview, setInvoicePhotoPreview] = useState<string | null>(null);

  const [supplierProducts, setSupplierProducts] = useState<Product[]>([]);
  const [selectedProducts, setSelectedProducts] = useState<InvoiceProduct[]>([]);
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [showNewProductForm, setShowNewProductForm] = useState(false);

  const [newProduct, setNewProduct] = useState({
    barcode: '',
    name: '',
    category_id: '',
    boxes_or_packs: '1',
    units_per_box: '1',
    unit_cost: '',
    iva_percentage: '15',
    price_pv: '',
    price_pv_sta: '0',
    price_wholesale: '0',
    price_special: '0',
    expiration_date: '',
  });

  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [lookingUpBarcode, setLookingUpBarcode] = useState(false);
  const [editingFields, setEditingFields] = useState<Record<string, boolean>>({});
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const [nameSearchQuery, setNameSearchQuery] = useState('');
  const [nameSearchResults, setNameSearchResults] = useState<any[]>([]);
  const [searchingByName, setSearchingByName] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    loadSuppliers();
  }, []);

  const loadSuppliers = async () => {
    const { data } = await supabase
      .from('suppliers')
      .select('*')
      .order('name');

    if (data) {
      setSuppliers(data);
    }
  };

  const searchSupplierByRuc = async () => {
    if (!supplierRuc.trim()) {
      setErrorMessage('Ingrese el RUC del proveedor');
      return;
    }

    const supplier = suppliers.find(s => s.ruc === supplierRuc);

    if (supplier) {
      setSelectedSupplier(supplier);
      setErrorMessage('');
      setStep('invoice');
      loadSupplierProducts(supplier.id);
    } else {
      setShowNewSupplierForm(true);
      setNewSupplier({ ...newSupplier, ruc: supplierRuc });
      setErrorMessage('Proveedor no encontrado. Complete los datos para crear uno nuevo.');
    }
  };

  const createNewSupplier = async () => {
    if (!newSupplier.name || !newSupplier.ruc) {
      setErrorMessage('El nombre y RUC son obligatorios');
      return;
    }

    const { data, error } = await supabase
      .from('suppliers')
      .insert([newSupplier])
      .select()
      .single();

    if (error) {
      setErrorMessage('Error al crear el proveedor');
      return;
    }

    setSelectedSupplier(data);
    setShowNewSupplierForm(false);
    setErrorMessage('');
    setStep('invoice');
    loadSuppliers();
    loadSupplierProducts(data.id);
  };

  const loadSupplierProducts = async (supplierId: string) => {
    const uniqueProducts = new Map<string, Product>();

    const { data: entriesData } = await supabase
      .from('product_entries')
      .select('products(*)')
      .eq('supplier_id', supplierId);

    if (entriesData) {
      entriesData.forEach(entry => {
        if (entry.products && !uniqueProducts.has(entry.products.id)) {
          uniqueProducts.set(entry.products.id, entry.products as Product);
        }
      });
    }

    const supplier = suppliers.find(s => s.id === supplierId);
    if (supplier) {
      const { data: productsByName } = await supabase
        .from('products')
        .select('*')
        .eq('supplier', supplier.name);

      if (productsByName) {
        productsByName.forEach(product => {
          if (!uniqueProducts.has(product.id)) {
            uniqueProducts.set(product.id, product as Product);
          }
        });
      }
    }

    setSupplierProducts(Array.from(uniqueProducts.values()));
  };

  const lookupProductByBarcode = async (barcode: string) => {
    if (!barcode.trim()) return;
    setLookingUpBarcode(true);
    try {
      const { data: allProducts } = await supabase
        .from('products')
        .select('*')
        .not('barcode', 'is', null);

      const found = allProducts?.find((p) => {
        if (!p.barcode) return false;
        return p.barcode.split(',').map((b: string) => b.trim()).includes(barcode.trim());
      });

      if (found) {
        setNewProduct(prev => ({
          ...prev,
          barcode,
          name: found.name || prev.name,
          category_id: found.category_id || prev.category_id,
          price_pv: found.price_pv ? String(found.price_pv) : prev.price_pv,
          price_pv_sta: found.price_pv_sta ? String(found.price_pv_sta) : prev.price_pv_sta,
          price_wholesale: found.price_wholesale ? String(found.price_wholesale) : prev.price_wholesale,
          price_special: found.price_special ? String(found.price_special) : prev.price_special,
          iva_percentage: found.iva_percentage != null ? String(found.iva_percentage) : (found.has_iva ? '15' : '0'),
          unit_cost: found.unit_cost ? String(found.unit_cost) : prev.unit_cost,
        }));
        setEditingFields({});
      }
    } finally {
      setLookingUpBarcode(false);
    }
  };

  const handleBarcodeScan = (barcode: string) => {
    setNewProduct(prev => ({ ...prev, barcode }));
    setShowBarcodeScanner(false);
    lookupProductByBarcode(barcode);
  };

  const fillFromProduct = (product: any) => {
    setNewProduct(prev => ({
      ...prev,
      barcode: product.barcode ? product.barcode.split(',')[0].trim() : prev.barcode,
      name: product.name || prev.name,
      category_id: product.category_id || prev.category_id,
      price_pv: product.price_pv ? String(product.price_pv) : prev.price_pv,
      price_pv_sta: product.price_pv_sta ? String(product.price_pv_sta) : prev.price_pv_sta,
      price_wholesale: product.price_wholesale ? String(product.price_wholesale) : prev.price_wholesale,
      price_special: product.price_special ? String(product.price_special) : prev.price_special,
      iva_percentage: product.iva_percentage != null ? String(product.iva_percentage) : (product.has_iva ? '15' : '0'),
      unit_cost: product.unit_cost ? String(product.unit_cost) : prev.unit_cost,
    }));
    setEditingFields({});
    setNameSearchQuery('');
    setNameSearchResults([]);
  };

  const searchByName = async (query: string) => {
    setNameSearchQuery(query);
    if (!query.trim() || query.length < 2) {
      setNameSearchResults([]);
      return;
    }
    setSearchingByName(true);
    try {
      const { data } = await supabase
        .from('products')
        .select('*')
        .ilike('name', `%${query}%`)
        .limit(8);
      setNameSearchResults(data || []);
    } finally {
      setSearchingByName(false);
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

  const takePhoto = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.onchange = (e: any) => handlePhotoChange(e);
    input.click();
  };

  const proceedToProducts = () => {
    if (!invoiceData.invoice_number || !invoiceData.total_value) {
      setErrorMessage('Complete todos los campos de la factura');
      return;
    }
    setErrorMessage('');
    setStep('products');
  };

  const addProductToInvoice = (product: Product) => {
    const existing = selectedProducts.find(p => p.product_id === product.id);
    if (existing) {
      setErrorMessage('Este producto ya está en la lista');
      return;
    }

    const newItem: InvoiceProduct = {
      product_id: product.id,
      product_barcode: product.barcode,
      product_name: product.name,
      category_id: product.category_id,
      boxes_or_packs: 1,
      units_per_box: 1,
      total_units: 1,
      unit_cost: product.unit_cost,
      item_total_value: product.unit_cost,
      iva_percentage: product.has_iva ? 15 : 0,
      price_pv: product.price_pv,
      price_pv_sta: product.price_pv_sta,
      price_wholesale: product.price_wholesale,
      price_special: product.price_special,
      expiration_date: '',
    };

    setSelectedProducts([...selectedProducts, newItem]);
    setProductSearchQuery('');
  };

  const updateProductInList = (index: number, field: string, value: any) => {
    const updated = [...selectedProducts];
    updated[index] = { ...updated[index], [field]: value };

    if (field === 'boxes_or_packs' || field === 'units_per_box') {
      const boxes = field === 'boxes_or_packs' ? parseFloat(value) || 0 : updated[index].boxes_or_packs;
      const unitsPerBox = field === 'units_per_box' ? parseFloat(value) || 0 : updated[index].units_per_box;
      updated[index].total_units = boxes * unitsPerBox;
      updated[index].item_total_value = updated[index].total_units * updated[index].unit_cost;
    }

    if (field === 'unit_cost') {
      updated[index].item_total_value = updated[index].total_units * (parseFloat(value) || 0);
    }

    setSelectedProducts(updated);
  };

  const removeProductFromList = (index: number) => {
    setSelectedProducts(selectedProducts.filter((_, i) => i !== index));
  };

  const addNewProductToInvoice = () => {
    if (!newProduct.barcode || !newProduct.name || !newProduct.category_id) {
      setErrorMessage('Complete los campos obligatorios del producto nuevo');
      return;
    }

    const boxes = parseFloat(newProduct.boxes_or_packs) || 1;
    const unitsPerBox = parseFloat(newProduct.units_per_box) || 1;
    const totalUnits = boxes * unitsPerBox;
    const unitCost = parseFloat(newProduct.unit_cost) || 0;

    const newItem: InvoiceProduct = {
      product_id: '',
      product_barcode: newProduct.barcode,
      product_name: newProduct.name,
      category_id: newProduct.category_id,
      boxes_or_packs: boxes,
      units_per_box: unitsPerBox,
      total_units: totalUnits,
      unit_cost: unitCost,
      item_total_value: totalUnits * unitCost,
      iva_percentage: parseFloat(newProduct.iva_percentage) || 0,
      price_pv: parseFloat(newProduct.price_pv) || 0,
      price_pv_sta: parseFloat(newProduct.price_pv_sta) || 0,
      price_wholesale: parseFloat(newProduct.price_wholesale) || 0,
      price_special: parseFloat(newProduct.price_special) || 0,
      expiration_date: newProduct.expiration_date,
      isNew: true,
    };

    setSelectedProducts([...selectedProducts, newItem]);
    setShowNewProductForm(false);
    setNewProduct({
      barcode: '',
      name: '',
      category_id: '',
      boxes_or_packs: '1',
      units_per_box: '1',
      unit_cost: '',
      iva_percentage: '15',
      price_pv: '',
      price_pv_sta: '0',
      price_wholesale: '0',
      price_special: '0',
      expiration_date: '',
    });
    setErrorMessage('');
  };

  const saveInvoiceAndProducts = async () => {
    if (selectedProducts.length === 0) {
      setErrorMessage('Agregue al menos un producto');
      return;
    }

    setSaving(true);
    setErrorMessage('');

    try {
      let invoicePhotoUrl = null;
      if (invoicePhoto) {
        const fileExt = invoicePhoto.name.split('.').pop();
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
        const { error: uploadError } = await supabase.storage
          .from('invoice-photos')
          .upload(fileName, invoicePhoto);

        if (!uploadError) {
          const { data } = supabase.storage
            .from('invoice-photos')
            .getPublicUrl(fileName);
          invoicePhotoUrl = data.publicUrl;
        }
      }

      const { data: invoice, error: invoiceError } = await supabase
        .from('multi_product_invoices')
        .insert([{
          invoice_number: invoiceData.invoice_number,
          supplier: selectedSupplier!.name,
          invoice_date: invoiceData.invoice_date,
          total_value: parseFloat(invoiceData.total_value),
          invoice_photo_url: invoicePhotoUrl,
          status: 'completed',
        }])
        .select()
        .single();

      if (invoiceError) throw invoiceError;

      for (const item of selectedProducts) {
        let productId = item.product_id;

        if (item.isNew) {
          const { data: newProductData, error: productError } = await supabase
            .from('products')
            .insert([{
              barcode: item.product_barcode,
              name: item.product_name,
              category_id: item.category_id,
              stock_warehouse: 0,
              stock_exhibition: 0,
              unit_cost: item.unit_cost,
              price_pv: item.price_pv,
              price_pv_sta: item.price_pv_sta,
              price_wholesale: item.price_wholesale,
              price_special: item.price_special,
              has_iva: item.iva_percentage > 0,
            }])
            .select()
            .single();

          if (productError) throw productError;
          productId = newProductData.id;
        }

        const { error: itemError } = await supabase
          .from('invoice_product_items')
          .insert([{
            invoice_id: invoice.id,
            product_id: productId,
            product_barcode: item.product_barcode,
            product_name: item.product_name,
            category_id: item.category_id,
            boxes_or_packs: item.boxes_or_packs,
            units_per_box: item.units_per_box,
            total_units: item.total_units,
            unit_cost: item.unit_cost,
            item_total_value: item.item_total_value,
            iva_percentage: item.iva_percentage,
            price_pv: item.price_pv,
            price_pv_sta: item.price_pv_sta,
            price_wholesale: item.price_wholesale,
            price_special: item.price_special,
            expiration_date: item.expiration_date || null,
            processed: false,
          }]);

        if (itemError) throw itemError;

        const { error: entryError } = await supabase
          .from('product_entries')
          .insert([{
            product_id: productId,
            product_name: item.product_name,
            supplier: selectedSupplier!.name,
            supplier_id: selectedSupplier!.id,
            invoice_number: invoiceData.invoice_number,
            invoice_value: item.item_total_value,
            boxes_or_packs: item.boxes_or_packs,
            units_per_box: item.units_per_box,
            total_units: item.total_units,
            unit_cost: item.unit_cost,
            iva_percentage: item.iva_percentage,
            price_pv: item.price_pv,
            price_pv_sta: item.price_pv_sta,
            price_wholesale: item.price_wholesale,
            price_special: item.price_special,
            expiration_date: item.expiration_date || null,
            entry_date: invoiceData.invoice_date,
            invoice_photo_url: invoicePhotoUrl,
          }]);

        if (entryError) throw entryError;

        const { error: updateError } = await supabase
          .from('products')
          .update({
            stock_warehouse: item.total_units,
            unit_cost: item.unit_cost,
            price_pv: item.price_pv,
            price_pv_sta: item.price_pv_sta,
            price_wholesale: item.price_wholesale,
            price_special: item.price_special,
          })
          .eq('id', productId);

        if (updateError) throw updateError;
      }

      alert('Factura y productos guardados exitosamente');
      onSave();
      onClose();
    } catch (error: any) {
      console.error('Error:', error);
      setErrorMessage('Error al guardar: ' + error.message);
    } finally {
      setSaving(false);
    }
  };

  const filteredProducts = supplierProducts.filter(p =>
    p.name.toLowerCase().includes(productSearchQuery.toLowerCase()) ||
    p.barcode.includes(productSearchQuery)
  );

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4 overflow-y-auto">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-6xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between z-10">
          <div className="flex items-center gap-3">
            <FileText className="w-6 h-6 text-blue-600" />
            <h2 className="text-2xl font-bold text-gray-900">Nueva Factura con Múltiples Productos</h2>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="px-6 py-4">
          <div className="flex items-center justify-center mb-6">
            <div className="flex items-center gap-2">
              <div className={`flex items-center justify-center w-8 h-8 rounded-full ${step === 'supplier' ? 'bg-blue-600 text-white' : 'bg-green-600 text-white'}`}>
                {step === 'supplier' ? '1' : <CheckCircle className="w-5 h-5" />}
              </div>
              <span className="text-sm font-medium">Proveedor</span>
              <div className={`w-16 h-0.5 ${step !== 'supplier' ? 'bg-green-600' : 'bg-gray-300'}`} />
              <div className={`flex items-center justify-center w-8 h-8 rounded-full ${step === 'invoice' ? 'bg-blue-600 text-white' : step === 'products' ? 'bg-green-600 text-white' : 'bg-gray-300 text-gray-600'}`}>
                {step === 'products' ? <CheckCircle className="w-5 h-5" /> : '2'}
              </div>
              <span className="text-sm font-medium">Factura</span>
              <div className={`w-16 h-0.5 ${step === 'products' ? 'bg-green-600' : 'bg-gray-300'}`} />
              <div className={`flex items-center justify-center w-8 h-8 rounded-full ${step === 'products' ? 'bg-blue-600 text-white' : 'bg-gray-300 text-gray-600'}`}>
                3
              </div>
              <span className="text-sm font-medium">Productos</span>
            </div>
          </div>

          {errorMessage && (
            <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-sm text-red-800 whitespace-pre-line">{errorMessage}</p>
            </div>
          )}

          {step === 'supplier' && (
            <div className="space-y-6">
              {!showNewSupplierForm ? (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      RUC del Proveedor *
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={supplierRuc}
                        onChange={(e) => setSupplierRuc(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && searchSupplierByRuc()}
                        placeholder="Ingrese el RUC"
                        className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      />
                      <button
                        onClick={searchSupplierByRuc}
                        className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
                      >
                        <Search className="w-5 h-5" />
                        Buscar
                      </button>
                      <button
                        onClick={() => {
                          setShowNewSupplierForm(true);
                          setNewSupplier({
                            name: '',
                            ruc: supplierRuc,
                            phone: '',
                            email: '',
                            address: ''
                          });
                          setErrorMessage('');
                        }}
                        className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2"
                      >
                        <Plus className="w-5 h-5" />
                        Nuevo
                      </button>
                    </div>
                  </div>

                  {suppliers.length > 0 && (
                    <div className="bg-gray-50 rounded-lg p-4">
                      <h3 className="text-sm font-medium text-gray-700 mb-3">Proveedores Registrados:</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-60 overflow-y-auto">
                        {suppliers.map(supplier => (
                          <button
                            key={supplier.id}
                            onClick={() => {
                              setSupplierRuc(supplier.ruc);
                              setSelectedSupplier(supplier);
                              setStep('invoice');
                              loadSupplierProducts(supplier.id);
                            }}
                            className="text-left p-3 bg-white rounded border border-gray-200 hover:border-blue-500 hover:bg-blue-50 transition-colors"
                          >
                            <div className="font-medium text-gray-900">{supplier.name}</div>
                            <div className="text-sm text-gray-600">RUC: {supplier.ruc}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4 bg-blue-50 p-6 rounded-lg">
                  <h3 className="text-lg font-bold text-blue-900 mb-4">Crear Nuevo Proveedor</h3>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">RUC *</label>
                    <input
                      type="text"
                      value={newSupplier.ruc}
                      onChange={(e) => setNewSupplier({ ...newSupplier, ruc: e.target.value })}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                    <input
                      type="text"
                      value={newSupplier.name}
                      onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label>
                      <input
                        type="text"
                        value={newSupplier.phone}
                        onChange={(e) => setNewSupplier({ ...newSupplier, phone: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                      <input
                        type="email"
                        value={newSupplier.email}
                        onChange={(e) => setNewSupplier({ ...newSupplier, email: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label>
                    <input
                      type="text"
                      value={newSupplier.address}
                      onChange={(e) => setNewSupplier({ ...newSupplier, address: e.target.value })}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={createNewSupplier}
                      className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium"
                    >
                      Crear Proveedor
                    </button>
                    <button
                      onClick={() => {
                        setShowNewSupplierForm(false);
                        setSupplierRuc('');
                        setErrorMessage('');
                      }}
                      className="px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 font-medium"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'invoice' && selectedSupplier && (
            <div className="space-y-6">
              <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                <h3 className="font-bold text-green-900 mb-2">Proveedor Seleccionado:</h3>
                <p className="text-green-800">{selectedSupplier.name}</p>
                <p className="text-sm text-green-700">RUC: {selectedSupplier.ruc}</p>
                <button
                  onClick={() => {
                    setStep('supplier');
                    setSelectedSupplier(null);
                  }}
                  className="mt-2 text-sm text-blue-600 hover:underline"
                >
                  Cambiar proveedor
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de Documento *</label>
                  <div className="flex rounded-lg border border-gray-300 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setDocumentType('factura')}
                      className={`flex-1 py-2 text-sm font-medium transition-colors ${documentType === 'factura' ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
                    >
                      Factura
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocumentType('nota_venta')}
                      className={`flex-1 py-2 text-sm font-medium transition-colors ${documentType === 'nota_venta' ? 'bg-amber-500 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
                    >
                      Nota de Venta
                    </button>
                  </div>
                  {documentType === 'nota_venta' && (
                    <p className="text-xs text-amber-600 mt-1">Aplica para proveedores RIMPE (sin RUC)</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {documentType === 'factura' ? 'Número de Factura *' : 'Número de Nota de Venta *'}
                  </label>
                  <input
                    type="text"
                    value={invoiceData.invoice_number}
                    onChange={(e) => setInvoiceData({ ...invoiceData, invoice_number: e.target.value })}
                    placeholder={documentType === 'factura' ? 'Ej: 001-001-000012345' : 'Ej: 001-001-000001'}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Valor Total de {documentType === 'factura' ? 'Factura' : 'Nota de Venta'} *</label>
                  <input
                    type="number"
                    step="0.01"
                    value={invoiceData.total_value}
                    onChange={(e) => setInvoiceData({ ...invoiceData, total_value: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Fecha de Factura</label>
                <input
                  type="date"
                  value={invoiceData.invoice_date}
                  onChange={(e) => setInvoiceData({ ...invoiceData, invoice_date: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Foto de la Factura</label>
                <div className="flex gap-2">
                  <button
                    onClick={takePhoto}
                    className="flex-1 px-4 py-3 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 border border-blue-200 flex items-center justify-center gap-2"
                  >
                    <Camera className="w-5 h-5" />
                    Tomar Foto
                  </button>
                  <label className="flex-1 px-4 py-3 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 border border-green-200 flex items-center justify-center gap-2 cursor-pointer">
                    <Upload className="w-5 h-5" />
                    Subir Imagen
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                  </label>
                </div>
                {invoicePhotoPreview && (
                  <div className="mt-3">
                    <img src={invoicePhotoPreview} alt="Preview" className="max-h-48 rounded-lg border border-gray-300" />
                  </div>
                )}
              </div>

              <button
                onClick={proceedToProducts}
                className="w-full px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 font-semibold flex items-center justify-center gap-2"
              >
                Continuar a Productos
                <Package className="w-5 h-5" />
              </button>
            </div>
          )}

          {step === 'products' && (
            <div className="space-y-6">
              <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                <h3 className="font-bold text-blue-900">Factura: {invoiceData.invoice_number}</h3>
                <p className="text-sm text-blue-700">Proveedor: {selectedSupplier?.name}</p>
                <p className="text-sm text-blue-700">Valor Total: ${invoiceData.total_value}</p>
              </div>

              <div className="bg-gray-50 p-4 rounded-lg">
                <h3 className="font-bold text-gray-900 mb-3">Productos del Proveedor</h3>
                <input
                  type="text"
                  value={productSearchQuery}
                  onChange={(e) => setProductSearchQuery(e.target.value)}
                  placeholder="Buscar producto por nombre o código..."
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 mb-3"
                />
                <div className="max-h-60 overflow-y-auto space-y-2">
                  {filteredProducts.length === 0 ? (
                    <p className="text-center text-gray-500 py-4">No hay productos registrados para este proveedor</p>
                  ) : (
                    filteredProducts.map(product => (
                      <button
                        key={product.id}
                        onClick={() => addProductToInvoice(product)}
                        className="w-full text-left p-3 bg-white rounded border border-gray-200 hover:border-blue-500 hover:bg-blue-50 transition-colors"
                      >
                        <div className="flex justify-between items-start">
                          <div>
                            <div className="font-medium text-gray-900">{product.name}</div>
                            <div className="text-sm text-gray-600">Código: {product.barcode}</div>
                          </div>
                          <Plus className="w-5 h-5 text-blue-600" />
                        </div>
                      </button>
                    ))
                  )}
                </div>

                <button
                  onClick={() => setShowNewProductForm(!showNewProductForm)}
                  className="w-full mt-3 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center justify-center gap-2"
                >
                  <Plus className="w-5 h-5" />
                  Agregar Nuevo Producto
                </button>
              </div>

              {showNewProductForm && (
                <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-200 space-y-3">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="font-bold text-yellow-900">Nuevo Producto</h3>
                    {lookingUpBarcode && (
                      <span className="text-xs text-blue-600 flex items-center gap-1">
                        <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-blue-600"></div>
                        Buscando...
                      </span>
                    )}
                  </div>

                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-800">
                    Escanea el código de barras y el sistema auto-rellenara los datos del producto si ya existe. Solo necesitas ingresar las unidades y el valor total.
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Código de Barras *</label>
                    <div className="flex gap-2">
                      <input
                        ref={barcodeInputRef}
                        type="text"
                        value={newProduct.barcode}
                        onChange={(e) => setNewProduct({ ...newProduct, barcode: e.target.value })}
                        onBlur={(e) => lookupProductByBarcode(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            lookupProductByBarcode(newProduct.barcode);
                          }
                        }}
                        placeholder="Escanea con pistola o ingresa manualmente"
                        className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowBarcodeScanner(true)}
                        className="px-3 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 flex items-center gap-1 border border-gray-300"
                        title="Usar cámara para escanear"
                      >
                        <Scan className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Buscar por Nombre
                      {searchingByName && <span className="ml-2 text-xs text-blue-600">Buscando...</span>}
                    </label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                      <input
                        type="text"
                        value={nameSearchQuery}
                        onChange={(e) => searchByName(e.target.value)}
                        placeholder="Escribe el nombre del producto..."
                        className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    {nameSearchResults.length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
                        {nameSearchResults.map(product => (
                          <button
                            key={product.id}
                            type="button"
                            onClick={() => fillFromProduct(product)}
                            className="w-full text-left px-4 py-2.5 hover:bg-blue-50 border-b border-gray-100 last:border-0 transition-colors"
                          >
                            <div className="font-medium text-gray-900 text-sm">{product.name}</div>
                            <div className="text-xs text-gray-500">
                              {product.barcode && <span>Cod: {product.barcode.split(',')[0].trim()}</span>}
                              {product.price_pv && <span className="ml-2">PV: ${product.price_pv}</span>}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                    {nameSearchQuery.length >= 2 && nameSearchResults.length === 0 && !searchingByName && (
                      <p className="mt-1 text-xs text-gray-400">Sin resultados para "{nameSearchQuery}"</p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-sm font-medium text-gray-700">Nombre *</label>
                        {!editingFields['name'] && newProduct.name && (
                          <button type="button" onClick={() => setEditingFields(p => ({ ...p, name: true }))} className="text-xs text-blue-600 flex items-center gap-0.5 hover:underline">
                            <Pencil className="w-3 h-3" /> Editar
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={newProduct.name}
                        onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                        readOnly={!!newProduct.name && !editingFields['name']}
                        className={`w-full px-3 py-2 border rounded-lg ${!!newProduct.name && !editingFields['name'] ? 'border-green-300 bg-green-50 text-green-800' : 'border-gray-300 focus:ring-2 focus:ring-blue-500'}`}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-sm font-medium text-gray-700">Categoría *</label>
                        {!editingFields['category'] && newProduct.category_id && (
                          <button type="button" onClick={() => setEditingFields(p => ({ ...p, category: true }))} className="text-xs text-blue-600 flex items-center gap-0.5 hover:underline">
                            <Pencil className="w-3 h-3" /> Editar
                          </button>
                        )}
                      </div>
                      <select
                        value={newProduct.category_id}
                        onChange={(e) => setNewProduct({ ...newProduct, category_id: e.target.value })}
                        disabled={!!newProduct.category_id && !editingFields['category']}
                        className={`w-full px-3 py-2 border rounded-lg ${!!newProduct.category_id && !editingFields['category'] ? 'border-green-300 bg-green-50 text-green-800' : 'border-gray-300 focus:ring-2 focus:ring-blue-500'}`}
                      >
                        <option value="">Seleccione...</option>
                        {categories.map(cat => (
                          <option key={cat.id} value={cat.id}>{cat.name}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Cajas/Paquetes *</label>
                      <input
                        type="number"
                        value={newProduct.boxes_or_packs}
                        onChange={(e) => setNewProduct({ ...newProduct, boxes_or_packs: e.target.value })}
                        className="w-full px-3 py-2 border border-blue-400 rounded-lg focus:ring-2 focus:ring-blue-500 bg-blue-50"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Unidades por Caja *</label>
                      <input
                        type="number"
                        value={newProduct.units_per_box}
                        onChange={(e) => setNewProduct({ ...newProduct, units_per_box: e.target.value })}
                        className="w-full px-3 py-2 border border-blue-400 rounded-lg focus:ring-2 focus:ring-blue-500 bg-blue-50"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-sm font-medium text-gray-700">PV (Precio Venta) *</label>
                        {!editingFields['price_pv'] && newProduct.price_pv && (
                          <button type="button" onClick={() => setEditingFields(p => ({ ...p, price_pv: true }))} className="text-xs text-blue-600 flex items-center gap-0.5 hover:underline">
                            <Pencil className="w-3 h-3" /> Editar
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        value={newProduct.price_pv}
                        onChange={(e) => setNewProduct({ ...newProduct, price_pv: e.target.value })}
                        readOnly={!!newProduct.price_pv && !editingFields['price_pv']}
                        className={`w-full px-3 py-2 border rounded-lg ${!!newProduct.price_pv && !editingFields['price_pv'] ? 'border-green-300 bg-green-50 text-green-800' : 'border-gray-300 focus:ring-2 focus:ring-blue-500'}`}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-sm font-medium text-gray-700">PV.STA</label>
                        {!editingFields['price_pv_sta'] && newProduct.price_pv_sta && newProduct.price_pv_sta !== '0' && (
                          <button type="button" onClick={() => setEditingFields(p => ({ ...p, price_pv_sta: true }))} className="text-xs text-blue-600 flex items-center gap-0.5 hover:underline">
                            <Pencil className="w-3 h-3" /> Editar
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        value={newProduct.price_pv_sta}
                        onChange={(e) => setNewProduct({ ...newProduct, price_pv_sta: e.target.value })}
                        readOnly={!!newProduct.price_pv_sta && newProduct.price_pv_sta !== '0' && !editingFields['price_pv_sta']}
                        className={`w-full px-3 py-2 border rounded-lg ${!!newProduct.price_pv_sta && newProduct.price_pv_sta !== '0' && !editingFields['price_pv_sta'] ? 'border-green-300 bg-green-50 text-green-800' : 'border-gray-300 focus:ring-2 focus:ring-blue-500'}`}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-sm font-medium text-gray-700">Precio Mayor</label>
                        {!editingFields['price_wholesale'] && newProduct.price_wholesale && newProduct.price_wholesale !== '0' && (
                          <button type="button" onClick={() => setEditingFields(p => ({ ...p, price_wholesale: true }))} className="text-xs text-blue-600 flex items-center gap-0.5 hover:underline">
                            <Pencil className="w-3 h-3" /> Editar
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        value={newProduct.price_wholesale}
                        onChange={(e) => setNewProduct({ ...newProduct, price_wholesale: e.target.value })}
                        readOnly={!!newProduct.price_wholesale && newProduct.price_wholesale !== '0' && !editingFields['price_wholesale']}
                        className={`w-full px-3 py-2 border rounded-lg ${!!newProduct.price_wholesale && newProduct.price_wholesale !== '0' && !editingFields['price_wholesale'] ? 'border-green-300 bg-green-50 text-green-800' : 'border-gray-300 focus:ring-2 focus:ring-blue-500'}`}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-sm font-medium text-gray-700">Precio Especial</label>
                        {!editingFields['price_special'] && newProduct.price_special && newProduct.price_special !== '0' && (
                          <button type="button" onClick={() => setEditingFields(p => ({ ...p, price_special: true }))} className="text-xs text-blue-600 flex items-center gap-0.5 hover:underline">
                            <Pencil className="w-3 h-3" /> Editar
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        value={newProduct.price_special}
                        onChange={(e) => setNewProduct({ ...newProduct, price_special: e.target.value })}
                        readOnly={!!newProduct.price_special && newProduct.price_special !== '0' && !editingFields['price_special']}
                        className={`w-full px-3 py-2 border rounded-lg ${!!newProduct.price_special && newProduct.price_special !== '0' && !editingFields['price_special'] ? 'border-green-300 bg-green-50 text-green-800' : 'border-gray-300 focus:ring-2 focus:ring-blue-500'}`}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Valor Total del Producto *</label>
                      <input
                        type="number"
                        step="0.01"
                        value={newProduct.unit_cost}
                        onChange={(e) => setNewProduct({ ...newProduct, unit_cost: e.target.value })}
                        placeholder="Valor total en esta factura"
                        className="w-full px-3 py-2 border border-blue-400 rounded-lg focus:ring-2 focus:ring-blue-500 bg-blue-50"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Fecha de Caducidad</label>
                      <input
                        type="date"
                        value={newProduct.expiration_date}
                        onChange={(e) => setNewProduct({ ...newProduct, expiration_date: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-500">
                    <span className="inline-block w-3 h-3 bg-green-100 border border-green-300 rounded mr-1"></span>
                    Verde = auto-rellenado desde el sistema (clic en "Editar" para modificar)
                    <span className="inline-block w-3 h-3 bg-blue-100 border border-blue-400 rounded ml-3 mr-1"></span>
                    Azul = campos a completar manualmente
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={addNewProductToInvoice}
                      className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                    >
                      Agregar a la Lista
                    </button>
                    <button
                      onClick={() => {
                        setShowNewProductForm(false);
                        setEditingFields({});
                        setNameSearchQuery('');
                        setNameSearchResults([]);
                        setNewProduct({
                          barcode: '',
                          name: '',
                          category_id: '',
                          boxes_or_packs: '1',
                          units_per_box: '1',
                          unit_cost: '',
                          iva_percentage: '15',
                          price_pv: '',
                          price_pv_sta: '0',
                          price_wholesale: '0',
                          price_special: '0',
                          expiration_date: '',
                        });
                      }}
                      className="px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {selectedProducts.length > 0 && (
                <div>
                  <h3 className="font-bold text-gray-900 mb-3">Productos en la Factura ({selectedProducts.length})</h3>
                  <div className="space-y-3 max-h-96 overflow-y-auto">
                    {selectedProducts.map((item, index) => (
                      <div key={index} className="bg-white p-4 rounded-lg border border-gray-200">
                        <div className="flex justify-between items-start mb-3">
                          <div>
                            <h4 className="font-medium text-gray-900">{item.product_name}</h4>
                            {item.isNew && <span className="text-xs bg-green-100 text-green-800 px-2 py-0.5 rounded">Nuevo</span>}
                          </div>
                          <button
                            onClick={() => removeProductFromList(index)}
                            className="text-red-600 hover:text-red-800"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                          <div>
                            <label className="text-gray-600">Cajas</label>
                            <input
                              type="number"
                              value={item.boxes_or_packs}
                              onChange={(e) => updateProductInList(index, 'boxes_or_packs', e.target.value)}
                              className="w-full px-2 py-1 border border-gray-300 rounded"
                            />
                          </div>

                          <div>
                            <label className="text-gray-600">Unid/Caja</label>
                            <input
                              type="number"
                              value={item.units_per_box}
                              onChange={(e) => updateProductInList(index, 'units_per_box', e.target.value)}
                              className="w-full px-2 py-1 border border-gray-300 rounded"
                            />
                          </div>

                          <div>
                            <label className="text-gray-600">Total Unid</label>
                            <input
                              type="number"
                              value={item.total_units}
                              disabled
                              className="w-full px-2 py-1 border border-gray-200 rounded bg-gray-50"
                            />
                          </div>

                          <div>
                            <label className="text-gray-600">Costo Unit</label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.unit_cost}
                              onChange={(e) => updateProductInList(index, 'unit_cost', e.target.value)}
                              className="w-full px-2 py-1 border border-gray-300 rounded"
                            />
                          </div>

                          <div>
                            <label className="text-gray-600">Precio PV</label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.price_pv}
                              onChange={(e) => updateProductInList(index, 'price_pv', e.target.value)}
                              className="w-full px-2 py-1 border border-gray-300 rounded"
                            />
                          </div>

                          <div>
                            <label className="text-gray-600">Caducidad</label>
                            <input
                              type="date"
                              value={item.expiration_date}
                              onChange={(e) => updateProductInList(index, 'expiration_date', e.target.value)}
                              className="w-full px-2 py-1 border border-gray-300 rounded"
                            />
                          </div>

                          <div className="col-span-2">
                            <label className="text-gray-600">Subtotal</label>
                            <div className="font-bold text-green-600">${item.item_total_value.toFixed(2)}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 bg-blue-50 p-4 rounded-lg">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-gray-900">Total de productos:</span>
                      <span className="text-2xl font-bold text-blue-600">
                        ${selectedProducts.reduce((sum, item) => sum + item.item_total_value, 0).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={saveInvoiceAndProducts}
                    disabled={saving}
                    className="w-full px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 font-semibold flex items-center justify-center gap-2 disabled:bg-gray-400"
                  >
                    {saving ? (
                      <>
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                        Guardando...
                      </>
                    ) : (
                      <>
                        <Save className="w-5 h-5" />
                        Guardar Factura y Productos
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showBarcodeScanner && (
        <BarcodeScanner
          onScan={handleBarcodeScan}
          onClose={() => setShowBarcodeScanner(false)}
        />
      )}
    </div>
  );
}
