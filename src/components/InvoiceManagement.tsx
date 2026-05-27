import { useState, useEffect } from 'react';
import { FileText, Download, CheckCircle, XCircle, Clock, Search, Eye } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Invoice, Customer } from '../types/database';

export default function InvoiceManagement() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    const [invoicesResult, customersResult] = await Promise.all([
      supabase
        .from('invoices')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase.from('customers').select('*'),
    ]);

    if (invoicesResult.data) setInvoices(invoicesResult.data);
    if (customersResult.data) setCustomers(customersResult.data);
    setLoading(false);
  };

  const getStatusBadge = (estado: string) => {
    const badges = {
      pendiente: {
        icon: Clock,
        text: 'Pendiente',
        class: 'bg-yellow-100 text-yellow-800 border-yellow-200',
      },
      autorizada: {
        icon: CheckCircle,
        text: 'Autorizada',
        class: 'bg-green-100 text-green-800 border-green-200',
      },
      rechazada: {
        icon: XCircle,
        text: 'Rechazada',
        class: 'bg-red-100 text-red-800 border-red-200',
      },
      error: {
        icon: XCircle,
        text: 'Error',
        class: 'bg-red-100 text-red-800 border-red-200',
      },
    };

    const badge = badges[estado as keyof typeof badges] || badges.pendiente;
    const Icon = badge.icon;

    return (
      <span
        className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium border ${badge.class}`}
      >
        <Icon className="w-4 h-4 mr-1" />
        {badge.text}
      </span>
    );
  };

  const downloadXML = (invoice: Invoice) => {
    if (!invoice.xml_generado) {
      alert('No hay XML disponible para esta factura');
      return;
    }

    const blob = new Blob([invoice.xml_generado], { type: 'application/xml' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `factura_${invoice.numero_factura}.xml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const filteredInvoices = invoices.filter((invoice) => {
    const matchesSearch =
      invoice.numero_factura.includes(searchTerm) ||
      invoice.customer_razon_social.toLowerCase().includes(searchTerm.toLowerCase()) ||
      invoice.customer_identificacion.includes(searchTerm);

    const matchesStatus =
      filterStatus === 'all' || invoice.estado === filterStatus;

    return matchesSearch && matchesStatus;
  });

  const totalFacturado = filteredInvoices.reduce((sum, inv) => sum + parseFloat(inv.importe_total.toString()), 0);
  const totalAutorizadas = filteredInvoices.filter(inv => inv.estado === 'autorizada').length;

  return (
    <div>
      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <FileText className="w-6 h-6 text-blue-600" />
            <div>
              <h2 className="text-xl font-bold text-gray-900">Gestión de Facturas</h2>
              <p className="text-sm text-gray-600">
                {invoices.length} facturas emitidas
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="text-sm font-medium text-gray-600 mb-1">Total Facturado</div>
          <div className="text-2xl font-bold text-gray-900">
            ${totalFacturado.toFixed(2)}
          </div>
        </div>

        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="text-sm font-medium text-gray-600 mb-1">Facturas Autorizadas</div>
          <div className="text-2xl font-bold text-green-600">
            {totalAutorizadas}
          </div>
        </div>

        <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="text-sm font-medium text-gray-600 mb-1">Pendientes</div>
          <div className="text-2xl font-bold text-yellow-600">
            {filteredInvoices.filter(inv => inv.estado === 'pendiente').length}
          </div>
        </div>
      </div>

      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <input
              type="text"
              placeholder="Buscar por número, cliente o identificación..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            <option value="all">Todos los estados</option>
            <option value="pendiente">Pendientes</option>
            <option value="autorizada">Autorizadas</option>
            <option value="rechazada">Rechazadas</option>
            <option value="error">Con Error</option>
          </select>
        </div>
      </div>

      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-gray-500">Cargando facturas...</div>
        ) : filteredInvoices.length === 0 ? (
          <div className="p-8 text-center text-gray-500">No se encontraron facturas</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Número
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Fecha
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Cliente
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Total
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Estado
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredInvoices.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900">
                        {invoice.numero_factura}
                      </div>
                      {invoice.clave_acceso && (
                        <div className="text-xs text-gray-500">
                          {invoice.clave_acceso.substring(0, 20)}...
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {new Date(invoice.fecha_emision).toLocaleDateString('es-EC')}
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-gray-900">
                        {invoice.customer_razon_social}
                      </div>
                      <div className="text-xs text-gray-500">
                        {invoice.customer_identificacion}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-gray-900">
                      ${parseFloat(invoice.importe_total.toString()).toFixed(2)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getStatusBadge(invoice.estado)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      <div className="flex items-center space-x-2">
                        <button
                          onClick={() => setSelectedInvoice(invoice)}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="Ver detalles"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {invoice.xml_generado && (
                          <button
                            onClick={() => downloadXML(invoice)}
                            className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                            title="Descargar XML"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedInvoice && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-gray-900">
                  Factura {selectedInvoice.numero_factura}
                </h3>
                <button
                  onClick={() => setSelectedInvoice(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <XCircle className="w-6 h-6" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <h4 className="font-semibold text-gray-900 mb-2">Información del Cliente</h4>
                  <div className="space-y-1 text-sm">
                    <div><span className="text-gray-600">Identificación:</span> {selectedInvoice.customer_identificacion}</div>
                    <div><span className="text-gray-600">Razón Social:</span> {selectedInvoice.customer_razon_social}</div>
                    {selectedInvoice.customer_email && (
                      <div><span className="text-gray-600">Email:</span> {selectedInvoice.customer_email}</div>
                    )}
                    {selectedInvoice.customer_direccion && (
                      <div><span className="text-gray-600">Dirección:</span> {selectedInvoice.customer_direccion}</div>
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="font-semibold text-gray-900 mb-2">Información de la Factura</h4>
                  <div className="space-y-1 text-sm">
                    <div><span className="text-gray-600">Fecha:</span> {new Date(selectedInvoice.fecha_emision).toLocaleString('es-EC')}</div>
                    <div><span className="text-gray-600">Ambiente:</span> {selectedInvoice.ambiente}</div>
                    <div><span className="text-gray-600">Estado:</span> {getStatusBadge(selectedInvoice.estado)}</div>
                    {selectedInvoice.numero_autorizacion && (
                      <div><span className="text-gray-600">Autorización:</span> {selectedInvoice.numero_autorizacion}</div>
                    )}
                  </div>
                </div>
              </div>

              {selectedInvoice.clave_acceso && (
                <div>
                  <h4 className="font-semibold text-gray-900 mb-2">Clave de Acceso</h4>
                  <div className="bg-gray-50 p-3 rounded font-mono text-sm break-all">
                    {selectedInvoice.clave_acceso}
                  </div>
                </div>
              )}

              <div>
                <h4 className="font-semibold text-gray-900 mb-2">Totales</h4>
                <div className="bg-gray-50 p-4 rounded space-y-2">
                  <div className="flex justify-between text-sm">
                    <span>Subtotal sin impuestos:</span>
                    <span className="font-medium">${parseFloat(selectedInvoice.subtotal_sin_impuestos.toString()).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>Subtotal IVA 0%:</span>
                    <span className="font-medium">${parseFloat(selectedInvoice.subtotal_iva_0.toString()).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>Subtotal IVA 12%:</span>
                    <span className="font-medium">${parseFloat(selectedInvoice.subtotal_iva.toString()).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>IVA 12%:</span>
                    <span className="font-medium">${parseFloat(selectedInvoice.iva_12.toString()).toFixed(2)}</span>
                  </div>
                  {selectedInvoice.total_descuento > 0 && (
                    <div className="flex justify-between text-sm text-red-600">
                      <span>Descuento:</span>
                      <span className="font-medium">-${parseFloat(selectedInvoice.total_descuento.toString()).toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-lg font-bold border-t pt-2">
                    <span>TOTAL:</span>
                    <span>${parseFloat(selectedInvoice.importe_total.toString()).toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {selectedInvoice.mensaje_error && (
                <div className="bg-red-50 border border-red-200 p-4 rounded">
                  <h4 className="font-semibold text-red-900 mb-2">Mensaje de Error</h4>
                  <p className="text-sm text-red-800">{selectedInvoice.mensaje_error}</p>
                </div>
              )}

              <div className="flex justify-end space-x-3">
                {selectedInvoice.xml_generado && (
                  <button
                    onClick={() => downloadXML(selectedInvoice)}
                    className="flex items-center px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                  >
                    <Download className="w-5 h-5 mr-2" />
                    Descargar XML
                  </button>
                )}
                <button
                  onClick={() => setSelectedInvoice(null)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
