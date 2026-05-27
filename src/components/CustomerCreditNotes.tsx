import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { FileText, Plus, Search, Check, X, ArrowLeftRight, AlertCircle, Eye, DollarSign, Send, Download } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface Sale {
  id: string;
  sale_number: string;
  total: number;
  created_at: string;
}

interface SaleItem {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

interface CreditNote {
  id: string;
  credit_note_number: string;
  original_sale_id: string | null;
  customer_name: string;
  customer_identification: string | null;
  reason: 'return' | 'exchange';
  reason_description: string | null;
  items: any[];
  total_amount: number;
  status: 'pending' | 'approved' | 'rejected';
  exchange_sale_id: string | null;
  refund_method: string | null;
  created_at: string;
  approved_at: string | null;
  notes: string | null;
}

export default function CustomerCreditNotes() {
  const { adminUser } = useAuth();
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [searchSale, setSearchSale] = useState('');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [selectedItems, setSelectedItems] = useState<{[key: string]: number}>({});
  const [reason, setReason] = useState<'return' | 'exchange'>('return');
  const [reasonDescription, setReasonDescription] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerIdentification, setCustomerIdentification] = useState('');
  const [refundMethod, setRefundMethod] = useState<'cash' | 'credit'>('cash');
  const [notes, setNotes] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [viewDetail, setViewDetail] = useState<CreditNote | null>(null);
  const [sriLoading, setSriLoading] = useState<Record<string, boolean>>({});
  const [sriResult, setSriResult] = useState<Record<string, { success: boolean; message: string; numero_autorizacion?: string }>>({});
  const [xmlGenerated, setXmlGenerated] = useState<Record<string, boolean>>({});

  useEffect(() => {
    loadCreditNotes();
  }, []);

  const loadCreditNotes = async () => {
    try {
      const { data, error } = await supabase
        .from('customer_credit_notes')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setCreditNotes(data || []);
    } catch (error) {
      console.error('Error loading credit notes:', error);
      alert('Error al cargar las notas de crédito');
    } finally {
      setLoading(false);
    }
  };

  const searchSaleByNumber = async () => {
    if (!searchSale.trim()) {
      alert('Ingrese un número de venta');
      return;
    }

    try {
      const { data: sale, error } = await supabase
        .from('sales')
        .select('*')
        .eq('sale_number', searchSale.trim())
        .maybeSingle();

      if (error) throw error;

      if (!sale) {
        alert('No se encontró la venta');
        return;
      }

      setSelectedSale(sale);

      const { data: items, error: itemsError } = await supabase
        .from('sale_items')
        .select('*')
        .eq('sale_id', sale.id);

      if (itemsError) throw itemsError;
      setSaleItems(items || []);
      setSelectedItems({});
    } catch (error) {
      console.error('Error searching sale:', error);
      alert('Error al buscar la venta');
    }
  };

  const toggleItemSelection = (itemId: string, maxQuantity: number) => {
    setSelectedItems(prev => {
      const current = prev[itemId] || 0;
      if (current === 0) {
        return { ...prev, [itemId]: 1 };
      } else if (current < maxQuantity) {
        return { ...prev, [itemId]: current + 1 };
      } else {
        const newItems = { ...prev };
        delete newItems[itemId];
        return newItems;
      }
    });
  };

  const generateCreditNoteNumber = () => {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `NC-${year}${month}${day}-${random}`;
  };

  const createCreditNote = async () => {
    if (!customerName.trim()) {
      alert('Ingrese el nombre del cliente');
      return;
    }

    const selectedCount = Object.keys(selectedItems).length;
    if (selectedCount === 0) {
      alert('Seleccione al menos un producto');
      return;
    }

    if (!reasonDescription.trim()) {
      alert('Ingrese una descripción del motivo');
      return;
    }

    try {
      const items = saleItems
        .filter(item => selectedItems[item.id])
        .map(item => ({
          product_name: item.product_name,
          quantity: selectedItems[item.id],
          unit_price: item.unit_price,
          subtotal: selectedItems[item.id] * item.unit_price
        }));

      const totalAmount = items.reduce((sum, item) => sum + item.subtotal, 0);

      const creditNoteData = {
        credit_note_number: generateCreditNoteNumber(),
        original_sale_id: selectedSale?.id || null,
        customer_name: customerName,
        customer_identification: customerIdentification || null,
        reason,
        reason_description: reasonDescription,
        items,
        total_amount: totalAmount,
        status: 'pending',
        refund_method: refundMethod,
        created_by: adminUser?.id || null,
        notes: notes || null
      };

      const { error } = await supabase
        .from('customer_credit_notes')
        .insert([creditNoteData]);

      if (error) throw error;

      alert('Nota de crédito creada exitosamente');
      setShowModal(false);
      resetForm();
      loadCreditNotes();
    } catch (error) {
      console.error('Error creating credit note:', error);
      alert('Error al crear la nota de crédito');
    }
  };

  const updateCreditNoteStatus = async (id: string, newStatus: 'approved' | 'rejected') => {
    if (!confirm(`¿Está seguro de ${newStatus === 'approved' ? 'aprobar' : 'rechazar'} esta nota de crédito?`)) {
      return;
    }

    try {
      const updateData: any = {
        status: newStatus,
        approved_by: adminUser?.id || null,
        approved_at: new Date().toISOString()
      };

      const { error } = await supabase
        .from('customer_credit_notes')
        .update(updateData)
        .eq('id', id);

      if (error) throw error;

      if (newStatus === 'approved') {
        const creditNote = creditNotes.find(cn => cn.id === id);
        if (creditNote && creditNote.reason === 'return') {
          for (const item of creditNote.items) {
            const { data: product } = await supabase
              .from('products')
              .select('stock_exhibition')
              .eq('name', item.product_name)
              .maybeSingle();

            if (product) {
              await supabase
                .from('products')
                .update({
                  stock_exhibition: (product.stock_exhibition || 0) + item.quantity
                })
                .eq('name', item.product_name);
            }
          }
        }
      }

      alert(`Nota de crédito ${newStatus === 'approved' ? 'aprobada' : 'rechazada'} exitosamente`);
      loadCreditNotes();
    } catch (error) {
      console.error('Error updating credit note:', error);
      alert('Error al actualizar la nota de crédito');
    }
  };

  const resetForm = () => {
    setSearchSale('');
    setSelectedSale(null);
    setSaleItems([]);
    setSelectedItems({});
    setReason('return');
    setReasonDescription('');
    setCustomerName('');
    setCustomerIdentification('');
    setRefundMethod('cash');
    setNotes('');
  };

  const handleGenerateXml = async (cn: CreditNote) => {
    setSriLoading(prev => ({ ...prev, [cn.id]: true }));
    setSriResult(prev => ({ ...prev, [cn.id]: { success: false, message: '' } }));
    try {
      const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-credit-note-xml`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` },
        body: JSON.stringify({ credit_note_id: cn.id, table: 'customer_credit_notes' }),
      });
      const data = await res.json();
      if (data.success) {
        setXmlGenerated(prev => ({ ...prev, [cn.id]: true }));
        setSriResult(prev => ({ ...prev, [cn.id]: { success: true, message: `XML generado: ${data.numero_nota}` } }));
        loadCreditNotes();
      } else {
        setSriResult(prev => ({ ...prev, [cn.id]: { success: false, message: data.error || 'Error al generar XML' } }));
      }
    } catch (err: any) {
      setSriResult(prev => ({ ...prev, [cn.id]: { success: false, message: 'Error de conexión' } }));
    } finally {
      setSriLoading(prev => ({ ...prev, [cn.id]: false }));
    }
  };

  const handleSendToSri = async (cn: CreditNote) => {
    setSriLoading(prev => ({ ...prev, [`send_${cn.id}`]: true }));
    try {
      const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-credit-note-to-sri`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` },
        body: JSON.stringify({ credit_note_id: cn.id, table: 'customer_credit_notes' }),
      });
      const data = await res.json();
      setSriResult(prev => ({ ...prev, [cn.id]: { success: data.success, message: data.message || data.error || '', numero_autorizacion: data.numero_autorizacion } }));
      loadCreditNotes();
    } catch (err: any) {
      setSriResult(prev => ({ ...prev, [cn.id]: { success: false, message: 'Error de conexión con el SRI' } }));
    } finally {
      setSriLoading(prev => ({ ...prev, [`send_${cn.id}`]: false }));
    }
  };

  const filteredCreditNotes = filter === 'all'
    ? creditNotes
    : creditNotes.filter(cn => cn.status === filter);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-gray-500">Cargando...</div>
      </div>
    );
  }

  return (
    <div>
      <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center">
            <FileText className="w-6 h-6 text-blue-600 mr-3" />
            <div>
              <h2 className="text-xl font-bold text-gray-900">Notas de Crédito - Clientes</h2>
              <p className="text-sm text-gray-600">Devoluciones y cambios de productos</p>
            </div>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-5 h-5 mr-2" />
            Nueva Nota de Crédito
          </button>
        </div>

        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setFilter('all')}
            className={`px-4 py-2 rounded-lg transition-colors ${
              filter === 'all'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Todas
          </button>
          <button
            onClick={() => setFilter('pending')}
            className={`px-4 py-2 rounded-lg transition-colors ${
              filter === 'pending'
                ? 'bg-yellow-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Pendientes
          </button>
          <button
            onClick={() => setFilter('approved')}
            className={`px-4 py-2 rounded-lg transition-colors ${
              filter === 'approved'
                ? 'bg-green-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Aprobadas
          </button>
          <button
            onClick={() => setFilter('rejected')}
            className={`px-4 py-2 rounded-lg transition-colors ${
              filter === 'rejected'
                ? 'bg-red-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Rechazadas
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">N° Nota</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Cliente</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tipo</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Monto</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Estado</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">SRI</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Fecha</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredCreditNotes.map((cn) => (
                <tr key={cn.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-medium text-gray-900">{cn.credit_note_number}</td>
                  <td className="px-4 py-3 text-sm text-gray-900">
                    <div>{cn.customer_name}</div>
                    {cn.customer_identification && (
                      <div className="text-xs text-gray-500">{cn.customer_identification}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                      cn.reason === 'return'
                        ? 'bg-orange-100 text-orange-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}>
                      {cn.reason === 'return' ? (
                        <>
                          <AlertCircle className="w-3 h-3 mr-1" />
                          Devolución
                        </>
                      ) : (
                        <>
                          <ArrowLeftRight className="w-3 h-3 mr-1" />
                          Cambio
                        </>
                      )}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-gray-900">
                    ${cn.total_amount.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${
                      cn.status === 'pending'
                        ? 'bg-yellow-100 text-yellow-800'
                        : cn.status === 'approved'
                        ? 'bg-green-100 text-green-800'
                        : 'bg-red-100 text-red-800'
                    }`}>
                      {cn.status === 'pending' ? 'Pendiente' : cn.status === 'approved' ? 'Aprobada' : 'Rechazada'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {(cn as any).estado_sri === 'aprobado' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-green-100 text-green-800">
                        <Check className="w-3 h-3" /> Autorizado
                      </span>
                    ) : (cn as any).estado_sri === 'rechazado' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-800">
                        <X className="w-3 h-3" /> Rechazado
                      </span>
                    ) : (cn as any).xml_generado ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">XML listo</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    {new Date(cn.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <div className="flex gap-1 flex-wrap items-center">
                      <button
                        onClick={() => setViewDetail(cn)}
                        className="p-1 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                        title="Ver detalle"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {cn.status === 'pending' && (
                        <>
                          <button
                            onClick={() => updateCreditNoteStatus(cn.id, 'approved')}
                            className="p-1 text-green-600 hover:bg-green-50 rounded transition-colors"
                            title="Aprobar"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => updateCreditNoteStatus(cn.id, 'rejected')}
                            className="p-1 text-red-600 hover:bg-red-50 rounded transition-colors"
                            title="Rechazar"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {/* Botones SRI electrónico */}
                      {cn.status === 'approved' && (
                        <>
                          <button
                            onClick={() => handleGenerateXml(cn)}
                            disabled={sriLoading[cn.id]}
                            className="p-1 text-gray-600 hover:bg-gray-100 rounded transition-colors"
                            title={xmlGenerated[cn.id] ? 'XML generado — regenerar' : 'Generar XML SRI'}
                          >
                            {sriLoading[cn.id] ? (
                              <span className="animate-spin inline-block w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full" />
                            ) : (
                              <FileText className={`w-4 h-4 ${xmlGenerated[cn.id] ? 'text-green-600' : 'text-gray-500'}`} />
                            )}
                          </button>
                          <button
                            onClick={() => handleSendToSri(cn)}
                            disabled={!xmlGenerated[cn.id] || sriLoading[`send_${cn.id}`]}
                            className="p-1 hover:bg-gray-100 rounded transition-colors disabled:opacity-40"
                            title="Enviar al SRI"
                          >
                            {sriLoading[`send_${cn.id}`] ? (
                              <span className="animate-spin inline-block w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full" />
                            ) : (
                              <Send className={`w-4 h-4 ${sriResult[cn.id]?.success ? 'text-green-600' : 'text-gray-500'}`} />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                    {/* Estado SRI inline */}
                    {sriResult[cn.id]?.message && (
                      <p className={`text-xs mt-1 ${sriResult[cn.id].success ? 'text-green-700' : 'text-red-600'}`}>
                        {sriResult[cn.id].message}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredCreditNotes.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              No hay notas de crédito {filter !== 'all' && `en estado ${filter}`}
            </div>
          )}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
              <h3 className="text-xl font-bold text-gray-900">Nueva Nota de Crédito</h3>
              <button onClick={() => { setShowModal(false); resetForm(); }} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Nombre del Cliente *</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Ingrese el nombre del cliente"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Cédula/RUC</label>
                  <input
                    type="text"
                    value={customerIdentification}
                    onChange={(e) => setCustomerIdentification(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Opcional"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Buscar Venta Original (Opcional)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchSale}
                    onChange={(e) => setSearchSale(e.target.value)}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Número de venta"
                  />
                  <button
                    onClick={searchSaleByNumber}
                    className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                  >
                    <Search className="w-5 h-5 mr-2" />
                    Buscar
                  </button>
                </div>
              </div>

              {selectedSale && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <div className="font-medium text-blue-900 mb-2">
                    Venta #{selectedSale.sale_number} - ${selectedSale.total.toFixed(2)}
                  </div>
                  <div className="text-sm text-blue-700">
                    Fecha: {new Date(selectedSale.created_at).toLocaleDateString()}
                  </div>
                </div>
              )}

              {saleItems.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Seleccione los Productos *</label>
                  <div className="border border-gray-200 rounded-lg overflow-hidden">
                    {saleItems.map((item) => (
                      <div
                        key={item.id}
                        className={`p-3 border-b border-gray-200 last:border-b-0 cursor-pointer hover:bg-gray-50 ${
                          selectedItems[item.id] ? 'bg-blue-50' : ''
                        }`}
                        onClick={() => toggleItemSelection(item.id, item.quantity)}
                      >
                        <div className="flex justify-between items-center">
                          <div>
                            <div className="font-medium text-gray-900">{item.product_name}</div>
                            <div className="text-sm text-gray-600">
                              Cantidad disponible: {item.quantity} | Precio: ${item.unit_price.toFixed(2)}
                            </div>
                          </div>
                          {selectedItems[item.id] > 0 && (
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-blue-600">
                                Cantidad: {selectedItems[item.id]}
                              </span>
                              <Check className="w-5 h-5 text-blue-600" />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Haga clic en un producto para aumentar la cantidad. Al llegar al máximo, se deselecciona.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Tipo de Nota *</label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value as 'return' | 'exchange')}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="return">Devolución</option>
                    <option value="exchange">Cambio</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Método de Reembolso *</label>
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as 'cash' | 'credit')}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="cash">Efectivo</option>
                    <option value="credit">Crédito</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Descripción del Motivo *</label>
                <textarea
                  value={reasonDescription}
                  onChange={(e) => setReasonDescription(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Describa el motivo de la nota de crédito"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Observaciones Adicionales</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Observaciones opcionales"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                <button
                  onClick={() => { setShowModal(false); resetForm(); }}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={createCreditNote}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Crear Nota de Crédito
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {viewDetail && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
              <h3 className="text-xl font-bold text-gray-900">Detalle de Nota de Crédito</h3>
              <button onClick={() => setViewDetail(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-sm text-gray-600">N° Nota de Crédito</div>
                  <div className="font-medium text-gray-900">{viewDetail.credit_note_number}</div>
                </div>
                <div>
                  <div className="text-sm text-gray-600">Cliente</div>
                  <div className="font-medium text-gray-900">{viewDetail.customer_name}</div>
                  {viewDetail.customer_identification && (
                    <div className="text-sm text-gray-500">{viewDetail.customer_identification}</div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-sm text-gray-600">Tipo</div>
                  <div className="font-medium text-gray-900">
                    {viewDetail.reason === 'return' ? 'Devolución' : 'Cambio'}
                  </div>
                </div>
                <div>
                  <div className="text-sm text-gray-600">Estado</div>
                  <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${
                    viewDetail.status === 'pending'
                      ? 'bg-yellow-100 text-yellow-800'
                      : viewDetail.status === 'approved'
                      ? 'bg-green-100 text-green-800'
                      : 'bg-red-100 text-red-800'
                  }`}>
                    {viewDetail.status === 'pending' ? 'Pendiente' : viewDetail.status === 'approved' ? 'Aprobada' : 'Rechazada'}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-sm text-gray-600 mb-2">Productos</div>
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Producto</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Cant.</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Precio</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {viewDetail.items.map((item: any, idx: number) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 text-sm text-gray-900">{item.product_name}</td>
                          <td className="px-3 py-2 text-sm text-gray-900 text-right">{item.quantity}</td>
                          <td className="px-3 py-2 text-sm text-gray-900 text-right">${item.unit_price.toFixed(2)}</td>
                          <td className="px-3 py-2 text-sm font-medium text-gray-900 text-right">${item.subtotal.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-gray-50 rounded-lg p-4">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium text-gray-700">Total Nota de Crédito:</span>
                  <span className="text-xl font-bold text-gray-900">${viewDetail.total_amount.toFixed(2)}</span>
                </div>
              </div>

              {viewDetail.reason_description && (
                <div>
                  <div className="text-sm text-gray-600 mb-1">Motivo</div>
                  <div className="text-sm text-gray-900 bg-gray-50 p-3 rounded-lg">{viewDetail.reason_description}</div>
                </div>
              )}

              {viewDetail.notes && (
                <div>
                  <div className="text-sm text-gray-600 mb-1">Observaciones</div>
                  <div className="text-sm text-gray-900 bg-gray-50 p-3 rounded-lg">{viewDetail.notes}</div>
                </div>
              )}

              <div className="text-xs text-gray-500">
                Creada: {new Date(viewDetail.created_at).toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
