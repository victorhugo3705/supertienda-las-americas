import { useState, useEffect } from 'react';
import {
  DollarSign,
  Clock,
  CheckCircle2,
  AlertCircle,
  Calendar,
  CreditCard,
  FileText,
  Search,
  Filter,
  X,
  Plus,
  Eye,
  FileCheck,
  ClipboardCheck,
  Calculator,
  CheckSquare
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import RetentionCalculator from './RetentionCalculator';

interface SupplierInvoice {
  id: string;
  product_name: string;
  supplier: string;
  invoice_number: string;
  invoice_value: number;
  entry_date: string;
  payment_status: string;
  payment_method: string;
  payment_due_date: string | null;
  check_number: string | null;
  bank_name: string | null;
  amount_paid: number;
  payment_notes: string | null;
  tax_retention_done: boolean;
  tax_retention_date: string | null;
  tax_retention_notes: string | null;
  created_at: string;
}

interface Payment {
  id: string;
  product_entry_id: string;
  payment_date: string;
  amount: number;
  payment_method: string;
  check_number: string | null;
  bank_name: string | null;
  notes: string | null;
  created_at: string;
}

type PaymentStatusFilter = 'all' | 'paid' | 'pending' | 'partial';

export default function SupplierPayments() {
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [filteredInvoices, setFilteredInvoices] = useState<SupplierInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatusFilter>('all');
  const [selectedInvoice, setSelectedInvoice] = useState<SupplierInvoice | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showRetentionModal, setShowRetentionModal] = useState(false);
  const [showRetentionCalc, setShowRetentionCalc] = useState(false);
  const [retentionCalcInvoice, setRetentionCalcInvoice] = useState<SupplierInvoice | null>(null);
  const [showMarkRetentionModal, setShowMarkRetentionModal] = useState(false);
  const [markRetentionInvoice, setMarkRetentionInvoice] = useState<SupplierInvoice | null>(null);
  const [markRetentionNumero, setMarkRetentionNumero] = useState('');
  const [markRetentionFecha, setMarkRetentionFecha] = useState(new Date().toISOString().split('T')[0]);
  const [markRetentionSaving, setMarkRetentionSaving] = useState(false);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [retentionFilter, setRetentionFilter] = useState<'all' | 'done' | 'pending'>('all');

  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    payment_date: new Date().toISOString().split('T')[0],
    payment_method: 'cash',
    check_number: '',
    bank_name: '',
    notes: '',
  });

  useEffect(() => {
    loadInvoices();
  }, []);

  useEffect(() => {
    filterInvoices();
  }, [invoices, searchQuery, statusFilter, retentionFilter]);

  const loadInvoices = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('product_entries')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setInvoices(data);
    }
    setLoading(false);
  };

  const filterInvoices = () => {
    let filtered = [...invoices];

    if (statusFilter !== 'all') {
      filtered = filtered.filter(inv => inv.payment_status === statusFilter);
    }

    if (retentionFilter === 'done') {
      filtered = filtered.filter(inv => inv.tax_retention_done === true);
    } else if (retentionFilter === 'pending') {
      filtered = filtered.filter(inv => inv.tax_retention_done !== true);
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (inv) =>
          inv.supplier.toLowerCase().includes(query) ||
          inv.invoice_number.toLowerCase().includes(query) ||
          inv.product_name.toLowerCase().includes(query)
      );
    }

    setFilteredInvoices(filtered);
  };

  const openPaymentModal = (invoice: SupplierInvoice) => {
    setSelectedInvoice(invoice);
    const remaining = invoice.invoice_value - (invoice.amount_paid || 0);
    setPaymentForm({
      amount: remaining.toFixed(2),
      payment_date: new Date().toISOString().split('T')[0],
      payment_method: 'cash',
      check_number: '',
      bank_name: '',
      notes: '',
    });
    setShowPaymentModal(true);
  };

  const closePaymentModal = () => {
    setShowPaymentModal(false);
    setSelectedInvoice(null);
    setPaymentForm({
      amount: '',
      payment_date: new Date().toISOString().split('T')[0],
      payment_method: 'cash',
      check_number: '',
      bank_name: '',
      notes: '',
    });
  };

  const handleRegisterPayment = async () => {
    if (!selectedInvoice || !paymentForm.amount) {
      alert('Por favor ingrese el monto del pago');
      return;
    }

    const paymentAmount = parseFloat(paymentForm.amount);
    if (paymentAmount <= 0) {
      alert('El monto debe ser mayor a 0');
      return;
    }

    const remaining = selectedInvoice.invoice_value - (selectedInvoice.amount_paid || 0);
    if (paymentAmount > remaining) {
      alert(`El monto excede el saldo pendiente de $${remaining.toFixed(2)}`);
      return;
    }

    try {
      const newAmountPaid = (selectedInvoice.amount_paid || 0) + paymentAmount;
      const newStatus = newAmountPaid >= selectedInvoice.invoice_value ? 'paid' : 'partial';

      const { error: paymentError } = await supabase
        .from('supplier_payments')
        .insert({
          product_entry_id: selectedInvoice.id,
          payment_date: paymentForm.payment_date,
          amount: paymentAmount,
          payment_method: paymentForm.payment_method,
          check_number: paymentForm.check_number || null,
          bank_name: paymentForm.bank_name || null,
          notes: paymentForm.notes || null,
        });

      if (paymentError) throw paymentError;

      const { error: updateError } = await supabase
        .from('product_entries')
        .update({
          amount_paid: newAmountPaid,
          payment_status: newStatus,
        })
        .eq('id', selectedInvoice.id);

      if (updateError) throw updateError;

      alert('Pago registrado exitosamente');
      closePaymentModal();
      loadInvoices();
    } catch (error: any) {
      console.error('Error registering payment:', error);
      alert('Error al registrar el pago: ' + error.message);
    }
  };

  const loadPaymentHistory = async (invoice: SupplierInvoice) => {
    const { data, error } = await supabase
      .from('supplier_payments')
      .select('*')
      .eq('product_entry_id', invoice.id)
      .order('payment_date', { ascending: false });

    if (!error && data) {
      setPayments(data);
      setSelectedInvoice(invoice);
      setShowHistoryModal(true);
    }
  };

  const getStatusBadge = (invoice: SupplierInvoice) => {
    const status = invoice.payment_status || 'pending';

    const badges = {
      paid: {
        bg: 'bg-green-100',
        text: 'text-green-800',
        icon: CheckCircle2,
        label: 'Pagada',
      },
      pending: {
        bg: 'bg-red-100',
        text: 'text-red-800',
        icon: Clock,
        label: 'Pendiente',
      },
      partial: {
        bg: 'bg-amber-100',
        text: 'text-amber-800',
        icon: AlertCircle,
        label: 'Parcial',
      },
    };

    const badge = badges[status as keyof typeof badges] || badges.pending;
    const Icon = badge.icon;

    return (
      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${badge.bg} ${badge.text}`}>
        <Icon className="w-3 h-3" />
        {badge.label}
      </span>
    );
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('es-EC', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const isOverdue = (invoice: SupplierInvoice) => {
    if (!invoice.payment_due_date || invoice.payment_status === 'paid') return false;
    return new Date(invoice.payment_due_date) < new Date();
  };

  const handleMarkRetention = (invoice: SupplierInvoice) => {
    setMarkRetentionInvoice(invoice);
    setMarkRetentionNumero('');
    setMarkRetentionFecha(new Date().toISOString().split('T')[0]);
    setShowMarkRetentionModal(true);
  };

  const handleConfirmMarkRetention = async () => {
    if (!markRetentionInvoice) return;
    setMarkRetentionSaving(true);
    try {
      const { error } = await supabase
        .from('product_entries')
        .update({
          tax_retention_done: true,
          tax_retention_date: new Date().toISOString(),
          retention_calculated: true,
          retention_numero: markRetentionNumero.trim() || null,
          retention_fecha_emision: markRetentionFecha || null,
        })
        .eq('id', markRetentionInvoice.id);

      if (error) throw error;

      setShowMarkRetentionModal(false);
      setMarkRetentionInvoice(null);
      loadInvoices();
    } catch (error: any) {
      alert('Error: ' + error.message);
    } finally {
      setMarkRetentionSaving(false);
    }
  };

  const handleUnmarkRetention = async (invoice: SupplierInvoice) => {
    if (!confirm(`¿Desmarcar la retención de la factura ${invoice.invoice_number}?`)) {
      return;
    }

    try {
      const { error } = await supabase
        .from('product_entries')
        .update({
          tax_retention_done: false,
          tax_retention_date: null,
          tax_retention_notes: null,
        })
        .eq('id', invoice.id);

      if (error) throw error;

      alert('Retención desmarcada exitosamente');
      loadInvoices();
    } catch (error: any) {
      console.error('Error unmarking retention:', error);
      alert('Error al desmarcar retención: ' + error.message);
    }
  };

  const stats = {
    total: filteredInvoices.length,
    totalValue: filteredInvoices.reduce((sum, inv) => sum + inv.invoice_value, 0),
    paid: filteredInvoices.filter(inv => inv.payment_status === 'paid').reduce((sum, inv) => sum + inv.invoice_value, 0),
    pending: filteredInvoices.filter(inv => inv.payment_status !== 'paid').reduce(
      (sum, inv) => sum + (inv.invoice_value - (inv.amount_paid || 0)), 0
    ),
    overdue: filteredInvoices.filter(isOverdue).length,
    retentionDone: filteredInvoices.filter(inv => inv.tax_retention_done).length,
    retentionPending: filteredInvoices.filter(inv => !inv.tax_retention_done).length,
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-500">Cargando información de pagos...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <DollarSign className="w-8 h-8 text-green-600" />
          <h1 className="text-3xl font-bold text-gray-900">Control de Pagos a Proveedores</h1>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg shadow-sm border border-blue-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-blue-700">Total Facturas</div>
            <FileText className="w-5 h-5 text-blue-600" />
          </div>
          <div className="text-3xl font-bold text-blue-900">{stats.total}</div>
          <div className="text-sm text-blue-600 mt-1">${stats.totalValue.toFixed(2)}</div>
        </div>

        <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg shadow-sm border border-green-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-green-700">Pagado</div>
            <CheckCircle2 className="w-5 h-5 text-green-600" />
          </div>
          <div className="text-3xl font-bold text-green-900">${stats.paid.toFixed(2)}</div>
          <div className="text-sm text-green-600 mt-1">Facturas liquidadas</div>
        </div>

        <div className="bg-gradient-to-br from-red-50 to-red-100 rounded-lg shadow-sm border border-red-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-red-700">Por Pagar</div>
            <Clock className="w-5 h-5 text-red-600" />
          </div>
          <div className="text-3xl font-bold text-red-900">${stats.pending.toFixed(2)}</div>
          <div className="text-sm text-red-600 mt-1">Saldo pendiente</div>
        </div>

        <div className="bg-gradient-to-br from-orange-50 to-orange-100 rounded-lg shadow-sm border border-orange-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-orange-700">Vencidas</div>
            <AlertCircle className="w-5 h-5 text-orange-600" />
          </div>
          <div className="text-3xl font-bold text-orange-900">{stats.overdue}</div>
          <div className="text-sm text-orange-600 mt-1">Requieren atención</div>
        </div>

        <div className="bg-gradient-to-br from-emerald-50 to-emerald-100 rounded-lg shadow-sm border border-emerald-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-emerald-700">Retención Hecha</div>
            <FileCheck className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="text-3xl font-bold text-emerald-900">{stats.retentionDone}</div>
          <div className="text-sm text-emerald-600 mt-1">Procesadas</div>
        </div>

        <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-lg shadow-sm border border-purple-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-purple-700">Sin Retención</div>
            <ClipboardCheck className="w-5 h-5 text-purple-600" />
          </div>
          <div className="text-3xl font-bold text-purple-900">{stats.retentionPending}</div>
          <div className="text-sm text-purple-600 mt-1">Pendientes</div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex flex-wrap gap-4">
          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Buscar proveedor, factura, producto..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5 text-gray-500" />
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => setStatusFilter('all')}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  statusFilter === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Todas
              </button>
              <button
                onClick={() => setStatusFilter('pending')}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  statusFilter === 'pending'
                    ? 'bg-red-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Pendientes
              </button>
              <button
                onClick={() => setStatusFilter('partial')}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  statusFilter === 'partial'
                    ? 'bg-amber-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Parciales
              </button>
              <button
                onClick={() => setStatusFilter('paid')}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  statusFilter === 'paid'
                    ? 'bg-green-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Pagadas
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex items-center gap-3">
          <FileCheck className="w-5 h-5 text-emerald-600" />
          <span className="text-sm font-medium text-gray-700">Filtrar por Retención:</span>
          <div className="flex gap-2">
            <button
              onClick={() => setRetentionFilter('all')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                retentionFilter === 'all'
                  ? 'bg-gray-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Todas
            </button>
            <button
              onClick={() => setRetentionFilter('done')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                retentionFilter === 'done'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Con Retención
            </button>
            <button
              onClick={() => setRetentionFilter('pending')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                retentionFilter === 'pending'
                  ? 'bg-purple-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Sin Retención
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Estado</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Retención</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Fecha</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Proveedor</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">No. Factura</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Producto</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Total</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Pagado</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Saldo</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Vencimiento</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Acciones</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-gray-500">
                    No se encontraron facturas
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((invoice) => {
                  const remaining = invoice.invoice_value - (invoice.amount_paid || 0);
                  const overdue = isOverdue(invoice);

                  return (
                    <tr key={invoice.id} className={`hover:bg-gray-50 ${overdue ? 'bg-red-50' : ''}`}>
                      <td className="px-4 py-3 text-sm">{getStatusBadge(invoice)}</td>
                      <td className="px-4 py-3 text-sm">
                        {invoice.tax_retention_done ? (
                          <div className="flex flex-col gap-1">
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                              <FileCheck className="w-3 h-3" />
                              Hecha
                            </span>
                            {invoice.tax_retention_date && (
                              <span className="text-xs text-gray-500">
                                {formatDate(invoice.tax_retention_date)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                            <ClipboardCheck className="w-3 h-3" />
                            Pendiente
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">{formatDate(invoice.entry_date)}</td>
                      <td className="px-4 py-3 text-sm font-medium text-gray-900">{invoice.supplier}</td>
                      <td className="px-4 py-3 text-sm text-gray-600">{invoice.invoice_number}</td>
                      <td className="px-4 py-3 text-sm text-gray-600">{invoice.product_name}</td>
                      <td className="px-4 py-3 text-sm font-semibold text-gray-900">
                        ${invoice.invoice_value.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-sm text-green-600">
                        ${(invoice.amount_paid || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-red-600">
                        ${remaining.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {invoice.payment_due_date ? (
                          <span className={overdue ? 'text-red-600 font-medium' : 'text-gray-600'}>
                            {formatDate(invoice.payment_due_date)}
                            {overdue && <span className="ml-1">⚠️</span>}
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <div className="flex items-center gap-2 flex-wrap">
                          {invoice.payment_status !== 'paid' && (
                            <button
                              onClick={() => openPaymentModal(invoice)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 text-xs font-medium"
                            >
                              <Plus className="w-3 h-3" />
                              Pagar
                            </button>
                          )}
                          <button
                            onClick={() => loadPaymentHistory(invoice)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-xs font-medium"
                          >
                            <Eye className="w-3 h-3" />
                            Ver
                          </button>
                            {(invoice as any).retention_calculated ? (
                              <div className="flex flex-col gap-0.5">
                                <button
                                  onClick={() => { setRetentionCalcInvoice(invoice); setShowRetentionCalc(true); }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-xs font-bold"
                                  title="Ver retención ya realizada"
                                >
                                  <CheckSquare className="w-3 h-3" /> Ret. Hecha
                                </button>
                                {(invoice as any).retention_numero && (
                                  <span className="text-xs text-emerald-700 font-mono">
                                    {(invoice as any).retention_numero}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <button
                                onClick={() => { setRetentionCalcInvoice(invoice); setShowRetentionCalc(true); }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-700 text-white rounded-lg hover:bg-blue-800 text-xs font-bold"
                                title="Calcular retención"
                              >
                                <Calculator className="w-3 h-3" /> Reten.
                              </button>
                            )}
                          {invoice.tax_retention_done ? (
                            <button
                              onClick={() => handleUnmarkRetention(invoice)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-gray-500 text-white rounded-lg hover:bg-gray-700 text-xs font-medium"
                              title="Desmarcar retención"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          ) : (
                            <button
                              onClick={() => handleMarkRetention(invoice)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-xs font-medium"
                              title="Marcar retención hecha manualmente"
                            >
                              <FileCheck className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showPaymentModal && selectedInvoice && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-gray-900">Registrar Pago</h3>
              <button onClick={closePaymentModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="mb-4 p-4 bg-gray-50 rounded-lg space-y-2">
              <p className="text-sm"><strong>Proveedor:</strong> {selectedInvoice.supplier}</p>
              <p className="text-sm"><strong>Factura:</strong> {selectedInvoice.invoice_number}</p>
              <p className="text-sm"><strong>Total:</strong> ${selectedInvoice.invoice_value.toFixed(2)}</p>
              <p className="text-sm"><strong>Pagado:</strong> ${(selectedInvoice.amount_paid || 0).toFixed(2)}</p>
              <p className="text-sm font-bold text-red-600">
                <strong>Saldo:</strong> ${(selectedInvoice.invoice_value - (selectedInvoice.amount_paid || 0)).toFixed(2)}
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Monto a Pagar *</label>
                  <input
                    type="number"
                    step="0.01"
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    placeholder="0.00"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Fecha de Pago *</label>
                  <input
                    type="date"
                    value={paymentForm.payment_date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, payment_date: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Método de Pago *</label>
                <select
                  value={paymentForm.payment_method}
                  onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="cash">Efectivo</option>
                  <option value="check">Cheque</option>
                  <option value="transfer">Transferencia</option>
                </select>
              </div>

              {paymentForm.payment_method === 'check' && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Número de Cheque</label>
                    <input
                      type="text"
                      value={paymentForm.check_number}
                      onChange={(e) => setPaymentForm({ ...paymentForm, check_number: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      placeholder="Ej: 12345678"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Banco</label>
                    <input
                      type="text"
                      value={paymentForm.bank_name}
                      onChange={(e) => setPaymentForm({ ...paymentForm, bank_name: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      placeholder="Nombre del banco"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Notas</label>
                <textarea
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="Notas adicionales del pago (opcional)"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={closePaymentModal}
                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleRegisterPayment}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
              >
                Registrar Pago
              </button>
            </div>
          </div>
        </div>
      )}

      {showHistoryModal && selectedInvoice && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-3xl w-full p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-gray-900">Historial de Pagos</h3>
              <button onClick={() => setShowHistoryModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="mb-4 p-4 bg-gray-50 rounded-lg">
              <p className="text-sm"><strong>Proveedor:</strong> {selectedInvoice.supplier}</p>
              <p className="text-sm"><strong>Factura:</strong> {selectedInvoice.invoice_number}</p>
              <p className="text-sm"><strong>Total:</strong> ${selectedInvoice.invoice_value.toFixed(2)}</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Fecha</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Monto</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Método</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Detalles</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Notas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-4 text-center text-gray-500 text-sm">
                        No hay pagos registrados
                      </td>
                    </tr>
                  ) : (
                    payments.map((payment) => (
                      <tr key={payment.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 text-sm text-gray-900">{formatDate(payment.payment_date)}</td>
                        <td className="px-4 py-3 text-sm font-semibold text-green-600">
                          ${payment.amount.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {payment.payment_method === 'cash' && 'Efectivo'}
                          {payment.payment_method === 'check' && 'Cheque'}
                          {payment.payment_method === 'transfer' && 'Transferencia'}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {payment.check_number && (
                            <div>
                              <span className="font-medium">Cheque #{payment.check_number}</span>
                              {payment.bank_name && <span className="text-gray-500"> - {payment.bank_name}</span>}
                            </div>
                          )}
                          {!payment.check_number && '-'}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">{payment.notes || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 pt-4 border-t border-gray-200 flex justify-between items-center">
              <div className="text-sm text-gray-600">
                Total de pagos: {payments.length}
              </div>
              <div className="text-right">
                <p className="text-sm text-gray-600">Total Pagado</p>
                <p className="text-2xl font-bold text-green-600">
                  ${(selectedInvoice.amount_paid || 0).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
      {showRetentionCalc && retentionCalcInvoice && (
        <RetentionCalculator
          invoice={{
            invoice_number: retentionCalcInvoice.invoice_number,
            supplier: retentionCalcInvoice.supplier,
            supplier_id: (retentionCalcInvoice as any).supplier_id || null,
            supplier_ruc: (retentionCalcInvoice as any).supplier_ruc || '',
            date: retentionCalcInvoice.entry_date,
            subtotal: (retentionCalcInvoice as any).invoice_total_oficial
              ? parseFloat((retentionCalcInvoice as any).invoice_total_oficial) / 1.15
              : retentionCalcInvoice.invoice_value / 1.15,
            iva_total: (retentionCalcInvoice as any).invoice_total_oficial
              ? parseFloat((retentionCalcInvoice as any).invoice_total_oficial) - parseFloat((retentionCalcInvoice as any).invoice_total_oficial) / 1.15
              : retentionCalcInvoice.invoice_value - retentionCalcInvoice.invoice_value / 1.15,
            grand_total: retentionCalcInvoice.invoice_value,
            retention_calculated: (retentionCalcInvoice as any).retention_calculated,
            retention_renta_codigo: (retentionCalcInvoice as any).retention_renta_codigo,
            retention_renta_porcentaje: (retentionCalcInvoice as any).retention_renta_porcentaje,
            retention_renta_valor: (retentionCalcInvoice as any).retention_renta_valor,
            retention_iva_porcentaje: (retentionCalcInvoice as any).retention_iva_porcentaje,
            retention_iva_valor: (retentionCalcInvoice as any).retention_iva_valor,
            retention_numero: (retentionCalcInvoice as any).retention_numero,
            retention_fecha_emision: (retentionCalcInvoice as any).retention_fecha_emision,
          }}
          onSaved={() => { loadInvoices(); }}
          onClose={() => setShowRetentionCalc(false)}
        />
      )}

      {/* Modal: Marcar retención hecha externamente */}
      {showMarkRetentionModal && markRetentionInvoice && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="bg-gradient-to-r from-emerald-700 to-emerald-600 rounded-t-2xl px-6 py-4 flex items-center gap-3">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0">
                <CheckSquare className="w-5 h-5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-white font-bold text-lg leading-tight">Retención hecha externamente</h2>
                <p className="text-emerald-200 text-xs truncate">Factura: {markRetentionInvoice.invoice_number} · {markRetentionInvoice.supplier}</p>
              </div>
              <button onClick={() => setShowMarkRetentionModal(false)} className="text-white/70 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-sm text-amber-800">
                Usa esto cuando el contador ya realizo la retencion en su sistema (SRI u otro). Ingresa el numero del comprobante para tener el registro completo.
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Numero de comprobante de retencion
                </label>
                <input
                  type="text"
                  value={markRetentionNumero}
                  onChange={e => setMarkRetentionNumero(e.target.value)}
                  placeholder="Ej: 001-001-000000123"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Fecha de emision de la retencion
                </label>
                <input
                  type="date"
                  value={markRetentionFecha}
                  onChange={e => setMarkRetentionFecha(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setShowMarkRetentionModal(false)}
                  className="flex-1 px-4 py-2.5 border border-gray-300 rounded-xl text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleConfirmMarkRetention}
                  disabled={markRetentionSaving}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-bold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {markRetentionSaving ? (
                    <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                  ) : (
                    <><CheckSquare className="w-4 h-4" /> Marcar como hecha</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
