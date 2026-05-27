import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { FileText, Plus, Search, Check, X, AlertTriangle, Eye, DollarSign, Upload, FileUp, CheckCircle, Loader, Send } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { parseSRICreditNote } from '../utils/sriXmlParser';
import type { SRICreditNote } from '../utils/sriXmlParser';

interface ProductEntry {
  id: string;
  supplier: string;
  invoice_number: string;
  invoice_value: number;
  product_name: string;
  total_units: number;
  price_pv: number;
  entry_date: string;
}

interface SupplierCreditNote {
  id: string;
  credit_note_number: string;
  product_entry_id: string | null;
  invoice_number: string | null;
  supplier_name: string;
  reason: 'return' | 'partial_delivery' | 'damaged' | 'other';
  reason_description: string | null;
  items: any[];
  total_amount: number;
  status: 'pending' | 'approved' | 'completed';
  refund_received: boolean;
  refund_date: string | null;
  created_at: string;
  notes: string | null;
}

export default function SupplierCreditNotes() {
  const { adminUser } = useAuth();
  const [creditNotes, setCreditNotes] = useState<SupplierCreditNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [searchEntry, setSearchEntry] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<ProductEntry | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [reason, setReason] = useState<'return' | 'partial_delivery' | 'damaged' | 'other'>('return');
  const [reasonDescription, setReasonDescription] = useState('');
  const [returnQuantity, setReturnQuantity] = useState(0);
  const [returnAmount, setReturnAmount] = useState(0);
  const [notes, setNotes] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'completed'>('all');
  const [viewDetail, setViewDetail] = useState<SupplierCreditNote | null>(null);

  const [sriLoading, setSriLoading] = useState<Record<string, boolean>>({});
  const [sriResult, setSriResult] = useState<Record<string, { success: boolean; message: string; numero_autorizacion?: string }>>({});
  const [xmlGenerated, setXmlGenerated] = useState<Record<string, boolean>>({});

  const [showXmlModal, setShowXmlModal] = useState(false);
  const [xmlStep, setXmlStep] = useState<'upload' | 'preview' | 'saving' | 'done'>('upload');
  const [parsedNC, setParsedNC] = useState<SRICreditNote | null>(null);
  const [matchedEntry, setMatchedEntry] = useState<ProductEntry | null>(null);
  const [newInvoiceValue, setNewInvoiceValue] = useState<number>(0);
  const [xmlError, setXmlError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [xmlFile, setXmlFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const xmlInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadCreditNotes();
  }, []);

  const loadCreditNotes = async () => {
    try {
      const { data, error } = await supabase
        .from('supplier_credit_notes')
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

  const searchProductEntry = async () => {
    if (!searchEntry.trim()) {
      alert('Ingrese un número de factura de proveedor');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('product_entries')
        .select('*')
        .eq('invoice_number', searchEntry.trim())
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        alert('No se encontró el ingreso de producto');
        return;
      }

      setSelectedEntry(data);
      setSupplierName(data.supplier);
      setReturnQuantity(0);
      setReturnAmount(0);
    } catch (error) {
      console.error('Error searching product entry:', error);
      alert('Error al buscar el ingreso de producto');
    }
  };

  const generateCreditNoteNumber = () => {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `NCP-${year}${month}${day}-${random}`;
  };

  const createCreditNote = async () => {
    if (!supplierName.trim()) {
      alert('Ingrese el nombre del proveedor');
      return;
    }

    if (!reasonDescription.trim()) {
      alert('Ingrese una descripción del motivo');
      return;
    }

    if (returnAmount <= 0) {
      alert('Ingrese un monto válido');
      return;
    }

    try {
      const items = selectedEntry
        ? [{
            product_name: selectedEntry.product_name,
            quantity: returnQuantity,
            unit_price: returnAmount / returnQuantity,
            subtotal: returnAmount
          }]
        : [{
            description: reasonDescription,
            amount: returnAmount
          }];

      const creditNoteData = {
        credit_note_number: generateCreditNoteNumber(),
        product_entry_id: selectedEntry?.id || null,
        invoice_number: selectedEntry?.invoice_number || null,
        supplier_name: supplierName,
        reason,
        reason_description: reasonDescription,
        items,
        total_amount: returnAmount,
        status: 'pending',
        refund_received: false,
        created_by: adminUser?.id || null,
        notes: notes || null
      };

      const { error } = await supabase
        .from('supplier_credit_notes')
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

  const updateCreditNoteStatus = async (id: string, newStatus: 'approved' | 'completed') => {
    const label = newStatus === 'approved' ? 'aprobada' : 'completada';
    const msg = newStatus === 'approved'
      ? '¿Aprobar esta nota de crédito?\n\nEsto descontará el monto de la factura vinculada y ajustará el stock de los productos devueltos.'
      : '¿Marcar como completada?\n\nEsto confirma que el proveedor ya entregó el reembolso o crédito correspondiente.';
    if (!confirm(msg)) return;

    try {
      // Load the full credit note to get items + invoice link
      const { data: cn, error: cnErr } = await supabase
        .from('supplier_credit_notes')
        .select('*')
        .eq('id', id)
        .single();
      if (cnErr) throw cnErr;

      const updateData: any = { status: newStatus };

      if (newStatus === 'approved') {
        // --- 1. Discount the credit note total from all entries of the linked invoice ---
        const invoiceNum = cn.invoice_number || null;
        if (invoiceNum) {
          // Get all entries for this invoice
          const { data: entries } = await supabase
            .from('product_entries')
            .select('id, invoice_value, invoice_total_oficial, total_units, product_name')
            .ilike('invoice_number', `%${invoiceNum}%`);

          if (entries && entries.length > 0) {
            const creditTotal = parseFloat(cn.total_amount || '0');

            // Use invoice_total_oficial if available (priority field used for payment display)
            const oficialTotal = entries.find((e: any) => e.invoice_total_oficial)?.invoice_total_oficial;
            const newOficialTotal = oficialTotal
              ? Math.max(0, parseFloat(oficialTotal.toString()) - creditTotal)
              : null;

            const totalInvoiceValue = entries.reduce((s: number, e: any) => s + parseFloat(e.invoice_value || '0'), 0);

            // Distribute the discount proportionally across all entries
            for (const entry of entries) {
              const entryShare = totalInvoiceValue > 0
                ? (parseFloat(entry.invoice_value || '0') / totalInvoiceValue) * creditTotal
                : 0;
              const newVal = Math.max(0, parseFloat(entry.invoice_value || '0') - entryShare);
              const upd: any = { invoice_value: parseFloat(newVal.toFixed(4)) };
              if (newOficialTotal !== null) upd.invoice_total_oficial = parseFloat(newOficialTotal.toFixed(2));
              await supabase
                .from('product_entries')
                .update(upd)
                .eq('id', entry.id);
            }
          }
        } else if (cn.product_entry_id) {
          // Fallback: single entry linked
          const { data: entry } = await supabase
            .from('product_entries')
            .select('id, invoice_value, invoice_total_oficial')
            .eq('id', cn.product_entry_id)
            .maybeSingle();
          if (entry) {
            const creditTotal = parseFloat(cn.total_amount || '0');
            const newVal = Math.max(0, parseFloat(entry.invoice_value || '0') - creditTotal);
            const upd: any = { invoice_value: parseFloat(newVal.toFixed(4)) };
            if (entry.invoice_total_oficial) {
              upd.invoice_total_oficial = parseFloat(Math.max(0, parseFloat(entry.invoice_total_oficial.toString()) - creditTotal).toFixed(2));
            }
            await supabase
              .from('product_entries')
              .update(upd)
              .eq('id', entry.id);
          }
        }

        // --- 2. Adjust stock for returned products ---
        const items: any[] = Array.isArray(cn.items) ? cn.items : [];
        for (const item of items) {
          if (!item.product_name || !item.quantity || item.quantity <= 0) continue;
          const productName = item.product_name.trim().toUpperCase();

          // Try exact match first, then fuzzy
          let { data: products } = await supabase
            .from('products')
            .select('id, stock, name')
            .ilike('name', productName)
            .limit(1);

          if (!products || products.length === 0) {
            // Try partial match using first significant word
            const keyword = productName.split(' ').find((w: string) => w.length > 3) || productName;
            const res = await supabase
              .from('products')
              .select('id, stock, name')
              .ilike('name', `%${keyword}%`)
              .limit(1);
            products = res.data;
          }

          if (products && products.length > 0) {
            const prod = products[0];
            const newStock = Math.max(0, parseFloat(prod.stock || '0') - parseFloat(item.quantity));
            await supabase
              .from('products')
              .update({ stock: newStock })
              .eq('id', prod.id);
          }
        }

      } else if (newStatus === 'completed') {
        updateData.refund_received = true;
        updateData.refund_date = new Date().toISOString().split('T')[0];
      }

      const { error } = await supabase
        .from('supplier_credit_notes')
        .update(updateData)
        .eq('id', id);
      if (error) throw error;

      alert(`Nota de crédito marcada como ${label} exitosamente.${newStatus === 'approved' ? '\n\nSe descontó el monto de la factura y se ajustó el stock.' : ''}`);
      loadCreditNotes();
    } catch (error) {
      console.error('Error updating credit note:', error);
      alert('Error al actualizar la nota de crédito');
    }
  };

  const resetXmlModal = () => {
    setShowXmlModal(false);
    setXmlStep('upload');
    setParsedNC(null);
    setMatchedEntry(null);
    setNewInvoiceValue(0);
    setXmlError('');
    setXmlFile(null);
    setPdfFile(null);
    setIsDragging(false);
  };

  const handleXmlFile = async (file: File) => {
    setXmlError('');
    setXmlFile(file);
    try {
      const text = await file.text();
      const nc = parseSRICreditNote(text);
      setParsedNC(nc);

      if (nc.num_doc_modificado) {
        const normalized = nc.num_doc_modificado.replace(/\s/g, '');
        const { data } = await supabase
          .from('product_entries')
          .select('*')
          .ilike('invoice_number', `%${normalized}%`)
          .limit(1)
          .maybeSingle();
        setMatchedEntry(data || null);
        if (data) {
          const creditAmount = nc.valor_total || nc.valor_modificacion || nc.subtotal_sin_impuestos;
          const computed = Math.max(0, (data.invoice_value || 0) - creditAmount);
          setNewInvoiceValue(parseFloat(computed.toFixed(2)));
        }
      }

      setXmlStep('preview');
    } catch (err: any) {
      setXmlError(err.message || 'Error al leer el XML');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = Array.from(e.dataTransfer.files).find(f => f.name.endsWith('.xml'));
    if (file) handleXmlFile(file);
  };

  const saveFromXml = async () => {
    if (!parsedNC) return;
    setXmlStep('saving');

    try {
      const items = parsedNC.productos.length > 0
        ? parsedNC.productos.map(p => ({
            product_name: p.descripcion,
            quantity: p.cantidad,
            unit_price: p.precio_unitario,
            subtotal: p.precio_total,
          }))
        : [{ description: parsedNC.motivo_modificacion, amount: parsedNC.valor_total }];

      const invoiceNum = matchedEntry?.invoice_number || parsedNC.num_doc_modificado || null;
      const creditNoteData = {
        credit_note_number: parsedNC.numero_nota_credito,
        product_entry_id: matchedEntry?.id || null,
        invoice_number: invoiceNum,
        supplier_name: parsedNC.razon_social_emisor || parsedNC.nombre_comercial_emisor,
        reason: 'return' as const,
        reason_description: parsedNC.motivo_modificacion || 'Importado desde SRI XML',
        items,
        total_amount: parsedNC.valor_total || parsedNC.valor_modificacion || parsedNC.subtotal_sin_impuestos,
        status: 'pending',
        refund_received: false,
        created_by: adminUser?.id || null,
        notes: `Factura modificada: ${parsedNC.num_doc_modificado} | Autorización: ${parsedNC.numero_autorizacion}`,
      };

      const { error } = await supabase
        .from('supplier_credit_notes')
        .insert([creditNoteData]);

      if (error) throw error;

      setXmlStep('done');
      loadCreditNotes();
    } catch (err: any) {
      setXmlError(err.message || 'Error al guardar la nota de crédito');
      setXmlStep('preview');
    }
  };

  const resetForm = () => {
    setSearchEntry('');
    setSelectedEntry(null);
    setSupplierName('');
    setReason('return');
    setReasonDescription('');
    setReturnQuantity(0);
    setReturnAmount(0);
    setNotes('');
  };

  const handleGenerateXml = async (cn: SupplierCreditNote) => {
    setSriLoading(prev => ({ ...prev, [cn.id]: true }));
    setSriResult(prev => ({ ...prev, [cn.id]: { success: false, message: '' } }));
    try {
      const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-credit-note-xml`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` },
        body: JSON.stringify({ credit_note_id: cn.id, table: 'supplier_credit_notes' }),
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

  const handleSendToSri = async (cn: SupplierCreditNote) => {
    setSriLoading(prev => ({ ...prev, [`send_${cn.id}`]: true }));
    try {
      const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-credit-note-to-sri`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` },
        body: JSON.stringify({ credit_note_id: cn.id, table: 'supplier_credit_notes' }),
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

  const getReasonLabel = (reason: string) => {
    switch (reason) {
      case 'return': return 'Devolución';
      case 'partial_delivery': return 'Entrega Parcial';
      case 'damaged': return 'Producto Dañado';
      case 'other': return 'Otro';
      default: return reason;
    }
  };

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
            <FileText className="w-6 h-6 text-orange-600 mr-3" />
            <div>
              <h2 className="text-xl font-bold text-gray-900">Notas de Crédito - Proveedores</h2>
              <p className="text-sm text-gray-600">Devoluciones y reclamos a proveedores</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { setShowXmlModal(true); setXmlStep('upload'); }}
              className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              <FileUp className="w-5 h-5 mr-2" />
              Importar XML/PDF
            </button>
            <button
              onClick={() => setShowModal(true)}
              className="flex items-center px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors"
            >
              <Plus className="w-5 h-5 mr-2" />
              Nueva Nota de Crédito
            </button>
          </div>
        </div>

        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setFilter('all')}
            className={`px-4 py-2 rounded-lg transition-colors ${
              filter === 'all'
                ? 'bg-orange-600 text-white'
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
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Aprobadas
          </button>
          <button
            onClick={() => setFilter('completed')}
            className={`px-4 py-2 rounded-lg transition-colors ${
              filter === 'completed'
                ? 'bg-green-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Completadas
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">N° Nota</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Proveedor</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Motivo</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Monto</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Estado</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">SRI</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Reembolso</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Fecha</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredCreditNotes.map((cn) => (
                <tr key={cn.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-medium text-gray-900">{cn.credit_note_number}</td>
                  <td className="px-4 py-3 text-sm text-gray-900">{cn.supplier_name}</td>
                  <td className="px-4 py-3 text-sm">
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-orange-100 text-orange-800">
                      {getReasonLabel(cn.reason)}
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
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-green-100 text-green-800'
                    }`}>
                      {cn.status === 'pending' ? 'Pendiente' : cn.status === 'approved' ? 'Aprobada' : 'Completada'}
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
                  <td className="px-4 py-3 text-sm">
                    {cn.refund_received ? (
                      <div>
                        <span className="text-green-600 font-medium">Recibido</span>
                        {cn.refund_date && (
                          <div className="text-xs text-gray-500">{new Date(cn.refund_date).toLocaleDateString()}</div>
                        )}
                      </div>
                    ) : (
                      <span className="text-gray-500">Pendiente</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    {new Date(cn.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <div className="flex gap-1 items-center">
                      <button
                        onClick={() => setViewDetail(cn)}
                        className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Ver detalle"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {cn.status === 'pending' && (
                        <button
                          onClick={() => updateCreditNoteStatus(cn.id, 'approved')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold bg-green-100 text-green-700 hover:bg-green-200 rounded-lg transition-colors border border-green-300"
                          title="Aprobar: descuenta el monto de la factura y ajusta el stock"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Aprobar
                        </button>
                      )}
                      {cn.status === 'approved' && !cn.refund_received && (
                        <button
                          onClick={() => updateCreditNoteStatus(cn.id, 'completed')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold bg-blue-100 text-blue-700 hover:bg-blue-200 rounded-lg transition-colors border border-blue-300"
                          title="Completar: confirma que el proveedor ya entrego el reembolso"
                        >
                          <DollarSign className="w-3.5 h-3.5" />
                          Completar
                        </button>
                      )}
                      {/* Botones SRI electrónico */}
                      {(cn.status === 'approved' || cn.status === 'completed') && (
                        <>
                          <button
                            onClick={() => handleGenerateXml(cn)}
                            disabled={sriLoading[cn.id]}
                            className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
                            title={xmlGenerated[cn.id] ? 'XML generado — click para regenerar' : 'Generar XML nota de crédito SRI'}
                          >
                            {sriLoading[cn.id] ? (
                              <Loader className="w-4 h-4 text-gray-400 animate-spin" />
                            ) : (
                              <FileText className={`w-4 h-4 ${xmlGenerated[cn.id] || (cn as any).xml_generado ? 'text-green-600' : 'text-gray-400'}`} />
                            )}
                          </button>
                          <button
                            onClick={() => handleSendToSri(cn)}
                            disabled={(!xmlGenerated[cn.id] && !(cn as any).xml_generado) || sriLoading[`send_${cn.id}`]}
                            className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-40"
                            title="Enviar al SRI para autorización"
                          >
                            {sriLoading[`send_${cn.id}`] ? (
                              <Loader className="w-4 h-4 text-blue-400 animate-spin" />
                            ) : (
                              <Send className={`w-4 h-4 ${sriResult[cn.id]?.success ? 'text-green-600' : 'text-gray-400'}`} />
                            )}
                          </button>
                        </>
                      )}
                    </div>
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
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
              <h3 className="text-xl font-bold text-gray-900">Nueva Nota de Crédito a Proveedor</h3>
              <button onClick={() => { setShowModal(false); resetForm(); }} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Buscar Ingreso de Producto (Opcional)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchEntry}
                    onChange={(e) => setSearchEntry(e.target.value)}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                    placeholder="Número de factura de proveedor"
                  />
                  <button
                    onClick={searchProductEntry}
                    className="flex items-center px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700"
                  >
                    <Search className="w-5 h-5 mr-2" />
                    Buscar
                  </button>
                </div>
              </div>

              {selectedEntry && (
                <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
                  <div className="font-medium text-orange-900 mb-2">
                    Factura #{selectedEntry.invoice_number} - Proveedor: {selectedEntry.supplier}
                  </div>
                  <div className="text-sm text-orange-700">
                    Producto: {selectedEntry.product_name} | Unidades: {selectedEntry.total_units} | Valor: ${selectedEntry.invoice_value.toFixed(2)}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Nombre del Proveedor *</label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                  placeholder="Ingrese el nombre del proveedor"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Motivo *</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as any)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                >
                  <option value="return">Devolución</option>
                  <option value="partial_delivery">Entrega Parcial</option>
                  <option value="damaged">Producto Dañado</option>
                  <option value="other">Otro</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Descripción del Motivo *</label>
                <textarea
                  value={reasonDescription}
                  onChange={(e) => setReasonDescription(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                  placeholder="Describa el motivo de la nota de crédito"
                />
              </div>

              {selectedEntry && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Cantidad a Devolver</label>
                  <input
                    type="number"
                    value={returnQuantity}
                    onChange={(e) => setReturnQuantity(Number(e.target.value))}
                    min="0"
                    max={selectedEntry.total_units}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                    placeholder="Cantidad"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Máximo: {selectedEntry.total_units} unidades
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Monto de la Nota de Crédito *</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                  <input
                    type="number"
                    value={returnAmount}
                    onChange={(e) => setReturnAmount(Number(e.target.value))}
                    step="0.01"
                    min="0"
                    className="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Observaciones Adicionales</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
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
                  className="px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors"
                >
                  Crear Nota de Crédito
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showXmlModal && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between rounded-t-xl">
              <div className="flex items-center gap-3">
                <FileUp className="w-6 h-6 text-blue-600" />
                <h3 className="text-xl font-bold text-gray-900">Importar Nota de Crédito SRI</h3>
              </div>
              <button onClick={resetXmlModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6">
              {xmlStep === 'upload' && (
                <div className="space-y-6">
                  <div
                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    onClick={() => xmlInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors ${
                      isDragging ? 'border-blue-500 bg-blue-50' : 'border-gray-300 hover:border-blue-400 hover:bg-gray-50'
                    }`}
                  >
                    <Upload className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                    <p className="text-lg font-medium text-gray-700 mb-1">Arrastra el archivo XML aqui</p>
                    <p className="text-sm text-gray-500">o haz clic para seleccionar</p>
                    <p className="text-xs text-gray-400 mt-2">Solo archivos .xml descargados del SRI</p>
                    <input
                      ref={xmlInputRef}
                      type="file"
                      accept=".xml"
                      className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) handleXmlFile(f); }}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Adjuntar PDF (opcional)
                    </label>
                    <div
                      onClick={() => pdfInputRef.current?.click()}
                      className="border border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:border-blue-400 hover:bg-gray-50 transition-colors"
                    >
                      <FileText className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                      <p className="text-sm text-gray-500">
                        {pdfFile ? pdfFile.name : 'Seleccionar PDF de la nota de credito'}
                      </p>
                      <input
                        ref={pdfInputRef}
                        type="file"
                        accept=".pdf"
                        className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) setPdfFile(f); }}
                      />
                    </div>
                  </div>

                  {xmlError && (
                    <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-lg">
                      <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                      <p className="text-sm text-red-700">{xmlError}</p>
                    </div>
                  )}
                </div>
              )}

              {xmlStep === 'preview' && parsedNC && (
                <div className="space-y-5">
                  <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                    <CheckCircle className="w-5 h-5 text-blue-600" />
                    <span className="text-sm font-medium text-blue-800">XML leido correctamente</span>
                    <span className="ml-auto text-xs text-blue-600">{xmlFile?.name}</span>
                  </div>

                  <div className="bg-gray-50 rounded-lg p-4 space-y-3">
                    <h4 className="font-semibold text-gray-900 border-b border-gray-200 pb-2">Datos del Emisor (Proveedor)</h4>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <span className="text-gray-500">Razon Social:</span>
                        <p className="font-medium text-gray-900">{parsedNC.razon_social_emisor || parsedNC.nombre_comercial_emisor}</p>
                      </div>
                      <div>
                        <span className="text-gray-500">RUC:</span>
                        <p className="font-medium text-gray-900">{parsedNC.ruc_emisor}</p>
                      </div>
                      <div>
                        <span className="text-gray-500">N° Nota de Credito:</span>
                        <p className="font-medium text-gray-900">{parsedNC.numero_nota_credito}</p>
                      </div>
                      <div>
                        <span className="text-gray-500">Fecha Emision:</span>
                        <p className="font-medium text-gray-900">{parsedNC.fecha_emision}</p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-orange-50 rounded-lg p-4 space-y-3">
                    <h4 className="font-semibold text-gray-900 border-b border-orange-200 pb-2">Documento Modificado</h4>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <span className="text-gray-500">Factura a Modificar:</span>
                        <p className="font-bold text-orange-800">{parsedNC.num_doc_modificado}</p>
                      </div>
                      <div>
                        <span className="text-gray-500">Fecha Factura Original:</span>
                        <p className="font-medium text-gray-900">{parsedNC.fecha_emision_doc_sustento}</p>
                      </div>
                      <div className="col-span-2">
                        <span className="text-gray-500">Motivo:</span>
                        <p className="font-medium text-gray-900">{parsedNC.motivo_modificacion}</p>
                      </div>
                    </div>

                    {matchedEntry ? (
                      <div className="mt-2 space-y-3">
                        <div className="flex items-start gap-2 p-3 bg-green-50 border border-green-200 rounded-lg">
                          <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                          <div className="text-sm flex-1">
                            <p className="font-semibold text-green-800">Factura encontrada en el sistema</p>
                            <p className="text-green-700">#{matchedEntry.invoice_number} - {matchedEntry.supplier}</p>
                            <p className="text-green-600">Fecha: {matchedEntry.entry_date}</p>
                          </div>
                        </div>

                        <div className="border border-orange-200 rounded-lg overflow-hidden">
                          <div className="bg-orange-50 px-3 py-2 border-b border-orange-200">
                            <p className="text-xs font-semibold text-orange-800 uppercase tracking-wide">Producto en la Factura</p>
                          </div>
                          <div className="p-3 bg-white">
                            <p className="font-semibold text-gray-900 text-sm">{matchedEntry.product_name}</p>
                            <div className="flex gap-4 mt-1 text-xs text-gray-500">
                              <span>Unidades: <span className="font-medium text-gray-700">{matchedEntry.total_units}</span></span>
                              <span>Precio venta: <span className="font-medium text-gray-700">${(matchedEntry.price_pv || 0).toFixed(2)}</span></span>
                            </div>
                          </div>
                          {parsedNC && parsedNC.productos.length > 0 && (
                            <div className="px-3 py-2 bg-yellow-50 border-t border-orange-200">
                              <p className="text-xs text-yellow-700 font-medium">Productos en la Nota de Credito que afectan esta factura:</p>
                              {parsedNC.productos.map((p, i) => (
                                <div key={i} className="flex justify-between text-xs mt-1">
                                  <span className="text-gray-700 font-medium">{p.descripcion}</span>
                                  <span className="text-gray-600">{p.cantidad} u. x ${p.precio_unitario.toFixed(2)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="border border-blue-200 rounded-lg p-3 bg-blue-50">
                          <p className="text-xs font-semibold text-blue-800 mb-2 uppercase tracking-wide">Actualizar Valor de Factura</p>
                          <div className="grid grid-cols-3 gap-3 items-center text-sm">
                            <div>
                              <p className="text-xs text-gray-500 mb-1">Valor Original</p>
                              <p className="font-bold text-gray-900">${(matchedEntry.invoice_value || 0).toFixed(2)}</p>
                            </div>
                            <div className="text-center text-gray-400 font-bold text-lg">-</div>
                            <div>
                              <p className="text-xs text-gray-500 mb-1">Nota de Credito</p>
                              <p className="font-bold text-red-600">
                                ${(parsedNC ? (parsedNC.valor_total || parsedNC.valor_modificacion || parsedNC.subtotal_sin_impuestos) : 0).toFixed(2)}
                              </p>
                            </div>
                          </div>
                          <div className="mt-3 pt-3 border-t border-blue-200">
                            <label className="block text-xs font-semibold text-blue-800 mb-1">
                              Nuevo Valor de Factura (editable)
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium">$</span>
                              <input
                                type="number"
                                value={newInvoiceValue}
                                onChange={(e) => setNewInvoiceValue(parseFloat(e.target.value) || 0)}
                                step="0.01"
                                min="0"
                                className="w-full pl-8 pr-3 py-2 border-2 border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-bold text-gray-900 text-base"
                              />
                            </div>
                            <p className="text-xs text-blue-600 mt-1">Este valor se actualizara en la factura del proveedor al guardar</p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2 p-3 bg-yellow-50 border border-yellow-200 rounded-lg mt-2">
                        <AlertTriangle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
                        <div className="text-sm">
                          <p className="font-semibold text-yellow-800">Factura no encontrada en el sistema</p>
                          <p className="text-yellow-700">La nota de credito se guardara sin vinculo a una factura interna</p>
                        </div>
                      </div>
                    )}
                  </div>

                  {parsedNC.productos.length > 0 && (
                    <div>
                      <h4 className="font-semibold text-gray-900 mb-3">Productos / Items</h4>
                      <div className="border border-gray-200 rounded-lg overflow-hidden">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 border-b border-gray-200">
                            <tr>
                              <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Descripcion</th>
                              <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Cantidad</th>
                              <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">P. Unit.</th>
                              <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {parsedNC.productos.map((p, i) => (
                              <tr key={i} className="hover:bg-gray-50">
                                <td className="px-3 py-2 text-gray-900">{p.descripcion}</td>
                                <td className="px-3 py-2 text-gray-900 text-right">{p.cantidad}</td>
                                <td className="px-3 py-2 text-gray-900 text-right">${p.precio_unitario.toFixed(2)}</td>
                                <td className="px-3 py-2 font-semibold text-gray-900 text-right">${p.precio_total.toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  <div className="bg-gray-100 rounded-lg p-4 flex justify-between items-center">
                    <span className="font-semibold text-gray-700">Valor Total Nota de Credito:</span>
                    <span className="text-2xl font-bold text-gray-900">
                      ${(parsedNC.valor_total || parsedNC.valor_modificacion || parsedNC.subtotal_sin_impuestos).toFixed(2)}
                    </span>
                  </div>

                  {xmlError && (
                    <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-lg">
                      <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                      <p className="text-sm text-red-700">{xmlError}</p>
                    </div>
                  )}

                  <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
                    <button
                      onClick={resetXmlModal}
                      className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={saveFromXml}
                      className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
                    >
                      <CheckCircle className="w-5 h-5" />
                      Guardar Nota de Credito
                    </button>
                  </div>
                </div>
              )}

              {xmlStep === 'saving' && (
                <div className="flex flex-col items-center justify-center py-16 gap-4">
                  <Loader className="w-12 h-12 text-blue-600 animate-spin" />
                  <p className="text-lg font-medium text-gray-700">Guardando nota de credito...</p>
                </div>
              )}

              {xmlStep === 'done' && (
                <div className="flex flex-col items-center justify-center py-16 gap-4">
                  <CheckCircle className="w-16 h-16 text-green-500" />
                  <p className="text-xl font-bold text-gray-900">Nota de Credito importada</p>
                  <p className="text-gray-600 text-center">
                    La nota <span className="font-semibold">{parsedNC?.numero_nota_credito}</span> fue registrada exitosamente
                  </p>
                  <button
                    onClick={resetXmlModal}
                    className="mt-4 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
                  >
                    Cerrar
                  </button>
                </div>
              )}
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
                  <div className="text-sm text-gray-600">Proveedor</div>
                  <div className="font-medium text-gray-900">{viewDetail.supplier_name}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-sm text-gray-600">Motivo</div>
                  <div className="font-medium text-gray-900">{getReasonLabel(viewDetail.reason)}</div>
                </div>
                <div>
                  <div className="text-sm text-gray-600">Estado</div>
                  <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${
                    viewDetail.status === 'pending'
                      ? 'bg-yellow-100 text-yellow-800'
                      : viewDetail.status === 'approved'
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-green-100 text-green-800'
                  }`}>
                    {viewDetail.status === 'pending' ? 'Pendiente' : viewDetail.status === 'approved' ? 'Aprobada' : 'Completada'}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-sm text-gray-600 mb-2">Items</div>
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Descripción</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Cantidad</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {viewDetail.items.map((item: any, idx: number) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 text-sm text-gray-900">
                            {item.product_name || item.description}
                          </td>
                          <td className="px-3 py-2 text-sm text-gray-900 text-right">
                            {item.quantity || '-'}
                          </td>
                          <td className="px-3 py-2 text-sm font-medium text-gray-900 text-right">
                            ${(item.subtotal || item.amount).toFixed(2)}
                          </td>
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
                  <div className="text-sm text-gray-600 mb-1">Descripción</div>
                  <div className="text-sm text-gray-900 bg-gray-50 p-3 rounded-lg">{viewDetail.reason_description}</div>
                </div>
              )}

              {viewDetail.notes && (
                <div>
                  <div className="text-sm text-gray-600 mb-1">Observaciones</div>
                  <div className="text-sm text-gray-900 bg-gray-50 p-3 rounded-lg">{viewDetail.notes}</div>
                </div>
              )}

              <div className="border-t border-gray-200 pt-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-sm text-gray-600">Reembolso Recibido</div>
                    <div className="font-medium text-gray-900">
                      {viewDetail.refund_received ? 'Sí' : 'No'}
                    </div>
                  </div>
                  {viewDetail.refund_date && (
                    <div>
                      <div className="text-sm text-gray-600">Fecha de Reembolso</div>
                      <div className="font-medium text-gray-900">
                        {new Date(viewDetail.refund_date).toLocaleDateString()}
                      </div>
                    </div>
                  )}
                </div>
              </div>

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
