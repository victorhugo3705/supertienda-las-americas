import { useState, useEffect, useRef } from 'react';
import { Plus, CreditCard as Edit2, Trash2, AlertTriangle, Search, Store, Warehouse, LogOut, User, ArrowRight, Package, FileStack, ScanLine, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useStore } from '../contexts/StoreContext';
import LoginModal from './LoginModal';
import ExpirationAlerts from './ExpirationAlerts';
import type { Product, Category } from '../types/database';
import InventoryRegistrationMenu from './InventoryRegistrationMenu';
import ProductEditModal from './ProductEditModal';
import BarcodeScanner from './BarcodeScanner';
import ImportInventoryCSV from './ImportInventoryCSV';
import UpdateBarcodesCSV from './UpdateBarcodesCSV';
import { getCategoryIcon } from '../utils/categoryIcons';

export default function Inventory() {
  const { getModuleSession, logoutEmployee, loginEmployee, refreshModuleSessions } = useAuth();
  const { activeStore, principalStore } = useStore();
  const isSucursal = activeStore?.id && activeStore.id !== principalStore?.id;
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [inventoryType, setInventoryType] = useState<'exhibition' | 'warehouse' | null>(() => {
    // Restaurar el tipo de inventario desde localStorage si existe
    const saved = localStorage.getItem('selectedInventoryType');
    return saved as 'exhibition' | 'warehouse' | null;
  });
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // Verificar si hay sesión activa en cualquiera de los dos módulos
  const exhibitionSession = getModuleSession('inventory_exhibition');
  const warehouseSession = getModuleSession('inventory_warehouse');

  // Si hay sesión en cualquiera de los módulos, usar ese empleado para ambos
  const currentEmployee = exhibitionSession?.employee || warehouseSession?.employee || null;

  // Para la sesión actual, usar la del tipo seleccionado o cualquiera disponible
  const moduleSession = inventoryType === 'exhibition' ? exhibitionSession : warehouseSession;
  const currentSession = moduleSession?.session || exhibitionSession?.session || warehouseSession?.session || null;
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showRegistrationMenu, setShowRegistrationMenu] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [transferProduct, setTransferProduct] = useState<Product | null>(null);
  const [transferAmount, setTransferAmount] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const [showImportCSV, setShowImportCSV] = useState(false);
  const [showUpdateBarcodes, setShowUpdateBarcodes] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);
  const PRODUCTS_PER_PAGE = 50;
  const [isTransferring, setIsTransferring] = useState(false);
  const [transferProgress, setTransferProgress] = useState({ current: 0, total: 0 });
  const [isSearching, setIsSearching] = useState(false);
  const physicalScanBuffer = useRef('');
  const physicalScanTime = useRef(0);

  // Physical USB barcode scanner support (keydown for GT-9800 and similar)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.length > 1 && e.key !== 'Enter') return;
      const now = Date.now();
      if (e.key === 'Enter') {
        const code = physicalScanBuffer.current.trim();
        if (code.length > 2) setSearchTerm(code);
        physicalScanBuffer.current = '';
        physicalScanTime.current = now;
        return;
      }
      if (now - physicalScanTime.current > 80) physicalScanBuffer.current = e.key;
      else physicalScanBuffer.current += e.key;
      physicalScanTime.current = now;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const abortController = new AbortController();

    const delaySearch = setTimeout(() => {
      setCurrentPage(1);
      loadData(1, searchTerm, selectedCategory, abortController);
    }, 300);

    return () => {
      clearTimeout(delaySearch);
      abortController.abort();
    };
  }, [searchTerm, selectedCategory, activeStore?.id]);

  useEffect(() => {
    const abortController = new AbortController();
    loadData(currentPage, searchTerm, selectedCategory, abortController);

    return () => {
      abortController.abort();
    };
  }, [currentPage]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  // Limpiar inventoryType si no hay sesión activa
  useEffect(() => {
    if (!currentEmployee && inventoryType) {
      localStorage.removeItem('selectedInventoryType');
      setInventoryType(null);
    }
  }, [currentEmployee, inventoryType]);

  // Guardar el tipo de inventario en localStorage cuando cambie
  useEffect(() => {
    if (inventoryType) {
      localStorage.setItem('selectedInventoryType', inventoryType);
    } else {
      localStorage.removeItem('selectedInventoryType');
    }
  }, [inventoryType]);

  const loadData = async (page = 1, search = '', category = 'all', abortController?: AbortController) => {
    // Solo mostrar loading en la carga inicial, no durante búsquedas
    if (!products.length) {
      setLoading(true);
    } else {
      setIsSearching(true);
    }

    const from = (page - 1) * PRODUCTS_PER_PAGE;
    const to = from + PRODUCTS_PER_PAGE - 1;

    try {
      let flattenedProducts: any[] = [];
      let totalCount = 0;

      if (isSucursal && activeStore?.id) {
        // Sucursal: solo productos que tienen stock registrado en product_store_stock para esta tienda
        let stockQuery = supabase
          .from('product_store_stock')
          .select('product_id, stock_exhibition, stock_warehouse, min_stock, products!inner(id, name, sku, barcode, description, unit_cost, price_pv, price_pv_sta, price_wholesale, price_special, price_box, active, category_id, has_iva, sold_by_weight, needs_review, expiration_date, supplier_id, stock_exhibition, stock_warehouse)')
          .eq('store_id', activeStore.id);

        if (search) {
          stockQuery = stockQuery.or(`products.name.ilike.%${search}%,products.sku.ilike.%${search}%,products.barcode.ilike.%${search}%`, { foreignTable: 'products' });
        }
        if (category !== 'all') {
          stockQuery = stockQuery.eq('products.category_id', category);
        }

        const [stockResult, categoriesResult] = await Promise.all([
          stockQuery.order('product_id'),
          supabase.from('categories').select('*').order('name'),
        ]);

        if (abortController?.signal.aborted) return;

        if (stockResult.data) {
          flattenedProducts = stockResult.data
            .filter((row: any) => row.products)
            .map((row: any) => ({
              ...row.products,
              // Use sucursal-specific stock — no fallback to principal values
              stock_exhibition: row.stock_exhibition ?? 0,
              stock_warehouse: row.stock_warehouse ?? 0,
              min_stock: row.min_stock ?? 0,
            }));
          totalCount = flattenedProducts.length;

          if (search) {
            const q = search.toLowerCase();
            flattenedProducts.sort((a: any, b: any) => {
              const aName = (a.name || '').toLowerCase();
              const bName = (b.name || '').toLowerCase();
              const aStarts = aName.startsWith(q) ? 0 : 1;
              const bStarts = bName.startsWith(q) ? 0 : 1;
              if (aStarts !== bStarts) return aStarts - bStarts;
              return aName.localeCompare(bName);
            });
          }
          // Manual pagination for sucursal
          flattenedProducts = flattenedProducts.slice(from, to + 1);
        }
        if (categoriesResult.data) setCategories(categoriesResult.data);

      } else {
        // Principal o sin tienda especial: comportamiento original
        let query = supabase.from('products').select('*, product_store_stock!left(store_id, stock_exhibition, stock_warehouse, min_stock)', { count: 'exact' });

        if (search) {
          query = query.or(`name.ilike.%${search}%,sku.ilike.%${search}%,barcode.ilike.%${search}%,description.ilike.%${search}%`);
        }
        if (category !== 'all') {
          query = query.eq('category_id', category);
        }

        const [productsResult, categoriesResult] = await Promise.all([
          query.order('name').range(from, to),
          supabase.from('categories').select('*').order('name'),
        ]);

        if (abortController?.signal.aborted) return;

        if (productsResult.data) {
          flattenedProducts = productsResult.data.map((p: any) => {
            const storeStocks = Array.isArray(p.product_store_stock) ? p.product_store_stock : [];
            const storeStock = activeStore?.id
              ? storeStocks.find((s: any) => s.store_id === activeStore.id) || null
              : null;
            return {
              ...p,
              stock_exhibition: storeStock?.stock_exhibition ?? p.stock_exhibition,
              stock_warehouse: storeStock?.stock_warehouse ?? p.stock_warehouse,
              min_stock: storeStock?.min_stock ?? p.min_stock,
            };
          });
          if (search) {
            const q = search.toLowerCase();
            flattenedProducts.sort((a: any, b: any) => {
              const aName = (a.name || '').toLowerCase();
              const bName = (b.name || '').toLowerCase();
              const aStarts = aName.startsWith(q) ? 0 : 1;
              const bStarts = bName.startsWith(q) ? 0 : 1;
              if (aStarts !== bStarts) return aStarts - bStarts;
              return aName.localeCompare(bName);
            });
          }
          totalCount = productsResult.count ?? 0;
        }
        if (categoriesResult.data) setCategories(categoriesResult.data);
      }

      setProducts(flattenedProducts);
      setTotalProducts(totalCount);
    } catch (error) {
      // Ignorar errores de cancelación
      if (!abortController?.signal.aborted) {
        console.error('Error loading data:', error);
      }
    } finally {
      if (!abortController?.signal.aborted) {
        setLoading(false);
        setIsSearching(false);
      }
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Estás seguro de eliminar este producto?')) return;

    const { error } = await supabase.from('products').delete().eq('id', id);
    if (!error) {
      setProducts(products.filter((p) => p.id !== id));
    }
  };

  const handleEdit = (product: Product) => {
    setEditingProduct(product);
  };

  const handleTransfer = async () => {
    if (!transferProduct || !transferAmount) return;

    const amount = parseInt(transferAmount);
    if (amount <= 0 || amount > transferProduct.stock_warehouse) {
      alert('Cantidad inválida');
      return;
    }

    const newWarehouse = transferProduct.stock_warehouse - amount;
    const newExhibition = transferProduct.stock_exhibition + amount;
    const totalPotentialProfit = (transferProduct.price_pv - transferProduct.unit_cost) * (newWarehouse + newExhibition);

    let error: any = null;

    if (activeStore?.id) {
      const { error: pssError } = await supabase
        .from('product_store_stock')
        .update({
          stock_warehouse: newWarehouse,
          stock_exhibition: newExhibition,
        })
        .eq('product_id', transferProduct.id)
        .eq('store_id', activeStore.id);
      error = pssError;
    } else {
      const { error: prodError } = await supabase
        .from('products')
        .update({
          stock_warehouse: newWarehouse,
          stock_exhibition: newExhibition,
          total_potential_profit: totalPotentialProfit,
        })
        .eq('id', transferProduct.id);
      error = prodError;
    }

    if (!error) {
      setTransferProduct(null);
      setTransferAmount('');
      loadData(currentPage, searchTerm, selectedCategory);
    }
  };

  const handleTransferAllToExhibition = async () => {
    let unloadHandler: ((e: BeforeUnloadEvent) => void) | null = null;

    try {
      setIsTransferring(true);
      setTransferProgress({ current: 0, total: 0 });

      unloadHandler = (e: BeforeUnloadEvent) => {
        e.preventDefault();
        e.returnValue = 'Hay una transferencia en progreso. ¿Está seguro que desea salir?';
        return e.returnValue;
      };
      window.addEventListener('beforeunload', unloadHandler);

      const countQuery = activeStore?.id
        ? supabase.from('product_store_stock').select('*', { count: 'exact', head: true }).eq('store_id', activeStore.id).gt('stock_warehouse', 0)
        : supabase.from('products').select('*', { count: 'exact', head: true }).gt('stock_warehouse', 0);
      const { count, error: countError } = await countQuery;

      if (countError) {
        alert('Error al contar productos: ' + countError.message);
        setIsTransferring(false);
        if (unloadHandler) window.removeEventListener('beforeunload', unloadHandler);
        return;
      }

      const totalCount = count || 0;

      if (totalCount === 0) {
        alert('No hay productos en bodega para transferir');
        setIsTransferring(false);
        if (unloadHandler) window.removeEventListener('beforeunload', unloadHandler);
        return;
      }

      const confirmMessage = `¿Está seguro de transferir TODO el stock de bodega a exhibición?\n\nSe transferirán ${totalCount.toLocaleString()} productos.\n\nEsta acción moverá todos los productos que tengan stock en bodega.\n\nIMPORTANTE: NO CIERRE NI RECARGUE LA PÁGINA durante el proceso.\n\nEsto puede tomar varios minutos.`;

      if (!confirm(confirmMessage)) {
        setIsTransferring(false);
        if (unloadHandler) window.removeEventListener('beforeunload', unloadHandler);
        return;
      }

      let successCount = 0;
      let errorCount = 0;
      const errors: string[] = [];
      const BATCH_SIZE = 500;
      let processedIds = new Set<string>();

      console.log(`Iniciando transferencia de ${totalCount.toLocaleString()} productos en lotes de ${BATCH_SIZE}...`);
      console.log('IMPORTANTE: No cierre ni recargue la página durante el proceso');
      setTransferProgress({ current: 0, total: totalCount });

      let continueFetching = true;
      let currentOffset = 0;

      while (continueFetching) {
        try {
          const batchQuery = activeStore?.id
            ? supabase.from('product_store_stock')
                .select('product_id, stock_warehouse, stock_exhibition, products!inner(id, name, unit_cost, price_pv)')
                .eq('store_id', activeStore.id)
                .gt('stock_warehouse', 0)
                .order('product_id', { ascending: true })
                .range(currentOffset, currentOffset + BATCH_SIZE - 1)
            : supabase.from('products')
                .select('id, name, stock_warehouse, stock_exhibition, unit_cost, price_pv')
                .gt('stock_warehouse', 0)
                .order('id', { ascending: true })
                .range(currentOffset, currentOffset + BATCH_SIZE - 1);
          const { data: rawBatch, error: fetchError } = await batchQuery;
          const batch = activeStore?.id
            ? (rawBatch as any[])?.map((r: any) => ({
                id: r.product_id,
                name: r.products?.name || r.product_id,
                stock_warehouse: r.stock_warehouse,
                stock_exhibition: r.stock_exhibition,
                unit_cost: r.products?.unit_cost || 0,
                price_pv: r.products?.price_pv || 0,
              }))
            : (rawBatch as any[]);

          if (fetchError) {
            console.error('Error fetching batch:', fetchError);
            errors.push(`Error al obtener lote en offset ${currentOffset}: ${fetchError.message}`);

            await new Promise(resolve => setTimeout(resolve, 2000));
            continue;
          }

          if (!batch || batch.length === 0) {
            console.log('No hay más productos para transferir');
            continueFetching = false;
            break;
          }

          const uniqueBatch = batch.filter(p => !processedIds.has(p.id));
          console.log(`Procesando lote: ${currentOffset} - ${currentOffset + batch.length - 1} (${uniqueBatch.length} productos únicos)`);

          const updatePromises = uniqueBatch.map(async (product) => {
            try {
              processedIds.add(product.id);

              const warehouseStock = Number(product.stock_warehouse) || 0;
              const exhibitionStock = Number(product.stock_exhibition) || 0;
              const newExhibitionStock = exhibitionStock + warehouseStock;
              const unitCost = Number(product.unit_cost) || 0;
              const pricePv = Number(product.price_pv) || 0;
              const totalPotentialProfit = (pricePv - unitCost) * newExhibitionStock;

              let updateError: any = null;

              if (activeStore?.id) {
                const { error } = await supabase
                  .from('product_store_stock')
                  .update({ stock_warehouse: 0, stock_exhibition: newExhibitionStock })
                  .eq('product_id', product.id)
                  .eq('store_id', activeStore.id);
                updateError = error;
              } else {
                const { error } = await supabase
                  .from('products')
                  .update({
                    stock_warehouse: 0,
                    stock_exhibition: newExhibitionStock,
                    total_potential_profit: totalPotentialProfit,
                  })
                  .eq('id', product.id);
                updateError = error;
              }

              if (updateError) {
                console.error(`Error en producto ${product.name}:`, updateError);
                return { success: false, error: `${product.name}: ${updateError.message}` };
              }

              return { success: true };
            } catch (err) {
              console.error(`Error inesperado en producto ${product.name}:`, err);
              return { success: false, error: `${product.name}: Error inesperado` };
            }
          });

          const results = await Promise.all(updatePromises);

          results.forEach(result => {
            if (result.success) {
              successCount++;
            } else {
              errorCount++;
              if (result.error) errors.push(result.error);
            }
          });

          setTransferProgress({ current: successCount + errorCount, total: totalCount });
          console.log(`Progreso: ${successCount + errorCount} / ${totalCount} (${successCount} éxitos, ${errorCount} errores)`);

          if (batch.length < BATCH_SIZE) {
            continueFetching = false;
          } else {
            currentOffset += BATCH_SIZE;
          }

          await new Promise(resolve => setTimeout(resolve, 50));

        } catch (batchError) {
          console.error('Error procesando lote:', batchError);
          errors.push(`Error en lote ${currentOffset}: ${batchError instanceof Error ? batchError.message : 'Error desconocido'}`);

          await new Promise(resolve => setTimeout(resolve, 2000));
          currentOffset += BATCH_SIZE;
        }
      }

      if (unloadHandler) window.removeEventListener('beforeunload', unloadHandler);
      setIsTransferring(false);

      let resultMessage = `Transferencia completada:\n\n✓ ${successCount.toLocaleString()} productos transferidos exitosamente`;

      if (errorCount > 0) {
        resultMessage += `\n\n✗ ${errorCount.toLocaleString()} errores`;
        if (errors.length > 0) {
          resultMessage += `:\n${errors.slice(0, 5).join('\n')}`;
          if (errors.length > 5) {
            resultMessage += `\n... y ${(errors.length - 5).toLocaleString()} más`;
          }
        }
      }

      alert(resultMessage);
      console.log('Recargando datos del inventario...');
      await loadData(currentPage, searchTerm, selectedCategory);
      console.log('Transferencia masiva completada');
    } catch (error) {
      if (unloadHandler) window.removeEventListener('beforeunload', unloadHandler);
      setIsTransferring(false);
      console.error('Error in bulk transfer:', error);
      alert('Error al realizar la transferencia masiva: ' + (error instanceof Error ? error.message : 'Error desconocido'));
    }
  };

  const handleBarcodeScanned = (barcode: string) => {
    setSearchTerm(barcode);
    setShowScanner(false);
  };

  const handleCategoryClick = (categoryId: string) => {
    setSelectedCategory(categoryId);
  };

  const filteredProducts = products;
  const totalPages = Math.ceil(totalProducts / PRODUCTS_PER_PAGE);

  // Si no está autenticado, mostrar login
  if (!currentEmployee) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-4">Módulo de Inventario</h2>
          <p className="text-gray-600 mb-6">
            Esta sección requiere autenticación
          </p>
          <button
            onClick={() => setShowLoginModal(true)}
            className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Ingresar a Inventario
          </button>
        </div>

        {showLoginModal && (
          <LoginModal
            onClose={() => setShowLoginModal(false)}
            onSuccess={() => {
              setShowLoginModal(false);
              setIsAuthenticated(true);
              loadData(1, searchTerm, selectedCategory);
            }}
            type="employee"
            module="inventory_exhibition"
            title="Iniciar Sesión - Inventario"
          />
        )}
      </div>
    );
  }

  // Si está autenticado pero no ha seleccionado tipo, mostrar selector
  if (!inventoryType && currentEmployee) {
    return (
      <div className="space-y-6">
        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              {currentEmployee?.photo_url ? (
                <img
                  src={currentEmployee.photo_url}
                  alt={`${currentEmployee.first_name} ${currentEmployee.last_name}`}
                  className="w-12 h-12 rounded-full object-cover border-2 border-blue-200"
                />
              ) : (
                <User className="w-12 h-12 text-gray-400 border-2 border-gray-200 rounded-full p-2" />
              )}
              <div>
                <p className="text-sm font-medium text-gray-900">
                  {currentEmployee.first_name} {currentEmployee.last_name} - Inventario
                </p>
                <p className="text-xs text-gray-500">
                  Sesión iniciada: {new Date(exhibitionSession?.session.login_time || warehouseSession?.session.login_time || '').toLocaleTimeString()}
                </p>
              </div>
            </div>
            <button
              onClick={async () => {
                if (exhibitionSession) await logoutEmployee('inventory_exhibition');
                if (warehouseSession) await logoutEmployee('inventory_warehouse');
                setIsAuthenticated(false);
                localStorage.removeItem('selectedInventoryType');
                window.location.reload();
              }}
              className="flex items-center px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            >
              <LogOut className="w-5 h-5 mr-2" />
              Cerrar Sesión
            </button>
          </div>
        </div>

        <div className="text-center mb-6">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">Seleccione el tipo de inventario</h2>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={async () => {
              // Si no hay sesión de exhibición pero hay de bodega, crear sesión de exhibición
              if (!exhibitionSession && warehouseSession && currentEmployee) {
                await supabase.from('work_sessions').insert({
                  user_id: currentEmployee.id,
                  module: 'inventory_exhibition',
                  login_time: new Date().toISOString()
                });
                // Refrescar las sesiones para obtener la nueva sesión de exhibición
                await refreshModuleSessions();
              }
              setInventoryType('exhibition');
              await loadData();
            }}
            className="flex flex-col items-center justify-center p-8 bg-white rounded-lg shadow-sm border-2 border-blue-200 hover:border-blue-400 transition-colors"
          >
            <Store className="w-16 h-16 text-blue-600 mb-4" />
            <h3 className="text-xl font-bold text-gray-900 mb-2">Inventario de Exhibición</h3>
            <p className="text-gray-600 text-center">Productos en sala de ventas</p>
          </button>

          <button
            onClick={async () => {
              // Si no hay sesión de bodega pero hay de exhibición, crear sesión de bodega
              if (!warehouseSession && exhibitionSession && currentEmployee) {
                await supabase.from('work_sessions').insert({
                  user_id: currentEmployee.id,
                  module: 'inventory_warehouse',
                  login_time: new Date().toISOString()
                });
                // Refrescar las sesiones para obtener la nueva sesión de bodega
                await refreshModuleSessions();
              }
              setInventoryType('warehouse');
              await loadData();
            }}
            className="flex flex-col items-center justify-center p-8 bg-white rounded-lg shadow-sm border-2 border-orange-200 hover:border-orange-400 transition-colors"
          >
            <Warehouse className="w-16 h-16 text-orange-600 mb-4" />
            <h3 className="text-xl font-bold text-gray-900 mb-2">Inventario de Bodega</h3>
            <p className="text-gray-600 text-center">Productos en almacén</p>
          </button>
        </div>
      </div>
    );
  }


  if (loading) {
    return <div className="text-center py-12">Cargando inventario...</div>;
  }

  // Verificar que tenga sesión válida para el tipo seleccionado
  if (!currentSession || !currentEmployee) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-4">Sesión Inválida</h2>
          <p className="text-gray-600 mb-6">
            No se encontró una sesión válida para este módulo
          </p>
          <button
            onClick={() => {
              setInventoryType(null);
              setIsAuthenticated(false);
              window.location.reload();
            }}
            className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Volver a Iniciar Sesión
          </button>
        </div>
      </div>
    );
  }

  const currentInventoryType = inventoryType === 'exhibition' ? 'Exhibición' : 'Bodega';

  return (
    <div>
      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            {currentEmployee.photo_url ? (
              <img
                src={currentEmployee.photo_url}
                alt={`${currentEmployee.first_name} ${currentEmployee.last_name}`}
                className="w-16 h-16 rounded-full object-cover border-2 border-blue-200"
              />
            ) : (
              <User className="w-16 h-16 text-gray-400 border-2 border-gray-200 rounded-full p-2" />
            )}
            <div>
              <p className="text-base font-semibold text-gray-900">
                {currentEmployee.first_name} {currentEmployee.last_name}
              </p>
              <p className="text-sm text-gray-600">Inventario - {currentInventoryType}</p>
              <div className="flex items-center gap-4 text-xs text-gray-500 mt-1">
                <span>Apertura: {new Date(currentSession.login_time).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
                <span>Hora actual: {currentTime.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                localStorage.removeItem('selectedInventoryType');
                setInventoryType(null);
                loadData(1, searchTerm, selectedCategory);
              }}
              className="flex items-center px-4 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            >
              Cambiar Tipo
            </button>
            <button
              onClick={async () => {
                if (exhibitionSession) await logoutEmployee('inventory_exhibition');
                if (warehouseSession) await logoutEmployee('inventory_warehouse');
                setInventoryType(null);
                setIsAuthenticated(false);
                localStorage.removeItem('selectedInventoryType');
                window.location.reload();
              }}
              className="flex items-center px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            >
              <LogOut className="w-5 h-5 mr-2" />
              Cerrar Sesión
            </button>
          </div>
        </div>
      </div>

      <ExpirationAlerts />

      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold text-gray-900">Inventario - {currentInventoryType}</h1>
        <div className="flex gap-3">
          {inventoryType === 'warehouse' && (
            <button
              onClick={handleTransferAllToExhibition}
              disabled={isTransferring}
              className={`inline-flex items-center px-6 py-3 bg-gradient-to-r from-orange-600 to-green-600 text-white rounded-lg transition-colors shadow-md ${
                isTransferring
                  ? 'opacity-75 cursor-not-allowed'
                  : 'hover:from-orange-700 hover:to-green-700 hover:shadow-lg'
              }`}
            >
              <ArrowRight className={`w-5 h-5 mr-2 ${isTransferring ? 'animate-pulse' : ''}`} />
              {isTransferring
                ? `Transfiriendo... ${transferProgress.current.toLocaleString()} / ${transferProgress.total.toLocaleString()}`
                : 'Transferir Todo a Exhibición'
              }
            </button>
          )}
          <button
            onClick={() => setShowImportCSV(true)}
            className="inline-flex items-center px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors shadow-md hover:shadow-lg"
          >
            <Upload className="w-5 h-5 mr-2" />
            Importar CSV
          </button>
          <button
            onClick={() => setShowUpdateBarcodes(true)}
            className="inline-flex items-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-md hover:shadow-lg"
          >
            <ScanLine className="w-5 h-5 mr-2" />
            Actualizar Códigos
          </button>
          <button
            onClick={() => setShowRegistrationMenu(true)}
            className="inline-flex items-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-md hover:shadow-lg"
          >
            <Plus className="w-5 h-5 mr-2" />
            Registrar en Inventario
          </button>
        </div>
      </div>

      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
        <div className="mb-6">
          <label className="block text-sm font-semibold text-gray-700 mb-2">
            Buscar Producto
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className={`absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 ${isSearching ? 'text-blue-500 animate-pulse' : 'text-gray-400'}`} />
              <input
                type="text"
                placeholder="Buscar por nombre, SKU, código de barras o descripción..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-12 pr-4 py-3 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-base"
              />
              {searchTerm && !isSearching && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-4 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <span className="text-xl">×</span>
                </button>
              )}
              {isSearching && (
                <div className="absolute right-4 top-1/2 transform -translate-y-1/2">
                  <div className="animate-spin h-5 w-5 border-2 border-blue-500 rounded-full border-t-transparent"></div>
                </div>
              )}
            </div>
            <button
              onClick={() => setShowScanner(true)}
              className="flex items-center justify-center px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
              title="Escanear código de barras"
            >
              <ScanLine className="w-5 h-5" />
            </button>
          </div>
          {searchTerm && (
            <p className="text-sm text-gray-600 mt-2">
              Encontrados: {filteredProducts.length} producto{filteredProducts.length !== 1 ? 's' : ''}
            </p>
          )}
        </div>

        <div className="flex gap-4 mb-4">
          <div className="flex-1">
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Filtrar por Categoría
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">Todas las categorías</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 gap-2">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`flex flex-col items-center justify-center p-3 rounded-lg transition-all ${
              selectedCategory === 'all'
                ? 'bg-blue-100 border-2 border-blue-500'
                : 'bg-gray-50 border border-gray-200 hover:bg-gray-100'
            }`}
          >
            <Search className={`w-6 h-6 mb-1 ${selectedCategory === 'all' ? 'text-blue-600' : 'text-gray-600'}`} />
            <span className={`text-xs text-center ${selectedCategory === 'all' ? 'font-semibold text-blue-900' : 'text-gray-700'}`}>
              Todos
            </span>
          </button>
          {categories.map((cat) => {
            const CategoryIcon = getCategoryIcon(cat.name);
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => handleCategoryClick(cat.id)}
                className={`flex flex-col items-center justify-center p-3 rounded-lg transition-all ${
                  isSelected
                    ? 'bg-blue-100 border-2 border-blue-500'
                    : 'bg-gray-50 border border-gray-200 hover:bg-gray-100'
                }`}
                title={cat.name}
              >
                <CategoryIcon className={`w-6 h-6 mb-1 ${isSelected ? 'text-blue-600' : 'text-gray-600'}`} />
                <span className={`text-xs text-center line-clamp-2 ${isSelected ? 'font-semibold text-blue-900' : 'text-gray-700'}`}>
                  {cat.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-6">
        {selectedCategory === 'all' ? (
          <>
            {categories.map((category) => {
              const categoryProducts = filteredProducts.filter(p => p.category_id === category.id);
              if (categoryProducts.length === 0) return null;

              const CategoryIcon = getCategoryIcon(category.name);

              return (
              <div key={category.id} className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 overflow-hidden">
                <div className="bg-gradient-to-r from-blue-50 to-blue-100 px-6 py-4 border-b border-gray-200">
                  <div className="flex items-center gap-3">
                    <CategoryIcon className="w-6 h-6 text-blue-600" />
                    <h2 className="text-xl font-bold text-gray-900">{category.name}</h2>
                    <span className="ml-auto text-sm text-gray-600 bg-white px-3 py-1 rounded-full">
                      {categoryProducts.length} {categoryProducts.length === 1 ? 'producto' : 'productos'}
                    </span>
                  </div>
                </div>
                <div className="divide-y divide-gray-200">
                  {categoryProducts.map((product) => (
                    <div key={product.id} className="px-6 py-4 hover:bg-gray-50 transition-colors">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            <h3 className="text-lg font-semibold text-gray-900">{product.name}</h3>
                          </div>
                          <p className="text-sm text-gray-600 mb-3">{product.description || 'Sin descripción'}</p>
                          <div className="flex items-center gap-6 text-sm">
                            <div className="flex items-center gap-2">
                              <span className="text-gray-500">PV.STA:</span>
                              <span className="text-lg font-bold text-blue-600">${product.price_pv_sta?.toFixed(2) || '0.00'}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-gray-500">Stock:</span>
                              <span className="font-medium text-gray-900">
                                {inventoryType === 'exhibition' ? product.stock_exhibition : product.stock_warehouse} unidades
                              </span>
                              {(product.stock_exhibition + product.stock_warehouse) <= product.min_stock && (
                                <AlertTriangle className="w-4 h-4 text-orange-500" />
                              )}
                            </div>
                            {product.barcode && (
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Código de Barra:</span>
                                <span className="font-mono text-gray-900">{product.barcode}</span>
                              </div>
                            )}
                            {product.expiration_date && (
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Caducidad:</span>
                                <span className="text-gray-900">{new Date(product.expiration_date).toLocaleDateString('es-MX')}</span>
                              </div>
                            )}
                          </div>
                          {product.unit_cost > 0 && (
                            <div className="flex items-center gap-6 text-sm mt-2 pt-2 border-t border-gray-100">
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Costo Unitario:</span>
                                <span className="font-semibold text-gray-900">${product.unit_cost.toFixed(2)}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Ganancia por Unidad:</span>
                                <span className={`font-semibold ${product.profit_per_unit > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  ${product.profit_per_unit.toFixed(2)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Ganancia Total Potencial:</span>
                                <span className={`font-bold ${product.total_potential_profit > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  ${product.total_potential_profit.toFixed(2)}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 ml-4">
                          {inventoryType === 'warehouse' && product.stock_warehouse > 0 && (
                            <button
                              onClick={() => {
                                setTransferProduct(product);
                                setTransferAmount(product.stock_warehouse.toString());
                              }}
                              className="flex items-center px-3 py-2 text-green-600 bg-green-50 hover:bg-green-100 rounded-lg transition-colors"
                              title="Transferir a Exhibición"
                            >
                              <ArrowRight className="w-4 h-4 mr-1" />
                              <span className="text-sm font-medium">Transferir</span>
                            </button>
                          )}
                          <button
                            onClick={() => handleEdit(product)}
                            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Editar"
                          >
                            <Edit2 className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => handleDelete(product.id)}
                            className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Eliminar"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Mostrar productos sin categoría */}
          {(() => {
            const uncategorizedProducts = filteredProducts.filter(p => !p.category_id);
            if (uncategorizedProducts.length === 0) return null;

            return (
              <div key="uncategorized" className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 overflow-hidden">
                <div className="bg-gradient-to-r from-gray-50 to-gray-100 px-6 py-4 border-b border-gray-200">
                  <div className="flex items-center gap-3">
                    <Package className="w-6 h-6 text-gray-600" />
                    <h2 className="text-xl font-bold text-gray-900">Sin Categoría</h2>
                    <span className="ml-auto text-sm text-gray-600 bg-white px-3 py-1 rounded-full">
                      {uncategorizedProducts.length} {uncategorizedProducts.length === 1 ? 'producto' : 'productos'}
                    </span>
                  </div>
                </div>
                <div className="divide-y divide-gray-200">
                  {uncategorizedProducts.map((product) => (
                    <div key={product.id} className="px-6 py-4 hover:bg-gray-50 transition-colors">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            <h3 className="text-lg font-semibold text-gray-900">{product.name}</h3>
                          </div>
                          <p className="text-sm text-gray-600 mb-3">{product.description || 'Sin descripción'}</p>
                          <div className="flex items-center gap-6 text-sm">
                            <div className="flex items-center gap-2">
                              <span className="text-gray-500">PV.STA:</span>
                              <span className="text-lg font-bold text-blue-600">${product.price_pv_sta?.toFixed(2) || '0.00'}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-gray-500">Stock:</span>
                              <span className="font-medium text-gray-900">
                                {inventoryType === 'exhibition' ? product.stock_exhibition : product.stock_warehouse} unidades
                              </span>
                              {(product.stock_exhibition + product.stock_warehouse) <= product.min_stock && (
                                <AlertTriangle className="w-4 h-4 text-orange-500" />
                              )}
                            </div>
                            {product.barcode && (
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Código de Barra:</span>
                                <span className="font-mono text-gray-900">{product.barcode}</span>
                              </div>
                            )}
                            {product.expiration_date && (
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Caducidad:</span>
                                <span className="text-gray-900">{new Date(product.expiration_date).toLocaleDateString('es-MX')}</span>
                              </div>
                            )}
                          </div>
                          {product.unit_cost > 0 && (
                            <div className="flex items-center gap-6 text-sm mt-2 pt-2 border-t border-gray-100">
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Costo Unitario:</span>
                                <span className="font-semibold text-gray-900">${product.unit_cost.toFixed(2)}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Ganancia por Unidad:</span>
                                <span className={`font-semibold ${product.profit_per_unit > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  ${product.profit_per_unit.toFixed(2)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-gray-500">Ganancia Total Potencial:</span>
                                <span className={`font-bold ${product.total_potential_profit > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  ${product.total_potential_profit.toFixed(2)}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 ml-4">
                          {inventoryType === 'warehouse' && product.stock_warehouse > 0 && (
                            <button
                              onClick={() => {
                                setTransferProduct(product);
                                setTransferAmount(product.stock_warehouse.toString());
                              }}
                              className="flex items-center px-3 py-2 text-green-600 bg-green-50 hover:bg-green-100 rounded-lg transition-colors"
                              title="Transferir a Exhibición"
                            >
                              <ArrowRight className="w-4 h-4 mr-1" />
                              <span className="text-sm font-medium">Transferir</span>
                            </button>
                          )}
                          <button
                            onClick={() => handleEdit(product)}
                            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Editar"
                          >
                            <Edit2 className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => handleDelete(product.id)}
                            className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Eliminar"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
          </>
        ) : (
          <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            <div className="divide-y divide-gray-200">
              {filteredProducts.map((product) => (
                <div key={product.id} className="px-6 py-4 hover:bg-gray-50 transition-colors">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-semibold text-gray-900">{product.name}</h3>
                      </div>
                      <p className="text-sm text-gray-600 mb-3">{product.description || 'Sin descripción'}</p>
                      <div className="flex items-center gap-6 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="text-gray-500">PV.STA:</span>
                          <span className="text-lg font-bold text-blue-600">${product.price_pv_sta?.toFixed(2) || '0.00'}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-gray-500">Stock:</span>
                          <span className="font-medium text-gray-900">
                            {inventoryType === 'exhibition' ? product.stock_exhibition : product.stock_warehouse} unidades
                          </span>
                          {(product.stock_exhibition + product.stock_warehouse) <= product.min_stock && (
                            <AlertTriangle className="w-4 h-4 text-orange-500" />
                          )}
                        </div>
                        {product.barcode && (
                          <div className="flex items-center gap-2">
                            <span className="text-gray-500">Código de Barra:</span>
                            <span className="font-mono text-gray-900">{product.barcode}</span>
                          </div>
                        )}
                        {product.expiration_date && (
                          <div className="flex items-center gap-2">
                            <span className="text-gray-500">Caducidad:</span>
                            <span className="text-gray-900">{new Date(product.expiration_date).toLocaleDateString('es-MX')}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 ml-4">
                      {inventoryType === 'warehouse' && product.stock_warehouse > 0 && (
                        <button
                          onClick={() => {
                            setTransferProduct(product);
                            setTransferAmount(product.stock_warehouse.toString());
                          }}
                          className="flex items-center px-3 py-2 text-green-600 bg-green-50 hover:bg-green-100 rounded-lg transition-colors"
                          title="Transferir a Exhibición"
                        >
                          <ArrowRight className="w-4 h-4 mr-1" />
                          <span className="text-sm font-medium">Transferir</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleEdit(product)}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Editar"
                      >
                        <Edit2 className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => handleDelete(product.id)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Eliminar"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {filteredProducts.length === 0 && !loading && (
          <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-12 text-center">
            <p className="text-gray-500 text-lg">No se encontraron productos</p>
          </div>
        )}

        {totalPages > 1 && (
          <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm text-gray-600">
                Mostrando {((currentPage - 1) * PRODUCTS_PER_PAGE) + 1} - {Math.min(currentPage * PRODUCTS_PER_PAGE, totalProducts)} de {totalProducts} productos
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Primera
                </button>
                <button
                  onClick={() => setCurrentPage(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Anterior
                </button>
                <span className="px-3 py-1 border border-gray-300 rounded bg-blue-50 font-medium">
                  {currentPage} / {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Siguiente
                </button>
                <button
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Última
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {showRegistrationMenu && (
        <InventoryRegistrationMenu
          currentUser={currentEmployee ? {
            id: currentEmployee.id,
            first_name: currentEmployee.first_name,
            last_name: currentEmployee.last_name
          } : undefined}
          onClose={() => setShowRegistrationMenu(false)}
          onSave={() => {
            setShowRegistrationMenu(false);
            loadData(1, searchTerm, selectedCategory);
          }}
        />
      )}

      {editingProduct && (
        <ProductEditModal
          product={editingProduct}
          categories={categories}
          onClose={() => setEditingProduct(null)}
          onSave={() => {
            setEditingProduct(null);
            loadData(1, searchTerm, selectedCategory);
          }}
          activeStoreId={activeStore?.id || null}
        />
      )}

      {transferProduct && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">
              Transferir a Exhibición
            </h2>
            <div className="mb-4">
              <p className="text-gray-700 mb-2">
                Producto: <span className="font-bold">{transferProduct.name}</span>
              </p>
              <p className="text-gray-700 mb-4">
                Stock en Bodega: <span className="font-bold">{transferProduct.stock_warehouse}</span> unidades
              </p>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Cantidad a transferir
              </label>
              <input
                type="number"
                min="1"
                max={transferProduct.stock_warehouse}
                value={transferAmount}
                onChange={(e) => setTransferAmount(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <div className="flex space-x-3">
              <button
                onClick={() => {
                  setTransferProduct(null);
                  setTransferAmount('');
                }}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleTransfer}
                className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
              >
                Transferir
              </button>
            </div>
          </div>
        </div>
      )}

      {showScanner && (
        <BarcodeScanner
          onScan={handleBarcodeScanned}
          onClose={() => setShowScanner(false)}
        />
      )}

      {showImportCSV && (
        <ImportInventoryCSV
          onClose={() => setShowImportCSV(false)}
          onComplete={() => {
            setShowImportCSV(false);
            loadData(1, searchTerm, selectedCategory);
          }}
        />
      )}

      {showUpdateBarcodes && (
        <UpdateBarcodesCSV
          onClose={() => setShowUpdateBarcodes(false)}
          onComplete={() => {
            setShowUpdateBarcodes(false);
            loadData(1, searchTerm, selectedCategory);
          }}
        />
      )}
    </div>
  );
}
