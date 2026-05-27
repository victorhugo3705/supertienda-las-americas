import { useState, useEffect } from 'react';
import { Store, Warehouse, TrendingDown, ChevronRight, Package, Search, Pencil } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';
import type { Product, Category } from '../types/database';
import { getCategoryIcon, getCategoryColor } from '../utils/categoryIcons';
import ProductEditModal from './ProductEditModal';

type InventoryLocation = 'exhibition' | 'warehouse' | null;

interface CategoryStock {
  category: Category;
  exhibitionStock: number;
  warehouseStock: number;
  totalStock: number;
  productCount: number;
  lowStockCount: number;
  products: Product[];
}

export default function InventoryReport() {
  const { activeStore, principalStore, isConsolidatedView } = useStore();
  const isSucursal = activeStore?.id && activeStore.id !== principalStore?.id;
  const [location, setLocation] = useState<InventoryLocation>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryStats, setCategoryStats] = useState<CategoryStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  useEffect(() => {
    loadData();
  }, [activeStore?.id, principalStore?.id, isConsolidatedView]);

  const loadData = async () => {
    setLoading(true);

    let allProducts: Product[] = [];

    if (isSucursal && activeStore?.id && !isConsolidatedView) {
      // Sucursal: solo cargar productos que tienen stock registrado para esta tienda
      let from = 0;
      const pageSize = 1000;
      while (true) {
        const { data, error } = await supabase
          .from('product_store_stock')
          .select('product_id, stock_exhibition, stock_warehouse, min_stock, products!inner(id, name, sku, barcode, description, unit_cost, price_pv, price_pv_sta, price_wholesale, price_special, price_box, active, category_id, has_iva, sold_by_weight, needs_review, expiration_date, supplier_id, min_stock)')
          .eq('store_id', activeStore.id)
          .range(from, from + pageSize - 1);

        if (error || !data || data.length === 0) break;

        const mapped = data
          .filter((row: any) => row.products)
          .map((row: any) => ({
            ...row.products,
            stock_exhibition: row.stock_exhibition ?? 0,
            stock_warehouse: row.stock_warehouse ?? 0,
            min_stock: row.min_stock ?? row.products.min_stock ?? 0,
          }));

        allProducts = [...allProducts, ...mapped];
        if (data.length < pageSize) break;
        from += pageSize;
      }
    } else {
      // Principal o vista consolidada: comportamiento original
      let from = 0;
      const pageSize = 1000;
      while (true) {
        const { data, error } = await supabase
          .from('products')
          .select('*, product_store_stock!left(stock_exhibition, stock_warehouse, store_id)')
          .order('name')
          .range(from, from + pageSize - 1);

        if (error || !data || data.length === 0) break;

        const mapped = data.map((p: any) => {
          if (!isConsolidatedView && activeStore?.id) {
            const ss = Array.isArray(p.product_store_stock)
              ? p.product_store_stock.find((s: any) => s.store_id === activeStore.id) || null
              : null;
            return { ...p, stock_exhibition: ss?.stock_exhibition ?? p.stock_exhibition, stock_warehouse: ss?.stock_warehouse ?? p.stock_warehouse, product_store_stock: undefined };
          }
          if (Array.isArray(p.product_store_stock) && p.product_store_stock.length > 0) {
            const totalEx = p.product_store_stock.reduce((s: number, ps: any) => s + (ps.stock_exhibition || 0), 0);
            const totalWh = p.product_store_stock.reduce((s: number, ps: any) => s + (ps.stock_warehouse || 0), 0);
            return { ...p, stock_exhibition: totalEx, stock_warehouse: totalWh, product_store_stock: undefined };
          }
          return { ...p, product_store_stock: undefined };
        });

        allProducts = [...allProducts, ...mapped];
        if (data.length < pageSize) break;
        from += pageSize;
      }
    }

    const categoriesResult = await supabase
      .from('categories')
      .select('*')
      .order('name');

    if (allProducts.length > 0) setProducts(allProducts);
    if (categoriesResult.data) {
      setCategories(categoriesResult.data);
      calculateCategoryStats(allProducts, categoriesResult.data);
    }
    setLoading(false);
  };

  const handleProductSaved = async (productId: string) => {
    const { data } = await supabase
      .from('products')
      .select('*')
      .eq('id', productId)
      .maybeSingle();

    if (data) {
      const updatedProducts = products.map(p => p.id === productId ? data : p);
      setProducts(updatedProducts);
      calculateCategoryStats(updatedProducts, categories);
    }
    setEditingProduct(null);
  };

  const calculateCategoryStats = (prods: Product[], cats: Category[]) => {
    const stats: CategoryStock[] = cats.map(cat => {
      const categoryProducts = prods.filter(p => p.category_id === cat.id);
      const exhibitionStock = categoryProducts.reduce((sum, p) => sum + (p.stock_exhibition || 0), 0);
      const warehouseStock = categoryProducts.reduce((sum, p) => sum + (p.stock_warehouse || 0), 0);
      const lowStockCount = categoryProducts.filter(p =>
        (p.stock_exhibition + p.stock_warehouse) <= p.min_stock
      ).length;

      return {
        category: cat,
        exhibitionStock,
        warehouseStock,
        totalStock: exhibitionStock + warehouseStock,
        productCount: categoryProducts.length,
        lowStockCount,
        products: categoryProducts,
      };
    });

    // Agregar productos sin categoría
    const uncategorizedProducts = prods.filter(p => !p.category_id);
    if (uncategorizedProducts.length > 0) {
      const exhibitionStock = uncategorizedProducts.reduce((sum, p) => sum + (p.stock_exhibition || 0), 0);
      const warehouseStock = uncategorizedProducts.reduce((sum, p) => sum + (p.stock_warehouse || 0), 0);
      const lowStockCount = uncategorizedProducts.filter(p =>
        (p.stock_exhibition + p.stock_warehouse) <= p.min_stock
      ).length;

      stats.push({
        category: {
          id: 'uncategorized',
          name: 'Sin Categoría',
          description: 'Productos sin categoría asignada',
          icon: 'package',
          active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        exhibitionStock,
        warehouseStock,
        totalStock: exhibitionStock + warehouseStock,
        productCount: uncategorizedProducts.length,
        lowStockCount,
        products: uncategorizedProducts,
      });
    }

    setCategoryStats(stats);
  };

  if (loading) {
    return <div className="text-center py-12">Cargando inventario...</div>;
  }

  const totalExhibition = products.reduce((sum, p) => sum + (p.stock_exhibition || 0), 0);
  const totalWarehouse = products.reduce((sum, p) => sum + (p.stock_warehouse || 0), 0);

  // Solo incluir productos con datos financieros coherentes: tienen costo, tienen precio de venta,
  // y el costo no supera el precio de venta (evita distorsión por productos con unidades distintas)
  const financialProducts = products.filter(p => {
    const cost = p.unit_cost || 0;
    const salePrice = p.price_pv_sta || p.price_pv || 0;
    return cost > 0 && salePrice > 0 && cost <= salePrice;
  });

  const totalInvestment = financialProducts.reduce((sum, p) => {
    const totalStock = (p.stock_exhibition || 0) + (p.stock_warehouse || 0);
    return sum + ((p.unit_cost || 0) * totalStock);
  }, 0);

  const totalSaleValue = financialProducts.reduce((sum, p) => {
    const totalStock = (p.stock_exhibition || 0) + (p.stock_warehouse || 0);
    const price = p.price_pv_sta || p.price_pv || 0;
    return sum + (price * totalStock);
  }, 0);

  const totalProfit = totalSaleValue - totalInvestment;

  const avgProfitPerUnit = financialProducts.length > 0
    ? financialProducts.reduce((sum, p) => {
        const salePrice = p.price_pv_sta || p.price_pv || 0;
        return sum + (salePrice - (p.unit_cost || 0));
      }, 0) / financialProducts.length
    : 0;

  const profitMarginPercentage = totalSaleValue > 0 ? (totalProfit / totalSaleValue) * 100 : 0;

  if (!location) {
    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold text-gray-900 mb-6">Inventario General</h2>

        <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg p-6 border border-green-200 mb-6">
          <h3 className="text-lg font-bold text-green-900 mb-4">Análisis Financiero del Inventario</h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
            <div className="bg-white/70 rounded-lg p-4 border border-blue-200">
              <p className="text-sm text-blue-700 font-medium mb-1">Inversión Total (Capital)</p>
              <p className="text-3xl font-bold text-blue-900">${totalInvestment.toFixed(2)}</p>
              <p className="text-xs text-blue-600 mt-1">Costo total del inventario</p>
            </div>
            <div className="bg-white/70 rounded-lg p-4 border border-purple-200">
              <p className="text-sm text-purple-700 font-medium mb-1">Valor de Venta Total</p>
              <p className="text-3xl font-bold text-purple-900">${totalSaleValue.toFixed(2)}</p>
              <p className="text-xs text-purple-600 mt-1">Si se vende todo al precio actual</p>
            </div>
            <div className="bg-white/70 rounded-lg p-4 border border-green-300">
              <p className="text-sm text-green-700 font-medium mb-1">Utilidad Total</p>
              <p className="text-3xl font-bold text-green-900">${totalProfit.toFixed(2)}</p>
              <p className="text-xs text-green-600 mt-1">Ganancia neta: {profitMarginPercentage.toFixed(1)}% de margen</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white/50 rounded-lg p-4">
              <p className="text-sm text-green-700 font-medium mb-1">Ganancia Promedio por Unidad</p>
              <p className="text-2xl font-bold text-green-900">${avgProfitPerUnit.toFixed(2)}</p>
              <p className="text-xs text-green-600 mt-1">Promedio de {financialProducts.length} productos</p>
            </div>
            <div className="bg-white/50 rounded-lg p-4">
              <p className="text-sm text-green-700 font-medium mb-1">Productos con Datos de Costo</p>
              <p className="text-2xl font-bold text-green-900">{financialProducts.length}</p>
              <p className="text-xs text-green-600 mt-1">De {products.length} productos totales</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg p-6 border border-blue-200">
            <div className="flex items-center justify-between mb-4">
              <Store className="w-12 h-12 text-blue-600" />
              <div className="text-right">
                <p className="text-sm text-blue-600 font-medium">Total Exhibición</p>
                <p className="text-3xl font-bold text-blue-900">{totalExhibition}</p>
              </div>
            </div>
            <button
              onClick={() => setLocation('exhibition')}
              className="w-full mt-4 flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              Ver Detalle por Categoría
              <ChevronRight className="w-5 h-5 ml-2" />
            </button>
          </div>

          <div className="bg-gradient-to-br from-orange-50 to-orange-100 rounded-lg p-6 border border-orange-200">
            <div className="flex items-center justify-between mb-4">
              <Warehouse className="w-12 h-12 text-orange-600" />
              <div className="text-right">
                <p className="text-sm text-orange-600 font-medium">Total Bodega</p>
                <p className="text-3xl font-bold text-orange-900">{totalWarehouse}</p>
              </div>
            </div>
            <button
              onClick={() => setLocation('warehouse')}
              className="w-full mt-4 flex items-center justify-center px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors"
            >
              Ver Detalle por Categoría
              <ChevronRight className="w-5 h-5 ml-2" />
            </button>
          </div>
        </div>

        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Resumen por Categoría</h3>
          <div className="space-y-4">
            {categoryStats.map(stat => {
              const CategoryIcon = getCategoryIcon(stat.category.name);
              const color = getCategoryColor(stat.category.name);

              return (
                <div key={stat.category.id} className="border-b border-gray-200 pb-4 last:border-b-0">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center">
                      <CategoryIcon className={`w-5 h-5 text-${color}-600 mr-2`} />
                      <span className="font-medium text-gray-900">{stat.category.name}</span>
                      {stat.lowStockCount > 0 && (
                        <span className="ml-2 flex items-center text-xs text-orange-600">
                          <TrendingDown className="w-4 h-4 mr-1" />
                          {stat.lowStockCount} bajo stock
                        </span>
                      )}
                    </div>
                    <span className="text-sm text-gray-500">{stat.productCount} productos</span>
                  </div>
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div>
                      <p className="text-gray-500">Exhibición</p>
                      <p className="font-semibold text-blue-600">{stat.exhibitionStock}</p>
                    </div>
                    <div>
                      <p className="text-gray-500">Bodega</p>
                      <p className="font-semibold text-orange-600">{stat.warehouseStock}</p>
                    </div>
                    <div>
                      <p className="text-gray-500">Total</p>
                      <p className="font-semibold text-gray-900">{stat.totalStock}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const locationName = location === 'exhibition' ? 'Exhibición' : 'Bodega';
  const colorClass = location === 'exhibition' ? 'blue' : 'orange';

  const categoryStatsForLocation = categoryStats.map(stat => {
    const stockValue = location === 'exhibition' ? stat.exhibitionStock : stat.warehouseStock;

    const filteredProducts = stat.products.filter(product => {
      if (searchTerm) {
        const matchesSearch =
          product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          product.sku?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          product.barcode?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          product.description?.toLowerCase().includes(searchTerm.toLowerCase());
        return matchesSearch;
      }
      return true;
    });

    return {
      ...stat,
      locationStock: stockValue,
      products: filteredProducts,
    };
  }).filter(stat => stat.locationStock > 0 && stat.products.length > 0);

  const totalFilteredProducts = categoryStatsForLocation.reduce((sum, stat) => sum + stat.products.length, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => setLocation(null)}
          className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
        >
          ← Volver
        </button>
        <h2 className="text-2xl font-bold text-gray-900">Inventario de {locationName}</h2>
        <div className="w-32"></div>
      </div>

      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
        <label className="block text-sm font-semibold text-gray-700 mb-2">
          Buscar Producto
        </label>
        <div className="relative">
          <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input
            type="text"
            placeholder="Buscar por nombre, SKU, código de barras o descripción..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-12 pr-4 py-3 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-base"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-4 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <span className="text-xl">×</span>
            </button>
          )}
        </div>
        {searchTerm && (
          <p className="text-sm text-gray-600 mt-2">
            Encontrados: {totalFilteredProducts} producto{totalFilteredProducts !== 1 ? 's' : ''}
          </p>
        )}
      </div>

      <div className="space-y-6">
        {categoryStatsForLocation.map(stat => {
          const CategoryIcon = getCategoryIcon(stat.category.name);

          return (
            <div key={stat.category.id} className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 overflow-hidden">
              <div className="bg-gradient-to-r from-blue-50 to-blue-100 px-6 py-4 border-b border-gray-200">
                <div className="flex items-center gap-3">
                  <CategoryIcon className="w-6 h-6 text-blue-600" />
                  <h2 className="text-xl font-bold text-gray-900">{stat.category.name}</h2>
                  <span className="ml-auto text-sm text-gray-600 bg-white px-3 py-1 rounded-full">
                    {stat.productCount} {stat.productCount === 1 ? 'producto' : 'productos'}
                  </span>
                  {stat.lowStockCount > 0 && (
                    <span className="flex items-center text-xs text-orange-600 bg-orange-50 px-3 py-1 rounded-full">
                      <TrendingDown className="w-4 h-4 mr-1" />
                      {stat.lowStockCount} bajo stock
                    </span>
                  )}
                </div>
              </div>

              <div className="p-6">
                <div className="grid grid-cols-3 gap-4 mb-6 pb-4 border-b border-gray-200">
                  <div>
                    <p className="text-sm text-gray-500 mb-1">Stock {locationName}</p>
                    <p className={`text-2xl font-bold text-${colorClass}-600`}>{stat.locationStock}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500 mb-1">Stock Total</p>
                    <p className="text-2xl font-bold text-gray-900">{stat.totalStock}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500 mb-1">Porcentaje</p>
                    <p className="text-2xl font-bold text-gray-900">
                      {stat.totalStock > 0 ? Math.round((stat.locationStock / stat.totalStock) * 100) : 0}%
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  {stat.products.map(product => {
                    const productStock = location === 'exhibition' ? product.stock_exhibition : product.stock_warehouse;
                    if (productStock === 0) return null;

                    const totalStock = (product.stock_exhibition || 0) + (product.stock_warehouse || 0);
                    const unitCost = product.unit_cost || 0;
                    const pv = product.price_pv || product.price || 0;
                    const profitPerUnit = pv - unitCost;
                    const totalProfit = profitPerUnit * totalStock;

                    return (
                      <div key={product.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-3 mb-1 flex-wrap">
                            <h4 className="font-semibold text-gray-900">{product.name}</h4>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-lg font-bold text-blue-600">${pv.toFixed(2)}</span>
                              {product.price_pv_sta && product.price_pv_sta > 0 && (
                                <span className="text-sm text-green-600 bg-green-50 px-2 py-1 rounded">
                                  PV.STA: ${product.price_pv_sta.toFixed(2)}
                                </span>
                              )}
                            </div>
                          </div>
                          <p className="text-sm text-gray-600 mb-2">{product.description || 'Sin descripción'}</p>
                          {unitCost > 0 && (
                            <div className="flex items-center gap-4 text-xs flex-wrap">
                              <div className="flex items-center gap-1">
                                <span className="text-gray-500">Costo:</span>
                                <span className="font-semibold text-gray-700">${unitCost.toFixed(2)}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="text-gray-500">Ganancia/u:</span>
                                <span className={`font-semibold ${profitPerUnit > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  ${profitPerUnit.toFixed(2)}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="text-gray-500">Ganancia Total:</span>
                                <span className={`font-bold ${totalProfit > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  ${totalProfit.toFixed(2)}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 ml-4 flex-shrink-0">
                          <div className="text-right">
                            <p className="text-sm text-gray-500">Stock</p>
                            <p className="text-xl font-bold text-gray-900">{productStock}</p>
                          </div>
                          <button
                            onClick={() => setEditingProduct(product)}
                            className="p-2 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                            title="Editar producto"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}

        {categoryStatsForLocation.length === 0 && searchTerm && (
          <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-12 text-center">
            <Package className="w-16 h-16 text-gray-400 mx-auto mb-4" />
            <p className="text-gray-500 text-lg">No se encontraron productos que coincidan con "{searchTerm}"</p>
          </div>
        )}
      </div>

      {editingProduct && (
        <ProductEditModal
          product={editingProduct}
          categories={categories}
          onClose={() => setEditingProduct(null)}
          onSave={() => handleProductSaved(editingProduct.id)}
        />
      )}
    </div>
  );
}
