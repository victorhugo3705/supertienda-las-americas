import { useState, useEffect } from 'react';
import { Upload, X, CheckCircle, AlertCircle, Loader, Trash2, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface ImportInventoryCSVProps {
  onClose: () => void;
  onComplete: () => void;
}

interface ImportStats {
  total: number;
  processed: number;
  successful: number;
  failed: number;
  errors: string[];
}

interface ZeroStockProduct {
  id: string;
  name: string;
  sku: string | null;
  updated_at: string;
  months_inactive: number;
}

export default function ImportInventoryCSV({ onClose, onComplete }: ImportInventoryCSVProps) {
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [stats, setStats] = useState<ImportStats>({ total: 0, processed: 0, successful: 0, failed: 0, errors: [] });
  const [completed, setCompleted] = useState(false);

  // Zero-stock products review state
  const [zeroStockProducts, setZeroStockProducts] = useState<ZeroStockProduct[]>([]);
  const [showZeroStockReview, setShowZeroStockReview] = useState(false);
  const [selectedForDeletion, setSelectedForDeletion] = useState<Set<string>>(new Set());
  const [deletingZeroStock, setDeletingZeroStock] = useState(false);
  const [zeroStockDeleted, setZeroStockDeleted] = useState(0);

  const handleClose = () => {
    if (importing && !completed) {
      if (confirm('¿Estás seguro de que quieres cancelar la importación en progreso?')) onClose();
    } else {
      onClose();
    }
  };

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => { if (e.key === 'Escape') handleClose(); };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [importing, completed]);

  const handleDeleteAllProducts = async () => {
    if (!confirm('⚠️ ADVERTENCIA: Esta acción eliminará TODOS los productos del inventario. Esta acción NO se puede deshacer.\n\n¿Estás completamente seguro de que deseas continuar?')) return;
    if (!confirm('Confirma nuevamente: ¿Eliminar TODOS los productos del inventario?')) return;

    setDeleting(true);
    setStats({ total: 1, processed: 0, successful: 0, failed: 0, errors: [] });

    try {
      const { data, error } = await supabase.rpc('delete_all_products');

      if (error) throw error;

      const result = data as { deleted_products: number; deleted_entries: number; deleted_sale_items: number };
      setStats({ total: 1, processed: 1, successful: result.deleted_products, failed: 0, errors: [] });

      alert(`Eliminados exitosamente:\n- ${result.deleted_products} productos\n- ${result.deleted_entries} entradas de productos\n- ${result.deleted_sale_items} items de ventas\n\nAhora puedes importar el nuevo archivo CSV.`);
      onComplete();
      onClose();
    } catch (error: any) {
      console.error('Error deleting all products:', error);
      alert(`Error al eliminar los productos: ${error.message || 'Error desconocido'}`);
    } finally {
      setDeleting(false);
    }
  };

  const checkZeroStockProducts = async (): Promise<ZeroStockProduct[]> => {
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const { data } = await supabase
      .from('products')
      .select('id, name, sku, stock_exhibition, stock_warehouse, updated_at')
      .eq('active', true)
      .lte('updated_at', threeMonthsAgo.toISOString());

    if (!data) return [];

    return data
      .filter(p => (Number(p.stock_exhibition) || 0) + (Number(p.stock_warehouse) || 0) === 0)
      .map(p => {
        const updatedAt = new Date(p.updated_at);
        const months = Math.floor((Date.now() - updatedAt.getTime()) / (1000 * 60 * 60 * 24 * 30));
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          updated_at: p.updated_at,
          months_inactive: months,
        };
      })
      .sort((a, b) => b.months_inactive - a.months_inactive);
  };

  const handleDeleteSelectedZeroStock = async () => {
    if (selectedForDeletion.size === 0) return;
    setDeletingZeroStock(true);
    try {
      const ids = Array.from(selectedForDeletion);
      await supabase.from('products').update({ active: false }).in('id', ids);
      setZeroStockDeleted(ids.length);
      setShowZeroStockReview(false);
      setSelectedForDeletion(new Set());
    } catch (error: any) {
      alert(`Error al desactivar productos: ${error.message}`);
    } finally {
      setDeletingZeroStock(false);
    }
  };

  const parseCSVLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') { inQuotes = !inQuotes; }
      else if (char === ',' && !inQuotes) { result.push(current.trim()); current = ''; }
      else { current += char; }
    }
    result.push(current.trim());
    return result;
  };

  const processCSV = async (file: File) => {
    setImporting(true);
    setCompleted(false);

    const reader = new FileReader();
    reader.onerror = () => { alert('Error al leer el archivo.'); setImporting(false); };

    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        if (!text?.trim()) { alert('El archivo está vacío'); setImporting(false); return; }

        const lines = text.split('\n').filter(l => l.trim());
        if (lines.length === 0) { alert('El archivo CSV está vacío'); setImporting(false); return; }

        const headers = parseCSVLine(lines[0]);
        const dataLines = lines.slice(1);

        setStats({ total: dataLines.length, processed: 0, successful: 0, failed: 0, errors: [] });

        // Load categories
        const { data: categories } = await supabase.from('categories').select('id, name');
        const categoryMap = new Map(categories?.map(cat => [cat.name.toLowerCase(), cat.id]) || []);

        // Extract unique suppliers (col I = index 8)
        const suppliersInCSV = new Set<string>();
        for (const line of dataLines) {
          try {
            const values = parseCSVLine(line);
            const rowData: any = {};
            headers.forEach((h, i) => { rowData[h.trim()] = values[i]; });
            const supplierName = (
              rowData['Proveedor'] || rowData['PROVEEDOR'] || rowData['proveedor'] || values[8] || ''
            ).trim();
            if (supplierName && supplierName !== 'SIN PROVEEDOR' && supplierName.length > 0)
              suppliersInCSV.add(supplierName);
          } catch { /* skip */ }
        }

        // Sync suppliers
        let newSuppliersCount = 0;
        if (suppliersInCSV.size > 0) {
          const { data: existingSuppliers } = await supabase.from('suppliers').select('id, name');
          const existingNames = new Set(existingSuppliers?.map(s => s.name.toUpperCase()) || []);
          const toInsert = Array.from(suppliersInCSV)
            .filter(n => !existingNames.has(n.toUpperCase()))
            .map((name, i) => ({ name, ruc: `9999999${String(Date.now() + i).slice(-6)}`, phone: '', email: '', address: '', notes: 'Importado automáticamente desde CSV' }));
          if (toInsert.length > 0) {
            const { error } = await supabase.from('suppliers').insert(toInsert);
            if (!error) newSuppliersCount = toInsert.length;
          }
        }

        // Get all existing SKUs
        const { data: existingProducts } = await supabase.from('products').select('id, sku');
        const existingSkuMap = new Map(existingProducts?.map(p => [p.sku, p.id]) || []);

        // Get supplier id map
        const { data: allSuppliers } = await supabase.from('suppliers').select('id, name');
        const supplierIdMap = new Map(allSuppliers?.map(s => [s.name.toUpperCase(), s.id]) || []);

        const batchSize = 50;
        let processed = 0, successful = 0, failed = 0;
        const errors: string[] = [];

        for (let i = 0; i < dataLines.length; i += batchSize) {
          await new Promise(r => setTimeout(r, 0));
          const batch = dataLines.slice(i, i + batchSize);
          const toInsert: any[] = [];
          const toUpdate: any[] = [];

          for (const line of batch) {
            try {
              const values = parseCSVLine(line);

              // ── Column mapping for new CSV format (positional, 0-indexed) ──
              // 0: Descripcion
              // 1: Cantidad   → stock actual en unidades
              // 2: Medida     → ignorada
              // 3: IVA        → '*' = 15% IVA
              // 4: PV         → precio de venta unitario (directo)
              // 5: MAYOR      → precio mayorista
              // 6: ESPECIAL   → precio especial
              // 7: VALOR UNI  → costo unitario (directo)
              // 8: Proveedor
              // 9+: Barra(s)  → puede tener múltiples valores separados por coma
              //                  sin comillas en el CSV, así que todo lo de índice 9
              //                  en adelante se une y limpia

              // Use header map for named columns, fall back to positional
              const rowData: any = {};
              headers.forEach((h, idx) => { rowData[h.trim()] = values[idx]; });

              const descripcion = (
                rowData['Descripcion'] || rowData['DESCRIPCION'] || rowData['descripcion'] || values[0] || ''
              ).trim();
              if (!descripcion) { processed++; failed++; continue; }

              const cantidad = Math.max(0, parseFloat(
                rowData['Cantidad'] || rowData['CANTIDAD'] || values[1] || '0'
              ) || 0);

              const iva = (rowData['IVA'] || rowData['iva'] || values[3] || '').trim();
              const hasIva = iva === '*';

              const pv = parseFloat(
                rowData['PV'] || rowData['PV.STA'] || rowData['CONTADO'] || values[4] || '0'
              ) || 0;

              const mayorista = parseFloat(rowData['MAYOR'] || rowData['MAYORISTA'] || values[5] || '0') || 0;
              const especial = parseFloat(rowData['ESPECIAL'] || values[6] || '0') || 0;

              const valorUni = parseFloat(
                rowData['VALOR UNI'] || rowData['VALOR/USD'] || rowData['Costo C.'] || values[7] || '0'
              ) || 0;

              // Old format: VALOR/USD was total ÷ quantity; new format: already per unit
              const isOldFormat = headers.some(h => h.trim() === 'VALOR/USD') && !headers.some(h => h.trim() === 'VALOR UNI');
              const unitCost = isOldFormat && cantidad > 0 ? valorUni / cantidad : valorUni;

              const proveedor = (
                rowData['Proveedor'] || rowData['PROVEEDOR'] || rowData['proveedor'] || values[8] || ''
              ).trim();

              // Barra(s) column may contain multiple comma-separated barcodes without quotes.
              // The CSV parser will have split them into values[9], values[10], etc.
              // Find the index of the Barra(s) header and collect all remaining values from there.
              const barraHeaderIdx = headers.findIndex(h =>
                ['barra(s)', 'barras', 'codigo de barra(s)', 'codigo de barras', 'barra'].includes(h.trim().toLowerCase())
              );
              const barraStartIdx = barraHeaderIdx >= 0 ? barraHeaderIdx : 9;
              const rawBarcodes = values.slice(barraStartIdx).join(',');
              // Clean: split by comma, strip spaces, filter empty/non-numeric-looking, deduplicate
              const barcodeList = Array.from(new Set(
                rawBarcodes.split(',').map(b => b.trim()).filter(b => b.length > 0)
              ));
              // Use first barcode as the main barcode field; store all as comma-separated
              const codigoBarras = barcodeList.join(', ');
              const primaryBarcode = barcodeList[0] || '';

              // SKU: use first barcode as SKU (no explicit Codigo column in new format)
              const codigo = (
                rowData['Codigo'] || rowData['CODIGO'] || rowData['codigo'] || ''
              ).trim() || primaryBarcode || null;

              const profitPerUnit = pv - unitCost;
              // Use absolute value of quantity for profit calc (negative quantities = no stock)
              const totalPotentialProfit = profitPerUnit * cantidad;

              const supplierName = proveedor && proveedor !== 'SIN PROVEEDOR' ? proveedor : null;
              const supplierId = supplierName ? (supplierIdMap.get(supplierName.toUpperCase()) || null) : null;

              const productData: any = {
                name: descripcion,
                description: descripcion,
                sku: codigo || null,
                barcode: codigoBarras || null,
                category_id: null,
                // Put stock in exhibition so it shows correctly in the Inventario - Exhibición view
                stock_exhibition: cantidad,
                stock_warehouse: 0,
                min_stock: 0,
                price: pv,
                price_pv: pv,
                price_pv_sta: pv,
                price_wholesale: mayorista,
                price_special: especial,
                unit_cost: unitCost,
                profit_per_unit: profitPerUnit,
                total_potential_profit: totalPotentialProfit,
                expiration_date: null,
                has_iva: hasIva,
                supplier: supplierName,
                supplier_id: supplierId,
              };

              const skuKey = productData.sku;
              if (skuKey && existingSkuMap.has(skuKey)) {
                toUpdate.push({ ...productData, id: existingSkuMap.get(skuKey) });
              } else {
                toInsert.push(productData);
              }
            } catch (err: any) {
              failed++;
              errors.push(`Línea ${i + processed + 1}: ${err.message}`);
            }
          }

          if (toInsert.length > 0) {
            const { error } = await supabase.from('products').insert(toInsert);
            if (error) { failed += toInsert.length; errors.push(`Lote: ${error.message}`); }
            else successful += toInsert.length;
          }

          for (const product of toUpdate) {
            const { error } = await supabase.from('products').update(product).eq('id', product.id);
            if (error) { failed++; errors.push(`SKU ${product.sku}: ${error.message}`); }
            else successful++;
          }

          processed += batch.length;
          setStats({ total: dataLines.length, processed, successful, failed, errors: errors.slice(-20) });
          await new Promise(r => setTimeout(r, 100));
        }

        setCompleted(true);
        setImporting(false);

        // After import, check for zero-stock products > 3 months
        const zeroStock = await checkZeroStockProducts();
        if (zeroStock.length > 0) {
          setZeroStockProducts(zeroStock);
          setSelectedForDeletion(new Set(zeroStock.map(p => p.id)));
          setShowZeroStockReview(true);
        }
      } catch (error: any) {
        console.error('Error procesando CSV:', error);
        alert(`Error al procesar el archivo: ${error.message || 'Error desconocido'}`);
        setImporting(false);
        setCompleted(false);
      }
    };

    reader.readAsText(file, 'UTF-8');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.name.endsWith('.csv')) processCSV(file);
    else alert('Por favor selecciona un archivo CSV válido');
  };

  const progress = stats.total > 0 ? (stats.processed / stats.total) * 100 : 0;

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      onClick={e => { if (e.target === e.currentTarget) handleClose(); }}
    >
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto">
        <div className="p-6 border-b border-gray-200 flex justify-between items-center sticky top-0 bg-white z-10">
          <h2 className="text-xl font-bold text-gray-900">Importar Inventario desde CSV</h2>
          <button onClick={handleClose} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Initial state */}
          {!importing && !completed && !deleting && !showZeroStockReview && (
            <div className="space-y-4">
              <div className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center">
                <Upload className="w-14 h-14 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">Selecciona tu archivo CSV</h3>
                <div className="text-sm text-gray-600 mb-4 space-y-1">
                  <p>Columnas del archivo:</p>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-left mx-auto inline-block mt-2">
                    <span className="font-medium text-gray-700">A — Descripcion</span>
                    <span className="text-gray-500">Nombre del producto</span>
                    <span className="font-medium text-gray-700">B — Cantidad</span>
                    <span className="text-gray-500">Stock exhibicion (unidades)</span>
                    <span className="font-medium text-gray-700">C — Medida</span>
                    <span className="text-gray-500">Unidad (UN, KG, etc.)</span>
                    <span className="font-medium text-gray-700">D — IVA</span>
                    <span className="text-gray-500">"*" = 15% IVA, vacío = sin IVA</span>
                    <span className="font-medium text-gray-700">E — PV</span>
                    <span className="text-gray-500">Precio de venta unitario</span>
                    <span className="font-medium text-gray-700">F — MAYOR</span>
                    <span className="text-gray-500">Precio mayorista</span>
                    <span className="font-medium text-gray-700">G — ESPECIAL</span>
                    <span className="text-gray-500">Precio especial</span>
                    <span className="font-medium text-gray-700">H — VALOR UNI</span>
                    <span className="text-gray-500">Costo unitario (directo)</span>
                    <span className="font-medium text-gray-700">I — Proveedor</span>
                    <span className="text-gray-500">Nombre del proveedor</span>
                    <span className="font-medium text-gray-700">J — Barra(s)</span>
                    <span className="text-gray-500">Código de barras</span>
                  </div>
                </div>
                <p className="text-xs text-blue-600 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 mb-5 inline-block">
                  Los valores de PV y VALOR UNI son <strong>directamente el precio por unidad</strong> — ya no se divide entre cantidad
                </p>
                <div className="flex gap-3 justify-center">
                  <label className="inline-flex items-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer transition-colors font-semibold">
                    <input type="file" accept=".csv" onChange={handleFileChange} className="hidden" />
                    Seleccionar Archivo
                  </label>
                  <button
                    onClick={handleDeleteAllProducts}
                    className="inline-flex items-center px-6 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-semibold"
                  >
                    <Trash2 className="w-5 h-5 mr-2" />
                    Eliminar Todos los Productos
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Deleting all */}
          {deleting && (
            <div className="space-y-4">
              <div className="flex items-center justify-center mb-4">
                <Loader className="w-8 h-8 text-red-600 animate-spin" />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-sm text-gray-600">
                  <span>Eliminando productos</span>
                  <span>{stats.processed} / {stats.total} ({progress.toFixed(1)}%)</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-4 overflow-hidden">
                  <div className="bg-red-600 h-full transition-all duration-300" style={{ width: `${progress}%` }} />
                </div>
              </div>
            </div>
          )}

          {/* Importing progress */}
          {importing && (
            <div className="space-y-4">
              <div className="flex items-center justify-center mb-4">
                <Loader className="w-8 h-8 text-blue-600 animate-spin" />
                <span className="ml-3 text-gray-600 font-medium">Importando productos...</span>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-sm text-gray-600">
                  <span>Progreso</span>
                  <span>{stats.processed} / {stats.total} ({progress.toFixed(1)}%)</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-4 overflow-hidden">
                  <div className="bg-blue-600 h-full transition-all duration-300" style={{ width: `${progress}%` }} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
                  <p className="text-xs text-green-600 font-medium">Exitosos</p>
                  <p className="text-2xl font-bold text-green-700">{stats.successful}</p>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-center">
                  <p className="text-xs text-red-600 font-medium">Fallidos</p>
                  <p className="text-2xl font-bold text-red-700">{stats.failed}</p>
                </div>
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-center">
                  <p className="text-xs text-blue-600 font-medium">Pendientes</p>
                  <p className="text-2xl font-bold text-blue-700">{stats.total - stats.processed}</p>
                </div>
              </div>
              {stats.errors.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                  <h4 className="text-sm font-semibold text-red-800 mb-2 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" /> Ultimos errores
                  </h4>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {stats.errors.map((err, i) => <p key={i} className="text-xs text-red-600">{err}</p>)}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Zero stock review — shown after import */}
          {showZeroStockReview && !deletingZeroStock && (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-6 h-6 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-bold text-amber-900 text-lg">Productos sin stock por mas de 3 meses</h3>
                    <p className="text-sm text-amber-700 mt-1">
                      Se encontraron <strong>{zeroStockProducts.length} productos</strong> con 0 unidades que no han tenido movimiento en mas de 3 meses. Selecciona cuales desactivar (no se eliminarán del historial de ventas).
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedForDeletion.size === zeroStockProducts.length}
                    onChange={e => setSelectedForDeletion(e.target.checked ? new Set(zeroStockProducts.map(p => p.id)) : new Set())}
                    className="rounded"
                  />
                  Seleccionar todos ({zeroStockProducts.length})
                </label>
                <span className="text-sm text-gray-500">{selectedForDeletion.size} seleccionados</span>
              </div>

              <div className="border border-gray-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr>
                      <th className="w-10 px-3 py-2"></th>
                      <th className="text-left px-3 py-2 font-medium text-gray-600">Producto</th>
                      <th className="text-right px-3 py-2 font-medium text-gray-600">Meses sin stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {zeroStockProducts.map(p => (
                      <tr key={p.id} className={selectedForDeletion.has(p.id) ? 'bg-red-50' : ''}>
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={selectedForDeletion.has(p.id)}
                            onChange={e => {
                              const next = new Set(selectedForDeletion);
                              if (e.target.checked) next.add(p.id);
                              else next.delete(p.id);
                              setSelectedForDeletion(next);
                            }}
                            className="rounded"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <span className="font-medium text-gray-900">{p.name}</span>
                          {p.sku && <span className="ml-2 text-xs text-gray-400">SKU: {p.sku}</span>}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <span className={`font-bold ${p.months_inactive >= 6 ? 'text-red-600' : 'text-amber-600'}`}>
                            {p.months_inactive} meses
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={handleDeleteSelectedZeroStock}
                  disabled={selectedForDeletion.size === 0}
                  className="flex-1 px-5 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed font-semibold transition-colors"
                >
                  Desactivar {selectedForDeletion.size} producto{selectedForDeletion.size !== 1 ? 's' : ''}
                </button>
                <button
                  onClick={() => { setShowZeroStockReview(false); }}
                  className="px-5 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 font-medium transition-colors"
                >
                  Omitir
                </button>
              </div>
            </div>
          )}

          {deletingZeroStock && (
            <div className="text-center py-10">
              <Loader className="w-8 h-8 text-red-600 animate-spin mx-auto mb-3" />
              <p className="text-gray-600">Desactivando productos...</p>
            </div>
          )}

          {/* Completed */}
          {completed && !showZeroStockReview && !deletingZeroStock && (
            <div className="text-center space-y-4">
              <CheckCircle className="w-16 h-16 text-green-600 mx-auto" />
              <h3 className="text-xl font-bold text-gray-900">Importacion Completada</h3>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-center">
                  <p className="text-sm text-green-600 font-medium">Productos Importados</p>
                  <p className="text-3xl font-black text-green-700">{stats.successful}</p>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-center">
                  <p className="text-sm text-red-600 font-medium">Errores</p>
                  <p className="text-3xl font-black text-red-700">{stats.failed}</p>
                </div>
              </div>

              {zeroStockDeleted > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-center">
                  <p className="text-sm text-amber-700 font-medium">Productos sin stock desactivados</p>
                  <p className="text-2xl font-black text-amber-700">{zeroStockDeleted}</p>
                </div>
              )}

              {stats.errors.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-left">
                  <h4 className="text-sm font-semibold text-red-800 mb-2 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" /> Errores encontrados
                  </h4>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {stats.errors.map((err, i) => <p key={i} className="text-xs text-red-600">{err}</p>)}
                  </div>
                </div>
              )}

              <button
                onClick={() => { onComplete(); onClose(); }}
                className="mt-4 px-8 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-semibold"
              >
                Finalizar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
