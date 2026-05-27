import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import LoginModal from './LoginModal';
import type { Category } from '../types/database';
import Dashboard from './Dashboard';
import EmployeeManagement from './EmployeeManagement';
import SalesHistory from './SalesHistory';
import InventoryReport from './InventoryReport';
import SystemSettings from './SystemSettings';
import ExpirationAlerts from './ExpirationAlerts';
import ProductEntries from './ProductEntries';
import WholesaleSpecialPrices from './WholesaleSpecialPrices';
import PaymentVerification from './PaymentVerification';
import IncomeExpenses from './IncomeExpenses';
import SupplierPayments from './SupplierPayments';
import CustomerCreditNotes from './CustomerCreditNotes';
import SupplierCreditNotes from './SupplierCreditNotes';
import MultiProductInvoice from './MultiProductInvoice';
import SupplierManagement from './SupplierManagement';
import BankManagement from './BankManagement';
import CashRegisterHistory from './CashRegisterHistory';
import StockControl from './StockControl';
import StockTransfer from './StockTransfer';
import UnitConversion from './UnitConversion';
import { Users, BarChart3, History, LogOut, X, Package, Settings, FileText, CircleUser as UserCircle, TrendingUp, DollarSign, CreditCard, Menu, ChevronRight, Receipt, FileX, PackagePlus, Truck, Building2, Boxes, ArrowRightLeft, AlertTriangle, Save, Barcode } from 'lucide-react';
import SRIConfiguration from './SRIConfiguration';
import CustomerManagement from './CustomerManagement';
import InvoiceManagement from './InvoiceManagement';
import ATSReport from './ATSReport';
import PayrollManagement from './PayrollManagement';
import { supabase } from '../lib/supabase';
import CardRechargeModal from './CardRechargeModal';
import CashboxWithdrawalModal from './CashboxWithdrawalModal';

export default function AdminPanel() {
  const { adminUser, isAdmin, logoutAdmin } = useAuth();
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [adminView, setAdminView] = useState<'dashboard' | 'employees' | 'sales' | 'inventory' | 'product_entries' | 'wholesale_special' | 'settings' | 'invoices' | 'customers' | 'sri' | 'payment_verification' | 'income_expenses' | 'supplier_payments' | 'customer_credit_notes' | 'supplier_credit_notes' | 'multi_product_invoice' | 'suppliers' | 'banks' | 'cash_register' | 'stock_control' | 'stock_transfer' | 'unit_conversion' | 'pending_products' | 'ats_report' | 'payroll'>('dashboard');
  const [closing, setClosing] = useState(false);
  const [showExpirationAlerts, setShowExpirationAlerts] = useState(true);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pendingProductsCount, setPendingProductsCount] = useState(0);
  const [pendingProducts, setPendingProducts] = useState<any[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingEdits, setPendingEdits] = useState<Record<string, any>>({});
  const [pendingSaving, setPendingSaving] = useState<Record<string, boolean>>({});
  const [showCardRechargeModal, setShowCardRechargeModal] = useState(false);
  const [showCashboxWithdrawalModal, setShowCashboxWithdrawalModal] = useState(false);

  useEffect(() => {
    loadCategories();
    loadPendingCount();
  }, []);

  useEffect(() => {
    const shiftBuffer: string[] = [];
    let shiftBufferTimer: ReturnType<typeof setTimeout> | null = null;

    const handleShiftShortcuts = (event: KeyboardEvent) => {
      if (!event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (!['t', 'r', 'c'].includes(key)) return;

      shiftBuffer.push(key);
      if (shiftBufferTimer) clearTimeout(shiftBufferTimer);
      shiftBufferTimer = setTimeout(() => { shiftBuffer.length = 0; }, 600);

      const combo = shiftBuffer.join('');
      if (combo === 'tr') {
        event.preventDefault();
        shiftBuffer.length = 0;
        setShowCardRechargeModal(true);
      } else if (combo === 'rc') {
        event.preventDefault();
        shiftBuffer.length = 0;
        setShowCashboxWithdrawalModal(true);
      }
    };

    document.addEventListener('keydown', handleShiftShortcuts);
    return () => {
      document.removeEventListener('keydown', handleShiftShortcuts);
      if (shiftBufferTimer) clearTimeout(shiftBufferTimer);
    };
  }, []);

  const loadCategories = async () => {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('name');

    if (!error && data) {
      setCategories(data);
    }
  };

  const loadPendingCount = async () => {
    const { count } = await supabase.from('products').select('id', { count: 'exact', head: true }).eq('needs_review', true);
    setPendingProductsCount(count || 0);
  };

  const loadPendingProducts = async () => {
    setPendingLoading(true);
    const { data } = await supabase.from('products').select('id, name, barcode, price_pv, unit_cost, stock_exhibition, stock_warehouse, created_at').eq('needs_review', true).order('created_at', { ascending: false });
    setPendingProducts(data || []);
    const edits: Record<string, any> = {};
    (data || []).forEach((p: any) => {
      const cost = parseFloat(p.unit_cost) || 0;
      const pv = parseFloat(p.price_pv) || 0;
      const pvPct = cost > 0 ? Math.round(((pv - cost) / cost) * 100) : 15;
      edits[p.id] = {
        price_pv: p.price_pv?.toString() || '',
        unit_cost: p.unit_cost?.toString() || '',
        stock_exhibition: p.stock_exhibition?.toString() || '',
        stock_warehouse: p.stock_warehouse?.toString() || '',
        barcode: p.barcode || '',
        pct_pv: pvPct.toString(),
        pct_wholesale: '12',
        pct_special: '7',
        price_wholesale: '',
        price_special: '',
      };
    });
    setPendingEdits(edits);
    setPendingLoading(false);
  };

  const calcPriceFromPct = (cost: number, pct: number) =>
    cost > 0 ? parseFloat((cost * (1 + pct / 100)).toFixed(4)) : 0;

  const savePendingProduct = async (productId: string) => {
    const edit = pendingEdits[productId];
    if (!edit) return;
    setPendingSaving(prev => ({ ...prev, [productId]: true }));
    try {
      const pv = parseFloat(edit.price_pv) || 0;
      const cost = parseFloat(edit.unit_cost) || 0;
      const wholesale = parseFloat(edit.price_wholesale) || calcPriceFromPct(cost, parseFloat(edit.pct_wholesale) || 12);
      const special = parseFloat(edit.price_special) || calcPriceFromPct(cost, parseFloat(edit.pct_special) || 7);
      const stockEx = parseFloat(edit.stock_exhibition) || 0;
      const stockWh = parseFloat(edit.stock_warehouse) || 0;
      await supabase.from('products').update({
        price_pv: pv, price_pv_sta: pv, price: pv,
        price_wholesale: wholesale,
        price_special: special,
        price_box: pv,
        unit_cost: cost, cost,
        profit_per_unit: pv - cost,
        total_potential_profit: (stockEx + stockWh) * (pv - cost),
        stock_exhibition: stockEx,
        stock_warehouse: stockWh,
        barcode: edit.barcode.trim() || null,
        needs_review: false,
      }).eq('id', productId);
      setPendingProducts(prev => prev.filter(p => p.id !== productId));
      setPendingProductsCount(prev => Math.max(0, prev - 1));
    } finally {
      setPendingSaving(prev => ({ ...prev, [productId]: false }));
    }
  };

  const menuItems = [
    {
      category: 'Principal',
      items: [
        { id: 'dashboard', label: 'Estadísticas', icon: BarChart3 },
        { id: 'cash_register', label: 'Apertura y Cierre de Caja', icon: DollarSign },
        { id: 'inventory', label: 'Inventario General', icon: Package },
        { id: 'pending_products', label: 'Productos Pendientes de Revisión', icon: AlertTriangle },
      ],
    },
    {
      category: 'Ventas',
      items: [
        { id: 'sales', label: 'Historial de Ventas', icon: History },
        { id: 'payment_verification', label: 'Verificación de Pagos', icon: CreditCard },
        { id: 'customer_credit_notes', label: 'Notas de Crédito Clientes', icon: FileX },
      ],
    },
    {
      category: 'Inventario',
      items: [
        { id: 'stock_control', label: 'Control de Stock', icon: Boxes },
        { id: 'stock_transfer', label: 'Transferencias entre Tiendas', icon: ArrowRightLeft },
        { id: 'income_expenses', label: 'Ingresos y Egresos', icon: TrendingUp },
        { id: 'product_entries', label: 'Ingresos de Productos', icon: TrendingUp },
        { id: 'multi_product_invoice', label: 'Facturas Múltiples Productos', icon: PackagePlus },
        { id: 'wholesale_special', label: 'Precio Mayor y Especial', icon: DollarSign },
        { id: 'suppliers', label: 'Proveedores', icon: Truck },
        { id: 'supplier_payments', label: 'Control de Pagos', icon: Receipt },
        { id: 'supplier_credit_notes', label: 'Notas de Crédito Proveedores', icon: FileX },
        { id: 'banks', label: 'Bancos', icon: Building2 },
      ],
    },
    {
      category: 'Facturación',
      items: [
        { id: 'customers', label: 'Clientes', icon: UserCircle },
        { id: 'invoices', label: 'Facturas', icon: FileText },
        { id: 'ats_report', label: 'Anexo Transaccional (ATS)', icon: FileText },
        { id: 'sri', label: 'Configuración SRI', icon: Settings },
      ],
    },
    {
      category: 'Configuración',
      items: [
        { id: 'employees', label: 'Gestión de Personal', icon: Users },
        { id: 'payroll', label: 'Rol de Pagos (Nómina)', icon: DollarSign },
        { id: 'settings', label: 'Configuración del Sistema', icon: Settings },
      ],
    },
  ];

  const handleMenuClick = (viewId: string) => {
    setAdminView(viewId as any);
    setShowMobileMenu(false);
    if (viewId === 'pending_products') loadPendingProducts();
  };

  const getCurrentViewLabel = () => {
    for (const category of menuItems) {
      const item = category.items.find(i => i.id === adminView);
      if (item) return item.label;
    }
    return 'Dashboard';
  };

  const closeAllActiveSessions = async () => {
    if (!confirm('¿Está seguro de que desea cerrar todas las sesiones activas de empleados?')) {
      return;
    }

    setClosing(true);
    try {
      const { error } = await supabase
        .from('work_sessions')
        .update({ logout_time: new Date().toISOString() })
        .is('logout_time', null);

      if (error) throw error;

      alert('Todas las sesiones de empleados han sido cerradas exitosamente');
    } catch (error) {
      console.error('Error cerrando sesiones:', error);
      alert('Error al cerrar las sesiones');
    } finally {
      setClosing(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-4">Panel de Administración</h2>
          <p className="text-gray-600 mb-6">
            Esta sección requiere permisos de administrador
          </p>
          <button
            onClick={() => setShowLoginModal(true)}
            className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Ingresar como Administrador
          </button>
        </div>

        {showLoginModal && (
          <LoginModal
            onClose={() => setShowLoginModal(false)}
            onSuccess={() => setShowLoginModal(false)}
            type="admin"
            title="Iniciar Sesión - Administrador"
          />
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <button
              onClick={() => setShowMobileMenu(!showMobileMenu)}
              className="lg:hidden p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <Menu className="w-6 h-6 text-gray-700" />
            </button>
            <div>
              <h2 className="text-lg lg:text-xl font-bold text-gray-900">Panel de Administración</h2>
              <p className="text-xs lg:text-sm text-gray-600">
                {adminUser?.first_name} {adminUser?.last_name}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={closeAllActiveSessions}
              disabled={closing}
              className="hidden md:flex items-center px-3 py-2 text-sm text-orange-600 hover:bg-orange-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <X className="w-4 h-4 mr-2" />
              {closing ? 'Cerrando...' : 'Cerrar Sesiones'}
            </button>
            <button
              onClick={logoutAdmin}
              className="flex items-center px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4 lg:mr-2" />
              <span className="hidden lg:inline">Salir</span>
            </button>
          </div>
        </div>
      </div>

      <div className="hidden lg:block bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 mb-6">
        <div className="flex border-b border-gray-200 overflow-x-auto">
          <button
            onClick={() => setAdminView('dashboard')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'dashboard'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <BarChart3 className="w-5 h-5 mr-2" />
            Estadísticas
          </button>
          <button
            onClick={() => setAdminView('cash_register')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'cash_register'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <DollarSign className="w-5 h-5 mr-2" />
            Apertura / Cierre Caja
          </button>
          <button
            onClick={() => setAdminView('inventory')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'inventory'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Package className="w-5 h-5 mr-2" />
            Inventario General
          </button>
          <button
            onClick={() => { setAdminView('pending_products'); loadPendingProducts(); }}
            className={`flex items-center gap-2 px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'pending_products'
                ? 'text-amber-600 border-b-2 border-amber-500'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
            Productos Pendientes
            {pendingProductsCount > 0 && (
              <span className="ml-1 bg-red-500 text-white text-xs font-bold rounded-full px-2 py-0.5 min-w-[20px] text-center">
                {pendingProductsCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setAdminView('stock_control')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'stock_control'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Boxes className="w-5 h-5 mr-2" />
            Control de Stock
          </button>
          <button
            onClick={() => setAdminView('stock_transfer')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'stock_transfer'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <ArrowRightLeft className="w-5 h-5 mr-2" />
            Transferencias
          </button>
          <button
            onClick={() => setAdminView('unit_conversion')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'unit_conversion'
                ? 'text-amber-600 border-b-2 border-amber-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Package className="w-5 h-5 mr-2" />
            Abrir Sacos
          </button>
          <button
            onClick={() => setAdminView('income_expenses')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'income_expenses'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <TrendingUp className="w-5 h-5 mr-2" />
            Ingresos y Egresos
          </button>
          <button
            onClick={() => setAdminView('supplier_credit_notes')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'supplier_credit_notes'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FileX className="w-5 h-5 mr-2" />
            Notas Crédito Proveedores
          </button>
          <button
            onClick={() => setAdminView('sales')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'sales'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <History className="w-5 h-5 mr-2" />
            Historial de Ventas
          </button>
          <button
            onClick={() => setAdminView('payment_verification')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'payment_verification'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <CreditCard className="w-5 h-5 mr-2" />
            Verificación de Pagos
          </button>
          <button
            onClick={() => setAdminView('customer_credit_notes')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'customer_credit_notes'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FileX className="w-5 h-5 mr-2" />
            Notas Crédito Clientes
          </button>
          <button
            onClick={() => setAdminView('product_entries')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'product_entries'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <TrendingUp className="w-5 h-5 mr-2" />
            Ingresos de Productos
          </button>
          <button
            onClick={() => setAdminView('wholesale_special')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'wholesale_special'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <DollarSign className="w-5 h-5 mr-2" />
            Precio Mayor y Especial
          </button>
          <button
            onClick={() => setAdminView('suppliers')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'suppliers'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Truck className="w-5 h-5 mr-2" />
            Proveedores
          </button>
          <button
            onClick={() => setAdminView('supplier_payments')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'supplier_payments'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Receipt className="w-5 h-5 mr-2" />
            Control de Pagos
          </button>
          <button
            onClick={() => setAdminView('customers')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'customers'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <UserCircle className="w-5 h-5 mr-2" />
            Clientes
          </button>
          <button
            onClick={() => setAdminView('invoices')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'invoices'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FileText className="w-5 h-5 mr-2" />
            Facturas
          </button>
          <button
            onClick={() => setAdminView('employees')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'employees'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Users className="w-5 h-5 mr-2" />
            Gestión de Personal
          </button>
          <button
            onClick={() => setAdminView('payroll')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'payroll'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <DollarSign className="w-5 h-5 mr-2" />
            Rol de Pagos
          </button>
          <button
            onClick={() => setAdminView('banks')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'banks'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Building2 className="w-5 h-5 mr-2" />
            Bancos
          </button>
          <button
            onClick={() => setAdminView('settings')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'settings'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Settings className="w-5 h-5 mr-2" />
            Configuración
          </button>
          <button
            onClick={() => setAdminView('ats_report')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'ats_report'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FileText className="w-5 h-5 mr-2" />
            ATS
          </button>
          <button
            onClick={() => setAdminView('sri')}
            className={`flex items-center px-6 py-4 font-medium transition-colors whitespace-nowrap ${
              adminView === 'sri'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FileText className="w-5 h-5 mr-2" />
            Config. SRI
          </button>
        </div>
      </div>

      <div className="lg:hidden mb-6">
        <button
          onClick={() => setShowMobileMenu(!showMobileMenu)}
          className="w-full bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between"
        >
          <span className="font-medium text-gray-900">{getCurrentViewLabel()}</span>
          <ChevronRight className={`w-5 h-5 text-gray-500 transition-transform ${showMobileMenu ? 'rotate-90' : ''}`} />
        </button>

        {showMobileMenu && (
          <div className="fixed inset-0 bg-black bg-opacity-50 z-50" onClick={() => setShowMobileMenu(false)}>
            <div
              className="bg-white h-full max-w-sm w-full shadow-xl overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sticky top-0 bg-white border-b border-gray-200 p-4 flex items-center justify-between">
                <h3 className="text-lg font-bold text-gray-900">Menú</h3>
                <button
                  onClick={() => setShowMobileMenu(false)}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>

              <div className="p-2">
                {menuItems.map((category) => (
                  <div key={category.category} className="mb-4">
                    <div className="px-4 py-2">
                      <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        {category.category}
                      </h4>
                    </div>
                    <div className="space-y-1">
                      {category.items.map((item) => {
                        const Icon = item.icon;
                        const isActive = adminView === item.id;
                        return (
                          <button
                            key={item.id}
                            onClick={() => handleMenuClick(item.id)}
                            className={`w-full flex items-center px-4 py-3 rounded-lg transition-colors ${
                              isActive
                                ? item.id === 'pending_products' ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700'
                                : 'text-gray-700 hover:bg-gray-100'
                            }`}
                          >
                            <Icon className={`w-5 h-5 mr-3 ${isActive ? (item.id === 'pending_products' ? 'text-amber-600' : 'text-blue-600') : 'text-gray-500'}`} />
                            <span className="font-medium flex-1">{item.label}</span>
                            {item.id === 'pending_products' && pendingProductsCount > 0 && (
                              <span className="bg-red-500 text-white text-xs font-bold rounded-full px-2 py-0.5 min-w-[20px] text-center">{pendingProductsCount}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="border-t border-gray-200 mt-4 pt-4 px-2">
                  <button
                    onClick={() => {
                      closeAllActiveSessions();
                      setShowMobileMenu(false);
                    }}
                    disabled={closing}
                    className="w-full flex items-center px-4 py-3 text-orange-600 hover:bg-orange-50 rounded-lg transition-colors disabled:opacity-50"
                  >
                    <X className="w-5 h-5 mr-3" />
                    <span className="font-medium">
                      {closing ? 'Cerrando Sesiones...' : 'Cerrar Todas las Sesiones'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {showExpirationAlerts && <ExpirationAlerts onClose={() => setShowExpirationAlerts(false)} />}

      <div>
        {adminView === 'dashboard' && <Dashboard />}
        {adminView === 'employees' && <EmployeeManagement />}
        {adminView === 'sales' && <SalesHistory />}
        {adminView === 'inventory' && <InventoryReport />}
        {adminView === 'product_entries' && <ProductEntries />}
        {adminView === 'wholesale_special' && <WholesaleSpecialPrices />}
        {adminView === 'settings' && <SystemSettings />}
        {adminView === 'customers' && <CustomerManagement />}
        {adminView === 'invoices' && <InvoiceManagement />}
        {adminView === 'income_expenses' && <IncomeExpenses />}
        {adminView === 'payment_verification' && <PaymentVerification />}
        {adminView === 'supplier_payments' && <SupplierPayments />}
        {adminView === 'customer_credit_notes' && <CustomerCreditNotes />}
        {adminView === 'supplier_credit_notes' && <SupplierCreditNotes />}
        {adminView === 'multi_product_invoice' && <MultiProductInvoice categories={categories} onClose={() => setAdminView('dashboard')} onSave={loadCategories} />}
        {adminView === 'suppliers' && <SupplierManagement />}
        {adminView === 'banks' && <BankManagement />}
        {adminView === 'cash_register' && <CashRegisterHistory />}
        {adminView === 'stock_control' && <StockControl />}
        {adminView === 'stock_transfer' && <StockTransfer />}
        {adminView === 'unit_conversion' && <UnitConversion currentUser={adminUser ? { id: adminUser.id, first_name: adminUser.first_name, last_name: adminUser.last_name } : undefined} />}
        {adminView === 'ats_report' && <ATSReport />}
        {adminView === 'payroll' && <PayrollManagement />}
        {adminView === 'sri' && <SRIConfiguration />}
        {adminView === 'pending_products' && (
          <div>
            <div className="flex items-center gap-3 mb-6">
              <AlertTriangle className="w-7 h-7 text-amber-500" />
              <div>
                <h2 className="text-2xl font-bold text-gray-900">Productos Pendientes de Revisión</h2>
                <p className="text-sm text-gray-500">Productos registrados desde caja que necesitan costo, precio, stock y código de barras correctos</p>
              </div>
            </div>

            {pendingLoading && (
              <div className="flex items-center justify-center py-16 text-gray-400">Cargando...</div>
            )}

            {!pendingLoading && pendingProducts.length === 0 && (
              <div className="bg-green-50 border border-green-200 rounded-xl p-10 text-center">
                <div className="w-14 h-14 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <Save className="w-7 h-7 text-green-600" />
                </div>
                <p className="text-lg font-semibold text-green-800">Todo al dia</p>
                <p className="text-sm text-green-600 mt-1">No hay productos pendientes de revision</p>
              </div>
            )}

            {!pendingLoading && pendingProducts.length > 0 && (
              <div className="space-y-4">
                {pendingProducts.map(product => {
                  const edit = pendingEdits[product.id] || {};
                  const saving = pendingSaving[product.id] || false;
                  return (
                    <div key={product.id} className="bg-white rounded-xl border-2 border-amber-200 shadow-sm p-5">
                      <div className="flex items-start justify-between gap-4 mb-4">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2 py-0.5 rounded-full uppercase">Pendiente</span>
                            <span className="text-xs text-gray-400">{new Date(product.created_at).toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <h3 className="text-lg font-bold text-gray-900">{product.name}</h3>
                        </div>
                      </div>

                      {/* Cost + Prices grid */}
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
                        {/* Costo */}
                        <div className="col-span-2 md:col-span-1">
                          <label className="block text-xs font-semibold text-gray-500 mb-1">Costo unitario ($)</label>
                          <input
                            type="number"
                            step="0.0001"
                            min="0"
                            value={edit.unit_cost || ''}
                            onChange={e => {
                              const cost = parseFloat(e.target.value) || 0;
                              const pctPv = parseFloat(edit.pct_pv) || 15;
                              const pctWh = parseFloat(edit.pct_wholesale) || 12;
                              const pctSp = parseFloat(edit.pct_special) || 7;
                              setPendingEdits(prev => ({
                                ...prev,
                                [product.id]: {
                                  ...prev[product.id],
                                  unit_cost: e.target.value,
                                  price_pv: cost > 0 ? (cost * (1 + pctPv / 100)).toFixed(2) : prev[product.id].price_pv,
                                  price_wholesale: cost > 0 ? (cost * (1 + pctWh / 100)).toFixed(2) : prev[product.id].price_wholesale,
                                  price_special: cost > 0 ? (cost * (1 + pctSp / 100)).toFixed(2) : prev[product.id].price_special,
                                }
                              }));
                            }}
                            className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 focus:border-amber-400 font-semibold"
                            placeholder="0.0000"
                          />
                        </div>

                        {/* PV */}
                        <div>
                          <label className="block text-xs font-semibold text-blue-600 mb-1">Precio PV ($)</label>
                          <div className="flex gap-1">
                            <div className="relative w-16 flex-shrink-0">
                              <input
                                type="number" step="1" min="0"
                                value={edit.pct_pv || ''}
                                onChange={e => {
                                  const pct = parseFloat(e.target.value) || 0;
                                  const cost = parseFloat(edit.unit_cost) || 0;
                                  setPendingEdits(prev => ({
                                    ...prev,
                                    [product.id]: {
                                      ...prev[product.id],
                                      pct_pv: e.target.value,
                                      price_pv: cost > 0 ? (cost * (1 + pct / 100)).toFixed(2) : prev[product.id].price_pv,
                                    }
                                  }));
                                }}
                                className="w-full px-2 py-2 border border-blue-300 rounded-lg text-xs text-center focus:ring-2 focus:ring-blue-400 focus:border-blue-400"
                                placeholder="%"
                              />
                              <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-blue-400 text-xs font-bold pointer-events-none">%</span>
                            </div>
                            <input
                              type="number" step="0.01" min="0"
                              value={edit.price_pv || ''}
                              onChange={e => {
                                const pv = parseFloat(e.target.value) || 0;
                                const cost = parseFloat(edit.unit_cost) || 0;
                                const pct = cost > 0 ? Math.round(((pv - cost) / cost) * 100) : 0;
                                setPendingEdits(prev => ({
                                  ...prev,
                                  [product.id]: { ...prev[product.id], price_pv: e.target.value, pct_pv: pct.toString() }
                                }));
                              }}
                              className="w-full px-2 py-2 border-2 border-blue-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-blue-400 focus:border-blue-400"
                              placeholder="0.00"
                            />
                          </div>
                        </div>

                        {/* Al Mayor */}
                        <div>
                          <label className="block text-xs font-semibold text-green-600 mb-1">Al Mayor ($)</label>
                          <div className="flex gap-1">
                            <div className="relative w-16 flex-shrink-0">
                              <input
                                type="number" step="1" min="0"
                                value={edit.pct_wholesale || ''}
                                onChange={e => {
                                  const pct = parseFloat(e.target.value) || 0;
                                  const cost = parseFloat(edit.unit_cost) || 0;
                                  setPendingEdits(prev => ({
                                    ...prev,
                                    [product.id]: {
                                      ...prev[product.id],
                                      pct_wholesale: e.target.value,
                                      price_wholesale: cost > 0 ? (cost * (1 + pct / 100)).toFixed(2) : prev[product.id].price_wholesale,
                                    }
                                  }));
                                }}
                                className="w-full px-2 py-2 border border-green-300 rounded-lg text-xs text-center focus:ring-2 focus:ring-green-400 focus:border-green-400"
                                placeholder="%"
                              />
                              <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-green-400 text-xs font-bold pointer-events-none">%</span>
                            </div>
                            <input
                              type="number" step="0.01" min="0"
                              value={edit.price_wholesale || ''}
                              onChange={e => {
                                const pw = parseFloat(e.target.value) || 0;
                                const cost = parseFloat(edit.unit_cost) || 0;
                                const pct = cost > 0 ? Math.round(((pw - cost) / cost) * 100) : 0;
                                setPendingEdits(prev => ({
                                  ...prev,
                                  [product.id]: { ...prev[product.id], price_wholesale: e.target.value, pct_wholesale: pct.toString() }
                                }));
                              }}
                              className="w-full px-2 py-2 border-2 border-green-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-green-400 focus:border-green-400"
                              placeholder="0.00"
                            />
                          </div>
                        </div>

                        {/* Especial */}
                        <div>
                          <label className="block text-xs font-semibold text-orange-500 mb-1">Precio Especial ($)</label>
                          <div className="flex gap-1">
                            <div className="relative w-16 flex-shrink-0">
                              <input
                                type="number" step="1" min="0"
                                value={edit.pct_special || ''}
                                onChange={e => {
                                  const pct = parseFloat(e.target.value) || 0;
                                  const cost = parseFloat(edit.unit_cost) || 0;
                                  setPendingEdits(prev => ({
                                    ...prev,
                                    [product.id]: {
                                      ...prev[product.id],
                                      pct_special: e.target.value,
                                      price_special: cost > 0 ? (cost * (1 + pct / 100)).toFixed(2) : prev[product.id].price_special,
                                    }
                                  }));
                                }}
                                className="w-full px-2 py-2 border border-orange-300 rounded-lg text-xs text-center focus:ring-2 focus:ring-orange-400 focus:border-orange-400"
                                placeholder="%"
                              />
                              <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-orange-400 text-xs font-bold pointer-events-none">%</span>
                            </div>
                            <input
                              type="number" step="0.01" min="0"
                              value={edit.price_special || ''}
                              onChange={e => {
                                const ps = parseFloat(e.target.value) || 0;
                                const cost = parseFloat(edit.unit_cost) || 0;
                                const pct = cost > 0 ? Math.round(((ps - cost) / cost) * 100) : 0;
                                setPendingEdits(prev => ({
                                  ...prev,
                                  [product.id]: { ...prev[product.id], price_special: e.target.value, pct_special: pct.toString() }
                                }));
                              }}
                              className="w-full px-2 py-2 border-2 border-orange-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-orange-400 focus:border-orange-400"
                              placeholder="0.00"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Stock + Barcode */}
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 mb-1">Stock exhibicion</label>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={edit.stock_exhibition || ''}
                            onChange={e => setPendingEdits(prev => ({ ...prev, [product.id]: { ...prev[product.id], stock_exhibition: e.target.value } }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
                            placeholder="0"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 mb-1">Stock bodega</label>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={edit.stock_warehouse || ''}
                            onChange={e => setPendingEdits(prev => ({ ...prev, [product.id]: { ...prev[product.id], stock_warehouse: e.target.value } }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
                            placeholder="0"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 mb-1 flex items-center gap-1"><Barcode className="w-3 h-3" /> Codigo de barras</label>
                          <input
                            type="text"
                            value={edit.barcode || ''}
                            onChange={e => setPendingEdits(prev => ({ ...prev, [product.id]: { ...prev[product.id], barcode: e.target.value } }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
                            placeholder="Opcional"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          onClick={() => savePendingProduct(product.id)}
                          disabled={saving}
                          className="flex items-center gap-2 px-5 py-2 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-white rounded-lg font-semibold text-sm transition-colors"
                        >
                          {saving ? (
                            <span>Guardando...</span>
                          ) : (
                            <><Save className="w-4 h-4" /> Guardar y marcar revisado</>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {showCardRechargeModal && (
        <CardRechargeModal onClose={() => setShowCardRechargeModal(false)} />
      )}

      {showCashboxWithdrawalModal && (
        <CashboxWithdrawalModal onClose={() => setShowCashboxWithdrawalModal(false)} />
      )}
    </div>
  );
}
