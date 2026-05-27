import { useState, useEffect } from 'react';
import {
  Calendar,
  CreditCard,
  Banknote,
  Eye,
  Printer,
  Search,
  User,
  FileText,
  Smartphone,
  X,
  Filter,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';
import type { Sale, SaleItem } from '../types/database';
import SaleDetailModal from './SaleDetailModal';
import { printThermalReceipt } from '../utils/thermalPrinter';

export default function SalesHistory() {
  const { activeStore, isConsolidatedView } = useStore();
  const [sales, setSales] = useState<Sale[]>([]);
  const [filteredSales, setFilteredSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [printing, setPrinting] = useState<string | null>(null);
  const [systemSettings, setSystemSettings] = useState<any>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    loadSales();
    loadSystemSettings();
  }, [activeStore?.id, isConsolidatedView]);

  useEffect(() => {
    applyFilters();
  }, [sales, searchTerm, dateFrom, dateTo]);

  const loadSystemSettings = async () => {
    const { data } = await supabase
      .from('system_settings')
      .select('*')
      .maybeSingle();
    if (data) setSystemSettings(data);
  };

  const loadSales = async () => {
    setLoading(true);
    let query = supabase
      .from('sales')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    if (!isConsolidatedView && activeStore?.id) query = query.eq('store_id', activeStore.id);
    const { data } = await query;
    if (data) setSales(data);
    setLoading(false);
  };

  const applyFilters = () => {
    let result = [...sales];

    if (searchTerm.trim()) {
      const lower = searchTerm.toLowerCase().trim();
      result = result.filter((sale) => {
        const customerName = (sale.customer_name || '').toLowerCase();
        const customerId = (sale.customer_identification || '').toLowerCase();
        const saleNum = sale.sale_number.toLowerCase();
        const total = sale.total.toString();
        return (
          customerName.includes(lower) ||
          customerId.includes(lower) ||
          saleNum.includes(lower) ||
          total.includes(lower)
        );
      });
    }

    if (dateFrom) {
      const from = new Date(dateFrom + 'T00:00:00');
      result = result.filter((s) => new Date(s.created_at) >= from);
    }

    if (dateTo) {
      const to = new Date(dateTo + 'T23:59:59');
      result = result.filter((s) => new Date(s.created_at) <= to);
    }

    setFilteredSales(result);
  };

  const clearFilters = () => {
    setSearchTerm('');
    setDateFrom('');
    setDateTo('');
  };

  const hasActiveFilters = searchTerm || dateFrom || dateTo;

  const viewSaleDetails = async (sale: Sale) => {
    const { data } = await supabase
      .from('sale_items')
      .select('*')
      .eq('sale_id', sale.id);
    if (data) {
      setSaleItems(data);
      setSelectedSale(sale);
      setShowModal(true);
    }
  };

  const handlePrintReceipt = async (sale: Sale) => {
    if (!systemSettings) {
      alert('No se pueden cargar los datos del sistema');
      return;
    }
    setPrinting(sale.id);
    try {
      const { data: items } = await supabase
        .from('sale_items')
        .select('*')
        .eq('sale_id', sale.id);

      if (!items || items.length === 0) {
        throw new Error('No se pudieron cargar los productos de la venta');
      }

      const productIds = items.map((i: any) => i.product_id).filter(Boolean);
      const { data: itemProducts } = await supabase
        .from('products')
        .select('id, has_iva')
        .in('id', productIds);

      const receiptData = {
        sale_number: sale.sale_number,
        created_at: sale.created_at,
        subtotal: parseFloat(sale.subtotal.toString()),
        tax: parseFloat(sale.tax.toString()),
        total: parseFloat(sale.total.toString()),
        payment_method: sale.payment_method,
        amount_received: sale.amount_received ? parseFloat(sale.amount_received.toString()) : undefined,
        change_given: sale.change_given ? parseFloat(sale.change_given.toString()) : undefined,
        items: items.map((item) => {
          const prod = itemProducts?.find((p: any) => p.id === item.product_id);
          return {
            product_name: item.product_name,
            quantity: parseFloat(item.quantity.toString()),
            unit_price: parseFloat(item.unit_price.toString()),
            subtotal: parseFloat(item.subtotal.toString()),
            has_iva: prod?.has_iva || false,
          };
        }),
      };

      const { data: employeeData } = await supabase
        .from('users')
        .select('first_name, last_name')
        .eq('id', sale.created_by || '')
        .maybeSingle();

      const cashierName = employeeData
        ? `${employeeData.first_name} ${employeeData.last_name}`.trim()
        : 'N/A';

      const printerSettings = {
        storeName: systemSettings.store_name || 'SUPERTIENDA LAS AMERICAS',
        storeAddress: systemSettings.store_address || 'Dirección de la tienda',
        storePhone: systemSettings.store_phone || 'Tel: 0989973732',
        storeRUC: systemSettings.store_ruc || '0190452190001',
        paperWidth: systemSettings.paper_width || 80,
        cashierName,
      };

      await printThermalReceipt(receiptData, printerSettings);
    } catch (error: any) {
      alert('Error al imprimir: ' + error.message);
    } finally {
      setPrinting(null);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('es-MX', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getCustomerLabel = (sale: Sale) => {
    const type = sale.customer_type || 'ticket';
    if (type === 'consumidor_final') {
      return { label: 'Consumidor Final', color: 'bg-gray-100 text-gray-600' };
    }
    if (type === 'con_factura' && sale.customer_name) {
      return { label: sale.customer_name, color: 'bg-blue-100 text-blue-700' };
    }
    return { label: 'Ticket', color: 'bg-green-100 text-green-700' };
  };

  if (loading) {
    return <div className="text-center py-12">Cargando historial...</div>;
  }

  const today = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
  const isToday = dateFrom === today && dateTo === today;
  const isYesterday = dateFrom === yesterday && dateTo === yesterday;
  const isWeek = dateFrom === weekAgo && dateTo === today;
  const displayedSales = hasActiveFilters ? filteredSales : sales;

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-3xl font-bold text-gray-900">Historial de Ventas</h1>
        <div className="flex items-center gap-3">
          <span className="text-sm bg-gray-100 text-gray-700 px-3 py-1.5 rounded-full font-semibold">
            {hasActiveFilters ? (
              <>{filteredSales.length} <span className="font-normal text-gray-500">de {sales.length} ventas</span></>
            ) : (
              <>{sales.length} ventas</>
            )}
          </span>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              showFilters || hasActiveFilters
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
            }`}
          >
            <Filter className="w-4 h-4" />
            Filtros
            {hasActiveFilters && (
              <span className="bg-white/30 text-xs px-1.5 py-0.5 rounded-full">activo</span>
            )}
          </button>
        </div>
      </div>

      {/* Quick date buttons + search */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-4">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-xs font-semibold text-gray-500 mr-1">Fecha:</span>
          <button onClick={() => { setDateFrom(today); setDateTo(today); }} className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${isToday ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>Hoy</button>
          <button onClick={() => { setDateFrom(yesterday); setDateTo(yesterday); }} className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${isYesterday ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>Ayer</button>
          <button onClick={() => { setDateFrom(weekAgo); setDateTo(today); }} className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${isWeek ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>Esta semana</button>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" title="Desde" />
          <span className="text-gray-400 text-xs">—</span>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" title="Hasta" />
          {(dateFrom || dateTo) && (
            <button onClick={() => { setDateFrom(''); setDateTo(''); }} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors flex items-center gap-1">
              <X className="w-3 h-3" />
              Limpiar fecha
            </button>
          )}
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nombre, RUC/cédula, No. venta o valor..."
            className="w-full pl-10 pr-10 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
          {searchTerm && (
            <button onClick={() => setSearchTerm('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {showFilters && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 mb-5">
          <div className="flex items-end justify-between">
            <p className="text-sm text-gray-500">Usa los botones de fecha y la búsqueda de arriba para filtrar.</p>
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="flex items-center justify-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200 transition-colors"
              >
                <X className="w-4 h-4" />
                Limpiar todos
              </button>
            )}
          </div>
        </div>
      )}

      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                No. Venta
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Cliente
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Fecha
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Pago
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Total
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Estado
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {displayedSales.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                  {hasActiveFilters ? 'No se encontraron ventas con esos filtros' : 'No hay ventas registradas'}
                </td>
              </tr>
            ) : (
              displayedSales.map((sale) => {
                const customerInfo = getCustomerLabel(sale);
                return (
                  <tr key={sale.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-bold text-gray-900">{sale.sale_number}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-1">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold w-fit ${customerInfo.color}`}>
                          {sale.customer_type === 'con_factura' ? (
                            <FileText className="w-3 h-3" />
                          ) : sale.customer_type === 'consumidor_final' ? (
                            <User className="w-3 h-3" />
                          ) : null}
                          {customerInfo.label}
                        </span>
                        {sale.customer_identification && (
                          <span className="text-xs text-gray-500">
                            {sale.customer_identification}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center text-sm text-gray-500">
                        <Calendar className="w-4 h-4 mr-2 flex-shrink-0" />
                        {formatDate(sale.created_at)}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center text-sm text-gray-900">
                        {sale.payment_method === 'cash' ? (
                          <>
                            <Banknote className="w-4 h-4 mr-2 text-green-600" />
                            Efectivo
                          </>
                        ) : sale.payment_method === 'transfer' ? (
                          <>
                            <Smartphone className="w-4 h-4 mr-2 text-blue-500" />
                            Transferencia
                          </>
                        ) : (
                          <>
                            <CreditCard className="w-4 h-4 mr-2 text-blue-600" />
                            Tarjeta
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-semibold text-gray-900">
                        ${parseFloat(sale.total.toString()).toFixed(2)}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                          sale.status === 'completed'
                            ? 'bg-green-100 text-green-800'
                            : sale.status === 'cancelled'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-gray-100 text-gray-800'
                        }`}
                      >
                        {sale.status === 'completed'
                          ? 'Completada'
                          : sale.status === 'cancelled'
                          ? 'Cancelada'
                          : sale.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handlePrintReceipt(sale)}
                          disabled={printing === sale.id}
                          className="text-green-600 hover:text-green-900 inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                          title="Imprimir ticket"
                        >
                          <Printer className={`w-4 h-4 ${printing === sale.id ? 'animate-pulse' : ''}`} />
                          {printing === sale.id ? 'Imprimiendo...' : 'Imprimir'}
                        </button>
                        <button
                          onClick={() => viewSaleDetails(sale)}
                          className="text-blue-600 hover:text-blue-900 inline-flex items-center gap-1"
                        >
                          <Eye className="w-4 h-4" />
                          Ver Detalles
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showModal && selectedSale && (
        <SaleDetailModal
          sale={selectedSale}
          items={saleItems}
          onClose={() => {
            setShowModal(false);
            setSelectedSale(null);
            setSaleItems([]);
          }}
        />
      )}
    </div>
  );
}
