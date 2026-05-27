import { useState, useEffect, useRef } from 'react';
import { X, Plus, Camera, Upload, Save, Trash2, Scan, ArrowLeft, TrendingUp, Package, ChevronDown, ChevronUp, CheckCircle, AlertCircle, Loader2, Gift } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Category } from '../types/database';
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

interface BatchInvoiceEntryProps {
  categories: Category[];
  onClose: () => void;
  onSave: () => void;
  currentUser?: { id: string; first_name: string; last_name: string };
}

interface ScannedProduct {
  barcode: string;
  name: string;
  existingProduct: boolean;
}

interface VariantProduct {
  barcode: string;
  name: string;
}

// Per-product row for supplier invoice mode
interface SupplierProductRow {
  product_id: string;
  product_name: string;
  barcode: string;
  category_id: string;
  stock_exhibition: number;
  stock_warehouse: number;
  current_price_pv: number;
  current_price_pv_sta: number;
  current_price_wholesale: number;
  current_price_special: number;
  current_unit_cost: number;
  units_per_box: number;
  iva_percentage: number;
  // editable fields
  boxes_or_packs: string;
  units_per_box_entry: string;
  expiration_date: string;
  price_pv: string;
  price_pv_sta: string;
  price_wholesale: string;
  price_special: string;
  invoice_value: string; // per-product invoice value
  included: boolean;
  expanded: boolean;
  // gift units merged from a $0/$0.01 duplicate
  gift_units: number;
  // manually marked done by user
  manually_done: boolean;
}

function isRowDone(row: SupplierProductRow): boolean {
  const boxes = parseInt(row.boxes_or_packs) || 0;
  if (boxes <= 0) return false;
  const hasPv = parseFloat(row.price_pv) > 0;
  const hasPvSta = parseFloat(row.price_pv_sta) > 0;
  const hasInvoice = parseFloat(row.invoice_value) > 0;
  return hasPv && hasPvSta && hasInvoice || row.manually_done;
}

export default function BatchInvoiceEntry({
  categories,
  onClose,
  onSave,
  currentUser
}: BatchInvoiceEntryProps) {
  // Mode: 'select' = choose mode, 'batch' = original wizard, 'supplier' = new supplier mode
  const [entryMode, setEntryMode] = useState<'select' | 'batch' | 'supplier'>('select');

  // ── Original batch wizard state ──
  const [step, setStep] = useState<'name' | 'scan' | 'details'>('name');
  const [scannedProducts, setScannedProducts] = useState<ScannedProduct[]>([]);
  const [variantMode, setVariantMode] = useState(false);
  const [variantProducts, setVariantProducts] = useState<VariantProduct[]>([]);
  const [productBaseName, setProductBaseName] = useState('');
  const [currentBarcode, setCurrentBarcode] = useState('');
  const [currentProductName, setCurrentProductName] = useState('');
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [showNameInput, setShowNameInput] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [invoiceData, setInvoiceData] = useState({ supplier: '', invoice_number: '' });
  const [batchData, setBatchData] = useState({
    category_id: '',
    boxes_or_packs: '',
    units_per_box: '',
    price_pv: '',
    price_pv_sta: '',
    price_wholesale: '',
    price_special: '',
    expiration_date: '',
    total_invoice_value: '',
    iva_percentage: '15',
  });
  const [invoicePhoto, setInvoicePhoto] = useState<File | null>(null);
  const [invoicePhotoPreview, setInvoicePhotoPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // ── Supplier invoice mode state ──
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('');
  const [supplierInvoicePhoto, setSupplierInvoicePhoto] = useState<File | null>(null);
  const [supplierInvoicePhotoPreview, setSupplierInvoicePhotoPreview] = useState<string | null>(null);
  // supplierCatalog = all products from the supplier (for search)
  const [supplierCatalog, setSupplierCatalog] = useState<any[]>([]);
  // supplierProducts = only the products added to this invoice
  const [supplierProducts, setSupplierProducts] = useState<SupplierProductRow[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [supplierSaving, setSupplierSaving] = useState(false);
  const [supplierError, setSupplierError] = useState('');
  const [savedCount, setSavedCount] = useState(0);
  const [applyAllExpiration, setApplyAllExpiration] = useState('');
  const [applyAllBoxes, setApplyAllBoxes] = useState('');
  const [applyAllUnitsPerBox, setApplyAllUnitsPerBox] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [showProductSearch, setShowProductSearch] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const productRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [savedProductIds, setSavedProductIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadSuppliers();
  }, []);

  const loadSuppliers = async () => {
    const { data } = await supabase.from('suppliers').select('*').order('name');
    setSuppliers(data || []);
  };

  const loadSupplierProducts = async (supplierId: string) => {
    if (!supplierId) { setSupplierCatalog([]); setSupplierProducts([]); return; }
    setLoadingProducts(true);
    const selectedSupplier = suppliers.find(s => s.id === supplierId);
    if (!selectedSupplier) { setLoadingProducts(false); return; }

    const { data: products } = await supabase
      .from('products')
      .select('*')
      .eq('supplier', selectedSupplier.name)
      .eq('active', true)
      .order('name');

    const allProds = products || [];
    // Detect gift duplicates: same name+weight but price <= 0.01 → merge stock into paid version
    const giftMap = new Map<string, number>(); // product_id of real → extra gift units
    const giftIds = new Set<string>();
    for (const p of allProds) {
      const isGift = (p.price_pv || p.price || 0) <= 0.01;
      if (!isGift) continue;
      // find a matching paid product with the same name (case-insensitive)
      const nameNorm = (p.name || '').toLowerCase().trim();
      const paid = allProds.find(q =>
        q.id !== p.id &&
        (q.price_pv || q.price || 0) > 0.01 &&
        (q.name || '').toLowerCase().trim() === nameNorm
      );
      if (paid) {
        giftIds.add(p.id);
        const giftStock = (p.stock_exhibition || 0) + (p.stock_warehouse || 0);
        giftMap.set(paid.id, (giftMap.get(paid.id) || 0) + giftStock);
        // Merge the gift stock into the paid product in the DB (fire and forget)
        if (giftStock > 0) {
          supabase.from('products').update({
            stock_warehouse: (paid.stock_warehouse || 0) + giftStock,
          }).eq('id', paid.id).then(() => {
            supabase.from('products').update({ stock_warehouse: 0, stock_exhibition: 0, active: false })
              .eq('id', p.id);
          });
        }
      }
    }

    const catalog = allProds.filter(p => !giftIds.has(p.id));
    // Update stock in memory for merged products
    const catalogMerged = catalog.map(p => {
      const extra = giftMap.get(p.id) || 0;
      if (extra > 0) return { ...p, stock_warehouse: (p.stock_warehouse || 0) + extra };
      return p;
    });

    setSupplierCatalog(catalogMerged);
    setSupplierProducts([]);
    setLoadingProducts(false);
  };

  const productToRow = (p: any, giftUnits = 0): SupplierProductRow => ({
    product_id: p.id,
    product_name: p.name,
    barcode: p.barcode || '',
    category_id: p.category_id || '',
    stock_exhibition: p.stock_exhibition || 0,
    stock_warehouse: p.stock_warehouse || 0,
    current_price_pv: p.price_pv || p.price || 0,
    current_price_pv_sta: p.price_pv_sta || p.price_pv || p.price || 0,
    current_price_wholesale: p.price_wholesale || 0,
    current_price_special: p.price_special || 0,
    current_unit_cost: p.unit_cost || 0,
    units_per_box: p.units_per_box || 1,
    iva_percentage: p.iva_percentage || 0,
    boxes_or_packs: '',
    units_per_box_entry: String(p.units_per_box || 1),
    expiration_date: '',
    price_pv: String((p.price_pv || p.price || 0).toFixed(2)),
    price_pv_sta: String((p.price_pv_sta || p.price_pv || p.price || 0).toFixed(2)),
    price_wholesale: String((p.price_wholesale || 0).toFixed(2)),
    price_special: String((p.price_special || 0).toFixed(2)),
    invoice_value: '',
    included: true,
    expanded: false,
    gift_units: giftUnits,
    manually_done: false,
  });

  const addProductToInvoice = (product: any) => {
    if (supplierProducts.some(r => r.product_id === product.id)) return;
    setSupplierProducts(prev => [...prev, productToRow(product)]);
    setProductSearch('');
    setShowProductSearch(false);
  };

  const removeProductFromInvoice = (productId: string) => {
    setSupplierProducts(prev => prev.filter(r => r.product_id !== productId));
  };

  const filteredCatalog = supplierCatalog.filter(p => {
    if (!productSearch.trim()) return true;
    const q = productSearch.toLowerCase();
    return p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q) || (p.sku || '').includes(q);
  }).filter(p => !supplierProducts.some(r => r.product_id === p.id));

  const updateSupplierRow = (idx: number, field: keyof SupplierProductRow, value: any) => {
    setSupplierProducts(prev => prev.map((row, i) => i === idx ? { ...row, [field]: value } : row));
  };

  const toggleRowExpanded = (idx: number) => {
    setSupplierProducts(prev => prev.map((row, i) => i === idx ? { ...row, expanded: !row.expanded } : row));
  };

  const applyAllFields = () => {
    setSupplierProducts(prev => prev.map(row => ({
      ...row,
      ...(applyAllExpiration ? { expiration_date: applyAllExpiration } : {}),
      ...(applyAllBoxes ? { boxes_or_packs: applyAllBoxes } : {}),
      ...(applyAllUnitsPerBox ? { units_per_box_entry: applyAllUnitsPerBox } : {}),
    })));
  };

  // Copy prices from one row to all included rows
  const applyPricesToAll = (sourceIdx: number) => {
    const src = supplierProducts[sourceIdx];
    setSupplierProducts(prev => prev.map(row => ({
      ...row,
      price_pv: src.price_pv,
      price_pv_sta: src.price_pv_sta,
      price_wholesale: src.price_wholesale,
      price_special: src.price_special,
    })));
  };

  // Mark row as manually done and scroll to next incomplete
  const markDoneAndNext = (idx: number) => {
    const row = supplierProducts[idx];
    setSupplierProducts(prev => prev.map((r, i) => i === idx ? { ...r, manually_done: true, expanded: false } : r));
    setSavedProductIds(prev => new Set(prev).add(row.product_id));
    // Scroll to next incomplete row
    const nextIdx = supplierProducts.findIndex((r, i) => i > idx && !isRowDone(r) && !r.manually_done);
    const targetId = nextIdx >= 0 ? supplierProducts[nextIdx].product_id : null;
    setTimeout(() => {
      if (targetId && productRowRefs.current[targetId]) {
        productRowRefs.current[targetId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Auto-expand the next row
        setSupplierProducts(prev => prev.map(r => r.product_id === targetId ? { ...r, expanded: true } : r));
      }
    }, 100);
  };

  const handleSupplierPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSupplierInvoicePhoto(file);
      const reader = new FileReader();
      reader.onloadend = () => setSupplierInvoicePhotoPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const uploadPhoto = async (file: File): Promise<string | null> => {
    const fileExt = file.name.split('.').pop();
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
    const { error } = await supabase.storage.from('invoice-photos').upload(fileName, file);
    if (error) return null;
    const { data } = supabase.storage.from('invoice-photos').getPublicUrl(fileName);
    return data.publicUrl;
  };

  const handleSaveSupplierInvoice = async () => {
    setSupplierError('');
    const selectedSupplier = suppliers.find(s => s.id === selectedSupplierId);
    if (!selectedSupplier) { setSupplierError('Selecciona un proveedor'); return; }
    if (!supplierInvoiceNumber.trim()) { setSupplierError('Ingresa el número de factura'); return; }

    const includedRows = supplierProducts.filter(r => r.included);
    const rowsWithQty = includedRows.filter(r => (parseInt(r.boxes_or_packs) || 0) > 0);
    if (rowsWithQty.length === 0) { setSupplierError('Ingresa la cantidad de al menos un producto'); return; }

    setSupplierSaving(true);
    try {
      let photoUrl: string | null = null;
      if (supplierInvoicePhoto) photoUrl = await uploadPhoto(supplierInvoicePhoto);

      let count = 0;
      for (const row of rowsWithQty) {
        const boxes = parseInt(row.boxes_or_packs) || 0;
        const unitsPerBox = parseInt(row.units_per_box_entry) || 1;
        const totalUnits = boxes * unitsPerBox;
        const invoiceVal = parseFloat(row.invoice_value) || 0;
        const unitCost = totalUnits > 0 && invoiceVal > 0 ? invoiceVal / totalUnits : row.current_unit_cost;
        const pricePv = parseFloat(row.price_pv) || row.current_price_pv;
        const pricePvSta = parseFloat(row.price_pv_sta) || parseFloat(row.price_pv) || row.current_price_pv_sta;
        const priceWholesale = parseFloat(row.price_wholesale) || row.current_price_wholesale;
        const priceSpecial = parseFloat(row.price_special) || row.current_price_special;
        const profitPerUnit = pricePvSta - unitCost;
        const newWarehouseStock = row.stock_warehouse + totalUnits;
        const totalPotentialProfit = profitPerUnit * (row.stock_exhibition + newWarehouseStock);

        await supabase.from('products').update({
          stock_warehouse: newWarehouseStock,
          price: pricePv,
          price_pv: pricePv,
          price_pv_sta: pricePvSta,
          price_wholesale: priceWholesale,
          price_special: priceSpecial,
          units_per_box: unitsPerBox,
          unit_cost: unitCost,
          profit_per_unit: profitPerUnit,
          total_potential_profit: totalPotentialProfit,
          ...(row.expiration_date ? { expiration_date: row.expiration_date } : {}),
        }).eq('id', row.product_id);

        const categoryName = categories.find(c => c.id === row.category_id)?.name || '';
        await supabase.from('product_entries').insert([{
          product_id: row.product_id,
          product_name: row.product_name,
          category: categoryName,
          boxes_or_packs: boxes,
          units_per_box: unitsPerBox,
          total_units: totalUnits,
          iva_percentage: row.iva_percentage,
          supplier: selectedSupplier.name,
          invoice_number: supplierInvoiceNumber,
          invoice_value: invoiceVal,
          price_pv: pricePv,
          price_pv_sta: pricePvSta,
          price_wholesale: priceWholesale,
          price_special: priceSpecial,
          invoice_photo_url: photoUrl,
          warehouse_stock_before: row.stock_warehouse,
          exhibition_stock_before: row.stock_exhibition,
          warehouse_stock_after: newWarehouseStock,
          exhibition_stock_after: row.stock_exhibition,
          user_id: currentUser?.id,
          user_name: currentUser ? `${currentUser.first_name} ${currentUser.last_name}` : '',
        }]);
        count++;
      }
      setSavedCount(count);
      onSave();
    } catch (err) {
      setSupplierError(`Error al guardar: ${err instanceof Error ? err.message : 'Error desconocido'}`);
    } finally {
      setSupplierSaving(false);
    }
  };

  // ── Original batch wizard helpers ──
  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setInvoicePhoto(file);
      const reader = new FileReader();
      reader.onloadend = () => setInvoicePhotoPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const uploadInvoicePhoto = async (): Promise<string | null> => {
    if (!invoicePhoto) return null;
    return uploadPhoto(invoicePhoto);
  };

  const addBarcodeToList = async () => {
    if (!currentBarcode.trim()) { alert('Ingresa un código de barra'); return; }
    if (scannedProducts.some(p => p.barcode === currentBarcode)) { alert('Este código ya fue escaneado'); return; }
    const { data: allProducts } = await supabase.from('products').select('name, barcode').not('barcode', 'is', null);
    const existingProduct = allProducts?.find((p) => {
      if (!p.barcode) return false;
      return p.barcode.split(',').map((b: string) => b.trim()).includes(currentBarcode.trim());
    });
    if (existingProduct) {
      setScannedProducts([...scannedProducts, { barcode: currentBarcode, name: existingProduct.name, existingProduct: true }]);
      setCurrentBarcode('');
    } else {
      setShowNameInput(true);
    }
  };

  const saveNewProductName = () => {
    if (!currentProductName.trim()) { alert('Ingresa el nombre del producto'); return; }
    setScannedProducts([...scannedProducts, { barcode: currentBarcode, name: currentProductName, existingProduct: false }]);
    setCurrentBarcode(''); setCurrentProductName(''); setShowNameInput(false);
  };

  const removeScannedProduct = (barcode: string) => setScannedProducts(scannedProducts.filter(p => p.barcode !== barcode));
  const handleBarcodeScanned = (barcode: string) => { setCurrentBarcode(barcode); setShowBarcodeScanner(false); };

  const startVariantMode = () => {
    setErrorMessage('');
    if (!productBaseName.trim()) { setErrorMessage('Por favor ingresa el nombre del producto primero'); return; }
    setVariantMode(true); setVariantProducts([]); setStep('scan');
  };

  const addVariantBarcode = () => {
    setErrorMessage('');
    if (!currentBarcode.trim()) { setErrorMessage('Por favor ingresa un código de barra'); return; }
    if (variantProducts.some(v => v.barcode === currentBarcode)) { setErrorMessage('Este código ya fue agregado'); return; }
    setVariantProducts([...variantProducts, { barcode: currentBarcode, name: productBaseName }]);
    setCurrentBarcode(''); setErrorMessage('');
  };

  const removeVariant = (barcode: string) => setVariantProducts(variantProducts.filter(v => v.barcode !== barcode));

  const saveAllVariants = () => {
    setErrorMessage('');
    if (variantProducts.length === 0) { setErrorMessage('Agrega al menos un código de barra'); return; }
    variantProducts.forEach(variant => {
      setScannedProducts(prev => [...prev, { barcode: variant.barcode, name: variant.name, existingProduct: false }]);
    });
    setVariantMode(false); setVariantProducts([]); setProductBaseName(''); setErrorMessage(''); setStep('details');
  };

  const cancelVariantMode = () => {
    setVariantMode(false); setVariantProducts([]); setProductBaseName(''); setErrorMessage(''); setStep('name');
  };

  const proceedToDetails = () => {
    if (scannedProducts.length === 0) { alert('Escanea al menos un código de barra'); return; }
    setStep('details');
  };

  const backToScan = () => setStep('scan');

  const handleSaveAll = async () => {
    setErrorMessage('');
    const missingFields: string[] = [];
    if (!invoiceData.supplier) missingFields.push('Proveedor');
    if (!invoiceData.invoice_number) missingFields.push('Número de Factura');
    if (!batchData.category_id) missingFields.push('Categoría');
    if (!batchData.boxes_or_packs) missingFields.push('Cantidad de Cajas/Paquetes');
    if (!batchData.units_per_box) missingFields.push('Unidades por Caja');
    if (!batchData.price_pv) missingFields.push('Precio de Venta (PV)');
    if (!batchData.total_invoice_value) missingFields.push('Valor Total Factura');
    if (missingFields.length > 0) {
      setErrorMessage(`Faltan los siguientes campos:\n• ${missingFields.join('\n• ')}`);
      window.scrollTo({ top: 0, behavior: 'smooth' }); return;
    }
    setSaving(true);
    try {
      let invoicePhotoUrl = null;
      if (invoicePhoto) invoicePhotoUrl = await uploadInvoicePhoto();
      const boxes = parseInt(batchData.boxes_or_packs);
      const unitsPerBox = parseInt(batchData.units_per_box);
      const totalUnits = boxes * unitsPerBox;
      const totalInvoiceValue = parseFloat(batchData.total_invoice_value);
      const unitCost = totalUnits > 0 ? totalInvoiceValue / totalUnits : 0;
      const pricePerUnit = parseFloat(batchData.price_pv_sta) || parseFloat(batchData.price_pv);
      const profitPerUnit = pricePerUnit - unitCost;
      for (const scannedProduct of scannedProducts) {
        const { data: allProducts } = await supabase.from('products').select('*').not('barcode', 'is', null);
        const foundProduct = allProducts?.find((p) => {
          if (!p.barcode) return false;
          return p.barcode.split(',').map((b: string) => b.trim()).includes(scannedProduct.barcode.trim());
        });
        const existingProduct = { data: foundProduct || null };
        let productId: string;
        let warehouseStockBefore = 0;
        let exhibitionStockBefore = 0;
        if (existingProduct.data) {
          productId = existingProduct.data.id;
          warehouseStockBefore = existingProduct.data.stock_warehouse;
          exhibitionStockBefore = existingProduct.data.stock_exhibition;
          const newTotalStock = existingProduct.data.stock_warehouse + totalUnits + existingProduct.data.stock_exhibition;
          const totalPotentialProfit = profitPerUnit * newTotalStock;
          await supabase.from('products').update({
            stock_warehouse: existingProduct.data.stock_warehouse + totalUnits,
            iva_percentage: parseFloat(batchData.iva_percentage),
            supplier: invoiceData.supplier,
            price_pv: parseFloat(batchData.price_pv),
            price_pv_sta: parseFloat(batchData.price_pv_sta) || parseFloat(batchData.price_pv),
            price_wholesale: parseFloat(batchData.price_wholesale) || 0,
            price_special: parseFloat(batchData.price_special) || 0,
            units_per_box: unitsPerBox,
            price: parseFloat(batchData.price_pv),
            expiration_date: batchData.expiration_date || null,
            unit_cost: unitCost,
            profit_per_unit: profitPerUnit,
            total_potential_profit: totalPotentialProfit,
          }).eq('id', productId);
        } else {
          const totalPotentialProfit = profitPerUnit * totalUnits;
          const { data: newProduct, error: insertError } = await supabase.from('products').insert([{
            name: scannedProduct.name, description: '', category_id: batchData.category_id || null,
            price: parseFloat(batchData.price_pv), cost: 0, stock_exhibition: 0, stock_warehouse: totalUnits,
            min_stock: 5, sku: null, barcode: scannedProduct.barcode || null,
            expiration_date: batchData.expiration_date || null, active: true,
            iva_percentage: parseFloat(batchData.iva_percentage), supplier: invoiceData.supplier,
            price_pv: parseFloat(batchData.price_pv),
            price_pv_sta: parseFloat(batchData.price_pv_sta) || parseFloat(batchData.price_pv),
            price_wholesale: parseFloat(batchData.price_wholesale) || 0,
            price_special: parseFloat(batchData.price_special) || 0,
            units_per_box: unitsPerBox, unit_cost: unitCost, profit_per_unit: profitPerUnit,
            total_potential_profit: totalPotentialProfit,
          }]).select().single();
          if (insertError || !newProduct) throw new Error('No se pudo crear el producto');
          productId = newProduct.id;
        }
        const categoryName = categories.find(c => c.id === batchData.category_id)?.name || '';
        await supabase.from('product_entries').insert([{
          product_id: productId, product_name: scannedProduct.name, category: categoryName,
          boxes_or_packs: boxes, units_per_box: unitsPerBox, total_units: totalUnits,
          iva_percentage: parseFloat(batchData.iva_percentage), supplier: invoiceData.supplier,
          invoice_number: invoiceData.invoice_number, invoice_value: totalInvoiceValue,
          price_pv: parseFloat(batchData.price_pv),
          price_pv_sta: parseFloat(batchData.price_pv_sta) || parseFloat(batchData.price_pv),
          price_wholesale: parseFloat(batchData.price_wholesale) || 0,
          price_special: parseFloat(batchData.price_special) || 0,
          invoice_photo_url: invoicePhotoUrl, invoice_xml_url: null, invoice_pdf_url: null,
          warehouse_stock_before: warehouseStockBefore, exhibition_stock_before: exhibitionStockBefore,
          warehouse_stock_after: warehouseStockBefore + totalUnits, exhibition_stock_after: exhibitionStockBefore,
          user_id: currentUser?.id,
          user_name: currentUser ? `${currentUser.first_name} ${currentUser.last_name}` : '',
        }]);
      }
      onSave();
    } catch (error) {
      alert(`Error al guardar los productos: ${error instanceof Error ? error.message : 'Error desconocido'}`);
    } finally {
      setSaving(false);
    }
  };

  const totalUnits = (parseInt(batchData.boxes_or_packs) || 0) * (parseInt(batchData.units_per_box) || 0);
  const unitCost = totalUnits > 0 ? (parseFloat(batchData.total_invoice_value) || 0) / totalUnits : 0;

  const selectedSupplier = suppliers.find(s => s.id === selectedSupplierId);
  const includedWithQty = supplierProducts.filter(r => r.included && (parseInt(r.boxes_or_packs) || 0) > 0);
  const totalInvoiceAmount = includedWithQty.reduce((sum, r) => sum + (parseFloat(r.invoice_value) || 0), 0);

  // Profit summary calculations
  const profitSummary = (() => {
    let totalCost = 0;
    let totalRevenuePv = 0;
    let totalRevenuePvSta = 0;
    let totalUnitsAll = 0;
    for (const r of includedWithQty) {
      const boxes = parseInt(r.boxes_or_packs) || 0;
      const upb = parseInt(r.units_per_box_entry) || 1;
      const units = boxes * upb;
      const invVal = parseFloat(r.invoice_value) || 0;
      const pv = parseFloat(r.price_pv) || r.current_price_pv;
      const pvSta = parseFloat(r.price_pv_sta) || parseFloat(r.price_pv) || r.current_price_pv_sta;
      totalCost += invVal;
      totalRevenuePv += pv * units;
      totalRevenuePvSta += pvSta * units;
      totalUnitsAll += units;
    }
    const marginPv = totalCost > 0 ? ((totalRevenuePv - totalCost) / totalCost) * 100 : 0;
    const marginPvSta = totalCost > 0 ? ((totalRevenuePvSta - totalCost) / totalCost) * 100 : 0;
    return { totalCost, totalRevenuePv, totalRevenuePvSta, totalUnitsAll, marginPv, marginPvSta };
  })();

  // ── Render ──
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[92vh] overflow-y-auto">

        {/* Header */}
        <div className="flex justify-between items-center p-5 border-b border-gray-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-3">
            {entryMode !== 'select' && (
              <button
                onClick={() => { setEntryMode('select'); setStep('name'); setScannedProducts([]); setSupplierProducts([]); setSelectedSupplierId(''); }}
                className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div>
              <h2 className="text-xl font-bold text-gray-900">
                {entryMode === 'select' ? 'Nueva Entrada de Inventario' :
                 entryMode === 'supplier' ? 'Factura por Proveedor' : 'Entrada por Lote'}
              </h2>
              {entryMode === 'supplier' && selectedSupplier && (
                <p className="text-sm text-blue-600 font-medium">{selectedSupplier.name}</p>
              )}
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors p-2 hover:bg-gray-100 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5">

          {/* ── Mode selection ── */}
          {entryMode === 'select' && (
            <div className="space-y-4">
              <p className="text-gray-600 text-sm">Elige cómo deseas registrar la entrada de productos:</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                {/* Supplier invoice mode */}
                <button
                  onClick={() => setEntryMode('supplier')}
                  className="group text-left p-6 border-2 border-blue-200 hover:border-blue-500 rounded-xl transition-all hover:shadow-md bg-blue-50 hover:bg-blue-100"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center flex-shrink-0">
                      <Package className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="font-bold text-gray-900 text-lg mb-1">Factura por Proveedor</h3>
                      <p className="text-sm text-gray-600 leading-relaxed">
                        Selecciona el proveedor y el sistema carga automáticamente todos sus productos con precios y códigos de barra. Solo editas cantidades, caducidad y precios si hay cambio.
                      </p>
                      <span className="inline-block mt-2 text-xs font-bold text-blue-600 bg-blue-100 px-2 py-0.5 rounded-full">RECOMENDADO</span>
                    </div>
                  </div>
                </button>

                {/* Batch mode */}
                <button
                  onClick={() => setEntryMode('batch')}
                  className="group text-left p-6 border-2 border-gray-200 hover:border-gray-400 rounded-xl transition-all hover:shadow-md"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 bg-gray-700 rounded-xl flex items-center justify-center flex-shrink-0">
                      <Scan className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="font-bold text-gray-900 text-lg mb-1">Entrada por Lote (Escaneo)</h3>
                      <p className="text-sm text-gray-600 leading-relaxed">
                        Escanea códigos de barra uno por uno. Útil para productos nuevos que aún no están en el inventario.
                      </p>
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* ── Supplier invoice mode ── */}
          {entryMode === 'supplier' && (
            <div className="space-y-5">

              {/* Step 1: supplier + invoice number */}
              <div className="bg-white border border-gray-200 rounded-xl p-5">
                <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <span className="w-6 h-6 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs font-bold">1</span>
                  Datos de la Factura
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Proveedor *</label>
                    <select
                      value={selectedSupplierId}
                      onChange={(e) => {
                        setSelectedSupplierId(e.target.value);
                        setSupplierError('');
                        loadSupplierProducts(e.target.value);
                      }}
                      className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    >
                      <option value="">Seleccione un proveedor</option>
                      {suppliers.map(s => (
                        <option key={s.id} value={s.id}>{s.name} — {s.ruc}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Número de Factura *</label>
                    <input
                      type="text"
                      value={supplierInvoiceNumber}
                      onChange={(e) => { setSupplierInvoiceNumber(e.target.value); setSupplierError(''); }}
                      placeholder="Ej: 001-001-000123456"
                      className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Foto de la Factura (opcional)</label>
                    <div className="flex gap-3">
                      <label className="flex-1 flex items-center gap-2 px-4 py-2.5 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                        <Upload className="w-4 h-4 text-gray-400" />
                        <span className="text-sm text-gray-600">{supplierInvoicePhoto ? supplierInvoicePhoto.name : 'Subir foto'}</span>
                        <input type="file" accept="image/*" onChange={handleSupplierPhotoChange} className="hidden" />
                      </label>
                      <label className="flex items-center justify-center px-4 py-2.5 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                        <Camera className="w-4 h-4 text-gray-400" />
                        <input type="file" accept="image/*" capture="environment" onChange={handleSupplierPhotoChange} className="hidden" />
                      </label>
                      {supplierInvoicePhotoPreview && (
                        <img src={supplierInvoicePhotoPreview} alt="Preview" className="w-14 h-14 object-cover rounded-lg border" />
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Loading catalog */}
              {loadingProducts && (
                <div className="flex items-center justify-center py-10 text-gray-500 gap-3">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  <span>Cargando catálogo del proveedor...</span>
                </div>
              )}

              {/* No products in catalog warning */}
              {!loadingProducts && selectedSupplierId && supplierCatalog.length === 0 && (
                <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-5 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-yellow-900">No hay productos registrados para este proveedor</p>
                    <p className="text-sm text-yellow-700 mt-1">
                      Asegúrate de que los productos tengan el campo "Proveedor" configurado con el nombre exacto de este proveedor.
                    </p>
                  </div>
                </div>
              )}

              {/* Step 2: Add products to invoice */}
              {!loadingProducts && selectedSupplierId && supplierCatalog.length > 0 && (
                <>
                  {/* Search to add products */}
                  <div className="bg-white border border-gray-200 rounded-xl p-5">
                    <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
                      <span className="w-6 h-6 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs font-bold">2</span>
                      Agregar productos de esta factura
                      <span className="text-xs font-normal text-gray-500">({supplierCatalog.length} disponibles del proveedor)</span>
                    </h3>
                    <div className="relative">
                      <input
                        ref={searchRef}
                        type="text"
                        value={productSearch}
                        onChange={e => { setProductSearch(e.target.value); setShowProductSearch(true); }}
                        onFocus={() => setShowProductSearch(true)}
                        placeholder="Buscar por nombre, código de barra o SKU..."
                        className="w-full px-4 py-3 pl-10 border-2 border-blue-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      />
                      <Plus className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-400" />
                      {showProductSearch && (productSearch.trim() || filteredCatalog.length <= 15) && filteredCatalog.length > 0 && (
                        <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-64 overflow-y-auto">
                          {filteredCatalog.slice(0, 20).map(p => (
                            <button
                              key={p.id}
                              onClick={() => addProductToInvoice(p)}
                              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-blue-50 text-left border-b border-gray-100 last:border-0 transition-colors"
                            >
                              <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center flex-shrink-0">
                                <Package className="w-4 h-4 text-blue-600" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="font-medium text-gray-900 text-sm truncate">{p.name}</p>
                                <p className="text-xs text-gray-500">{p.barcode || 'Sin código'} · PV: ${(p.price_pv || p.price || 0).toFixed(2)} · Stock: {(p.stock_exhibition || 0) + (p.stock_warehouse || 0)}</p>
                              </div>
                              <Plus className="w-4 h-4 text-blue-500 flex-shrink-0" />
                            </button>
                          ))}
                          {filteredCatalog.length > 20 && (
                            <p className="px-4 py-2 text-xs text-gray-400 text-center">Escribe más para filtrar ({filteredCatalog.length} resultados)</p>
                          )}
                        </div>
                      )}
                      {showProductSearch && productSearch.trim() && filteredCatalog.length === 0 && (
                        <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg px-4 py-3">
                          <p className="text-sm text-gray-500">No se encontró "{productSearch}" en los productos de este proveedor</p>
                        </div>
                      )}
                    </div>
                    {/* click outside to close */}
                    {showProductSearch && (
                      <div className="fixed inset-0 z-10" onClick={() => setShowProductSearch(false)} />
                    )}
                  </div>

                  {/* Empty state */}
                  {supplierProducts.length === 0 && (
                    <div className="text-center py-10 text-gray-400">
                      <Package className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p className="font-medium">Ningún producto agregado aún</p>
                      <p className="text-sm mt-1">Usa el buscador de arriba para agregar los productos que vinieron en esta factura</p>
                    </div>
                  )}

                  {/* Added products list */}
                  {supplierProducts.length > 0 && (
                    <>
                      {/* Bulk apply tools */}
                      <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
                        <h4 className="text-sm font-bold text-gray-700 mb-3">Aplicar a todos los productos de la lista</h4>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                          <div>
                            <label className="text-xs text-gray-500 block mb-1">Cajas (todas)</label>
                            <input type="text" inputMode="numeric" value={applyAllBoxes}
                              onChange={e => setApplyAllBoxes(e.target.value.replace(/[^0-9]/g, ''))}
                              placeholder="Ej: 2" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500 block mb-1">Unidades/Caja (todas)</label>
                            <input type="text" inputMode="numeric" value={applyAllUnitsPerBox}
                              onChange={e => setApplyAllUnitsPerBox(e.target.value.replace(/[^0-9]/g, ''))}
                              placeholder="Ej: 12" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500 block mb-1">Caducidad (todas)</label>
                            <input type="date" value={applyAllExpiration}
                              onChange={e => setApplyAllExpiration(e.target.value)}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                          </div>
                          <div className="flex items-end">
                            <button onClick={applyAllFields}
                              className="w-full px-3 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
                              Aplicar a todos
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Column headers */}
                      <div className="flex items-center gap-2 text-xs text-gray-500 font-medium px-2">
                        <span className="flex-1">Producto</span>
                        <span className="w-20 text-center hidden md:block">Stock actual</span>
                        <span className="w-20 text-center">Cajas</span>
                        <span className="w-20 text-center">Uds/Caja</span>
                        <span className="w-20 text-center">Total Uds</span>
                        <span className="w-16"></span>
                      </div>

                      {/* Product rows */}
                      <div className="space-y-2">
                        {supplierProducts.map((row, idx) => {
                          const boxes = parseInt(row.boxes_or_packs) || 0;
                          const unitsPerBox = parseInt(row.units_per_box_entry) || 1;
                          const totalUnitsRow = boxes * unitsPerBox;
                          const invoiceVal = parseFloat(row.invoice_value) || 0;
                          const unitCostRow = totalUnitsRow > 0 && invoiceVal > 0
                            ? invoiceVal / totalUnitsRow
                            : row.current_unit_cost;
                          const hasQty = boxes > 0;
                          const done = isRowDone(row);

                          return (
                            <div
                              key={row.product_id}
                              ref={el => { productRowRefs.current[row.product_id] = el; }}
                              className={`border rounded-xl transition-all ${done ? 'border-emerald-400 bg-emerald-50' : hasQty ? 'border-green-300 bg-green-50' : 'border-gray-200 bg-white'}`}
                            >
                              {/* Main row */}
                              <div className="flex items-center gap-2 p-3">
                                {/* Done indicator */}
                                <div className="flex-shrink-0">
                                  {done ? (
                                    <CheckCircle className="w-5 h-5 text-emerald-500" />
                                  ) : (
                                    <div className="w-5 h-5 rounded-full border-2 border-gray-300" />
                                  )}
                                </div>
                                {/* Name */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <p className="font-semibold text-gray-900 text-sm truncate">{row.product_name}</p>
                                    {row.gift_units > 0 && (
                                      <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                                        <Gift className="w-3 h-3" />
                                        +{row.gift_units} regalo
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-gray-500">{row.barcode || 'Sin código'} · PV: ${row.current_price_pv.toFixed(2)}</p>
                                </div>
                                {/* Stock */}
                                <div className="w-20 text-center hidden md:block">
                                  <span className="text-xs text-gray-600">E:{row.stock_exhibition} / B:{row.stock_warehouse}</span>
                                </div>
                                {/* Boxes */}
                                <div className="w-20">
                                  <input type="text" inputMode="numeric" value={row.boxes_or_packs}
                                    onChange={e => updateSupplierRow(idx, 'boxes_or_packs', e.target.value.replace(/[^0-9]/g, ''))}
                                    onFocus={e => e.target.select()} placeholder="0"
                                    className={`w-full px-2 py-1.5 border rounded-lg text-sm text-center font-bold focus:ring-2 focus:ring-blue-500 ${hasQty ? 'border-green-400 bg-white' : 'border-gray-300'}`} />
                                </div>
                                {/* Units/box */}
                                <div className="w-20">
                                  <input type="text" inputMode="numeric" value={row.units_per_box_entry}
                                    onChange={e => updateSupplierRow(idx, 'units_per_box_entry', e.target.value.replace(/[^0-9]/g, ''))}
                                    onFocus={e => e.target.select()}
                                    className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-center focus:ring-2 focus:ring-blue-500" />
                                </div>
                                {/* Total units */}
                                <div className="w-20 text-center">
                                  <span className={`text-sm font-bold ${hasQty ? 'text-green-700' : 'text-gray-400'}`}>
                                    {totalUnitsRow > 0 ? totalUnitsRow : '—'}
                                  </span>
                                </div>
                                {/* Expand + Done + Remove */}
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <button onClick={() => toggleRowExpanded(idx)}
                                    className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                                    title="Editar precios y caducidad">
                                    {row.expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                  </button>
                                  {!done && hasQty && (
                                    <button onClick={() => markDoneAndNext(idx)}
                                      className="p-1.5 text-emerald-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                                      title="Marcar como listo y pasar al siguiente">
                                      <CheckCircle className="w-4 h-4" />
                                    </button>
                                  )}
                                  <button onClick={() => removeProductFromInvoice(row.product_id)}
                                    className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                    title="Quitar de la factura">
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {/* Expanded: prices + expiration */}
                              {row.expanded && (
                                <div className="border-t border-gray-200 p-4 bg-white rounded-b-xl">
                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    <div>
                                      <label className="text-xs text-gray-500 block mb-1">Valor factura (este producto)</label>
                                      <input type="number" step="0.01" min="0" value={row.invoice_value}
                                        onChange={e => updateSupplierRow(idx, 'invoice_value', e.target.value)}
                                        placeholder="0.00" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                                      {totalUnitsRow > 0 && invoiceVal > 0 && (
                                        <p className="text-xs text-gray-500 mt-0.5">Costo unitario: ${unitCostRow.toFixed(4)}</p>
                                      )}
                                    </div>
                                    <div>
                                      <label className="text-xs text-gray-500 block mb-1">Fecha de Caducidad</label>
                                      <input type="date" value={row.expiration_date}
                                        onChange={e => updateSupplierRow(idx, 'expiration_date', e.target.value)}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                                    </div>
                                    {/* PV */}
                                    <div>
                                      <div className="flex items-center justify-between mb-1">
                                        <label className="text-xs text-gray-500">Precio PV</label>
                                        <GainBadge price={row.price_pv} cost={unitCostRow} />
                                      </div>
                                      <div className="flex gap-1">
                                        <input type="number" step="0.01" min="0" value={row.price_pv}
                                          onChange={e => updateSupplierRow(idx, 'price_pv', e.target.value)}
                                          className="flex-1 px-2 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" placeholder="0.00" />
                                        <div className="relative w-16">
                                          <input type="number" step="0.1" value={calcPctFromPrice(row.price_pv, unitCostRow)}
                                            onChange={e => { const p = calcPriceFromPct(e.target.value, unitCostRow); if (p) updateSupplierRow(idx, 'price_pv', p); }}
                                            className="w-full pl-2 pr-4 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500" placeholder="%" />
                                          <span className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 text-xs">%</span>
                                        </div>
                                      </div>
                                    </div>
                                    {/* PV STA */}
                                    <div>
                                      <div className="flex items-center justify-between mb-1">
                                        <label className="text-xs text-gray-500">Precio PV.STA</label>
                                        <GainBadge price={row.price_pv_sta} cost={unitCostRow} />
                                      </div>
                                      <div className="flex gap-1">
                                        <input type="number" step="0.01" min="0" value={row.price_pv_sta}
                                          onChange={e => updateSupplierRow(idx, 'price_pv_sta', e.target.value)}
                                          className="flex-1 px-2 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" placeholder="0.00" />
                                        <div className="relative w-16">
                                          <input type="number" step="0.1" value={calcPctFromPrice(row.price_pv_sta, unitCostRow)}
                                            onChange={e => { const p = calcPriceFromPct(e.target.value, unitCostRow); if (p) updateSupplierRow(idx, 'price_pv_sta', p); }}
                                            className="w-full pl-2 pr-4 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500" placeholder="%" />
                                          <span className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 text-xs">%</span>
                                        </div>
                                      </div>
                                    </div>
                                    {/* Wholesale */}
                                    <div>
                                      <div className="flex items-center justify-between mb-1">
                                        <label className="text-xs text-gray-500">Precio Mayor</label>
                                        <GainBadge price={row.price_wholesale} cost={unitCostRow} />
                                      </div>
                                      <div className="flex gap-1">
                                        <input type="number" step="0.01" min="0" value={row.price_wholesale}
                                          onChange={e => updateSupplierRow(idx, 'price_wholesale', e.target.value)}
                                          className="flex-1 px-2 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" placeholder="0.00" />
                                        <div className="relative w-16">
                                          <input type="number" step="0.1" value={calcPctFromPrice(row.price_wholesale, unitCostRow)}
                                            onChange={e => { const p = calcPriceFromPct(e.target.value, unitCostRow); if (p) updateSupplierRow(idx, 'price_wholesale', p); }}
                                            className="w-full pl-2 pr-4 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500" placeholder="%" />
                                          <span className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 text-xs">%</span>
                                        </div>
                                      </div>
                                    </div>
                                    {/* Special */}
                                    <div>
                                      <div className="flex items-center justify-between mb-1">
                                        <label className="text-xs text-gray-500">Precio Especial</label>
                                        <GainBadge price={row.price_special} cost={unitCostRow} />
                                      </div>
                                      <div className="flex gap-1">
                                        <input type="number" step="0.01" min="0" value={row.price_special}
                                          onChange={e => updateSupplierRow(idx, 'price_special', e.target.value)}
                                          className="flex-1 px-2 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" placeholder="0.00" />
                                        <div className="relative w-16">
                                          <input type="number" step="0.1" value={calcPctFromPrice(row.price_special, unitCostRow)}
                                            onChange={e => { const p = calcPriceFromPct(e.target.value, unitCostRow); if (p) updateSupplierRow(idx, 'price_special', p); }}
                                            className="w-full pl-2 pr-4 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500" placeholder="%" />
                                          <span className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 text-xs">%</span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="mt-3 flex items-center justify-between flex-wrap gap-2">
                                    <button onClick={() => applyPricesToAll(idx)} className="text-xs text-blue-600 hover:underline">
                                      Copiar estos precios a todos los productos
                                    </button>
                                    {!done && (
                                      <button
                                        onClick={() => markDoneAndNext(idx)}
                                        className="flex items-center gap-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold rounded-lg transition-colors"
                                      >
                                        <CheckCircle className="w-4 h-4" />
                                        Listo — siguiente producto
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Error */}
                      {supplierError && (
                        <div className="bg-red-50 border border-red-300 rounded-xl p-4 flex items-start gap-2">
                          <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                          <p className="text-sm text-red-700">{supplierError}</p>
                        </div>
                      )}

                      {/* Profit/Margin Summary */}
                      {includedWithQty.length > 0 && profitSummary.totalCost > 0 && (
                        <div className="bg-white border border-gray-200 rounded-xl p-4">
                          <h4 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-blue-600" />
                            Utilidad de esta Factura
                          </h4>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                            <div className="bg-gray-50 rounded-lg p-3">
                              <p className="text-xs text-gray-500 mb-1">Total costo factura</p>
                              <p className="font-bold text-gray-900">${profitSummary.totalCost.toFixed(2)}</p>
                            </div>
                            <div className="bg-blue-50 rounded-lg p-3">
                              <p className="text-xs text-gray-500 mb-1">Ingreso potencial (PV)</p>
                              <p className="font-bold text-blue-700">${profitSummary.totalRevenuePv.toFixed(2)}</p>
                              <p className={`text-xs font-semibold mt-0.5 ${profitSummary.marginPv >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                {profitSummary.marginPv >= 0 ? '+' : ''}{profitSummary.marginPv.toFixed(1)}% margen
                              </p>
                            </div>
                            <div className="bg-green-50 rounded-lg p-3">
                              <p className="text-xs text-gray-500 mb-1">Ingreso potencial (PV.STA)</p>
                              <p className="font-bold text-green-700">${profitSummary.totalRevenuePvSta.toFixed(2)}</p>
                              <p className={`text-xs font-semibold mt-0.5 ${profitSummary.marginPvSta >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                {profitSummary.marginPvSta >= 0 ? '+' : ''}{profitSummary.marginPvSta.toFixed(1)}% margen
                              </p>
                            </div>
                            <div className={`rounded-lg p-3 ${profitSummary.totalRevenuePvSta - profitSummary.totalCost >= 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
                              <p className="text-xs text-gray-500 mb-1">Utilidad neta (PV.STA)</p>
                              <p className={`font-bold text-lg ${profitSummary.totalRevenuePvSta - profitSummary.totalCost >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                ${(profitSummary.totalRevenuePvSta - profitSummary.totalCost).toFixed(2)}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Summary + save */}
                      <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
                        <div className="flex flex-wrap gap-4 items-center justify-between">
                          <div className="flex gap-6 text-sm flex-wrap">
                            <div>
                              <span className="text-gray-500">En factura:</span>
                              <span className="ml-2 font-bold text-gray-900">{supplierProducts.length} producto{supplierProducts.length !== 1 ? 's' : ''}</span>
                            </div>
                            <div>
                              <span className="text-gray-500">Con cantidad:</span>
                              <span className="ml-2 font-bold text-green-700">{includedWithQty.length}</span>
                            </div>
                            <div>
                              <span className="text-gray-500">Listos:</span>
                              <span className="ml-2 font-bold text-emerald-700">{supplierProducts.filter(r => isRowDone(r)).length} / {supplierProducts.length}</span>
                            </div>
                            {totalInvoiceAmount > 0 && (
                              <div>
                                <span className="text-gray-500">Total factura:</span>
                                <span className="ml-2 font-bold text-gray-900">${totalInvoiceAmount.toFixed(2)}</span>
                              </div>
                            )}
                          </div>
                          <button
                            onClick={handleSaveSupplierInvoice}
                            disabled={supplierSaving || includedWithQty.length === 0}
                            className="px-6 py-3 bg-green-600 text-white rounded-xl hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center gap-2 font-semibold transition-colors"
                          >
                            {supplierSaving ? (
                              <><Loader2 className="w-5 h-5 animate-spin" /> Guardando...</>
                            ) : (
                              <><Save className="w-5 h-5" /> Guardar {includedWithQty.length} productos</>
                            )}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── Original batch wizard ── */}
          {entryMode === 'batch' && (
            <div className="space-y-6">
              {showBarcodeScanner && (
                <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50">
                  <div className="bg-white rounded-lg p-6 max-w-2xl w-full">
                    <BarcodeScanner onBarcodeScanned={handleBarcodeScanned} />
                    <button onClick={() => setShowBarcodeScanner(false)} className="mt-4 w-full px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300">Cancelar</button>
                  </div>
                </div>
              )}

              {showNameInput && (
                <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50">
                  <div className="bg-white rounded-lg p-6 max-w-md w-full">
                    <h3 className="text-lg font-bold mb-4">Producto Nuevo</h3>
                    <p className="text-sm text-gray-600 mb-4">Código de barra: <strong>{currentBarcode}</strong></p>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Nombre del Producto *</label>
                    <input type="text" value={currentProductName} onChange={(e) => setCurrentProductName(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 mb-4" placeholder="Ej: Coca Cola 500ml" />
                    <div className="flex gap-2">
                      <button onClick={saveNewProductName} className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">Guardar</button>
                      <button onClick={() => { setShowNameInput(false); setCurrentBarcode(''); setCurrentProductName(''); }} className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300">Cancelar</button>
                    </div>
                  </div>
                </div>
              )}

              {step === 'name' ? (
                <div className="bg-white border border-gray-200 rounded-lg p-6">
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                    <h3 className="font-semibold text-blue-900 mb-2">Paso 1: Nombre del Producto</h3>
                    <p className="text-sm text-blue-800">Ingresa el nombre del producto una sola vez. Luego podrás escanear todos los códigos de barra de ese producto.</p>
                  </div>
                  {errorMessage && (
                    <div className="mb-4 bg-red-50 border border-red-300 rounded-lg p-3">
                      <p className="text-sm text-red-700 font-medium">{errorMessage}</p>
                    </div>
                  )}
                  <div className="mb-6">
                    <label className="block text-sm font-medium text-gray-700 mb-2">Nombre del Producto *</label>
                    <input type="text" value={productBaseName} onChange={(e) => { setProductBaseName(e.target.value); setErrorMessage(''); }}
                      placeholder="Ej: Yogurt Toni Fresa 200ml" className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-lg" autoFocus />
                  </div>
                  <button onClick={startVariantMode} className="w-full px-6 py-4 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center justify-center gap-2 text-lg font-semibold">
                    <ArrowLeft className="w-6 h-6 rotate-180" />
                    Continuar a Escanear Códigos
                  </button>
                </div>
              ) : step === 'scan' ? (
                <div className="bg-white border border-gray-200 rounded-lg p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-lg font-bold text-gray-900">Paso 2: Escanear Códigos</h3>
                      <p className="text-sm text-gray-600 mt-1">Producto: <strong className="text-blue-600">{productBaseName}</strong></p>
                    </div>
                    <button onClick={cancelVariantMode} className="px-3 py-1 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 text-sm">
                      <ArrowLeft className="w-4 h-4 inline mr-1" />Volver
                    </button>
                  </div>
                  <div className="bg-green-50 border border-green-200 rounded-lg p-3 mb-4">
                    <p className="text-sm text-green-800">Escanea todos los códigos de barra de <strong>{productBaseName}</strong>. Todos tendrán el mismo nombre.</p>
                  </div>
                  {errorMessage && (
                    <div className="mb-4 bg-red-50 border border-red-300 rounded-lg p-3">
                      <p className="text-sm text-red-700 font-medium">{errorMessage}</p>
                    </div>
                  )}
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 mb-2">Código de Barra</label>
                    <div className="flex gap-2">
                      <input type="text" value={currentBarcode} onChange={(e) => { setCurrentBarcode(e.target.value); setErrorMessage(''); }}
                        onKeyPress={(e) => { if (e.key === 'Enter') addVariantBarcode(); }}
                        placeholder="Escanea o ingresa el código" className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" autoFocus />
                      <button onClick={() => setShowBarcodeScanner(true)} className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 flex items-center gap-2">
                        <Scan className="w-5 h-5" />
                      </button>
                      <button onClick={addVariantBarcode} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2">
                        <Plus className="w-5 h-5" />Agregar
                      </button>
                    </div>
                  </div>
                  {variantProducts.length > 0 && (
                    <div className="mb-4">
                      <h4 className="text-sm font-medium text-gray-700 mb-2">Códigos Agregados ({variantProducts.length})</h4>
                      <div className="space-y-2">
                        {variantProducts.map((variant, index) => (
                          <div key={variant.barcode} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                            <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold text-sm">{index + 1}</div>
                            <div className="flex-1">
                              <p className="font-medium text-gray-900">{variant.name}</p>
                              <p className="text-xs text-gray-500">Código: {variant.barcode}</p>
                            </div>
                            <button onClick={() => removeVariant(variant.barcode)} className="flex-shrink-0 p-2 text-red-600 hover:bg-red-50 rounded-lg">
                              <Trash2 className="w-5 h-5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <button onClick={saveAllVariants} disabled={variantProducts.length === 0}
                    className="w-full px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                    <Save className="w-5 h-5" />
                    Continuar con Detalles ({variantProducts.length} productos)
                  </button>
                </div>
              ) : (
                <>
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                    <h3 className="font-semibold text-blue-900 mb-2">Paso 3: Datos de Precios</h3>
                    <p className="text-sm text-blue-800">Completa los precios que aplicarán a todos los {scannedProducts.length} productos.</p>
                  </div>
                  {errorMessage && (
                    <div className="bg-red-50 border border-red-300 rounded-lg p-4">
                      <h4 className="font-semibold text-red-900 mb-2">Por favor completa los siguientes campos:</h4>
                      <ul className="text-sm text-red-700 space-y-1">
                        {errorMessage.split('\n').filter(line => line.trim()).map((line, index) => (
                          <li key={index} className="flex items-start gap-2">
                            <span className="text-red-500 font-bold">•</span>
                            <span>{line.replace('• ', '')}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="bg-white border border-gray-200 rounded-lg p-6">
                    <h3 className="text-lg font-bold text-gray-900 mb-4">Datos de la Factura</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Proveedor *</label>
                        <select required value={invoiceData.supplier} onChange={(e) => { setInvoiceData({ ...invoiceData, supplier: e.target.value }); setErrorMessage(''); }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500">
                          <option value="">Seleccione un proveedor</option>
                          {suppliers.map(supplier => (
                            <option key={supplier.id} value={supplier.name}>{supplier.name} - {supplier.ruc}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Número de Factura *</label>
                        <input type="text" required value={invoiceData.invoice_number} onChange={(e) => { setInvoiceData({ ...invoiceData, invoice_number: e.target.value }); setErrorMessage(''); }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
                      </div>
                      <div className="col-span-full">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Foto de la Factura</label>
                        <div className="flex gap-4">
                          <label className="flex-1 flex items-center justify-center px-4 py-3 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                            <div className="flex items-center gap-2">
                              <Upload className="w-5 h-5 text-gray-400" />
                              <span className="text-sm text-gray-600">{invoicePhoto ? invoicePhoto.name : 'Subir foto de factura'}</span>
                            </div>
                            <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
                          </label>
                          <label className="flex items-center justify-center px-4 py-3 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                            <Camera className="w-5 h-5 text-gray-400" />
                            <input type="file" accept="image/*" capture="environment" onChange={handlePhotoChange} className="hidden" />
                          </label>
                        </div>
                        {invoicePhotoPreview && <img src={invoicePhotoPreview} alt="Preview" className="mt-2 w-32 h-32 object-cover rounded-lg" />}
                      </div>
                    </div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-lg p-6">
                    <h3 className="text-lg font-bold text-gray-900 mb-4">Datos del Producto</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Categoría *</label>
                        <select required value={batchData.category_id} onChange={(e) => { setBatchData({ ...batchData, category_id: e.target.value }); setErrorMessage(''); }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500">
                          <option value="">Seleccionar categoría</option>
                          {categories.map((cat) => (<option key={cat.id} value={cat.id}>{cat.name}</option>))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Cajas o Pacas *</label>
                        <input type="number" required min="0" value={batchData.boxes_or_packs}
                          onChange={(e) => { setBatchData({ ...batchData, boxes_or_packs: e.target.value }); setErrorMessage(''); }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Unidades por Caja *</label>
                        <input type="number" required min="1" value={batchData.units_per_box}
                          onChange={(e) => { setBatchData({ ...batchData, units_per_box: e.target.value }); setErrorMessage(''); }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
                      </div>
                      <div className="col-span-full">
                        <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                          <p className="text-sm text-green-800"><strong>Total de Unidades:</strong> {totalUnits} unidades</p>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">IVA (%) *</label>
                        <input type="number" required step="0.01" min="0" value={batchData.iva_percentage}
                          onChange={(e) => setBatchData({ ...batchData, iva_percentage: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Valor Total de Factura *</label>
                        <input type="number" required step="0.01" min="0" value={batchData.total_invoice_value}
                          onChange={(e) => { setBatchData({ ...batchData, total_invoice_value: e.target.value }); setErrorMessage(''); }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-sm font-medium text-gray-700">Precio Venta Público (PV) *</label>
                          <GainBadge price={batchData.price_pv} cost={unitCost} />
                        </div>
                        <div className="flex gap-2">
                          <input type="number" required step="0.01" min="0" value={batchData.price_pv}
                            onChange={(e) => { setBatchData({ ...batchData, price_pv: e.target.value }); setErrorMessage(''); }}
                            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" placeholder="0.00" />
                          <div className="relative w-24">
                            <input type="number" step="0.1" value={calcPctFromPrice(batchData.price_pv, unitCost)}
                              onChange={(e) => { const p = calcPriceFromPct(e.target.value, unitCost); if (p) { setBatchData({ ...batchData, price_pv: p }); setErrorMessage(''); } }}
                              className="w-full pl-2 pr-6 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm" placeholder="%" />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">%</span>
                          </div>
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-sm font-medium text-gray-700">Precio PV.STA</label>
                          <GainBadge price={batchData.price_pv_sta} cost={unitCost} />
                        </div>
                        <div className="flex gap-2">
                          <input type="number" step="0.01" min="0" value={batchData.price_pv_sta}
                            onChange={(e) => setBatchData({ ...batchData, price_pv_sta: e.target.value })}
                            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" placeholder="0.00" />
                          <div className="relative w-24">
                            <input type="number" step="0.1" value={calcPctFromPrice(batchData.price_pv_sta, unitCost)}
                              onChange={(e) => { const p = calcPriceFromPct(e.target.value, unitCost); if (p) setBatchData({ ...batchData, price_pv_sta: p }); }}
                              className="w-full pl-2 pr-6 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm" placeholder="%" />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">%</span>
                          </div>
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-sm font-medium text-gray-700">Precio al por Mayor</label>
                          <GainBadge price={batchData.price_wholesale} cost={unitCost} />
                        </div>
                        <div className="flex gap-2">
                          <input type="number" step="0.01" min="0" value={batchData.price_wholesale}
                            onChange={(e) => setBatchData({ ...batchData, price_wholesale: e.target.value })}
                            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" placeholder="0.00" />
                          <div className="relative w-24">
                            <input type="number" step="0.1" value={calcPctFromPrice(batchData.price_wholesale, unitCost)}
                              onChange={(e) => { const p = calcPriceFromPct(e.target.value, unitCost); if (p) setBatchData({ ...batchData, price_wholesale: p }); }}
                              className="w-full pl-2 pr-6 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm" placeholder="%" />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">%</span>
                          </div>
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-sm font-medium text-gray-700">Precio Especial</label>
                          <GainBadge price={batchData.price_special} cost={unitCost} />
                        </div>
                        <div className="flex gap-2">
                          <input type="number" step="0.01" min="0" value={batchData.price_special}
                            onChange={(e) => setBatchData({ ...batchData, price_special: e.target.value })}
                            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" placeholder="0.00" />
                          <div className="relative w-24">
                            <input type="number" step="0.1" value={calcPctFromPrice(batchData.price_special, unitCost)}
                              onChange={(e) => { const p = calcPriceFromPct(e.target.value, unitCost); if (p) setBatchData({ ...batchData, price_special: p }); }}
                              className="w-full pl-2 pr-6 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm" placeholder="%" />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">%</span>
                          </div>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Fecha de Caducidad</label>
                        <input type="date" value={batchData.expiration_date}
                          onChange={(e) => setBatchData({ ...batchData, expiration_date: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-between">
                    <button onClick={backToScan} className="px-6 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 flex items-center gap-2">
                      <ArrowLeft className="w-5 h-5" />Volver
                    </button>
                    <button onClick={handleSaveAll} disabled={saving}
                      className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center gap-2">
                      {saving ? 'Guardando...' : 'Guardar Todo'}
                      <Save className="w-5 h-5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
