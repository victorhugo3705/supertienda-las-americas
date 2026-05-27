import { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp,
  Package,
  ShoppingCart,
  DollarSign,
  AlertTriangle,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  User,
  Clock,
  LogIn,
  LogOut as LogOutIcon,
  Trash2,
  FileText,
  TrendingDown,
  Search,
  Calendar,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';
import type { Product, Sale } from '../types/database';

function StoreSwitcher() {
  const { stores, activeStore, setActiveStore, isConsolidatedView, setConsolidatedView } = useStore();
  return (
    <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-xl p-1 shadow-sm flex-wrap">
      {stores.map((store) => {
        const isActive = !isConsolidatedView && activeStore?.id === store.id;
        const color = store.code === 'principal' ? 'bg-blue-600' : 'bg-emerald-600';
        const dotColor = store.code === 'principal' ? 'bg-blue-400' : 'bg-emerald-400';
        return (
          <button
            key={store.id}
            onClick={() => { setConsolidatedView(false); setActiveStore(store); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${isActive ? `${color} text-white` : 'text-gray-600 hover:bg-gray-100'}`}
          >
            <span className={`w-2 h-2 rounded-full inline-block ${isActive ? 'bg-white/70' : dotColor}`} />
            {store.code === 'principal' ? 'Principal' : 'Sucursal'}
          </button>
        );
      })}
      <button
        onClick={() => setConsolidatedView(true)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${isConsolidatedView ? 'bg-gray-800 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
      >
        <span className={`w-2 h-2 rounded-full inline-block ${isConsolidatedView ? 'bg-white/70' : 'bg-gray-400'}`} />
        Consolidado
      </button>
    </div>
  );
}

interface Stats {
  totalSales: number;
  totalRevenue: number;
  productsCount: number;
  lowStockCount: number;
  todaySales: number;
  todayRevenue: number;
  yesterdaySales: number;
  yesterdayRevenue: number;
  todayProfit: number;
  todayExpenses: number;
  todayNetProfit: number;
}

interface ProfitPeriodStats {
  salesCount: number;
  revenue: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  profitMargin: number;
  label: string;
  badCostItems: { productName: string; unitCost: number; unitPrice: number }[];
}

interface EmployeeSession {
  id: string;
  user_id: string;
  module: string;
  login_time: string;
  logout_time: string | null;
  employee: {
    first_name: string;
    last_name: string;
    photo_url: string | null;
  };
}

interface ProductSalesStats extends Product {
  total_sold: number;
  total_revenue: number;
}

export default function Dashboard() {
  const { activeStore, isConsolidatedView } = useStore();
  const [stats, setStats] = useState<Stats>({
    totalSales: 0,
    totalRevenue: 0,
    productsCount: 0,
    lowStockCount: 0,
    todaySales: 0,
    todayRevenue: 0,
    yesterdaySales: 0,
    yesterdayRevenue: 0,
    todayProfit: 0,
    todayExpenses: 0,
    todayNetProfit: 0,
  });
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [lowStockProducts, setLowStockProducts] = useState<Product[]>([]);
  const [activeSessions, setActiveSessions] = useState<EmployeeSession[]>([]);
  const [recentSessions, setRecentSessions] = useState<EmployeeSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [zeroStockProducts, setZeroStockProducts] = useState<Product[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [topSellingProducts, setTopSellingProducts] = useState<ProductSalesStats[]>([]);
  const [leastSellingProducts, setLeastSellingProducts] = useState<ProductSalesStats[]>([]);
  const [showProductAnalysis, setShowProductAnalysis] = useState(false);
  const [periodType, setPeriodType] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('month');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [filteredTopSelling, setFilteredTopSelling] = useState<ProductSalesStats[]>([]);
  const [filteredLeastSelling, setFilteredLeastSelling] = useState<ProductSalesStats[]>([]);
  const [filteredZeroStock, setFilteredZeroStock] = useState<Product[]>([]);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [periodLabel, setPeriodLabel] = useState('');
  const [searchedProductSales, setSearchedProductSales] = useState<ProductSalesStats | null>(null);
  const [productNotFound, setProductNotFound] = useState(false);
  const [profitPeriod, setProfitPeriod] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('today');
  const [profitCustomFrom, setProfitCustomFrom] = useState('');
  const [profitCustomTo, setProfitCustomTo] = useState('');
  const [profitStats, setProfitStats] = useState<ProfitPeriodStats | null>(null);
  const [profitLoading, setProfitLoading] = useState(false);
  const [registerStats, setRegisterStats] = useState<Array<{
    register: number;
    salesCount: number;
    revenue: number;
    grossProfit: number;
  }>>([]);
  const [registerStatsLoading, setRegisterStatsLoading] = useState(false);

  useEffect(() => {
    loadDashboardData();
    loadProfitStats('today');
    loadRegisterStats();
  }, [activeStore?.id, isConsolidatedView]);

  const loadRegisterStats = async () => {
    setRegisterStatsLoading(true);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const end = new Date(); end.setHours(23, 59, 59, 999);

    let regQuery = supabase
      .from('sales')
      .select('total, register_number, sale_items(unit_price, unit_cost, quantity)')
      .eq('status', 'completed')
      .gte('created_at', today.toISOString())
      .lte('created_at', end.toISOString());
    if (!isConsolidatedView && activeStore?.id) regQuery = regQuery.eq('store_id', activeStore.id);
    const { data: salesData } = await regQuery;

    const byRegister: Record<number, { salesCount: number; revenue: number; grossProfit: number }> = {
      1: { salesCount: 0, revenue: 0, grossProfit: 0 },
      2: { salesCount: 0, revenue: 0, grossProfit: 0 },
      3: { salesCount: 0, revenue: 0, grossProfit: 0 },
    };

    for (const sale of salesData || []) {
      const reg = sale.register_number || 1;
      if (!byRegister[reg]) byRegister[reg] = { salesCount: 0, revenue: 0, grossProfit: 0 };
      byRegister[reg].salesCount += 1;
      byRegister[reg].revenue += parseFloat(sale.total?.toString() || '0');
      if (sale.sale_items && Array.isArray(sale.sale_items)) {
        for (const item of sale.sale_items) {
          const price = parseFloat(item.unit_price?.toString() || '0');
          const cost = parseFloat(item.unit_cost?.toString() || '0');
          const qty = parseFloat(item.quantity?.toString() || '0');
          if (item.sold_by_weight || (cost > price && price > 0)) {
            byRegister[reg].grossProfit += price * 0.20 * qty;
          } else {
            byRegister[reg].grossProfit += (price - cost) * qty;
          }
        }
      }
    }

    setRegisterStats([1, 2, 3].map(r => ({ register: r, ...byRegister[r] })));
    setRegisterStatsLoading(false);
  };

  const getProfitPeriodDates = (type: typeof profitPeriod, from?: string, to?: string) => {
    const now = new Date();
    let start: Date;
    let end: Date = new Date(now);
    end.setHours(23, 59, 59, 999);
    switch (type) {
      case 'today':
        start = new Date(now); start.setHours(0, 0, 0, 0);
        return { start, end, label: 'Hoy' };
      case 'yesterday':
        start = new Date(now); start.setDate(start.getDate() - 1); start.setHours(0, 0, 0, 0);
        end = new Date(start); end.setHours(23, 59, 59, 999);
        return { start, end, label: 'Ayer' };
      case 'week':
        start = new Date(now); start.setDate(start.getDate() - 6); start.setHours(0, 0, 0, 0);
        return { start, end, label: 'Últimos 7 días' };
      case 'month':
        start = new Date(now); start.setDate(start.getDate() - 29); start.setHours(0, 0, 0, 0);
        return { start, end, label: 'Últimos 30 días' };
      case 'custom':
        if (!from || !to) return null;
        return { start: new Date(from + 'T00:00:00'), end: new Date(to + 'T23:59:59'), label: `${from} → ${to}` };
      default:
        return null;
    }
  };

  const loadProfitStats = async (type: typeof profitPeriod, from?: string, to?: string) => {
    const period = getProfitPeriodDates(type, from, to);
    if (!period) return;
    setProfitLoading(true);

    let salesQ = supabase
      .from('sales')
      .select('*, sale_items(*)')
      .eq('status', 'completed')
      .gte('created_at', period.start.toISOString())
      .lte('created_at', period.end.toISOString());
    if (!isConsolidatedView && activeStore?.id) salesQ = salesQ.eq('store_id', activeStore.id);

    let expQ = supabase
      .from('expenses')
      .select('amount')
      .gte('date', period.start.toISOString().split('T')[0])
      .lte('date', period.end.toISOString().split('T')[0]);
    if (!isConsolidatedView && activeStore?.id) expQ = expQ.eq('store_id', activeStore.id);

    const [salesRes, expensesRes] = await Promise.all([salesQ, expQ]);

    const sales = salesRes.data || [];
    const revenue = sales.reduce((sum, s) => sum + parseFloat(s.total?.toString() || '0'), 0);

    const FIXED_MARGIN = 0.20;

    let grossProfit = 0;
    const badCostMap: Record<string, { productName: string; unitCost: number; unitPrice: number }> = {};
    for (const sale of sales) {
      if (sale.sale_items && Array.isArray(sale.sale_items)) {
        for (const item of sale.sale_items) {
          const unitPrice = parseFloat(item.unit_price?.toString() || '0');
          const quantity = parseFloat(item.quantity?.toString() || '0');
          const cost = parseFloat(item.unit_cost?.toString() || '0');

          if (item.sold_by_weight) {
            // Variable-price products (BAZAR, FRUTAS Y VERDURAS, POLLO, etc.) always 20% margin
            grossProfit += unitPrice * FIXED_MARGIN * quantity;
          } else if (cost > unitPrice && unitPrice > 0) {
            // Cost > price is corrupt data — flag it and use 20% fallback
            const key = item.product_id || item.product_name || 'unknown';
            if (!badCostMap[key]) {
              badCostMap[key] = { productName: item.product_name || 'Desconocido', unitCost: cost, unitPrice };
            }
            grossProfit += unitPrice * FIXED_MARGIN * quantity;
          } else {
            grossProfit += (unitPrice - cost) * quantity;
          }
        }
      }
    }

    const expenses = (expensesRes.data || []).reduce((sum, e) => sum + parseFloat(e.amount?.toString() || '0'), 0);
    const netProfit = grossProfit - expenses;
    const profitMargin = revenue > 0 ? (netProfit / revenue) * 100 : 0;

    setProfitStats({
      salesCount: sales.length,
      revenue,
      grossProfit,
      expenses,
      netProfit,
      profitMargin,
      label: period.label,
      badCostItems: Object.values(badCostMap),
    });
    setProfitLoading(false);
  };

  const loadDashboardData = async () => {
    setLoading(true);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    // Obtener todos los productos con count en una sola query
    const { data: allProductsForStock, count: totalProductsCount } = await supabase
      .from('products')
      .select('*', { count: 'exact' })
      .limit(10000);

    const lowStockProducts = allProductsForStock?.filter(p => p.stock <= p.min_stock) || [];

    if (allProductsForStock) setAllProducts(allProductsForStock);

    // Productos con 0 unidades (sin stock en exhibición ni bodega)
    const zeroStock = allProductsForStock?.filter(p =>
      (p.stock_exhibition || 0) === 0 && (p.stock_warehouse || 0) === 0
    ) || [];

    let mainSalesQ = supabase.from('sales').select('*, sale_items(*)').eq('status', 'completed').order('created_at', { ascending: false });
    if (!isConsolidatedView && activeStore?.id) mainSalesQ = mainSalesQ.eq('store_id', activeStore.id);

    let activeSessionsQ = supabase
      .from('work_sessions')
      .select(`id, user_id, module, login_time, logout_time, employee:users!user_id(first_name, last_name, photo_url)`)
      .is('logout_time', null)
      .order('login_time', { ascending: false });
    if (!isConsolidatedView && activeStore?.id) activeSessionsQ = activeSessionsQ.eq('store_id', activeStore.id);

    let recentSessionsQ = supabase
      .from('work_sessions')
      .select(`id, user_id, module, login_time, logout_time, employee:users!user_id(first_name, last_name, photo_url)`)
      .not('logout_time', 'is', null)
      .gte('login_time', today.toISOString())
      .order('logout_time', { ascending: false })
      .limit(10);
    if (!isConsolidatedView && activeStore?.id) recentSessionsQ = recentSessionsQ.eq('store_id', activeStore.id);

    let expensesQ = supabase.from('expenses').select('*').gte('date', today.toISOString().split('T')[0]);
    if (!isConsolidatedView && activeStore?.id) expensesQ = expensesQ.eq('store_id', activeStore.id);

    const [salesResult, activeSessionsResult, recentSessionsResult, expensesResult] = await Promise.all([
      mainSalesQ, activeSessionsQ, recentSessionsQ, expensesQ,
    ]);

    const lowStockResult = { data: lowStockProducts };

    if (salesResult.data) {
      const allSales = salesResult.data;
      const todaySales = allSales.filter((s) => new Date(s.created_at) >= today);
      const yesterdaySales = allSales.filter(
        (s) => new Date(s.created_at) >= yesterday && new Date(s.created_at) < today
      );

      const FIXED_MARGIN = 0.20;

      const calcProfit = (sales: typeof allSales) => {
        let profit = 0;
        for (const sale of sales) {
          if (sale.sale_items && Array.isArray(sale.sale_items)) {
            for (const item of sale.sale_items) {
              const unitPrice = parseFloat(item.unit_price?.toString() || '0');
              const quantity = parseFloat(item.quantity?.toString() || '0');

              if (item.sold_by_weight) {
                profit += unitPrice * FIXED_MARGIN * quantity;
              } else {
                let cost = parseFloat(item.unit_cost?.toString() || '0');
                if (cost === 0) {
                  const product = allProductsForStock?.find(p => p.id === item.product_id);
                  cost = parseFloat(product?.unit_cost?.toString() || '0');
                }
                if (cost > unitPrice && unitPrice > 0) {
                  profit += unitPrice * FIXED_MARGIN * quantity;
                } else {
                  profit += (unitPrice - cost) * quantity;
                }
              }
            }
          }
        }
        return profit;
      };

      const todayProfit = calcProfit(todaySales);

      // Calcular productos más vendidos y menos vendidos
      const productSalesMap = new Map<string, { product: Product; totalSold: number; totalRevenue: number }>();

      for (const sale of allSales) {
        if (sale.sale_items && Array.isArray(sale.sale_items)) {
          for (const item of sale.sale_items) {
            const product = allProductsForStock?.find(p => p.id === item.product_id);
            if (product) {
              const quantity = parseFloat(item.quantity?.toString() || '0');
              const revenue = parseFloat(item.subtotal?.toString() || '0');

              const existing = productSalesMap.get(item.product_id);
              if (existing) {
                existing.totalSold += quantity;
                existing.totalRevenue += revenue;
              } else {
                productSalesMap.set(item.product_id, {
                  product,
                  totalSold: quantity,
                  totalRevenue: revenue,
                });
              }
            }
          }
        }
      }

      const productSalesArray = Array.from(productSalesMap.values())
        .map(item => ({
          ...item.product,
          total_sold: item.totalSold,
          total_revenue: item.totalRevenue,
        }));

      // Ordenar por más vendidos
      const topSelling = [...productSalesArray]
        .sort((a, b) => b.total_sold - a.total_sold)
        .slice(0, 20);

      // Ordenar por menos vendidos (excluyendo productos con 0 ventas)
      const leastSelling = [...productSalesArray]
        .filter(p => p.total_sold > 0)
        .sort((a, b) => a.total_sold - b.total_sold)
        .slice(0, 20);

      setTopSellingProducts(topSelling);
      setLeastSellingProducts(leastSelling);
      setZeroStockProducts(zeroStock);

      const todayExpenses = expensesResult.data?.reduce((sum, e) => sum + parseFloat(e.amount?.toString() || '0'), 0) || 0;
      const todayNetProfit = todayProfit - todayExpenses;

      setStats({
        totalSales: allSales.length,
        totalRevenue: allSales.reduce((sum, s) => sum + parseFloat(s.total?.toString() || '0'), 0),
        productsCount: totalProductsCount || 0,
        lowStockCount: lowStockResult.data?.length || 0,
        todaySales: todaySales.length,
        todayRevenue: todaySales.reduce((sum, s) => sum + parseFloat(s.total?.toString() || '0'), 0),
        yesterdaySales: yesterdaySales.length,
        yesterdayRevenue: yesterdaySales.reduce((sum, s) => sum + parseFloat(s.total?.toString() || '0'), 0),
        todayProfit,
        todayExpenses,
        todayNetProfit,
      });

      setRecentSales(allSales.slice(0, 5));
    }

    if (lowStockResult.data) {
      setLowStockProducts(lowStockResult.data.slice(0, 5));
    }

    if (activeSessionsResult.data) {
      setActiveSessions(activeSessionsResult.data as EmployeeSession[]);
    }

    if (recentSessionsResult.data) {
      setRecentSessions(recentSessionsResult.data as EmployeeSession[]);
    }

    setLoading(false);
  };

  const getPeriodDates = useCallback((type: typeof periodType, from?: string, to?: string) => {
    const now = new Date();
    let start: Date;
    let end: Date = new Date(now);
    end.setHours(23, 59, 59, 999);

    switch (type) {
      case 'today':
        start = new Date(now);
        start.setHours(0, 0, 0, 0);
        return { start, end, label: 'Hoy' };
      case 'yesterday':
        start = new Date(now);
        start.setDate(start.getDate() - 1);
        start.setHours(0, 0, 0, 0);
        end = new Date(start);
        end.setHours(23, 59, 59, 999);
        return { start, end, label: 'Ayer' };
      case 'week':
        start = new Date(now);
        start.setDate(start.getDate() - 6);
        start.setHours(0, 0, 0, 0);
        return { start, end, label: 'Últimos 7 días' };
      case 'month':
        start = new Date(now);
        start.setDate(start.getDate() - 29);
        start.setHours(0, 0, 0, 0);
        return { start, end, label: 'Últimos 30 días' };
      case 'custom':
        if (!from || !to) return null;
        start = new Date(from + 'T00:00:00');
        end = new Date(to + 'T23:59:59');
        return {
          start, end,
          label: `${from} → ${to}`
        };
      default:
        return null;
    }
  }, []);

  const loadAnalysisForPeriod = useCallback(async (type: typeof periodType, from?: string, to?: string) => {
    const period = getPeriodDates(type, from, to);
    if (!period) return;

    setAnalysisLoading(true);
    setPeriodLabel(period.label);
    setSearchedProductSales(null);
    setProductNotFound(false);
    setProductSearch('');

    const { data: salesData } = await supabase
      .from('sales')
      .select('*, sale_items(*)')
      .eq('status', 'completed')
      .gte('created_at', period.start.toISOString())
      .lte('created_at', period.end.toISOString());

    const { data: productsData } = await supabase
      .from('products')
      .select('*')
      .limit(10000);

    const allProds = productsData || [];
    const allSales = salesData || [];

    const productSalesMap = new Map<string, { product: Product; totalSold: number; totalRevenue: number }>();

    for (const sale of allSales) {
      if (sale.sale_items && Array.isArray(sale.sale_items)) {
        for (const item of sale.sale_items) {
          const product = allProds.find((p: Product) => p.id === item.product_id);
          if (product) {
            const quantity = parseFloat(item.quantity?.toString() || '0');
            const revenue = parseFloat(item.subtotal?.toString() || '0');
            const existing = productSalesMap.get(item.product_id);
            if (existing) {
              existing.totalSold += quantity;
              existing.totalRevenue += revenue;
            } else {
              productSalesMap.set(item.product_id, { product, totalSold: quantity, totalRevenue: revenue });
            }
          }
        }
      }
    }

    const productSalesArray = Array.from(productSalesMap.values()).map(item => ({
      ...item.product,
      total_sold: item.totalSold,
      total_revenue: item.totalRevenue,
    }));

    const top = [...productSalesArray].sort((a, b) => b.total_sold - a.total_sold).slice(0, 20);
    const least = [...productSalesArray].filter(p => p.total_sold > 0).sort((a, b) => a.total_sold - b.total_sold).slice(0, 20);

    const zeroStock = allProds.filter((p: Product) =>
      (p.stock_exhibition || 0) === 0 && (p.stock_warehouse || 0) === 0
    );

    setTopSellingProducts(top);
    setLeastSellingProducts(least);
    setZeroStockProducts(zeroStock);
    setFilteredTopSelling(top);
    setFilteredLeastSelling(least);
    setFilteredZeroStock(zeroStock);
    setAllProducts(allProds);
    setAnalysisLoading(false);
  }, [getPeriodDates]);

  useEffect(() => {
    if (showProductAnalysis) {
      loadAnalysisForPeriod(periodType, customDateFrom, customDateTo);
    }
  }, [showProductAnalysis, loadAnalysisForPeriod, periodType]);

  const handlePeriodChange = (type: typeof periodType) => {
    setPeriodType(type);
    if (type !== 'custom') {
      loadAnalysisForPeriod(type);
    }
  };

  const handleCustomSearch = () => {
    if (customDateFrom && customDateTo) {
      loadAnalysisForPeriod('custom', customDateFrom, customDateTo);
    }
  };

  const handleProductSearch = (term: string) => {
    setProductSearch(term);
    setSearchedProductSales(null);
    setProductNotFound(false);

    if (!term.trim()) {
      setFilteredTopSelling(topSellingProducts);
      setFilteredLeastSelling(leastSellingProducts);
      setFilteredZeroStock(zeroStockProducts);
      return;
    }

    const lower = term.toLowerCase();

    const matchTop = topSellingProducts.filter(p =>
      p.name.toLowerCase().includes(lower) || p.sku?.toLowerCase().includes(lower)
    );
    const matchLeast = leastSellingProducts.filter(p =>
      p.name.toLowerCase().includes(lower) || p.sku?.toLowerCase().includes(lower)
    );
    const matchZero = zeroStockProducts.filter(p =>
      p.name.toLowerCase().includes(lower) || p.sku?.toLowerCase().includes(lower)
    );

    setFilteredTopSelling(matchTop);
    setFilteredLeastSelling(matchLeast);
    setFilteredZeroStock(matchZero);

    if (matchTop.length === 0 && matchLeast.length === 0) {
      const productInAll = allProducts.find(p =>
        p.name.toLowerCase().includes(lower) || p.sku?.toLowerCase().includes(lower)
      );
      if (productInAll) {
        setSearchedProductSales({
          ...productInAll,
          total_sold: 0,
          total_revenue: 0,
        });
      } else {
        setProductNotFound(true);
      }
    }
  };

  const calculateChange = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
  };

  const salesChange = calculateChange(stats.todaySales, stats.yesterdaySales);
  const revenueChange = calculateChange(stats.todayRevenue, stats.yesterdayRevenue);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('es-MX', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatTime = (dateString: string) => {
    return new Date(dateString).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getModuleName = (module: string) => {
    switch (module) {
      case 'pos':
        return 'Punto de Venta';
      case 'inventory':
        return 'Inventario';
      case 'inventory_exhibition':
        return 'Inventario - Exhibición';
      case 'inventory_warehouse':
        return 'Inventario - Bodega';
      default:
        return module;
    }
  };

  const calculateSessionDuration = (loginTime: string, logoutTime: string | null) => {
    const start = new Date(loginTime);
    const end = logoutTime ? new Date(logoutTime) : new Date();
    const diffMs = end.getTime() - start.getTime();
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  };

  if (loading) {
    return <div className="text-center py-12">Cargando dashboard...</div>;
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
        <StoreSwitcher />
      </div>

      {/* Panel de Ganancias por Período */}
      <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-xl shadow-sm border border-green-200 p-6 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-green-600" />
            <h2 className="text-lg font-bold text-green-900">Resumen de Ganancias</h2>
            {profitStats && <span className="text-sm text-green-700 font-medium">— {profitStats.label}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {(['today', 'yesterday', 'week', 'month', 'custom'] as const).map((p) => (
              <button
                key={p}
                onClick={() => {
                  setProfitPeriod(p);
                  if (p !== 'custom') loadProfitStats(p);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  profitPeriod === p
                    ? 'bg-green-700 text-white'
                    : 'bg-white text-green-700 border border-green-300 hover:bg-green-100'
                }`}
              >
                {p === 'today' ? 'Hoy' : p === 'yesterday' ? 'Ayer' : p === 'week' ? '7 días' : p === 'month' ? '30 días' : 'Período'}
              </button>
            ))}
          </div>
        </div>

        {profitPeriod === 'custom' && (
          <div className="flex flex-wrap gap-2 mb-4">
            <input
              type="date"
              value={profitCustomFrom}
              onChange={e => setProfitCustomFrom(e.target.value)}
              className="border border-green-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-400"
            />
            <input
              type="date"
              value={profitCustomTo}
              onChange={e => setProfitCustomTo(e.target.value)}
              className="border border-green-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-400"
            />
            <button
              onClick={() => { if (profitCustomFrom && profitCustomTo) loadProfitStats('custom', profitCustomFrom, profitCustomTo); }}
              className="px-4 py-1.5 bg-green-700 text-white rounded-lg text-sm font-semibold hover:bg-green-800 transition-colors"
            >
              Buscar
            </button>
          </div>
        )}

        {profitLoading ? (
          <div className="text-center py-4 text-green-700 text-sm">Calculando...</div>
        ) : profitStats ? (
          <div className="space-y-4">
            {profitStats.badCostItems.length > 0 && (
              <div className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-300 rounded-xl">
                <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-amber-800">Costo incorrecto detectado — datos corregidos automaticamente en este calculo</p>
                  <p className="text-xs text-amber-700 mt-0.5">
                    {profitStats.badCostItems.map(b => (
                      <span key={b.productName}>
                        <strong>{b.productName}</strong>: costo ${b.unitCost.toFixed(2)} &gt; precio ${b.unitPrice.toFixed(2)} — corrija el costo en Inventario
                      </span>
                    ))}
                  </p>
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white/80 rounded-lg p-4 border border-green-100">
                <div className="text-xs text-gray-500 mb-1">Ventas</div>
                <div className="text-2xl font-bold text-gray-900">{profitStats.salesCount}</div>
                <div className="text-xs text-gray-400">transacciones</div>
              </div>
              <div className="bg-white/80 rounded-lg p-4 border border-green-100">
                <div className="text-xs text-gray-500 mb-1">Ingresos</div>
                <div className="text-2xl font-bold text-gray-900">${profitStats.revenue.toFixed(2)}</div>
                <div className="text-xs text-gray-400">total cobrado</div>
              </div>
              <div className="bg-white/80 rounded-lg p-4 border border-green-100">
                <div className="text-xs text-gray-500 mb-1">Ganancia Bruta</div>
                <div className="text-2xl font-bold text-blue-700">${profitStats.grossProfit.toFixed(2)}</div>
                <div className="text-xs text-gray-400">venta - costo</div>
              </div>
              <div className={`rounded-lg p-4 border ${profitStats.grossProfit >= 0 ? 'bg-green-100 border-green-300' : 'bg-red-50 border-red-300'}`}>
                <div className="text-xs text-gray-500 mb-1">Utilidad Neta</div>
                <div className={`text-2xl font-bold ${profitStats.grossProfit >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                  ${profitStats.grossProfit.toFixed(2)}
                </div>
                <div className={`text-sm font-bold mt-1 ${profitStats.grossProfit >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                  {profitStats.revenue > 0 ? ((profitStats.grossProfit / profitStats.revenue) * 100).toFixed(1) : '0.0'}% margen
                </div>
                <div className="text-xs text-gray-400">venta - costo productos</div>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-gray-500">Ventas Hoy</div>
            <ShoppingCart className="w-5 h-5 text-blue-600" />
          </div>
          <div className="text-3xl font-bold text-gray-900 mb-1">{stats.todaySales}</div>
          <div className="flex items-center text-sm">
            {salesChange >= 0 ? (
              <>
                <ArrowUp className="w-4 h-4 text-green-600 mr-1" />
                <span className="text-green-600 font-semibold">{salesChange.toFixed(1)}%</span>
              </>
            ) : (
              <>
                <ArrowDown className="w-4 h-4 text-red-600 mr-1" />
                <span className="text-red-600 font-semibold">{Math.abs(salesChange).toFixed(1)}%</span>
              </>
            )}
            <span className="text-gray-500 ml-1">vs ayer</span>
          </div>
        </div>

        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-gray-500">Ingresos Hoy</div>
            <DollarSign className="w-5 h-5 text-green-600" />
          </div>
          <div className="text-3xl font-bold text-gray-900 mb-1">
            ${stats.todayRevenue.toFixed(0)}
          </div>
          <div className="flex items-center text-sm">
            {revenueChange >= 0 ? (
              <>
                <ArrowUp className="w-4 h-4 text-green-600 mr-1" />
                <span className="text-green-600 font-semibold">{revenueChange.toFixed(1)}%</span>
              </>
            ) : (
              <>
                <ArrowDown className="w-4 h-4 text-red-600 mr-1" />
                <span className="text-red-600 font-semibold">
                  {Math.abs(revenueChange).toFixed(1)}%
                </span>
              </>
            )}
            <span className="text-gray-500 ml-1">vs ayer</span>
          </div>
        </div>

        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-gray-500">Total Productos</div>
            <Package className="w-5 h-5 text-purple-600" />
          </div>
          <div className="text-3xl font-bold text-gray-900 mb-1">{stats.productsCount}</div>
          <div className="text-sm text-gray-500">En inventario</div>
        </div>

        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-gray-500">Stock Bajo</div>
            <AlertTriangle className="w-5 h-5 text-orange-600" />
          </div>
          <div className="text-3xl font-bold text-gray-900 mb-1">{stats.lowStockCount}</div>
          <div className="text-sm text-gray-500">Productos con stock bajo</div>
        </div>
      </div>

      {/* Panel de Ventas por Caja — Hoy */}
      <div className="bg-white/90 backdrop-blur-sm rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-blue-600" />
            Ventas por Caja — Hoy
          </h2>
          <button
            onClick={loadRegisterStats}
            className="text-xs text-blue-600 hover:text-blue-800 font-medium transition-colors"
          >
            Actualizar
          </button>
        </div>
        {registerStatsLoading ? (
          <div className="text-center py-4 text-gray-500 text-sm">Cargando...</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {registerStats.map(reg => (
              <div key={reg.register} className="border border-gray-100 rounded-xl p-4 bg-gradient-to-br from-blue-50 to-slate-50">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-bold text-blue-700 bg-blue-100 px-3 py-1 rounded-full">Caja {reg.register}</span>
                  <span className="text-xs text-gray-500">{reg.salesCount} ventas</span>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-gray-500">Ingresos</span>
                    <span className="text-base font-bold text-gray-900">${reg.revenue.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-gray-500">Ganancia bruta</span>
                    <span className={`text-base font-bold ${reg.grossProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      ${reg.grossProfit.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        {/* Totales combinados */}
        {!registerStatsLoading && registerStats.length > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-3 gap-4">
            <div className="text-center">
              <div className="text-xs text-gray-500 mb-1">Total ventas</div>
              <div className="text-xl font-bold text-gray-900">
                {registerStats.reduce((s, r) => s + r.salesCount, 0)}
              </div>
            </div>
            <div className="text-center">
              <div className="text-xs text-gray-500 mb-1">Total ingresos</div>
              <div className="text-xl font-bold text-gray-900">
                ${registerStats.reduce((s, r) => s + r.revenue, 0).toFixed(2)}
              </div>
            </div>
            <div className="text-center">
              <div className="text-xs text-gray-500 mb-1">Total ganancia bruta</div>
              <div className="text-xl font-bold text-green-700">
                ${registerStats.reduce((s, r) => s + r.grossProfit, 0).toFixed(2)}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center">
              <TrendingUp className="w-5 h-5 mr-2 text-blue-600" />
              Ventas Recientes
            </h2>
          </div>
          {recentSales.length === 0 ? (
            <p className="text-gray-500 text-center py-4">No hay ventas recientes</p>
          ) : (
            <div className="space-y-3">
              {recentSales.map((sale) => (
                <div
                  key={sale.id}
                  className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                >
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-gray-900">
                      {sale.sale_number}
                    </div>
                    <div className="text-xs text-gray-500">{formatDate(sale.created_at)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-blue-600">
                      ${sale.total.toFixed(2)}
                    </div>
                    <div className="text-xs text-gray-500 capitalize">
                      {sale.payment_method === 'cash' ? 'Efectivo' : 'Tarjeta'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center">
              <AlertTriangle className="w-5 h-5 mr-2 text-orange-600" />
              Productos con Stock Bajo
            </h2>
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="text-gray-500 text-center py-4">
              Todos los productos tienen stock suficiente
            </p>
          ) : (
            <div className="space-y-3">
              {lowStockProducts.map((product) => (
                <div
                  key={product.id}
                  className="flex items-center justify-between p-3 bg-orange-50 rounded-lg border border-orange-200"
                >
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-gray-900">{product.name}</div>
                    <div className="text-xs text-gray-500">
                      Mínimo: {product.min_stock} unidades
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold text-orange-600">{product.stock}</div>
                    <div className="text-xs text-gray-500">en stock</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center">
              <LogIn className="w-5 h-5 mr-2 text-green-600" />
              Sesiones Activas
            </h2>
            {activeSessions.length > 0 && (
              <span className="bg-green-100 text-green-800 text-sm font-semibold px-2.5 py-0.5 rounded-full">
                {activeSessions.length}
              </span>
            )}
          </div>
          {activeSessions.length === 0 ? (
            <p className="text-gray-500 text-center py-4">No hay sesiones activas</p>
          ) : (
            <div className="space-y-3">
              {activeSessions.map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between p-3 bg-green-50 rounded-lg border border-green-200"
                >
                  <div className="flex items-center space-x-3">
                    {session.employee.photo_url ? (
                      <img
                        src={session.employee.photo_url}
                        alt={`${session.employee.first_name} ${session.employee.last_name}`}
                        className="w-12 h-12 rounded-full object-cover border-2 border-green-300"
                      />
                    ) : (
                      <User className="w-12 h-12 text-gray-400 border-2 border-gray-200 rounded-full p-2" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-gray-900">
                        {session.employee.first_name} {session.employee.last_name}
                      </div>
                      <div className="text-xs text-gray-600">{getModuleName(session.module)}</div>
                      <div className="flex items-center text-xs text-gray-500 mt-1">
                        <Clock className="w-3 h-3 mr-1" />
                        Entrada: {formatTime(session.login_time)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-green-700 font-medium">Activo</div>
                    <div className="text-xs text-gray-500">
                      {calculateSessionDuration(session.login_time, null)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center">
              <LogOutIcon className="w-5 h-5 mr-2 text-gray-600" />
              Sesiones Recientes
            </h2>
          </div>
          {recentSessions.length === 0 ? (
            <p className="text-gray-500 text-center py-4">No hay sesiones recientes hoy</p>
          ) : (
            <div className="space-y-3">
              {recentSessions.map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200"
                >
                  <div className="flex items-center space-x-3">
                    {session.employee.photo_url ? (
                      <img
                        src={session.employee.photo_url}
                        alt={`${session.employee.first_name} ${session.employee.last_name}`}
                        className="w-12 h-12 rounded-full object-cover border-2 border-gray-300"
                      />
                    ) : (
                      <User className="w-12 h-12 text-gray-400 border-2 border-gray-200 rounded-full p-2" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-gray-900">
                        {session.employee.first_name} {session.employee.last_name}
                      </div>
                      <div className="text-xs text-gray-600">{getModuleName(session.module)}</div>
                      <div className="flex items-center gap-3 text-xs text-gray-500 mt-1">
                        <span>Entrada: {formatTime(session.login_time)}</span>
                        {session.logout_time && (
                          <span>Salida: {formatTime(session.logout_time)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-gray-700 font-medium">
                      {calculateSessionDuration(session.login_time, session.logout_time)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Análisis de Productos */}
      <div className="mt-6">
        <button
          onClick={() => setShowProductAnalysis(!showProductAnalysis)}
          className="w-full bg-gradient-to-r from-gray-800 to-gray-900 text-white py-4 px-6 rounded-lg shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-between"
        >
          <div className="flex items-center">
            <Package className="w-6 h-6 mr-3" />
            <span className="text-lg font-bold">Análisis de Productos</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="bg-white/20 px-3 py-1 rounded-full text-sm">
              {zeroStockProducts.length} sin stock
            </div>
            <ArrowDown className={`w-5 h-5 transform transition-transform ${showProductAnalysis ? 'rotate-180' : ''}`} />
          </div>
        </button>

        {showProductAnalysis && (
          <div className="mt-4 space-y-4">
            {/* Period Controls */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
              <div className="flex items-center gap-2 mb-4">
                <Calendar className="w-5 h-5 text-gray-600" />
                <h3 className="font-bold text-gray-800">Periodo de Análisis</h3>
                {periodLabel && (
                  <span className="ml-auto text-sm bg-blue-100 text-blue-700 px-3 py-1 rounded-full font-medium">
                    {periodLabel}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2 mb-4">
                {(['today', 'yesterday', 'week', 'month', 'custom'] as const).map((type) => {
                  const labels = { today: 'Hoy', yesterday: 'Ayer', week: 'Últimos 7 días', month: 'Últimos 30 días', custom: 'Rango personalizado' };
                  return (
                    <button
                      key={type}
                      onClick={() => handlePeriodChange(type)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        periodType === type
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      {labels[type]}
                    </button>
                  );
                })}
              </div>

              {periodType === 'custom' && (
                <div className="flex items-end gap-3 p-4 bg-gray-50 rounded-lg">
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Desde</label>
                    <input
                      type="date"
                      value={customDateFrom}
                      onChange={(e) => setCustomDateFrom(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Hasta</label>
                    <input
                      type="date"
                      value={customDateTo}
                      onChange={(e) => setCustomDateTo(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <button
                    onClick={handleCustomSearch}
                    disabled={!customDateFrom || !customDateTo}
                    className="px-5 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Buscar
                  </button>
                </div>
              )}

              {/* Product Search */}
              <div className="mt-3 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => handleProductSearch(e.target.value)}
                  placeholder="Buscar producto por nombre o SKU..."
                  className="w-full pl-10 pr-10 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
                {productSearch && (
                  <button
                    onClick={() => handleProductSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Product not in sales - show 0 sold */}
              {searchedProductSales && (
                <div className="mt-3 bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-bold text-gray-900 text-sm">{searchedProductSales.name}</p>
                      {searchedProductSales.sku && <p className="text-xs text-gray-500">SKU: {searchedProductSales.sku}</p>}
                      <div className="mt-2 flex items-center gap-4">
                        <div className="text-center bg-white rounded-lg px-3 py-2 border border-yellow-300">
                          <p className="text-xs text-gray-500">Vendido en el periodo</p>
                          <p className="text-xl font-black text-yellow-700">0 uds</p>
                        </div>
                        <div className="text-center bg-white rounded-lg px-3 py-2 border border-yellow-300">
                          <p className="text-xs text-gray-500">Stock actual</p>
                          <p className="text-xl font-black text-gray-800">
                            {(searchedProductSales.stock_exhibition || 0) + (searchedProductSales.stock_warehouse || 0)} uds
                          </p>
                        </div>
                        <div className="text-center bg-white rounded-lg px-3 py-2 border border-yellow-300">
                          <p className="text-xs text-gray-500">Precio</p>
                          <p className="text-xl font-black text-blue-700">
                            ${parseFloat(searchedProductSales.price_pv_sta?.toString() || searchedProductSales.price?.toString() || '0').toFixed(2)}
                          </p>
                        </div>
                      </div>
                    </div>
                    <span className="text-xs bg-yellow-200 text-yellow-800 px-2 py-1 rounded-full font-semibold whitespace-nowrap">
                      Sin ventas en periodo
                    </span>
                  </div>
                </div>
              )}

              {productNotFound && (
                <div className="mt-3 bg-gray-50 border border-gray-200 rounded-lg p-3 text-center text-sm text-gray-500">
                  No se encontro ningun producto con "{productSearch}"
                </div>
              )}
            </div>

            {analysisLoading ? (
              <div className="text-center py-10 bg-white rounded-xl border border-gray-200">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-3"></div>
                <p className="text-gray-500 text-sm">Cargando datos del periodo...</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Productos sin Stock */}
                <div className="bg-white rounded-xl shadow-sm border border-red-200 overflow-hidden">
                  <div className="bg-red-50 border-b border-red-200 p-4">
                    <h3 className="font-bold text-red-900 flex items-center">
                      <AlertTriangle className="w-5 h-5 mr-2" />
                      Sin Stock ({filteredZeroStock.length})
                    </h3>
                    <p className="text-xs text-red-700 mt-1">0 unidades en exhibición y bodega</p>
                  </div>
                  <div className="p-4 max-h-96 overflow-y-auto">
                    {filteredZeroStock.length === 0 ? (
                      <p className="text-gray-500 text-center py-6 text-sm">
                        {productSearch ? 'Sin coincidencias' : 'Todos los productos tienen stock'}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {filteredZeroStock.map((product) => (
                          <div key={product.id} className="border border-gray-200 rounded-lg p-3 hover:bg-gray-50">
                            <div className="font-semibold text-sm text-gray-900 mb-1">{product.name}</div>
                            {product.sku && <div className="text-xs text-gray-500 mb-1">SKU: {product.sku}</div>}
                            <div className="text-xs text-gray-600 mb-2">
                              Precio: ${parseFloat(product.price?.toString() || '0').toFixed(2)}
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={async () => {
                                  if (confirm(`¿Eliminar "${product.name}"?`)) {
                                    await supabase.from('products').delete().eq('id', product.id);
                                    loadAnalysisForPeriod(periodType, customDateFrom, customDateTo);
                                  }
                                }}
                                className="flex-1 bg-red-100 text-red-700 px-3 py-1.5 rounded text-xs font-medium hover:bg-red-200 flex items-center justify-center"
                              >
                                <Trash2 className="w-3 h-3 mr-1" />
                                Eliminar
                              </button>
                              <button
                                onClick={() => alert(`Marcar "${product.name}" para pedido.`)}
                                className="flex-1 bg-blue-100 text-blue-700 px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-200 flex items-center justify-center"
                              >
                                <FileText className="w-3 h-3 mr-1" />
                                Hacer Pedido
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Productos Más Vendidos */}
                <div className="bg-white rounded-xl shadow-sm border border-green-200 overflow-hidden">
                  <div className="bg-green-50 border-b border-green-200 p-4">
                    <h3 className="font-bold text-green-900 flex items-center">
                      <TrendingUp className="w-5 h-5 mr-2" />
                      Más Vendidos ({filteredTopSelling.length})
                    </h3>
                    <p className="text-xs text-green-700 mt-1">Mayor cantidad vendida · {periodLabel}</p>
                  </div>
                  <div className="p-4 max-h-96 overflow-y-auto">
                    {filteredTopSelling.length === 0 ? (
                      <p className="text-gray-500 text-center py-6 text-sm">
                        {productSearch ? 'Sin coincidencias en más vendidos' : 'Sin ventas en este periodo'}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {filteredTopSelling.map((product, index) => (
                          <div key={product.id} className="border border-gray-200 rounded-lg p-3 hover:bg-gray-50">
                            <div className="flex items-start gap-2">
                              <div className="bg-green-600 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
                                {index + 1}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="font-semibold text-sm text-gray-900">{product.name}</div>
                                {product.sku && <div className="text-xs text-gray-500">SKU: {product.sku}</div>}
                                <div className="mt-2 grid grid-cols-2 gap-2">
                                  <div className="bg-green-50 rounded px-2 py-1 text-center">
                                    <div className="text-xs text-gray-500">Vendido</div>
                                    <div className="text-sm font-black text-green-700">{product.total_sold.toFixed(0)} uds</div>
                                  </div>
                                  <div className="bg-blue-50 rounded px-2 py-1 text-center">
                                    <div className="text-xs text-gray-500">Ingresos</div>
                                    <div className="text-sm font-black text-blue-700">${product.total_revenue.toFixed(2)}</div>
                                  </div>
                                </div>
                                <div className="mt-1.5 text-xs">
                                  <span className="text-gray-500">Stock actual: </span>
                                  <span className={`font-semibold ${(product.stock_exhibition || 0) + (product.stock_warehouse || 0) <= product.min_stock ? 'text-orange-600' : 'text-gray-700'}`}>
                                    {(product.stock_exhibition || 0) + (product.stock_warehouse || 0)} uds
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Productos Menos Vendidos */}
                <div className="bg-white rounded-xl shadow-sm border border-orange-200 overflow-hidden">
                  <div className="bg-orange-50 border-b border-orange-200 p-4">
                    <h3 className="font-bold text-orange-900 flex items-center">
                      <TrendingDown className="w-5 h-5 mr-2" />
                      Menos Vendidos ({filteredLeastSelling.length})
                    </h3>
                    <p className="text-xs text-orange-700 mt-1">Menor cantidad vendida · {periodLabel}</p>
                  </div>
                  <div className="p-4 max-h-96 overflow-y-auto">
                    {filteredLeastSelling.length === 0 ? (
                      <p className="text-gray-500 text-center py-6 text-sm">
                        {productSearch ? 'Sin coincidencias en menos vendidos' : 'Sin ventas en este periodo'}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {filteredLeastSelling.map((product) => (
                          <div key={product.id} className="border border-gray-200 rounded-lg p-3 hover:bg-gray-50">
                            <div className="font-semibold text-sm text-gray-900">{product.name}</div>
                            {product.sku && <div className="text-xs text-gray-500">SKU: {product.sku}</div>}
                            <div className="mt-2 grid grid-cols-2 gap-2">
                              <div className="bg-orange-50 rounded px-2 py-1 text-center">
                                <div className="text-xs text-gray-500">Vendido</div>
                                <div className="text-sm font-black text-orange-700">{product.total_sold.toFixed(0)} uds</div>
                              </div>
                              <div className="bg-gray-50 rounded px-2 py-1 text-center">
                                <div className="text-xs text-gray-500">Ingresos</div>
                                <div className="text-sm font-black text-gray-700">${product.total_revenue.toFixed(2)}</div>
                              </div>
                            </div>
                            <div className="mt-1.5 text-xs text-gray-500">
                              Stock actual: <span className="font-semibold text-gray-700">{(product.stock_exhibition || 0) + (product.stock_warehouse || 0)} uds</span>
                            </div>
                            <div className="mt-2">
                              <button
                                onClick={async () => {
                                  if (confirm(`¿Eliminar "${product.name}"?`)) {
                                    await supabase.from('products').delete().eq('id', product.id);
                                    loadAnalysisForPeriod(periodType, customDateFrom, customDateTo);
                                  }
                                }}
                                className="w-full bg-red-100 text-red-700 px-3 py-1.5 rounded text-xs font-medium hover:bg-red-200 flex items-center justify-center"
                              >
                                <Trash2 className="w-3 h-3 mr-1" />
                                Eliminar
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-6">
        <h3 className="text-lg font-bold text-blue-900 mb-2">Resumen Total</h3>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-sm text-blue-700">Total de Ventas</div>
            <div className="text-2xl font-bold text-blue-900">{stats.totalSales}</div>
          </div>
          <div>
            <div className="text-sm text-blue-700">Ingresos Totales</div>
            <div className="text-2xl font-bold text-blue-900">
              ${stats.totalRevenue.toFixed(2)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
