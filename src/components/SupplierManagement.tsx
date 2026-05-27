import { useState, useEffect, useMemo } from 'react';
import { Plus, CreditCard as Edit2, Trash2, X, Search, Package, RefreshCw, Upload, AlertTriangle, TrendingDown, ChevronDown, ChevronUp, DollarSign, ShoppingCart, BarChart2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';
import ImportSuppliersCSV from './ImportSuppliersCSV';

interface Supplier {
  id: string;
  name: string;
  ruc: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  supplier_type: string | null;
  activity_type: string | null;
  obligado_contabilidad: boolean | null;
  created_at: string;
  updated_at: string;
}

interface SupplierFormData {
  name: string;
  ruc: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  supplier_type: string;
  activity_type: string;
  obligado_contabilidad: boolean;
}

interface SupplierProduct {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  stock_warehouse: number;
  stock_exhibition: number;
  price: number;
  unit_cost: number;
  categories: { name: string } | null;
}

interface PriceEntry {
  supplier_name: string;
  unit_cost: number;
  entry_date: string;
}

interface LowStockProduct {
  id: string;
  name: string;
  sku: string | null;
  stock_warehouse: number;
  stock_exhibition: number;
  supplier_name: string | null;
  supplier_id: string | null;
  unit_cost: number;
}

type ModalTab = 'products' | 'prices';

export default function SupplierManagement() {
  const { activeStore, isConsolidatedView } = useStore();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [formData, setFormData] = useState<SupplierFormData>({
    name: '', ruc: '', phone: '', email: '', address: '', notes: '',
    supplier_type: 'sociedad', activity_type: 'bienes', obligado_contabilidad: true,
  });
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [supplierProducts, setSupplierProducts] = useState<SupplierProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [modalTab, setModalTab] = useState<ModalTab>('products');

  // Price comparison state
  const [priceComparisons, setPriceComparisons] = useState<Record<string, PriceEntry[]>>({});
  const [loadingPrices, setLoadingPrices] = useState(false);

  // Low stock alerts
  const [lowStockProducts, setLowStockProducts] = useState<LowStockProduct[]>([]);
  const [loadingLowStock, setLoadingLowStock] = useState(false);
  const [expandedLowStockSupplier, setExpandedLowStockSupplier] = useState<string | null>(null);
  const LOW_STOCK_THRESHOLD = 5;

  const [syncing, setSyncing] = useState(false);
  const [showImportCSV, setShowImportCSV] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalSuppliers, setTotalSuppliers] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const ITEMS_PER_PAGE = 50;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1);
    }, 500);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    loadSuppliers();
    loadLowStockProducts();
  }, [currentPage, debouncedSearch, activeStore?.id, isConsolidatedView]);

  const loadSuppliers = async () => {
    setLoading(true);
    try {
      const from = (currentPage - 1) * ITEMS_PER_PAGE;
      const to = from + ITEMS_PER_PAGE - 1;
      let query = supabase.from('suppliers').select('*', { count: 'exact' }).order('name');
      if (debouncedSearch.trim()) {
        const s = debouncedSearch.toLowerCase();
        query = query.or(`name.ilike.%${s}%,ruc.ilike.%${debouncedSearch}%`);
      }
      query = query.range(from, to);
      const { data, error, count } = await query;
      if (error) throw error;
      setSuppliers(data || []);
      setTotalSuppliers(count || 0);
    } catch {
      setNotification({ type: 'error', message: 'Error al cargar proveedores' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setLoading(false);
    }
  };

  const loadLowStockProducts = async () => {
    setLoadingLowStock(true);
    try {
      const { data, error } = await supabase
        .from('products')
        .select('id, name, sku, stock_warehouse, stock_exhibition, unit_cost, supplier_id, suppliers(name), product_store_stock(store_id, stock_warehouse, stock_exhibition)')
        .eq('active', true)
        .order('name');
      if (error) throw error;

      const low = (data || [])
        .map((p: any) => {
          let stockWarehouse = Number(p.stock_warehouse) || 0;
          let stockExhibition = Number(p.stock_exhibition) || 0;
          // If a specific store is active, use that store's stock from product_store_stock
          if (activeStore?.id && !isConsolidatedView) {
            const storeStock = (p.product_store_stock || []).find((s: any) => s.store_id === activeStore.id);
            if (storeStock) {
              stockWarehouse = Number(storeStock.stock_warehouse) || 0;
              stockExhibition = Number(storeStock.stock_exhibition) || 0;
            }
          } else if (isConsolidatedView) {
            // Sum across all stores
            const allStoreStocks = p.product_store_stock || [];
            if (allStoreStocks.length > 0) {
              stockWarehouse = allStoreStocks.reduce((s: number, ss: any) => s + (Number(ss.stock_warehouse) || 0), 0);
              stockExhibition = allStoreStocks.reduce((s: number, ss: any) => s + (Number(ss.stock_exhibition) || 0), 0);
            }
          }
          return {
            id: p.id,
            name: p.name,
            sku: p.sku,
            stock_warehouse: stockWarehouse,
            stock_exhibition: stockExhibition,
            unit_cost: Number(p.unit_cost) || 0,
            supplier_id: p.supplier_id,
            supplier_name: p.suppliers?.name || null,
          };
        })
        .filter((p: LowStockProduct) => p.stock_warehouse + p.stock_exhibition <= LOW_STOCK_THRESHOLD);

      setLowStockProducts(low);
    } catch {
      // silently fail
    } finally {
      setLoadingLowStock(false);
    }
  };

  const loadSupplierProducts = async (supplierId: string) => {
    setLoadingProducts(true);
    try {
      const { data, error } = await supabase
        .from('products')
        .select('id, name, sku, barcode, stock_warehouse, stock_exhibition, price, unit_cost, categories(name), product_store_stock(store_id, stock_warehouse, stock_exhibition)')
        .eq('supplier_id', supplierId)
        .order('name');
      if (error) throw error;
      const mapped = (data || []).map((p: any) => {
        let stockWarehouse = Number(p.stock_warehouse) || 0;
        let stockExhibition = Number(p.stock_exhibition) || 0;
        if (activeStore?.id && !isConsolidatedView) {
          const storeStock = (p.product_store_stock || []).find((s: any) => s.store_id === activeStore.id);
          if (storeStock) {
            stockWarehouse = Number(storeStock.stock_warehouse) || 0;
            stockExhibition = Number(storeStock.stock_exhibition) || 0;
          }
        } else if (isConsolidatedView) {
          const allStoreStocks = p.product_store_stock || [];
          if (allStoreStocks.length > 0) {
            stockWarehouse = allStoreStocks.reduce((s: number, ss: any) => s + (Number(ss.stock_warehouse) || 0), 0);
            stockExhibition = allStoreStocks.reduce((s: number, ss: any) => s + (Number(ss.stock_exhibition) || 0), 0);
          }
        }
        return { ...p, stock_warehouse: stockWarehouse, stock_exhibition: stockExhibition, product_store_stock: undefined };
      });
      setSupplierProducts(mapped);
    } catch {
      alert('Error al cargar productos del proveedor');
    } finally {
      setLoadingProducts(false);
    }
  };

  const loadPriceComparisons = async (products: SupplierProduct[]) => {
    if (products.length === 0) return;
    setLoadingPrices(true);
    try {
      const productNames = products.map(p => p.name);
      // Get latest entry per product-supplier; use invoice_value/total_units as unit cost proxy
      const { data, error } = await supabase
        .from('product_entries')
        .select('product_name, supplier, invoice_value, total_units, entry_date')
        .in('product_name', productNames)
        .not('supplier', 'is', null)
        .neq('supplier', '')
        .gt('total_units', 0)
        .order('entry_date', { ascending: false });

      if (error) throw error;

      // Build map: productName -> array of {supplier_name, unit_cost, entry_date} (latest per supplier)
      const map: Record<string, PriceEntry[]> = {};
      for (const row of (data || []) as any[]) {
        const name = row.product_name;
        if (!map[name]) map[name] = [];
        const existing = map[name].find(e => e.supplier_name === row.supplier);
        if (!existing) {
          const unitCost = Number(row.invoice_value) / Number(row.total_units);
          map[name].push({
            supplier_name: row.supplier,
            unit_cost: Math.round(unitCost * 10000) / 10000,
            entry_date: row.entry_date,
          });
        }
      }
      setPriceComparisons(map);
    } catch {
      // silently fail
    } finally {
      setLoadingPrices(false);
    }
  };

  const openSupplierModal = (supplier: Supplier) => {
    setSelectedSupplier(supplier);
    setModalTab('products');
    setPriceComparisons({});
    setSupplierProducts([]);
    loadSupplierProducts(supplier.id).then(() => {});
  };

  // When products load and tab switches to prices, load comparisons
  useEffect(() => {
    if (modalTab === 'prices' && supplierProducts.length > 0 && Object.keys(priceComparisons).length === 0) {
      loadPriceComparisons(supplierProducts);
    }
  }, [modalTab, supplierProducts]);

  // Group low stock products by supplier
  const lowStockBySupplier = useMemo(() => {
    const map: Record<string, { supplier_name: string; supplier_id: string | null; products: LowStockProduct[] }> = {};
    for (const p of lowStockProducts) {
      const key = p.supplier_id || '__sin_proveedor__';
      const name = p.supplier_name || 'Sin proveedor asignado';
      if (!map[key]) map[key] = { supplier_name: name, supplier_id: p.supplier_id, products: [] };
      map[key].products.push(p);
    }
    return Object.entries(map).sort((a, b) => a[1].supplier_name.localeCompare(b[1].supplier_name));
  }, [lowStockProducts]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.ruc.trim()) {
      alert('Por favor completa los campos obligatorios (Nombre y RUC)');
      return;
    }
    try {
      if (editingSupplier) {
        const { error } = await supabase.from('suppliers').update({ ...formData, updated_at: new Date().toISOString() }).eq('id', editingSupplier.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('suppliers').insert([formData]);
        if (error) throw error;
      }
      setShowForm(false);
      setEditingSupplier(null);
      setFormData({ name: '', ruc: '', phone: '', email: '', address: '', notes: '', supplier_type: 'sociedad', activity_type: 'bienes', obligado_contabilidad: true });
      loadSuppliers();
    } catch (error: any) {
      if (error.code === '23505') alert('Ya existe un proveedor con ese RUC');
      else alert('Error al guardar el proveedor');
    }
  };

  const handleEdit = (e: React.MouseEvent, supplier: Supplier) => {
    e.preventDefault(); e.stopPropagation();
    setEditingSupplier(supplier);
    setFormData({ name: supplier.name, ruc: supplier.ruc, phone: supplier.phone || '', email: supplier.email || '', address: supplier.address || '', notes: supplier.notes || '', supplier_type: supplier.supplier_type || 'sociedad', activity_type: supplier.activity_type || 'bienes', obligado_contabilidad: supplier.obligado_contabilidad ?? true });
    setShowForm(true);
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.preventDefault(); e.stopPropagation();
    try {
      const { count } = await supabase.from('products').select('id', { count: 'exact', head: true }).eq('supplier_id', id);
      const productCount = count || 0;
      let msg = '¿Estás seguro de que quieres eliminar este proveedor?';
      if (productCount > 0) msg = `Este proveedor tiene ${productCount} producto(s) asociado(s).\n\nAl eliminar el proveedor, los productos quedarán sin proveedor.\n\n¿Deseas continuar?`;
      if (!confirm(msg)) return;
      if (productCount > 0) await supabase.from('products').update({ supplier_id: null }).eq('supplier_id', id);
      const { error } = await supabase.from('suppliers').delete().eq('id', id);
      if (error) throw error;
      setNotification({ type: 'success', message: `Proveedor eliminado${productCount > 0 ? ` (${productCount} productos desvinculados)` : ''}` });
      setTimeout(() => setNotification(null), 3000);
      await loadSuppliers();
      loadLowStockProducts();
    } catch (error: any) {
      setNotification({ type: 'error', message: `Error al eliminar: ${error?.message || 'Error desconocido'}` });
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const syncSuppliersFromProducts = async () => {
    if (!confirm('¿Deseas sincronizar los proveedores desde los productos existentes?')) return;
    setSyncing(true);
    try {
      const { data: products } = await supabase.from('products').select('supplier').not('supplier', 'is', null).neq('supplier', '');
      if (!products || products.length === 0) { alert('No se encontraron productos con proveedores'); setSyncing(false); return; }
      const uniqueSuppliers = new Set<string>();
      products.forEach(p => { if (p.supplier && p.supplier.trim() && p.supplier !== '0' && p.supplier.toLowerCase() !== 'o' && p.supplier !== 'SIN PROVEEDOR') uniqueSuppliers.add(p.supplier.trim()); });
      if (uniqueSuppliers.size === 0) { alert('No se encontraron proveedores válidos'); setSyncing(false); return; }
      const { data: existing } = await supabase.from('suppliers').select('name');
      const existingNames = new Set((existing || []).map(s => s.name.toUpperCase()));
      const toInsert = Array.from(uniqueSuppliers).filter(n => !existingNames.has(n.toUpperCase())).map((name, i) => ({ name, ruc: `9999999${String(Date.now() + i).slice(-6)}`, phone: '', email: '', address: '', notes: 'Importado automáticamente' }));
      if (toInsert.length > 0) await supabase.from('suppliers').insert(toInsert);
      const { data: allSuppliers } = await supabase.from('suppliers').select('id, name');
      let synced = 0;
      for (const s of (allSuppliers || [])) {
        const { data: toUpdate } = await supabase.from('products').select('id').is('supplier_id', null).ilike('supplier', s.name);
        if (toUpdate && toUpdate.length > 0) { await supabase.from('products').update({ supplier_id: s.id }).is('supplier_id', null).ilike('supplier', s.name); synced += toUpdate.length; }
      }
      alert(`Sincronización exitosa:\n- Nuevos proveedores: ${toInsert.length}\n- Productos sincronizados: ${synced}`);
      await loadSuppliers();
      loadLowStockProducts();
    } catch (error: any) {
      alert(`Error: ${error.message || 'Error desconocido'}`);
    } finally {
      setSyncing(false);
    }
  };

  const totalPages = Math.ceil(totalSuppliers / ITEMS_PER_PAGE);

  return (
    <div className="p-6">
      {notification && (
        <div className={`fixed top-4 right-4 z-50 px-6 py-4 rounded-lg shadow-lg ${notification.type === 'success' ? 'bg-green-600' : 'bg-red-600'} text-white font-semibold`}>
          {notification.message}
        </div>
      )}

      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold text-gray-900">Gestión de Proveedores</h1>
        <div className="flex gap-3">
          <button onClick={() => setShowImportCSV(true)} className="inline-flex items-center px-5 py-2.5 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors shadow-sm">
            <Upload className="w-4 h-4 mr-2" /> Importar CSV
          </button>
          <button onClick={syncSuppliersFromProducts} disabled={syncing} className="inline-flex items-center px-5 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors shadow-sm disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Sincronizando...' : 'Sincronizar desde Productos'}
          </button>
          <button onClick={() => { setEditingSupplier(null); setFormData({ name: '', ruc: '', phone: '', email: '', address: '', notes: '' }); setShowForm(true); }} className="inline-flex items-center px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm">
            <Plus className="w-4 h-4 mr-2" /> Nuevo Proveedor
          </button>
        </div>
      </div>

      {/* Low Stock Alerts */}
      {lowStockProducts.length > 0 && (
        <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 bg-amber-100 border-b border-amber-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-amber-500 p-2 rounded-lg">
                <AlertTriangle className="w-5 h-5 text-white" />
              </div>
              <div>
                <h2 className="font-bold text-amber-900 text-lg">Alertas de Stock Bajo</h2>
                <p className="text-sm text-amber-700">{lowStockProducts.length} producto(s) con stock igual o menor a {LOW_STOCK_THRESHOLD} unidades — haz el pedido</p>
              </div>
            </div>
            <button onClick={loadLowStockProducts} disabled={loadingLowStock} className="p-2 text-amber-700 hover:bg-amber-200 rounded-lg transition-colors" title="Actualizar">
              <RefreshCw className={`w-4 h-4 ${loadingLowStock ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="divide-y divide-amber-100">
            {lowStockBySupplier.map(([key, group]) => (
              <div key={key}>
                <button
                  onClick={() => setExpandedLowStockSupplier(expandedLowStockSupplier === key ? null : key)}
                  className="w-full px-5 py-3 flex items-center justify-between hover:bg-amber-100 transition-colors text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <ShoppingCart className="w-4 h-4 text-amber-600" />
                      <span className="font-semibold text-gray-800">{group.supplier_name}</span>
                    </div>
                    <span className="bg-red-100 text-red-700 text-xs font-bold px-2 py-0.5 rounded-full">
                      {group.products.length} producto{group.products.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                  {expandedLowStockSupplier === key
                    ? <ChevronUp className="w-4 h-4 text-amber-600" />
                    : <ChevronDown className="w-4 h-4 text-amber-600" />}
                </button>

                {expandedLowStockSupplier === key && (
                  <div className="px-5 pb-4">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-gray-500 uppercase border-b border-amber-200">
                          <th className="text-left py-2 font-medium">Producto</th>
                          <th className="text-left py-2 font-medium">SKU</th>
                          <th className="text-right py-2 font-medium">Bodega</th>
                          <th className="text-right py-2 font-medium">Exhibición</th>
                          <th className="text-right py-2 font-medium">Total</th>
                          <th className="text-right py-2 font-medium">Costo Unit.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100">
                        {group.products.map(p => {
                          const total = p.stock_warehouse + p.stock_exhibition;
                          return (
                            <tr key={p.id} className="hover:bg-amber-50">
                              <td className="py-2 font-medium text-gray-900">{p.name}</td>
                              <td className="py-2 text-gray-500">{p.sku || '—'}</td>
                              <td className="py-2 text-right text-gray-700">{p.stock_warehouse}</td>
                              <td className="py-2 text-right text-gray-700">{p.stock_exhibition}</td>
                              <td className={`py-2 text-right font-bold ${total === 0 ? 'text-red-600' : 'text-amber-700'}`}>
                                {total}
                              </td>
                              <td className="py-2 text-right text-gray-700">
                                {p.unit_cost > 0 ? `$${p.unit_cost.toFixed(2)}` : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search */}
      <div className="mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5 pointer-events-none" />
          <input
            type="text"
            placeholder="Buscar por nombre o RUC..."
            value={searchTerm}
            onChange={e => { e.stopPropagation(); setSearchTerm(e.target.value); }}
            onKeyDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
            className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
      </div>

      {/* Supplier Grid */}
      {loading ? (
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          <p className="mt-2 text-gray-600">Cargando proveedores...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {suppliers.map(supplier => {
            const alertCount = lowStockProducts.filter(p => p.supplier_id === supplier.id).length;
            return (
              <div key={supplier.id} className="bg-white border border-gray-200 rounded-xl p-6 hover:shadow-lg transition-shadow relative">
                {alertCount > 0 && (
                  <span className="absolute top-4 right-16 bg-amber-500 text-white text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> {alertCount}
                  </span>
                )}
                <div className="flex justify-between items-start mb-4">
                  <div className="flex-1 pr-8">
                    <h3 className="text-lg font-bold text-gray-900 mb-1">{supplier.name}</h3>
                    <p className="text-sm text-gray-500">RUC: {supplier.ruc}</p>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={e => handleEdit(e, supplier)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" title="Editar">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button onClick={e => handleDelete(e, supplier.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Eliminar">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {supplier.phone && <p className="text-sm text-gray-600 mb-1"><span className="font-medium">Tel:</span> {supplier.phone}</p>}
                {supplier.email && <p className="text-sm text-gray-600 mb-1"><span className="font-medium">Email:</span> {supplier.email}</p>}
                {supplier.address && <p className="text-sm text-gray-600 mb-1"><span className="font-medium">Dir:</span> {supplier.address}</p>}
                {supplier.notes && <p className="text-sm text-gray-400 mt-2 italic">{supplier.notes}</p>}
                <button
                  onClick={() => openSupplierModal(supplier)}
                  className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-medium"
                >
                  <Package className="w-4 h-4" /> Ver Productos
                </button>
              </div>
            );
          })}
        </div>
      )}

      {suppliers.length === 0 && !loading && (
        <div className="text-center py-12 text-gray-500">No se encontraron proveedores</div>
      )}

      {!loading && totalPages > 1 && (
        <div className="flex justify-center items-center gap-4 mt-8">
          <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">Anterior</button>
          <span className="text-gray-700 font-medium">Página {currentPage} de {totalPages} ({totalSuppliers} proveedores)</span>
          <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">Siguiente</button>
        </div>
      )}

      {/* Supplier Products Modal */}
      {selectedSupplier && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-5 border-b border-gray-200 flex items-center justify-between flex-shrink-0">
              <div>
                <h2 className="text-xl font-bold text-gray-900">{selectedSupplier.name}</h2>
                <p className="text-sm text-gray-500">RUC: {selectedSupplier.ruc}</p>
              </div>
              <button onClick={() => { setSelectedSupplier(null); setSupplierProducts([]); setPriceComparisons({}); }} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 pt-4 flex gap-1 flex-shrink-0 border-b border-gray-100">
              <button
                onClick={() => setModalTab('products')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-t-lg font-medium text-sm transition-colors ${modalTab === 'products' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                <Package className="w-4 h-4" /> Productos ({supplierProducts.length})
              </button>
              <button
                onClick={() => setModalTab('prices')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-t-lg font-medium text-sm transition-colors ${modalTab === 'prices' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                <BarChart2 className="w-4 h-4" /> Comparar Precios
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {loadingProducts ? (
                <div className="text-center py-16">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                  <p className="mt-3 text-gray-500">Cargando productos...</p>
                </div>
              ) : modalTab === 'products' ? (
                supplierProducts.length > 0 ? (
                  <div>
                    {/* Summary stats */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-center">
                        <p className="text-xs text-gray-500 mb-1">Total Productos</p>
                        <p className="text-2xl font-black text-blue-700">{supplierProducts.length}</p>
                      </div>
                      <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 text-center">
                        <p className="text-xs text-gray-500 mb-1">Stock Total</p>
                        <p className="text-2xl font-black text-slate-700">
                          {supplierProducts.reduce((s, p) => s + (Number(p.stock_warehouse) || 0) + (Number(p.stock_exhibition) || 0), 0)}
                        </p>
                      </div>
                      <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 text-center">
                        <p className="text-xs text-gray-500 mb-1">Stock Bajo (&le;{LOW_STOCK_THRESHOLD})</p>
                        <p className="text-2xl font-black text-amber-700">
                          {supplierProducts.filter(p => (Number(p.stock_warehouse) || 0) + (Number(p.stock_exhibition) || 0) <= LOW_STOCK_THRESHOLD).length}
                        </p>
                      </div>
                      <div className="bg-green-50 border border-green-100 rounded-xl p-4 text-center">
                        <p className="text-xs text-gray-500 mb-1">Valor Inventario</p>
                        <p className="text-2xl font-black text-green-700">
                          ${supplierProducts.reduce((s, p) => s + ((Number(p.stock_warehouse) || 0) + (Number(p.stock_exhibition) || 0)) * (Number(p.unit_cost) || 0), 0).toFixed(2)}
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-gray-200">
                      <table className="min-w-full divide-y divide-gray-100">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Producto</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Categoría</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">SKU / Barcode</th>
                            <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Stock</th>
                            <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Precio Venta</th>
                            <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Costo Unit.</th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-100">
                          {supplierProducts.map(product => {
                            const totalStock = (Number(product.stock_warehouse) || 0) + (Number(product.stock_exhibition) || 0);
                            const isLow = totalStock <= LOW_STOCK_THRESHOLD;
                            return (
                              <tr key={product.id} className={`hover:bg-gray-50 ${isLow ? 'bg-amber-50 hover:bg-amber-100' : ''}`}>
                                <td className="px-4 py-3 text-sm font-medium text-gray-900">
                                  <div className="flex items-center gap-2">
                                    {isLow && <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />}
                                    {product.name}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-sm text-gray-500">{product.categories?.name || '—'}</td>
                                <td className="px-4 py-3 text-sm text-gray-500">
                                  <div>{product.sku || '—'}</div>
                                  <div className="text-xs text-gray-400">{product.barcode || ''}</div>
                                </td>
                                <td className={`px-4 py-3 text-sm text-right font-bold ${totalStock === 0 ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-gray-700'}`}>
                                  {totalStock}
                                  <div className="text-xs font-normal text-gray-400">B:{product.stock_warehouse} E:{product.stock_exhibition}</div>
                                </td>
                                <td className="px-4 py-3 text-sm text-right font-semibold text-gray-900">${Number(product.price || 0).toFixed(2)}</td>
                                <td className="px-4 py-3 text-sm text-right text-gray-600">${Number(product.unit_cost || 0).toFixed(2)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-16">
                    <Package className="w-14 h-14 text-gray-300 mx-auto mb-4" />
                    <p className="text-gray-500">No hay productos registrados para este proveedor</p>
                  </div>
                )
              ) : (
                /* Price comparison tab */
                <div>
                  <p className="text-sm text-gray-500 mb-5">
                    Comparacion de precios de costo entre proveedores para cada producto. El precio mas barato aparece resaltado en verde.
                  </p>
                  {loadingPrices ? (
                    <div className="text-center py-16">
                      <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                      <p className="mt-3 text-gray-500">Cargando comparaciones...</p>
                    </div>
                  ) : supplierProducts.length === 0 ? (
                    <div className="text-center py-16 text-gray-500">No hay productos para comparar</div>
                  ) : (
                    <div className="space-y-4">
                      {supplierProducts.map(product => {
                        const entries = priceComparisons[product.name] || [];
                        // Include current product cost if not found in entries
                        const currentCost = Number(product.unit_cost) || 0;
                        const allEntries: PriceEntry[] = entries.length > 0
                          ? entries
                          : currentCost > 0
                            ? [{ supplier_name: selectedSupplier!.name, unit_cost: currentCost, entry_date: '' }]
                            : [];

                        const minCost = allEntries.length > 0 ? Math.min(...allEntries.map(e => e.unit_cost)) : 0;
                        const totalStock = (Number(product.stock_warehouse) || 0) + (Number(product.stock_exhibition) || 0);
                        const isLow = totalStock <= LOW_STOCK_THRESHOLD;

                        return (
                          <div key={product.id} className={`rounded-xl border ${isLow ? 'border-amber-200 bg-amber-50' : 'border-gray-200 bg-white'} overflow-hidden`}>
                            <div className={`px-4 py-3 flex items-center justify-between ${isLow ? 'bg-amber-100' : 'bg-gray-50'} border-b ${isLow ? 'border-amber-200' : 'border-gray-200'}`}>
                              <div className="flex items-center gap-2">
                                {isLow && <AlertTriangle className="w-4 h-4 text-amber-500" />}
                                <span className="font-semibold text-gray-900">{product.name}</span>
                                {isLow && <span className="text-xs bg-amber-500 text-white px-2 py-0.5 rounded-full font-medium">Stock bajo: {totalStock}</span>}
                              </div>
                              <div className="flex items-center gap-3 text-sm text-gray-500">
                                <span>Stock: {totalStock}</span>
                                <span>PV: ${Number(product.price || 0).toFixed(2)}</span>
                              </div>
                            </div>

                            {allEntries.length > 0 ? (
                              <div className="divide-y divide-gray-100">
                                {allEntries
                                  .sort((a, b) => a.unit_cost - b.unit_cost)
                                  .map((entry, idx) => {
                                    const isCheapest = entry.unit_cost === minCost && allEntries.length > 1;
                                    const isCurrent = entry.supplier_name === selectedSupplier?.name;
                                    return (
                                      <div key={idx} className={`px-4 py-3 flex items-center justify-between ${isCheapest ? 'bg-green-50' : ''}`}>
                                        <div className="flex items-center gap-3">
                                          {isCheapest && allEntries.length > 1 && (
                                            <span className="text-xs bg-green-600 text-white px-2 py-0.5 rounded-full font-bold">Mas barato</span>
                                          )}
                                          <span className={`text-sm font-medium ${isCurrent ? 'text-blue-700' : 'text-gray-700'}`}>
                                            {entry.supplier_name}
                                            {isCurrent && <span className="ml-2 text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded font-normal">Este proveedor</span>}
                                          </span>
                                          {entry.entry_date && (
                                            <span className="text-xs text-gray-400">{new Date(entry.entry_date).toLocaleDateString('es-EC')}</span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-3">
                                          <span className={`text-lg font-black ${isCheapest && allEntries.length > 1 ? 'text-green-700' : 'text-gray-800'}`}>
                                            ${entry.unit_cost.toFixed(2)}
                                          </span>
                                          {allEntries.length > 1 && idx > 0 && (
                                            <span className="text-xs text-red-500 font-medium">
                                              +${(entry.unit_cost - minCost).toFixed(2)} mas caro
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                              </div>
                            ) : (
                              <div className="px-4 py-3 text-sm text-gray-400 italic">Sin datos de precios de otros proveedores</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* New/Edit Supplier Form */}
      {showForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200 flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900">{editingSupplier ? 'Editar Proveedor' : 'Nuevo Proveedor'}</h2>
              <button onClick={() => { setShowForm(false); setEditingSupplier(null); }} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Nombre <span className="text-red-500">*</span></label>
                <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">RUC <span className="text-red-500">*</span></label>
                <input type="text" value={formData.ruc} onChange={e => setFormData({ ...formData, ruc: e.target.value })} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent" required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Teléfono</label>
                  <input type="text" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
                  <input type="email" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Dirección</label>
                <input type="text" value={formData.address} onChange={e => setFormData({ ...formData, address: e.target.value })} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
              </div>
              {/* Clasificacion tributaria */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3">
                <p className="text-xs font-bold text-blue-800 uppercase tracking-wide">Clasificacion Tributaria (para retenciones)</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Tipo de contribuyente</label>
                    <select
                      value={formData.supplier_type}
                      onChange={e => setFormData({ ...formData, supplier_type: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="sociedad">Sociedad / Empresa</option>
                      <option value="persona_natural">Persona Natural</option>
                      <option value="persona_natural_no_obligada">Persona Natural NO obligada contabilidad</option>
                      <option value="contribuyente_especial">Contribuyente Especial</option>
                      <option value="rise">RIMPE (Emprendedor / Negocios Populares)</option>
                      <option value="publico">Entidad Publica</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Tipo de actividad</label>
                    <select
                      value={formData.activity_type}
                      onChange={e => setFormData({ ...formData, activity_type: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="bienes">Bienes (compras mercaderia)</option>
                      <option value="servicios">Servicios</option>
                      <option value="mixto">Mixto (bienes y servicios)</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.obligado_contabilidad}
                    onChange={e => setFormData({ ...formData, obligado_contabilidad: e.target.checked })}
                    className="w-4 h-4 rounded border-gray-300 text-blue-600"
                  />
                  <span className="text-sm text-gray-700">Obligado a llevar contabilidad</span>
                </label>
                <p className="text-xs text-blue-600">
                  {formData.supplier_type === 'rise'
                    ? 'RIMPE: No se aplica retencion'
                    : formData.supplier_type === 'publico'
                    ? 'Entidad publica: No aplica retencion de renta'
                    : formData.supplier_type === 'persona_natural' || formData.supplier_type === 'persona_natural_no_obligada'
                    ? `Persona Natural: ${formData.activity_type === 'servicios' ? '8%–10% renta' : '1%–2% renta'} + retencion IVA segun caso`
                    : `Sociedad: ${formData.activity_type === 'servicios' ? '8%' : '1%–2%'} renta + retencion IVA segun caso`}
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Notas</label>
                <textarea value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })} rows={2} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="submit" className="flex-1 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-semibold">
                  {editingSupplier ? 'Actualizar' : 'Crear'} Proveedor
                </button>
                <button type="button" onClick={() => { setShowForm(false); setEditingSupplier(null); }} className="px-6 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import CSV Modal */}
      {showImportCSV && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200 flex justify-between items-center sticky top-0 bg-white z-10">
              <h2 className="text-xl font-bold text-gray-900">Importar Proveedores desde CSV</h2>
              <button onClick={() => { setShowImportCSV(false); loadSuppliers(); }} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6"><ImportSuppliersCSV /></div>
          </div>
        </div>
      )}
    </div>
  );
}
