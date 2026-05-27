import { useState, useEffect } from 'react';
import { Package, Calendar, TrendingUp, Image as ImageIcon, Search, Filter, FileText, Download } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface ProductEntry {
  id: string;
  product_name: string;
  category: string;
  boxes_or_packs: number;
  units_per_box: number;
  total_units: number;
  iva_percentage: number;
  supplier: string;
  invoice_number: string;
  invoice_value: number;
  price_pv: number;
  price_pv_sta: number;
  invoice_photo_url: string | null;
  invoice_xml_url: string | null;
  invoice_pdf_url: string | null;
  warehouse_stock_before: number;
  exhibition_stock_before: number;
  warehouse_stock_after: number;
  exhibition_stock_after: number;
  user_name: string;
  created_at: string;
  entry_date: string;
}

type TimeRange = 'all' | 'today' | 'week' | 'month' | 'year' | 'custom';

export default function ProductEntries() {
  const [entries, setEntries] = useState<ProductEntry[]>([]);
  const [filteredEntries, setFilteredEntries] = useState<ProductEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [totalStats, setTotalStats] = useState({
    totalUnits: 0,
    totalValue: 0,
    totalEntries: 0,
  });

  useEffect(() => {
    loadEntries();
  }, []);

  useEffect(() => {
    filterEntries();
  }, [entries, timeRange, customStartDate, customEndDate, searchQuery]);

  const loadEntries = async () => {
    setLoading(true);

    // Obtener todas las entradas sin límite
    let allEntries: ProductEntry[] = [];
    let from = 0;
    const pageSize = 1000;

    while (true) {
      const { data, error } = await supabase
        .from('product_entries')
        .select('*')
        .order('created_at', { ascending: false })
        .range(from, from + pageSize - 1);

      if (error || !data || data.length === 0) break;

      allEntries = [...allEntries, ...data];

      if (data.length < pageSize) break;
      from += pageSize;
    }

    if (allEntries.length > 0) {
      setEntries(allEntries);
    }
    setLoading(false);
  };

  const getDateRange = (): { start: Date; end: Date } | null => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (timeRange) {
      case 'all':
        return null; // No aplicar filtro de fecha
      case 'today':
        return { start: today, end: new Date() };
      case 'week':
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - 7);
        return { start: weekStart, end: new Date() };
      case 'month':
        const monthStart = new Date(today);
        monthStart.setMonth(today.getMonth() - 1);
        return { start: monthStart, end: new Date() };
      case 'year':
        const yearStart = new Date(today);
        yearStart.setFullYear(today.getFullYear() - 1);
        return { start: yearStart, end: new Date() };
      case 'custom':
        if (customStartDate && customEndDate) {
          return {
            start: new Date(customStartDate),
            end: new Date(customEndDate + 'T23:59:59'),
          };
        }
        return null;
      default:
        return null;
    }
  };

  const filterEntries = () => {
    let filtered = [...entries];

    const dateRange = getDateRange();
    if (dateRange) {
      filtered = filtered.filter((entry) => {
        const entryDate = new Date(entry.created_at);
        return entryDate >= dateRange.start && entryDate <= dateRange.end;
      });
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter((entry) => {
        const entryDateStr = formatDate(entry.created_at).toLowerCase();
        return (
          entry.product_name.toLowerCase().includes(query) ||
          entry.supplier.toLowerCase().includes(query) ||
          entry.invoice_number.toLowerCase().includes(query) ||
          entry.category.toLowerCase().includes(query) ||
          entryDateStr.includes(query)
        );
      });
    }

    const stats = filtered.reduce(
      (acc, entry) => ({
        totalUnits: acc.totalUnits + entry.total_units,
        totalValue: acc.totalValue + entry.invoice_value,
        totalEntries: acc.totalEntries + 1,
      }),
      { totalUnits: 0, totalValue: 0, totalEntries: 0 }
    );

    setTotalStats(stats);
    setFilteredEntries(filtered);
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('es-EC', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-500">Cargando entradas de productos...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <Package className="w-8 h-8 text-green-600" />
          <h1 className="text-3xl font-bold text-gray-900">Productos Ingresados</h1>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Rango de Tiempo
            </label>
            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value as TimeRange)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">Todos</option>
              <option value="today">Hoy</option>
              <option value="week">Última Semana</option>
              <option value="month">Último Mes</option>
              <option value="year">Último Año</option>
              <option value="custom">Personalizado</option>
            </select>
          </div>

          {timeRange === 'custom' && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Fecha Inicio
                </label>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Fecha Fin
                </label>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </>
          )}

          <div className={timeRange === 'custom' ? 'col-span-1' : 'md:col-span-3'}>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Buscar
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Buscar por producto, proveedor, factura..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-blue-600 font-medium">Total Entradas</p>
                <p className="text-2xl font-bold text-blue-900">{totalStats.totalEntries}</p>
              </div>
              <Package className="w-10 h-10 text-blue-500 opacity-50" />
            </div>
          </div>
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-green-600 font-medium">Total Unidades</p>
                <p className="text-2xl font-bold text-green-900">{totalStats.totalUnits}</p>
              </div>
              <TrendingUp className="w-10 h-10 text-green-500 opacity-50" />
            </div>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-amber-600 font-medium">Valor Total</p>
                <p className="text-2xl font-bold text-amber-900">
                  ${totalStats.totalValue.toFixed(2)}
                </p>
              </div>
              <Calendar className="w-10 h-10 text-amber-500 opacity-50" />
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Fecha
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Producto
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Categoría
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Cajas × Unidades
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Total Unidades
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Proveedor
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  No. Factura
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Valor Factura
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  IVA %
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  PV.STA
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Empleado
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Archivos
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-gray-500">
                    No se encontraron entradas para el rango seleccionado
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-900">
                      {formatDate(entry.created_at)}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">
                      {entry.product_name}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {entry.category}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">
                      {entry.boxes_or_packs} × {entry.units_per_box}
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold text-green-600">
                      {entry.total_units}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {entry.supplier}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {entry.invoice_number}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">
                      ${entry.invoice_value.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">
                      {entry.iva_percentage}%
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">
                      ${entry.price_pv_sta.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {entry.user_name || 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <div className="flex items-center gap-2">
                        {entry.invoice_photo_url && (
                          <button
                            onClick={() => setSelectedImage(entry.invoice_photo_url)}
                            className="text-blue-600 hover:text-blue-800"
                            title="Ver foto de factura"
                          >
                            <ImageIcon className="w-5 h-5" />
                          </button>
                        )}
                        {entry.invoice_xml_url && (
                          <a
                            href={entry.invoice_xml_url}
                            download
                            className="text-green-600 hover:text-green-800"
                            title="Descargar XML"
                          >
                            <FileText className="w-5 h-5" />
                          </a>
                        )}
                        {entry.invoice_pdf_url && (
                          <a
                            href={entry.invoice_pdf_url}
                            download
                            className="text-red-600 hover:text-red-800"
                            title="Descargar PDF"
                          >
                            <Download className="w-5 h-5" />
                          </a>
                        )}
                        {!entry.invoice_photo_url && !entry.invoice_xml_url && !entry.invoice_pdf_url && (
                          <span className="text-gray-400">-</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedImage && (
        <div
          className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img
              src={selectedImage}
              alt="Factura"
              className="max-w-full max-h-[90vh] object-contain rounded-lg"
            />
            <button
              onClick={() => setSelectedImage(null)}
              className="absolute top-4 right-4 bg-white rounded-full p-2 shadow-lg hover:bg-gray-100"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
