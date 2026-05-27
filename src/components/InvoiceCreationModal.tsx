import { useState, useEffect } from 'react';
import { X, FileText, Loader, Printer, Eye, Leaf, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Customer, SRIConfiguration } from '../types/database';
import { printThermalReceipt } from '../utils/thermalPrinter';
import ReceiptPreview from './ReceiptPreview';

interface InvoiceCreationModalProps {
  saleId: string;
  onClose: () => void;
  initialInvoiceType?: 'none' | 'final' | 'custom';
  initialCustomerData?: {
    tipo_identificacion: string;
    identificacion: string;
    razon_social: string;
    email: string;
    telefono: string;
    direccion: string;
  };
}

interface SaleItemWithCategory {
  id: string;
  sale_id: string;
  product_id: string;
  product_name: string;
  quantity: string;
  unit_price: string;
  subtotal: string;
  isFruitsVegetables: boolean;
}

export default function InvoiceCreationModal({ saleId, onClose, initialInvoiceType, initialCustomerData }: InvoiceCreationModalProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoiceType, setInvoiceType] = useState<'none' | 'final' | 'custom'>(initialInvoiceType || 'none');
  const [customerData, setCustomerData] = useState(initialCustomerData || {
    tipo_identificacion: 'cedula',
    identificacion: '',
    razon_social: '',
    email: '',
    telefono: '',
    direccion: '',
  });
  const [existingCustomer, setExistingCustomer] = useState<Customer | null>(null);
  const [searchingCustomer, setSearchingCustomer] = useState(false);
  const [creating, setCreating] = useState(false);
  const [sriConfig, setSriConfig] = useState<SRIConfiguration | null>(null);
  const [taxRate, setTaxRate] = useState(16);
  const [saleData, setSaleData] = useState<any>(null);
  const [printing, setPrinting] = useState(false);
  const [systemSettings, setSystemSettings] = useState<any>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);
  const [saleItems, setSaleItems] = useState<SaleItemWithCategory[]>([]);
  const [hasFruitsVegetables, setHasFruitsVegetables] = useState(false);
  const [includeFruitsVegetables, setIncludeFruitsVegetables] = useState<boolean | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const [customersResult, configResult, settingsResult, saleResult] = await Promise.all([
      supabase.from('customers').select('*').order('razon_social'),
      supabase.from('sri_configuration').select('*').maybeSingle(),
      supabase.from('system_settings').select('*').maybeSingle(),
      supabase.from('sales').select('*').eq('id', saleId).single(),
    ]);

    if (customersResult.data) setCustomers(customersResult.data);
    if (configResult.data) setSriConfig(configResult.data);
    if (settingsResult.data) {
      setTaxRate(settingsResult.data.tax_rate);
      setSystemSettings(settingsResult.data);
    }
    if (saleResult.data) setSaleData(saleResult.data);

    const { data: fruitsCategory } = await supabase
      .from('categories')
      .select('id')
      .ilike('name', '%frutas%')
      .maybeSingle();

    const { data: items } = await supabase
      .from('sale_items')
      .select('*, products(category_id, has_iva, barcode)')
      .eq('sale_id', saleId);

    if (items) {
      const itemsWithCategory: SaleItemWithCategory[] = items.map((item: any) => {
        const isByCategory = fruitsCategory
          ? item.products?.category_id === fruitsCategory.id
          : false;
        const isByHasIva = item.products?.has_iva === false;
        const isByBarcode = typeof item.products?.barcode === 'string'
          && item.products.barcode.startsWith('*');
        const isByName = typeof item.product_name === 'string'
          && /frutas?\s*y\s*verduras?/i.test(item.product_name);
        return {
          ...item,
          isFruitsVegetables: isByCategory || isByHasIva || isByBarcode || isByName,
        };
      });
      setSaleItems(itemsWithCategory);
      const hasF = itemsWithCategory.some(i => i.isFruitsVegetables);
      setHasFruitsVegetables(hasF);
    }
  };

  const getInvoiceItems = () => {
    if (!hasFruitsVegetables || includeFruitsVegetables === true) {
      return saleItems;
    }
    return saleItems.filter(i => !i.isFruitsVegetables);
  };

  const calcInvoiceTotals = (items: SaleItemWithCategory[]) => {
    let subtotalWithoutTax = 0;
    let totalTax = 0;

    for (const item of items) {
      const itemTotal = parseFloat(item.unit_price) * parseFloat(item.quantity);
      subtotalWithoutTax += itemTotal / (1 + taxRate / 100);
      totalTax += itemTotal - itemTotal / (1 + taxRate / 100);
    }

    return {
      subtotal: subtotalWithoutTax,
      tax: totalTax,
      total: subtotalWithoutTax + totalTax,
    };
  };

  const handleSkipInvoice = () => {
    onClose();
  };

  const handleShowPreview = async () => {
    if (!saleData || !systemSettings) {
      alert('No se pueden cargar los datos de la venta');
      return;
    }

    try {
      if (invoiceType === 'custom' && customerData.identificacion && customerData.razon_social) {
        const { data: existingCheck } = await supabase
          .from('customers')
          .select('*')
          .eq('identificacion', customerData.identificacion)
          .maybeSingle();

        if (!existingCheck) {
          const { error: customerError } = await supabase
            .from('customers')
            .insert(customerData);

          if (customerError && !customerError.message.includes('duplicate')) {
            console.error('Error saving customer:', customerError);
          }
        }
      }

      const { data: items } = await supabase
        .from('sale_items')
        .select('*')
        .eq('sale_id', saleId);

      if (!items) {
        throw new Error('No se pudieron cargar los productos de la venta');
      }

      setPreviewData({
        saleNumber: saleData.sale_number,
        date: saleData.created_at,
        items: items.map(item => ({
          product_name: item.product_name,
          quantity: parseFloat(item.quantity),
          unit_price: parseFloat(item.unit_price),
          subtotal: parseFloat(item.subtotal),
          has_iva: item.has_iva ?? false,
        })),
        subtotal: parseFloat(saleData.subtotal),
        tax: parseFloat(saleData.tax),
        total: parseFloat(saleData.total),
        paymentMethod: saleData.payment_method,
        amountReceived: saleData.amount_received ? parseFloat(saleData.amount_received) : undefined,
        changeGiven: saleData.change_given ? parseFloat(saleData.change_given) : undefined,
        storeName: systemSettings.store_name || 'SUPERTIENDA LAS AMERICAS',
        storeAddress: systemSettings.store_address || 'Dirección de la tienda',
        storePhone: systemSettings.store_phone || '0989973732',
        storeRUC: systemSettings.store_ruc || '0190452190001',
        paperWidth: systemSettings.paper_width || 80,
        customer: (invoiceType === 'custom' && customerData.identificacion && customerData.razon_social)
          ? {
              identificacion: customerData.identificacion,
              razon_social: customerData.razon_social,
              email: customerData.email || undefined,
              telefono: customerData.telefono || undefined,
              direccion: customerData.direccion || undefined,
            }
          : undefined,
      });

      setShowPreview(true);
    } catch (error: any) {
      console.error('Error loading preview:', error);
      alert('Error al cargar la vista previa: ' + error.message);
    }
  };

  const handlePrintReceipt = async () => {
    if (!saleData || !systemSettings) {
      alert('No se pueden cargar los datos de la venta');
      return;
    }

    setPrinting(true);

    try {
      if (invoiceType === 'custom' && customerData.identificacion && customerData.razon_social) {
        const { data: existingCheck } = await supabase
          .from('customers')
          .select('*')
          .eq('identificacion', customerData.identificacion)
          .maybeSingle();

        if (!existingCheck) {
          const { error: customerError } = await supabase
            .from('customers')
            .insert(customerData);

          if (customerError && !customerError.message.includes('duplicate')) {
            console.error('Error saving customer:', customerError);
          }
        }
      }

      const { data: items } = await supabase
        .from('sale_items')
        .select('*')
        .eq('sale_id', saleId);

      if (!items) {
        throw new Error('No se pudieron cargar los productos de la venta');
      }

      const productIds = items.map((i: any) => i.product_id).filter(Boolean);
      const { data: itemProducts } = await supabase
        .from('products')
        .select('id, has_iva')
        .in('id', productIds);

      const receiptData = {
        sale_number: saleData.sale_number,
        created_at: saleData.created_at,
        subtotal: parseFloat(saleData.subtotal),
        tax: parseFloat(saleData.tax),
        total: parseFloat(saleData.total),
        payment_method: saleData.payment_method,
        amount_received: saleData.amount_received ? parseFloat(saleData.amount_received) : undefined,
        change_given: saleData.change_given ? parseFloat(saleData.change_given) : undefined,
        items: items.map(item => {
          const prod = itemProducts?.find((p: any) => p.id === item.product_id);
          return {
            product_name: item.product_name,
            quantity: parseFloat(item.quantity),
            unit_price: parseFloat(item.unit_price),
            subtotal: parseFloat(item.subtotal),
            has_iva: prod?.has_iva || false,
          };
        }),
        customer: (invoiceType === 'custom' && customerData.identificacion && customerData.razon_social)
          ? {
              identificacion: customerData.identificacion,
              razon_social: customerData.razon_social,
              email: customerData.email || undefined,
              telefono: customerData.telefono || undefined,
              direccion: customerData.direccion || undefined,
            }
          : undefined,
      };

      const { data: employeeData } = await supabase
        .from('users')
        .select('first_name, last_name')
        .eq('id', saleData.created_by || '')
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
        cashierName: cashierName,
      };

      await printThermalReceipt(receiptData, printerSettings);
      onClose();
    } catch (error: any) {
      console.error('Error al imprimir:', error);
    } finally {
      setPrinting(false);
    }
  };

  const searchCustomerByIdentification = async (identification: string) => {
    if (!identification || identification.length < 5) {
      setExistingCustomer(null);
      return;
    }

    setSearchingCustomer(true);

    try {
      const { data, error } = await supabase
        .from('customers')
        .select('*')
        .eq('identificacion', identification)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setExistingCustomer(data);
        setCustomerData({
          tipo_identificacion: data.tipo_identificacion,
          identificacion: data.identificacion,
          razon_social: data.razon_social,
          email: data.email || '',
          telefono: data.telefono || '',
          direccion: data.direccion || '',
        });
      } else {
        setExistingCustomer(null);
        setCustomerData({
          ...customerData,
          identificacion: identification,
          razon_social: '',
          email: '',
          telefono: '',
          direccion: '',
        });
      }
    } catch (error) {
      console.error('Error searching customer:', error);
    } finally {
      setSearchingCustomer(false);
    }
  };

  const createInvoice = async () => {
    if (invoiceType === 'none') {
      onClose();
      return;
    }

    if (!sriConfig) {
      alert('No hay configuración del SRI. Configure el SRI en el panel de administración.');
      return;
    }

    if (hasFruitsVegetables && includeFruitsVegetables === null) {
      alert('Debe indicar si desea incluir los productos de Frutas y Verduras en la factura electrónica.');
      return;
    }

    setCreating(true);

    try {
      let customerId: string;
      let finalCustomerData: Customer;

      if (invoiceType === 'final') {
        const { data: upserted, error: consumerError } = await supabase
          .from('customers')
          .upsert(
            {
              tipo_identificacion: 'consumidor_final',
              identificacion: '9999999999',
              razon_social: 'CONSUMIDOR FINAL',
              email: 'consumidorfinal@example.com',
              telefono: '9999999999',
              direccion: 'S/N',
            },
            { onConflict: 'identificacion' }
          )
          .select()
          .single();

        if (consumerError) throw consumerError;
        customerId = upserted.id;
        finalCustomerData = upserted;
      } else if (invoiceType === 'custom') {
        if (!customerData.identificacion || !customerData.razon_social) {
          alert('Complete los datos del cliente');
          setCreating(false);
          return;
        }

        if (existingCustomer) {
          customerId = existingCustomer.id;
          finalCustomerData = existingCustomer;
        } else {
          // Try insert; if duplicate, fetch the existing record
          const { data: newCustomerData, error: customerError } = await supabase
            .from('customers')
            .insert(customerData)
            .select()
            .single();

          if (customerError) {
            if (customerError.code === '23505') {
              const { data: existing } = await supabase
                .from('customers')
                .select('*')
                .eq('identificacion', customerData.identificacion)
                .maybeSingle();
              if (!existing) throw customerError;
              customerId = existing.id;
              finalCustomerData = existing;
            } else {
              throw customerError;
            }
          } else {
            customerId = newCustomerData.id;
            finalCustomerData = newCustomerData;
          }
        }
      } else {
        alert('Seleccione un tipo de factura');
        setCreating(false);
        return;
      }

      const { data: sale, error: saleError } = await supabase
        .from('sales')
        .select(`*, sale_items(*)`)
        .eq('id', saleId)
        .single();

      if (saleError || !sale) throw new Error('Venta no encontrada');

      const filteredItems = getInvoiceItems();

      if (filteredItems.length === 0) {
        alert('No hay productos para facturar. Todos los productos de esta venta son de Frutas y Verduras.');
        setCreating(false);
        return;
      }

      const invoiceTotals = calcInvoiceTotals(filteredItems);

      const secuencial = sriConfig.secuencial_factura.toString();
      const numeroFactura = `${sriConfig.establecimiento}-${sriConfig.punto_emision}-${secuencial.padStart(9, '0')}`;

      const { data: claveAccesoData } = await supabase.rpc('generate_clave_acceso', {
        p_fecha: new Date().toISOString().split('T')[0],
        p_tipo_comprobante: '01',
        p_ruc: sriConfig.ruc,
        p_ambiente: sriConfig.ambiente === 'produccion' ? '2' : '1',
        p_establecimiento: sriConfig.establecimiento,
        p_punto_emision: sriConfig.punto_emision,
        p_secuencial: secuencial,
        p_tipo_emision: sriConfig.tipo_emision === 'normal' ? '1' : '2',
      });

      const claveAcceso = claveAccesoData as string;

      const { data: invoiceData, error: invoiceError } = await supabase
        .from('invoices')
        .insert({
          establecimiento: sriConfig.establecimiento,
          punto_emision: sriConfig.punto_emision,
          secuencial: secuencial,
          numero_factura: numeroFactura,
          clave_acceso: claveAcceso,
          customer_id: customerId,
          customer_identificacion: finalCustomerData.identificacion,
          customer_razon_social: finalCustomerData.razon_social,
          customer_email: finalCustomerData.email,
          customer_direccion: finalCustomerData.direccion,
          fecha_emision: new Date().toISOString(),
          subtotal_sin_impuestos: invoiceTotals.subtotal,
          subtotal_iva_0: 0,
          subtotal_iva: invoiceTotals.subtotal,
          total_descuento: 0,
          iva_12: invoiceTotals.tax,
          propina: 0,
          importe_total: invoiceTotals.total,
          ambiente: sriConfig.ambiente,
          sale_id: saleId,
          estado: 'pendiente',
        })
        .select()
        .single();

      if (invoiceError) throw invoiceError;

      const invoiceItems = filteredItems.map((item) => {
        const precioUnitario = parseFloat(item.unit_price);
        const cantidad = parseFloat(item.quantity);
        const precioTotalSinImpuesto = precioUnitario * cantidad;
        const baseImponible = precioTotalSinImpuesto;
        const valorImpuesto = baseImponible * (taxRate / 100);

        const codigoPorcentaje = taxRate === 0 ? '0' : taxRate === 12 ? '2' : taxRate === 14 ? '3' : taxRate === 15 ? '4' : taxRate === 16 ? '5' : '2';

        return {
          invoice_id: invoiceData.id,
          codigo_principal: item.product_id || 'PROD',
          descripcion: item.product_name,
          cantidad: cantidad,
          precio_unitario: precioUnitario,
          descuento: 0,
          precio_total_sin_impuesto: precioTotalSinImpuesto,
          codigo_impuesto: '2',
          codigo_porcentaje: codigoPorcentaje,
          tarifa: taxRate,
          base_imponible: baseImponible,
          valor_impuesto: valorImpuesto,
        };
      });

      const { error: itemsError } = await supabase
        .from('invoice_items')
        .insert(invoiceItems);

      if (itemsError) throw itemsError;

      await supabase
        .from('sri_configuration')
        .update({
          secuencial_factura: sriConfig.secuencial_factura + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', sriConfig.id);

      // Auto-print ticket after invoice creation
      if (systemSettings) {
        const { data: saleItemsForPrint } = await supabase
          .from('sale_items')
          .select('*, products(has_iva)')
          .eq('sale_id', saleId);

        if (saleItemsForPrint && sale) {
          const receiptData = {
            sale_number: sale.sale_number,
            created_at: sale.created_at,
            subtotal: parseFloat(sale.subtotal),
            tax: parseFloat(sale.tax),
            total: parseFloat(sale.total),
            payment_method: sale.payment_method,
            amount_received: sale.amount_received ? parseFloat(sale.amount_received) : undefined,
            change_given: sale.change_given ? parseFloat(sale.change_given) : undefined,
            items: saleItemsForPrint.map((item: any) => ({
              product_name: item.product_name,
              quantity: parseFloat(item.quantity),
              unit_price: parseFloat(item.unit_price),
              subtotal: parseFloat(item.subtotal),
              has_iva: item.products?.has_iva || false,
            })),
            customer: invoiceType === 'custom'
              ? {
                  identificacion: finalCustomerData.identificacion,
                  razon_social: finalCustomerData.razon_social,
                  email: finalCustomerData.email || undefined,
                  telefono: finalCustomerData.telefono || undefined,
                  direccion: finalCustomerData.direccion || undefined,
                }
              : undefined,
          };
          const printerSettings = {
            storeName: systemSettings.store_name || 'SUPERTIENDA LAS AMERICAS',
            storeAddress: systemSettings.store_address || '',
            storePhone: systemSettings.store_phone || '',
            storeRUC: systemSettings.store_ruc || '',
            paperWidth: systemSettings.paper_width || 80,
          };
          printThermalReceipt(receiptData, printerSettings).catch(console.error);
        }
      }

      alert(`Factura creada exitosamente!\nNúmero: ${numeroFactura}\n\nPuede generar el XML y enviar al SRI desde el panel de administración.`);
      onClose();
    } catch (error: any) {
      console.error('Error creating invoice:', error);
      alert('Error al crear la factura: ' + error.message);
    } finally {
      setCreating(false);
    }
  };

  const fruitsItems = saleItems.filter(i => i.isFruitsVegetables);
  const otherItems = saleItems.filter(i => !i.isFruitsVegetables);
  const invoiceItems = getInvoiceItems();
  const invoiceTotals = calcInvoiceTotals(invoiceItems);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-bold text-gray-900 flex items-center">
              <FileText className="w-6 h-6 mr-2 text-blue-600" />
              Generar Factura Electrónica
            </h3>
            <button
              onClick={onClose}
              disabled={creating}
              className="text-gray-400 hover:text-gray-600"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="p-6">
          {saleData && (
            <div className="mb-6 p-4 bg-gray-50 rounded-lg space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex-1 space-y-2">
                  <p className="text-sm text-gray-600">
                    <span className="font-medium">Total cobrado:</span> ${parseFloat(saleData.total)?.toFixed(2)}
                  </p>
                  {saleData.amount_received && (
                    <>
                      <p className="text-sm text-gray-600">
                        <span className="font-medium">Recibido:</span> ${parseFloat(saleData.amount_received).toFixed(2)}
                      </p>
                      <p className="text-sm text-green-600">
                        <span className="font-medium">Vuelto:</span> ${parseFloat(saleData.change_given)?.toFixed(2)}
                      </p>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleShowPreview}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                  >
                    <Eye className="w-4 h-4" />
                    Vista Previa
                  </button>
                  <button
                    onClick={handlePrintReceipt}
                    disabled={printing}
                    className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium"
                  >
                    {printing ? (
                      <Loader className="w-4 h-4 animate-spin" />
                    ) : (
                      <Printer className="w-4 h-4" />
                    )}
                    {printing ? 'Imprimiendo...' : 'Imprimir Ticket'}
                  </button>
                  {(invoiceType === 'final' || invoiceType === 'custom') && (
                    <button
                      onClick={createInvoice}
                      disabled={
                        creating ||
                        (invoiceType === 'custom' && (!customerData.identificacion || !customerData.razon_social)) ||
                        (hasFruitsVegetables && includeFruitsVegetables === null) ||
                        (includeFruitsVegetables === false && otherItems.length === 0)
                      }
                      className="flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium"
                    >
                      {creating ? (
                        <Loader className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                      {creating ? 'Generando...' : 'Generar Factura'}
                    </button>
                  )}
                </div>
              </div>
              <div className="pt-3 border-t border-gray-300">
                <div className="space-y-1">
                  <p className="text-xs text-gray-600 font-medium">Explicación de Documentos:</p>
                  <p className="text-xs text-gray-500">
                    • <span className="font-medium">Ticket Térmico:</span> Comprobante físico pequeño para entregar al CLIENTE (incluye todos los productos)
                  </p>
                  <p className="text-xs text-gray-500">
                    • <span className="font-medium">Factura Electrónica:</span> Se envía automáticamente al SRI
                  </p>
                  <p className="text-xs text-gray-500">
                    • <span className="font-medium">RIDE (PDF):</span> Representación impresa de la factura para el CLIENTE con RUC/cédula
                  </p>
                </div>
              </div>
            </div>
          )}

          {hasFruitsVegetables && (
            <div className="mb-6 border-2 border-amber-300 rounded-lg overflow-hidden">
              <div className="bg-amber-50 px-4 py-3 flex items-center gap-2">
                <Leaf className="w-5 h-5 text-green-600 flex-shrink-0" />
                <p className="text-sm font-semibold text-amber-800">Frutas y Verduras</p>
              </div>
              <div className="p-4">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setIncludeFruitsVegetables(true)}
                    className={`py-4 rounded-lg text-center font-bold text-lg border-2 transition-colors ${
                      includeFruitsVegetables === true
                        ? 'border-green-500 bg-green-500 text-white'
                        : 'border-green-400 text-green-700 hover:bg-green-50'
                    }`}
                  >
                    Si
                  </button>
                  <button
                    onClick={() => setIncludeFruitsVegetables(false)}
                    className={`py-4 rounded-lg text-center font-bold text-lg border-2 transition-colors ${
                      includeFruitsVegetables === false
                        ? 'border-red-500 bg-red-500 text-white'
                        : 'border-red-400 text-red-700 hover:bg-red-50'
                    }`}
                  >
                    No
                  </button>
                </div>
                {includeFruitsVegetables === false && otherItems.length === 0 && (
                  <div className="flex items-center gap-2 p-3 mt-3 bg-red-50 border border-red-200 rounded-lg">
                    <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
                    <p className="text-xs text-red-700">
                      Todos los productos son Frutas y Verduras. No se puede generar una factura vacía.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="mb-6">
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
              <p className="text-sm text-yellow-800">
                <span className="font-bold">IMPORTANTE:</span> Por ley del SRI, todas las ventas deben tener su comprobante electrónico.
                Seleccione el tipo de factura a generar:
              </p>
            </div>

            <label className="block text-sm font-medium text-gray-700 mb-4">
              Tipo de Factura Electrónica
            </label>

            <div className="space-y-3">
              <button
                onClick={() => {
                  setInvoiceType('final');
                }}
                disabled={creating}
                className={`w-full p-4 text-left border-2 rounded-lg transition-colors ${
                  invoiceType === 'final'
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-300 hover:border-blue-400 hover:bg-blue-50'
                }`}
              >
                <div className="font-medium text-gray-900">Consumidor Final</div>
                <div className="text-sm text-gray-600">Generar factura con identificación 9999999999</div>
              </button>

              <button
                onClick={() => {
                  setInvoiceType('custom');
                }}
                disabled={creating}
                className={`w-full p-4 text-left border-2 rounded-lg transition-colors ${
                  invoiceType === 'custom'
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-300 hover:border-blue-400 hover:bg-blue-50'
                }`}
              >
                <div className="font-medium text-gray-900">FACTURA CON DATOS</div>
                <div className="text-sm text-gray-600">Ingresar o buscar cliente por identificación</div>
              </button>
            </div>
          </div>

          {invoiceType === 'custom' && (
            <div className="space-y-4 border-t pt-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Tipo ID *
                  </label>
                  <select
                    value={customerData.tipo_identificacion}
                    onChange={(e) =>
                      setCustomerData({ ...customerData, tipo_identificacion: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    disabled={creating || existingCustomer !== null}
                  >
                    <option value="cedula">Cédula</option>
                    <option value="ruc">RUC</option>
                    <option value="pasaporte">Pasaporte</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Identificación *
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={customerData.identificacion}
                      onChange={(e) => {
                        const value = e.target.value;
                        setCustomerData({ ...customerData, identificacion: value });
                        searchCustomerByIdentification(value);
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="1234567890"
                      disabled={creating}
                    />
                    {searchingCustomer && (
                      <div className="absolute right-3 top-3">
                        <Loader className="w-4 h-4 animate-spin text-blue-500" />
                      </div>
                    )}
                  </div>
                  {existingCustomer && (
                    <p className="text-xs text-green-600 mt-1">Cliente encontrado</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Razón Social / Nombre *
                </label>
                <input
                  type="text"
                  value={customerData.razon_social}
                  onChange={(e) =>
                    setCustomerData({ ...customerData, razon_social: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Juan Pérez / Empresa S.A."
                  disabled={creating || existingCustomer !== null}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={customerData.email}
                  onChange={(e) => setCustomerData({ ...customerData, email: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="cliente@email.com"
                  disabled={creating || existingCustomer !== null}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Teléfono
                </label>
                <input
                  type="tel"
                  value={customerData.telefono}
                  onChange={(e) =>
                    setCustomerData({ ...customerData, telefono: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0987654321"
                  disabled={creating || existingCustomer !== null}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Dirección
                </label>
                <textarea
                  value={customerData.direccion}
                  onChange={(e) =>
                    setCustomerData({ ...customerData, direccion: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  rows={2}
                  placeholder="Dirección del cliente"
                  disabled={creating || existingCustomer !== null}
                />
              </div>
            </div>
          )}

        </div>
      </div>

      {showPreview && previewData && (
        <ReceiptPreview
          saleNumber={previewData.saleNumber}
          date={previewData.date}
          items={previewData.items}
          subtotal={previewData.subtotal}
          tax={previewData.tax}
          total={previewData.total}
          paymentMethod={previewData.paymentMethod}
          amountReceived={previewData.amountReceived}
          changeGiven={previewData.changeGiven}
          storeName={previewData.storeName}
          storeAddress={previewData.storeAddress}
          storePhone={previewData.storePhone}
          storeRUC={previewData.storeRUC}
          paperWidth={previewData.paperWidth}
          customer={previewData.customer}
          onClose={() => setShowPreview(false)}
        />
      )}
    </div>
  );
}
