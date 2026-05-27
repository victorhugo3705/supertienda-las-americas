import { useState, useRef, useEffect } from 'react';
import { X, Upload, FileText, CheckCircle, AlertCircle, Package, Building, Hash, Calendar, DollarSign, ChevronDown, ChevronUp, Loader, RefreshCw, PlusCircle, Search, Link, BookOpen } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { parseSRIXml, type SRIInvoice, type SRIProduct } from '../utils/sriXmlParser';

interface SRIInvoiceImportModalProps {
  onClose: () => void;
  onImported: () => void;
}

type ImportMode = 'update' | 'create';

interface MatchResult {
  mode: ImportMode;
  matchedEntryIds: string[];
  matchedSupplier: string;
  matchedInvoiceNumber: string;
  supplierId: string | null;
}

interface InventoryProduct {
  id: string;
  name: string;
  sku: string;
  barcode: string;
}

interface ProductMapping {
  sriDescription: string;
  inventoryProductId: string | null;
  inventoryProductName: string;
  autoMatched: boolean;
  conversionFactor: number;   // inventory_units = supplier_qty × conversionFactor
  conversionNote: string;     // human-readable e.g. "2.27 kg = 5 lbs"
}

export default function SRIInvoiceImportModal({ onClose, onImported }: SRIInvoiceImportModalProps) {
  const [step, setStep] = useState<'upload' | 'preview' | 'saving' | 'done'>('upload');
  const [parsedInvoice, setParsedInvoice] = useState<SRIInvoice | null>(null);
  const [xmlFile, setXmlFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedProducts, setExpandedProducts] = useState(true);
  const [saving, setSaving] = useState(false);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const xmlInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Product mapping state
  const [productMappings, setProductMappings] = useState<ProductMapping[]>([]);
  const [inventoryProducts, setInventoryProducts] = useState<InventoryProduct[]>([]);
  const [searchQueries, setSearchQueries] = useState<Record<number, string>>({});
  const [openDropdown, setOpenDropdown] = useState<number | null>(null);
  const [autoMatchedCount, setAutoMatchedCount] = useState(0);

  useEffect(() => {
    loadInventoryProducts();
  }, []);

  const loadInventoryProducts = async () => {
    const { data } = await supabase
      .from('products')
      .select('id, name, sku, barcode')
      .order('name');
    if (data) setInventoryProducts(data);
  };

  const checkForExistingEntries = async (invoice: SRIInvoice): Promise<MatchResult> => {
    const { data } = await supabase
      .from('product_entries')
      .select('id, supplier, invoice_number')
      .eq('invoice_number', invoice.numero_factura);

    const supplierName = invoice.nombre_comercial_emisor || invoice.razon_social_emisor;
    const rucEmisor = invoice.ruc_emisor;

    // Match by RUC first (exact, unique) — then fallback to name
    let supplierId: string | null = null;
    if (rucEmisor) {
      const { data: byRuc } = await supabase
        .from('suppliers')
        .select('id')
        .eq('ruc', rucEmisor)
        .maybeSingle();
      supplierId = byRuc?.id || null;
    }
    if (!supplierId) {
      const { data: byName } = await supabase
        .from('suppliers')
        .select('id')
        .ilike('name', `%${supplierName.substring(0, 20)}%`)
        .maybeSingle();
      supplierId = byName?.id || null;
    }

    if (data && data.length > 0) {
      return {
        mode: 'update',
        matchedEntryIds: data.map((e: any) => e.id),
        matchedSupplier: data[0].supplier,
        matchedInvoiceNumber: data[0].invoice_number,
        supplierId,
      };
    }

    return {
      mode: 'create',
      matchedEntryIds: [],
      matchedSupplier: '',
      matchedInvoiceNumber: '',
      supplierId,
    };
  };

  const loadProductMappings = async (invoice: SRIInvoice, supplierId: string | null) => {
    const descriptions = invoice.productos.map(p => p.descripcion);

    let savedMappings: Record<string, { product_id: string; product_name: string; conversion_factor: number; conversion_note: string }> = {};

    // 1. Load previously saved mappings for this supplier (by supplierId)
    if (supplierId) {
      const { data } = await supabase
        .from('supplier_product_mappings')
        .select('supplier_description, product_id, product_name, conversion_factor, conversion_note')
        .eq('supplier_id', supplierId)
        .in('supplier_description', descriptions);

      if (data) {
        for (const m of data) {
          savedMappings[m.supplier_description] = {
            product_id: m.product_id,
            product_name: m.product_name,
            conversion_factor: parseFloat(m.conversion_factor as any) || 1,
            conversion_note: m.conversion_note || '',
          };
        }
      }
    }

    // 2. Load all inventory products for fuzzy matching on unresolved items
    const { data: allProducts } = await supabase
      .from('products')
      .select('id, name, barcode, sku')
      .order('name');
    const inventory = allProducts || [];

    // Helper: try to find inventory product by barcode or name similarity
    const fuzzyMatch = (sriDesc: string, sriBarcode?: string): { id: string; name: string } | null => {
      // a) exact barcode match
      if (sriBarcode) {
        const byBarcode = inventory.find(p =>
          p.barcode && p.barcode.split(',').map((b: string) => b.trim()).includes(sriBarcode.trim())
        );
        if (byBarcode) return { id: byBarcode.id, name: byBarcode.name };
      }
      // b) exact name match (case-insensitive)
      const desc = sriDesc.toLowerCase().trim();
      const exactName = inventory.find(p => p.name.toLowerCase().trim() === desc);
      if (exactName) return { id: exactName.id, name: exactName.name };
      // c) inventory name contained in SRI description or vice versa
      const contained = inventory.find(p => {
        const inv = p.name.toLowerCase().trim();
        return desc.includes(inv) || inv.includes(desc);
      });
      if (contained) return { id: contained.id, name: contained.name };
      // d) first 3 significant words match
      const words = desc.split(/\s+/).filter(w => w.length > 2).slice(0, 3);
      if (words.length >= 2) {
        const wordMatch = inventory.find(p => {
          const inv = p.name.toLowerCase();
          return words.filter(w => inv.includes(w)).length >= Math.min(2, words.length);
        });
        if (wordMatch) return { id: wordMatch.id, name: wordMatch.name };
      }
      return null;
    };

    const mappings: ProductMapping[] = invoice.productos.map(p => {
      // Priority 1: previously saved mapping (exact)
      const saved = savedMappings[p.descripcion];
      if (saved) {
        return {
          sriDescription: p.descripcion,
          inventoryProductId: saved.product_id,
          inventoryProductName: saved.product_name,
          autoMatched: true,
          conversionFactor: saved.conversion_factor,
          conversionNote: saved.conversion_note,
        };
      }
      // Priority 2: fuzzy match against inventory
      const fuzzy = fuzzyMatch(p.descripcion, p.codigo_principal || p.codigo_auxiliar);
      if (fuzzy) {
        return {
          sriDescription: p.descripcion,
          inventoryProductId: fuzzy.id,
          inventoryProductName: fuzzy.name,
          autoMatched: true,
          conversionFactor: 1,
          conversionNote: '',
        };
      }
      return {
        sriDescription: p.descripcion,
        inventoryProductId: null,
        inventoryProductName: '',
        autoMatched: false,
        conversionFactor: 1,
        conversionNote: '',
      };
    });

    const autoCount = mappings.filter(m => m.autoMatched).length;
    setAutoMatchedCount(autoCount);
    setProductMappings(mappings);

    // Pre-fill search queries for unmatched items with first meaningful words
    const queries: Record<number, string> = {};
    mappings.forEach((m, idx) => {
      if (!m.autoMatched) {
        queries[idx] = m.sriDescription.split(' ').slice(0, 3).join(' ');
      }
    });
    setSearchQueries(queries);
  };

  const handleXmlFile = async (file: File) => {
    setError(null);
    setXmlFile(file);
    try {
      const text = await file.text();
      const invoice = parseSRIXml(text);
      const match = await checkForExistingEntries(invoice);
      setParsedInvoice(invoice);
      setMatchResult(match);
      if (match.mode === 'create') {
        await loadProductMappings(invoice, match.supplierId);
      }
      setStep('preview');
    } catch (err: any) {
      setError(err.message || 'Error al procesar el archivo XML');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file) return;
    handleXmlFile(file);
  };

  const uploadFileToStorage = async (file: File, path: string): Promise<string | null> => {
    const { error } = await supabase.storage.from('supplier-invoices').upload(path, file, { upsert: true });
    if (error) return null;
    const { data } = supabase.storage.from('supplier-invoices').getPublicUrl(path);
    return data.publicUrl;
  };

  const setMapping = (idx: number, product: InventoryProduct | null) => {
    setProductMappings(prev => prev.map((m, i) =>
      i === idx
        ? { ...m, inventoryProductId: product?.id || null, inventoryProductName: product?.name || '', autoMatched: false, conversionFactor: 1, conversionNote: '' }
        : m
    ));
    setOpenDropdown(null);
  };

  const setConversion = (idx: number, factor: number, note: string) => {
    setProductMappings(prev => prev.map((m, i) =>
      i === idx ? { ...m, conversionFactor: factor, conversionNote: note } : m
    ));
  };

  const getFilteredProducts = (idx: number): InventoryProduct[] => {
    const q = (searchQueries[idx] || '').toLowerCase().trim();
    if (!q) return inventoryProducts.slice(0, 8);
    return inventoryProducts
      .filter(p =>
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').includes(q)
      )
      .slice(0, 10);
  };

  const handleSave = async () => {
    if (!parsedInvoice || !matchResult) return;
    setSaving(true);
    setStep('saving');

    try {
      const timestamp = Date.now();
      let xmlUrl: string | null = null;
      let pdfUrl: string | null = null;

      if (xmlFile) {
        xmlUrl = await uploadFileToStorage(xmlFile, `sri-xml/${timestamp}_${xmlFile.name}`);
      }
      if (pdfFile) {
        pdfUrl = await uploadFileToStorage(pdfFile, `sri-pdf/${timestamp}_${pdfFile.name}`);
      }

      if (matchResult.mode === 'update' && matchResult.matchedEntryIds.length > 0) {
        const updatePayload: any = { entry_type: 'sri_imported' };
        if (xmlUrl) updatePayload.invoice_xml_url = xmlUrl;
        if (pdfUrl) updatePayload.invoice_pdf_url = pdfUrl;

        for (const id of matchResult.matchedEntryIds) {
          await supabase.from('product_entries').update(updatePayload).eq('id', id);
        }
        setSavedCount(matchResult.matchedEntryIds.length);
      } else {
        const supplierName = parsedInvoice.nombre_comercial_emisor || parsedInvoice.razon_social_emisor;
        const supplierId = matchResult.supplierId;

        // Save learned mappings for future auto-match
        const mappingsToSave = productMappings.filter(m => m.inventoryProductId);
        if (supplierId && mappingsToSave.length > 0) {
          for (const m of mappingsToSave) {
            await supabase
              .from('supplier_product_mappings')
              .upsert({
                supplier_id: supplierId,
                supplier_description: m.sriDescription,
                product_id: m.inventoryProductId,
                product_name: m.inventoryProductName,
                conversion_factor: m.conversionFactor || 1,
                conversion_note: m.conversionNote || '',
                updated_at: new Date().toISOString(),
              }, { onConflict: 'supplier_id,supplier_description' });
          }
        }

        const itemCount = parsedInvoice.productos.length;
        const sumItems = parsedInvoice.productos.reduce((s: number, p: SRIProduct) => s + p.precio_total, 0);
        const oficialTotal = parsedInvoice.valor_total;
        const diff = Math.round((oficialTotal - sumItems) * 100) / 100;

        const entries = parsedInvoice.productos.map((p: SRIProduct, idx: number) => {
          const adjustedValue = idx === itemCount - 1
            ? Math.round((p.precio_total + diff) * 100) / 100
            : p.precio_total;

          const packMatch = p.descripcion.match(/(?:^|\s|PET|BOT|CAN|BLS|BID|BLS|PACK)\s*[Xx]\s*(\d+)(?:\s|$)/);
          const detectedUnitsPerBox = packMatch ? parseInt(packMatch[1], 10) : 1;
          const boxesOrPacks = p.cantidad;

          const mapping = productMappings[idx];
          const linkedProductId = mapping?.inventoryProductId || null;
          const linkedProductName = mapping?.inventoryProductName || '';
          const convFactor = (mapping?.conversionFactor && mapping.conversionFactor > 0) ? mapping.conversionFactor : 1;
          // total_units: if conversion factor set, apply it; otherwise use pack detection
          const totalUnits = convFactor !== 1
            ? parseFloat((p.cantidad * convFactor).toFixed(4))
            : (detectedUnitsPerBox > 1 ? p.cantidad * detectedUnitsPerBox : p.cantidad);

          return {
            product_id: linkedProductId,
            product_name: linkedProductId ? linkedProductName : p.descripcion,
            category: 'importado-sri',
            boxes_or_packs: detectedUnitsPerBox > 1 ? boxesOrPacks : 0,
            units_per_box: detectedUnitsPerBox,
            total_units: totalUnits,
            iva_percentage: p.iva_porcentaje,
            supplier: supplierName,
            supplier_id: supplierId,
            supplier_ruc: parsedInvoice.ruc_emisor || null,
            invoice_number: parsedInvoice.numero_factura,
            invoice_value: adjustedValue,
            invoice_total_oficial: oficialTotal,
            ice_valor: p.ice_valor,
            irbpnr_valor: p.irbpnr_valor,
            otros_impuestos_valor: p.otros_impuestos_valor,
            price_pv: 0,
            price_pv_sta: 0,
            price_wholesale: 0,
            price_special: 0,
            invoice_xml_url: xmlUrl,
            invoice_pdf_url: pdfUrl,
            entry_date: parsedInvoice.fecha_emision,
            user_name: 'SRI Import',
            warehouse_stock_before: 0,
            exhibition_stock_before: 0,
            warehouse_stock_after: 0,
            exhibition_stock_after: 0,
            payment_status: 'pending',
            entry_type: 'sri_imported',
          };
        });

        const { error: insertErr } = await supabase.from('product_entries').insert(entries);
        if (insertErr) throw insertErr;
        setSavedCount(entries.length);
      }

      setStep('done');
    } catch (err: any) {
      setError(err.message || 'Error al guardar la factura');
      setStep('preview');
    } finally {
      setSaving(false);
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-');
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${d} ${months[parseInt(m) - 1]} ${y}`;
  };

  const mappedCount = productMappings.filter(m => m.inventoryProductId).length;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center">
              <FileText className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Importar Factura del SRI</h2>
              <p className="text-xs text-gray-500">Cargue el archivo XML descargado del portal SRI</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {step === 'upload' && (
            <div className="space-y-5">
              {error && (
                <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-xl">
                  <AlertCircle className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              )}

              <div
                className="border-2 border-dashed border-blue-300 rounded-2xl p-10 flex flex-col items-center justify-center gap-4 cursor-pointer hover:border-blue-500 hover:bg-blue-50 transition-all"
                onClick={() => xmlInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
              >
                <div className="w-16 h-16 bg-blue-100 rounded-2xl flex items-center justify-center">
                  <Upload className="w-8 h-8 text-blue-600" />
                </div>
                <div className="text-center">
                  <p className="text-lg font-semibold text-gray-800">Seleccionar archivo XML</p>
                  <p className="text-sm text-gray-500 mt-1">Arrastre aqui o haga clic para buscar</p>
                  <p className="text-xs text-gray-400 mt-2">Formato: <span className="font-mono bg-gray-100 px-1.5 py-0.5 rounded">.xml</span> — Factura electronica del SRI</p>
                </div>
              </div>
              <input
                ref={xmlInputRef}
                type="file"
                accept=".xml,.XML,application/xml,text/xml,text/plain"
                className="hidden"
                onChange={(e) => { if (e.target.files?.[0]) handleXmlFile(e.target.files[0]); }}
              />

              <div className="bg-gray-50 rounded-xl p-4 text-sm text-gray-600 space-y-1.5">
                <p className="font-semibold text-gray-700 mb-2">Como obtener el XML del SRI:</p>
                <p>1. Ingrese al portal SRI (sri.gob.ec) con su RUC y clave</p>
                <p>2. Vaya a <strong>Servicios en Linea &rarr; Consulta de Comprobantes</strong></p>
                <p>3. Busque la factura y descargue el archivo XML autorizado</p>
              </div>
            </div>
          )}

          {(step === 'preview' || step === 'saving') && parsedInvoice && matchResult && (
            <div className="space-y-5">
              {error && (
                <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-xl">
                  <AlertCircle className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              )}

              <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-xl">
                <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                <p className="text-sm text-green-700 font-medium">Archivo XML procesado correctamente</p>
              </div>

              {matchResult.mode === 'update' ? (
                <div className="flex items-start gap-3 p-4 bg-red-50 border-2 border-red-400 rounded-xl">
                  <div className="w-8 h-8 bg-red-600 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                    <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
                  </div>
                  <div>
                    <p className="text-base font-black text-red-800">Esta factura ya fue importada — no reimportar</p>
                    <p className="text-sm text-red-700 mt-1">
                      Se encontraron <strong>{matchResult.matchedEntryIds.length}</strong> producto(s) ya registrados con el numero <span className="font-mono font-black bg-red-100 px-1 rounded">{matchResult.matchedInvoiceNumber}</span>. Si vuelves a importar solo actualizas los archivos XML/PDF, no duplica los productos.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3 p-4 bg-blue-50 border border-blue-200 rounded-xl">
                  <PlusCircle className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-blue-800">Nueva factura</p>
                    <p className="text-sm text-blue-700 mt-0.5">
                      No existe esta factura en el sistema. Se registraran <strong>{parsedInvoice.productos.length}</strong> producto(s) como nuevas entradas de inventario.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Proveedor</p>
                  <div className="space-y-2">
                    <div className="flex items-start gap-2">
                      <Building className="w-4 h-4 text-gray-500 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-sm font-bold text-gray-900">{parsedInvoice.razon_social_emisor}</p>
                        {parsedInvoice.nombre_comercial_emisor && parsedInvoice.nombre_comercial_emisor !== parsedInvoice.razon_social_emisor && (
                          <p className="text-xs text-gray-500">{parsedInvoice.nombre_comercial_emisor}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Hash className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <span className="text-sm text-gray-600 font-mono">RUC: {parsedInvoice.ruc_emisor}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Datos de la Factura</p>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <span className="text-sm font-mono font-bold text-gray-900">{parsedInvoice.numero_factura}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <span className="text-sm text-gray-600">{formatDate(parsedInvoice.fecha_emision)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <DollarSign className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <span className="text-sm font-bold text-gray-900">${parsedInvoice.valor_total.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {(() => {
                const totalIce = parsedInvoice.productos.reduce((s, p) => s + (p.ice_valor || 0), 0);
                const totalIrbpnr = parsedInvoice.productos.reduce((s, p) => s + (p.irbpnr_valor || 0), 0);
                return (
                  <>
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                      <div className="grid grid-cols-4 gap-3 text-center">
                        <div>
                          <p className="text-xs text-blue-600">Subtotal 0%</p>
                          <p className="text-sm font-bold text-blue-900">${parsedInvoice.subtotal_iva0.toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-blue-600">Subtotal IVA</p>
                          <p className="text-sm font-bold text-blue-900">${(parsedInvoice.subtotal_iva15 + parsedInvoice.subtotal_iva12).toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-blue-600">IVA</p>
                          <p className="text-sm font-bold text-blue-900">${parsedInvoice.iva_valor_total.toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-blue-600">Total Descuento</p>
                          <p className="text-sm font-bold text-blue-900">${parsedInvoice.total_descuento.toFixed(2)}</p>
                        </div>
                      </div>
                    </div>

                    {(totalIce > 0 || totalIrbpnr > 0) && (
                      <div className="bg-amber-50 border border-amber-300 rounded-xl p-4">
                        <p className="text-xs font-bold text-amber-800 uppercase tracking-wide mb-3">Impuestos Adicionales en esta Factura</p>
                        <div className="grid grid-cols-2 gap-4">
                          {totalIce > 0 && (
                            <div className="bg-white border border-amber-200 rounded-lg p-3 text-center">
                              <p className="text-xs font-semibold text-amber-700">ICE (Consumos Especiales)</p>
                              <p className="text-xl font-black text-amber-600">${totalIce.toFixed(2)}</p>
                              <p className="text-xs text-amber-500 mt-1">Encarece el costo de compra</p>
                            </div>
                          )}
                          {totalIrbpnr > 0 && (
                            <div className="bg-white border border-amber-200 rounded-lg p-3 text-center">
                              <p className="text-xs font-semibold text-amber-700">IRBPNR (Bot. Plasticas)</p>
                              <p className="text-xl font-black text-amber-600">${totalIrbpnr.toFixed(2)}</p>
                              <p className="text-xs text-amber-500 mt-1">Encarece el costo de compra</p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              {/* Product mapping section — only for new invoices */}
              {matchResult.mode === 'create' && productMappings.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedProducts(!expandedProducts)}
                    className="w-full flex items-center justify-between p-3 bg-gray-50 border border-gray-200 rounded-xl hover:bg-gray-100 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Package className="w-4 h-4 text-gray-600" />
                      <span className="text-sm font-semibold text-gray-800">{parsedInvoice.productos.length} producto(s)</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold flex items-center gap-1">
                        <Link className="w-3 h-3" />
                        {mappedCount}/{parsedInvoice.productos.length} enlazados
                      </span>
                      {autoMatchedCount > 0 && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold flex items-center gap-1">
                          <BookOpen className="w-3 h-3" />
                          {autoMatchedCount} reconocidos
                        </span>
                      )}
                    </div>
                    {expandedProducts ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
                  </button>

                  {expandedProducts && (
                    <div className="mt-2 border border-gray-200 rounded-xl overflow-hidden">
                      {autoMatchedCount > 0 && (
                        <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-100 flex items-center gap-2">
                          <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                          <p className="text-xs text-emerald-700">
                            <strong>{autoMatchedCount} de {parsedInvoice.productos.length} producto(s)</strong> reconocidos automaticamente en el inventario. Verifica los enlaces y corrige si es necesario.
                          </p>
                        </div>
                      )}
                      <div className="divide-y divide-gray-100">
                        {parsedInvoice.productos.map((p, idx) => {
                          const mapping = productMappings[idx];
                          const hasExtra = (p.ice_valor || 0) > 0 || (p.irbpnr_valor || 0) > 0;
                          const isLinked = !!mapping?.inventoryProductId;
                          const filtered = getFilteredProducts(idx);

                          return (
                            <div key={idx} className={`p-3 ${hasExtra ? 'bg-amber-50' : 'bg-white'}`}>
                              <div className="flex items-start gap-3">
                                {/* Left: SRI description + amounts */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start gap-1.5">
                                    {hasExtra && <span className="mt-1 flex-shrink-0 w-2 h-2 rounded-full bg-amber-500" />}
                                    <p className="text-sm font-medium text-gray-800 leading-snug">{p.descripcion}</p>
                                  </div>
                                  <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                                    <span>Cant: <strong>{p.cantidad}</strong></span>
                                    <span>P.Unit: <strong>${p.precio_unitario.toFixed(4)}</strong></span>
                                    <span>Total: <strong className="text-gray-700">${p.precio_total.toFixed(2)}</strong></span>
                                    {p.iva_porcentaje > 0 && <span className="bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded font-semibold">{p.iva_porcentaje}%</span>}
                                  </div>
                                </div>

                                {/* Right: inventory product linker */}
                                <div className="w-64 flex-shrink-0 relative">
                                  {isLinked ? (
                                    <div className="space-y-1.5">
                                      <div className="flex items-center gap-1.5">
                                        <div className="flex-1 flex items-center gap-1.5 px-2.5 py-2 bg-emerald-50 border border-emerald-300 rounded-lg min-w-0">
                                          <CheckCircle className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                                          <span className="text-xs font-semibold text-emerald-800 truncate">{mapping.inventoryProductName}</span>
                                          {mapping.autoMatched && (
                                            <span className="text-xs text-emerald-600 flex-shrink-0 font-medium" title="Reconocido automaticamente">✓</span>
                                          )}
                                        </div>
                                        <button
                                          onClick={() => setMapping(idx, null)}
                                          className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0"
                                          title="Quitar enlace"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                      {/* Conversion factor row */}
                                      <div className="flex items-center gap-1.5 px-1">
                                        <span className="text-xs text-gray-500 flex-shrink-0">1 unidad proveedor =</span>
                                        <input
                                          type="number"
                                          min="0.0001"
                                          step="0.01"
                                          value={mapping.conversionFactor === 1 && !mapping.conversionNote ? '' : mapping.conversionFactor}
                                          placeholder="1"
                                          onChange={e => {
                                            const val = parseFloat(e.target.value) || 1;
                                            setConversion(idx, val, mapping.conversionNote);
                                          }}
                                          className="w-16 text-xs text-center border border-gray-300 rounded px-1.5 py-1 focus:ring-2 focus:ring-blue-400 focus:border-blue-400"
                                        />
                                        <span className="text-xs text-gray-500 flex-shrink-0">uds. inv.</span>
                                      </div>
                                      {(mapping.conversionFactor !== 1 || mapping.conversionNote) && (
                                        <input
                                          type="text"
                                          value={mapping.conversionNote}
                                          placeholder="Nota ej: 2.27 kg = 5 lbs"
                                          onChange={e => setConversion(idx, mapping.conversionFactor, e.target.value)}
                                          className="w-full text-xs border border-gray-200 rounded px-2 py-1 focus:ring-1 focus:ring-blue-400 text-gray-600"
                                        />
                                      )}
                                      {mapping.conversionFactor !== 1 && (
                                        <p className="text-xs text-blue-600 font-medium px-1">
                                          {p.cantidad} × {mapping.conversionFactor} = <strong>{parseFloat((p.cantidad * mapping.conversionFactor).toFixed(4))} uds. en inventario</strong>
                                        </p>
                                      )}
                                    </div>
                                  ) : (
                                    <div>
                                      <div className="relative">
                                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                                        <input
                                          type="text"
                                          value={searchQueries[idx] || ''}
                                          onChange={e => {
                                            setSearchQueries(prev => ({ ...prev, [idx]: e.target.value }));
                                            setOpenDropdown(idx);
                                          }}
                                          onFocus={() => setOpenDropdown(idx)}
                                          placeholder="Buscar en inventario..."
                                          className="w-full pl-7 pr-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400"
                                        />
                                      </div>
                                      {openDropdown === idx && filtered.length > 0 && (
                                        <div className="absolute right-0 mt-1 w-64 bg-white border border-gray-200 rounded-xl shadow-xl z-30 max-h-52 overflow-y-auto">
                                          <div className="py-1">
                                            <button
                                              onClick={() => { setMapping(idx, null); setOpenDropdown(null); }}
                                              className="w-full text-left px-3 py-2 text-xs text-gray-400 hover:bg-gray-50 italic"
                                            >
                                              Sin enlace (guardar sin vincular)
                                            </button>
                                            {filtered.map(prod => (
                                              <button
                                                key={prod.id}
                                                onClick={() => { setMapping(idx, prod); setSearchQueries(prev => ({ ...prev, [idx]: '' })); }}
                                                className="w-full text-left px-3 py-2.5 hover:bg-blue-50 border-t border-gray-50 transition-colors"
                                              >
                                                <p className="text-xs font-semibold text-gray-800 leading-tight">{prod.name}</p>
                                                <p className="text-xs text-gray-400 font-mono mt-0.5">{prod.sku || prod.barcode || ''}</p>
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Fallback table for update mode */}
              {matchResult.mode === 'update' && (
                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedProducts(!expandedProducts)}
                    className="w-full flex items-center justify-between p-3 bg-gray-50 border border-gray-200 rounded-xl hover:bg-gray-100 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Package className="w-4 h-4 text-gray-600" />
                      <span className="text-sm font-semibold text-gray-800">{parsedInvoice.productos.length} producto(s)</span>
                    </div>
                    {expandedProducts ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
                  </button>
                  {expandedProducts && (
                    <div className="mt-2 border border-gray-200 rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50">
                            <tr>
                              <th className="text-left px-3 py-2 text-xs font-semibold text-gray-500">Descripcion</th>
                              <th className="text-right px-3 py-2 text-xs font-semibold text-gray-500">Cant.</th>
                              <th className="text-right px-3 py-2 text-xs font-semibold text-gray-500">P. Unit.</th>
                              <th className="text-right px-3 py-2 text-xs font-semibold text-gray-500">IVA</th>
                              <th className="text-right px-3 py-2 text-xs font-semibold text-amber-600">ICE</th>
                              <th className="text-right px-3 py-2 text-xs font-semibold text-amber-600">IRBPNR</th>
                              <th className="text-right px-3 py-2 text-xs font-semibold text-gray-500">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {parsedInvoice.productos.map((p, idx) => {
                              const hasExtra = (p.ice_valor || 0) > 0 || (p.irbpnr_valor || 0) > 0;
                              return (
                                <tr key={idx} className={hasExtra ? 'bg-amber-50 hover:bg-amber-100' : 'hover:bg-gray-50'}>
                                  <td className="px-3 py-2 text-gray-800 font-medium max-w-[200px]">
                                    <div className="flex items-start gap-1.5">
                                      {hasExtra && <span className="mt-0.5 flex-shrink-0 w-2 h-2 rounded-full bg-amber-500" />}
                                      <span className="line-clamp-2">{p.descripcion}</span>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2 text-right text-gray-700">{p.cantidad}</td>
                                  <td className="px-3 py-2 text-right text-gray-700">${p.precio_unitario.toFixed(4)}</td>
                                  <td className="px-3 py-2 text-right">
                                    {p.iva_porcentaje > 0 ? (
                                      <span className="text-xs bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded">{p.iva_porcentaje}%</span>
                                    ) : <span className="text-xs text-gray-400">0%</span>}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    {(p.ice_valor || 0) > 0 ? (
                                      <span className="text-xs font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">${p.ice_valor.toFixed(2)}</span>
                                    ) : <span className="text-xs text-gray-300">-</span>}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    {(p.irbpnr_valor || 0) > 0 ? (
                                      <span className="text-xs font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">${p.irbpnr_valor.toFixed(2)}</span>
                                    ) : <span className="text-xs text-gray-300">-</span>}
                                  </td>
                                  <td className="px-3 py-2 text-right font-semibold text-gray-900">${p.precio_total.toFixed(2)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot className="bg-gray-50 border-t-2 border-gray-200">
                            <tr>
                              <td colSpan={6} className="px-3 py-2 text-right text-sm font-bold text-gray-700">VALOR TOTAL</td>
                              <td className="px-3 py-2 text-right text-sm font-bold text-green-700">${parsedInvoice.valor_total.toFixed(2)}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="border border-gray-200 rounded-xl p-4 space-y-3">
                <p className="text-sm font-semibold text-gray-700">Adjuntar PDF de la factura (opcional)</p>
                {pdfFile ? (
                  <div className="flex items-center justify-between p-3 bg-green-50 border border-green-200 rounded-lg">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-600" />
                      <span className="text-sm text-green-700 font-medium">{pdfFile.name}</span>
                    </div>
                    <button onClick={() => setPdfFile(null)} className="text-gray-400 hover:text-red-500">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => pdfInputRef.current?.click()}
                    className="w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed border-gray-300 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-colors text-sm text-gray-500"
                  >
                    <Upload className="w-4 h-4" />
                    Seleccionar PDF
                  </button>
                )}
                <input ref={pdfInputRef} type="file" accept=".pdf,application/pdf" className="hidden" onChange={(e) => { if (e.target.files?.[0]) setPdfFile(e.target.files[0]); }} />
              </div>
            </div>
          )}

          {step === 'saving' && (
            <div className="flex flex-col items-center justify-center py-10 gap-4">
              <Loader className="w-12 h-12 text-blue-600 animate-spin" />
              <p className="text-lg font-semibold text-gray-700">Guardando factura...</p>
              <p className="text-sm text-gray-500">Por favor espere</p>
            </div>
          )}

          {step === 'done' && (
            <div className="flex flex-col items-center justify-center py-10 gap-4">
              <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center">
                <CheckCircle className="w-10 h-10 text-green-600" />
              </div>
              <div className="text-center">
                <p className="text-xl font-bold text-gray-900">
                  {matchResult?.mode === 'update' ? 'Factura actualizada' : 'Factura importada'}
                </p>
                <p className="text-sm text-gray-500 mt-1">
                  {matchResult?.mode === 'update'
                    ? `${savedCount} registro(s) actualizados con los archivos del SRI`
                    : `${savedCount} producto(s) registrados en Facturas de Ingresos`}
                </p>
                {matchResult?.mode === 'create' && mappedCount > 0 && (
                  <p className="text-xs text-emerald-600 mt-1.5 font-medium">
                    {mappedCount} enlace(s) guardados — el sistema los reconocera automaticamente la proxima vez.
                  </p>
                )}
                {parsedInvoice && (
                  <p className="text-sm text-gray-600 mt-2">
                    <strong>{parsedInvoice.razon_social_emisor}</strong> — {parsedInvoice.numero_factura}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
          {step === 'upload' && (
            <button onClick={onClose} className="px-5 py-2.5 border border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 font-medium text-sm transition-colors">
              Cancelar
            </button>
          )}
          {step === 'preview' && (
            <>
              <button
                onClick={() => { setStep('upload'); setParsedInvoice(null); setXmlFile(null); setError(null); setMatchResult(null); setProductMappings([]); }}
                className="px-5 py-2.5 border border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 font-medium text-sm transition-colors"
              >
                Cambiar archivo
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                {saving ? <Loader className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                {matchResult?.mode === 'update' ? 'Actualizar Factura' : 'Guardar Factura'}
              </button>
            </>
          )}
          {step === 'done' && (
            <>
              <button
                onClick={() => { setStep('upload'); setParsedInvoice(null); setXmlFile(null); setPdfFile(null); setError(null); setMatchResult(null); setProductMappings([]); }}
                className="px-5 py-2.5 border border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 font-medium text-sm transition-colors"
              >
                Importar otra
              </button>
              <button
                onClick={() => { onImported(); onClose(); }}
                className="px-6 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl font-semibold text-sm transition-colors"
              >
                Ver facturas
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
