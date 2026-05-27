import { X, Copy, Check } from 'lucide-react';
import { useState } from 'react';

interface ReceiptItem {
  product_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  has_iva?: boolean;
}

interface ReceiptPreviewProps {
  saleNumber: string;
  date: string;
  items: ReceiptItem[];
  subtotal: number;
  tax: number;
  total: number;
  paymentMethod: string;
  amountReceived?: number;
  changeGiven?: number;
  storeName: string;
  storeAddress: string;
  storePhone: string;
  storeRUC: string;
  paperWidth?: 58 | 80;
  customer?: {
    identificacion: string;
    razon_social: string;
    email?: string;
    telefono?: string;
    direccion?: string;
  };
  onClose: () => void;
}

export default function ReceiptPreview({
  saleNumber,
  date,
  items,
  total,
  paymentMethod,
  amountReceived,
  changeGiven,
  storeName,
  storeAddress,
  storePhone,
  storeRUC,
  paperWidth = 80,
  customer,
  onClose,
}: ReceiptPreviewProps) {
  const [copied, setCopied] = useState(false);
  const fmt = (n: number) => `$${n.toFixed(2)}`;

  const paymentMethodMap: Record<string, string> = {
    cash: 'Efectivo',
    card: 'Tarjeta',
    transfer: 'Transferencia',
  };

  const dateObj = new Date(date);
  const formattedDate = dateObj.toLocaleDateString('es-ES');
  const formattedTime = dateObj.toLocaleTimeString('es-ES');

  // Calculos correctos de IVA
  const exento = items
    .filter(i => !i.has_iva)
    .reduce((s, i) => s + i.subtotal, 0);

  const grabadoConIva = items
    .filter(i => i.has_iva)
    .reduce((s, i) => s + i.subtotal, 0);

  const grabado = grabadoConIva / 1.15;
  const ivaTotal = grabadoConIva - grabado;
  const subtotalSinIva = exento + grabado;

  const generateTextReceipt = () => {
    const width = paperWidth === 58 ? 32 : 42;
    const line = '='.repeat(width);
    const dottedLine = '-'.repeat(width);

    let text = '';
    text += centerText(storeName, width) + '\n';
    text += centerText(storeAddress, width) + '\n';
    text += centerText(`Tel: ${storePhone}`, width) + '\n';
    text += centerText(`RUC: ${storeRUC}`, width) + '\n';
    text += line + '\n';
    text += `Ticket: ${saleNumber}\n`;
    text += `Fecha: ${formattedDate}\n`;
    text += `Hora: ${formattedTime}\n`;
    text += line + '\n';

    if (customer) {
      text += `Cliente: ${customer.razon_social}\n`;
      text += `Cedula/RUC: ${customer.identificacion}\n`;
      if (customer.telefono) text += `Telefono: ${customer.telefono}\n`;
      if (customer.email) text += `Email: ${customer.email}\n`;
      if (customer.direccion) text += `Direccion: ${customer.direccion}\n`;
      text += line + '\n';
    }

    text += 'DESCRIPCION'.padEnd(width - 22) + 'PRECIO'.padStart(7) + 'CANT'.padStart(5) + 'TOTAL'.padStart(7) + '\n';
    text += dottedLine + '\n';

    items.forEach(item => {
      const basePrecio = item.has_iva ? item.unit_price / 1.15 : item.unit_price;
      const baseSubtotal = item.has_iva ? item.subtotal / 1.15 : item.subtotal;
      const marker = item.has_iva ? '*' : ' ';
      const name = (item.product_name + marker).substring(0, width - 22).padEnd(width - 22);
      const precio = fmt(basePrecio).padStart(7);
      const cant = String(item.quantity).padStart(5);
      const tot = fmt(baseSubtotal).padStart(7);
      text += name + precio + cant + tot + '\n';
    });

    text += line + '\n';
    text += 'SUBTOTAL:'.padEnd(width - 10) + fmt(subtotalSinIva).padStart(10) + '\n';
    text += dottedLine + '\n';
    text += 'EXENTO:'.padEnd(width - 10) + fmt(exento).padStart(10) + '\n';
    text += 'GRABADO:'.padEnd(width - 10) + fmt(grabado).padStart(10) + '\n';
    text += `IVA 15%:`.padEnd(width - 10) + fmt(ivaTotal).padStart(10) + '\n';
    text += line + '\n';
    text += 'TOTAL:'.padEnd(width - 10) + fmt(total).padStart(10) + '\n';
    text += line + '\n';
    text += `Pago: ${paymentMethodMap[paymentMethod] || paymentMethod}\n`;
    if (paymentMethod === 'cash' && amountReceived !== undefined) {
      text += `Efectivo:`.padEnd(width - 10) + fmt(amountReceived).padStart(10) + '\n';
      text += `Cambio:`.padEnd(width - 10) + fmt(changeGiven || 0).padStart(10) + '\n';
    }
    text += line + '\n';
    text += centerText('GRACIAS POR SU COMPRA', width) + '\n';
    text += line + '\n';

    return text;
  };

  const centerText = (text: string, width: number) => {
    const padding = Math.max(0, Math.floor((width - text.length) / 2));
    return ' '.repeat(padding) + text;
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(generateTextReceipt());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert('No se pudo copiar el texto');
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-2xl max-w-md w-full max-h-[90vh] flex flex-col">
        <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between flex-shrink-0">
          <h2 className="text-lg font-bold text-gray-900">Vista Previa - Ticket {paperWidth}mm</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-4">
          <div
            className={`bg-white mx-auto border-2 border-gray-300 shadow-lg ${
              paperWidth === 58 ? 'max-w-[232px]' : 'max-w-[320px]'
            }`}
            style={{ padding: '16px 14px', fontFamily: 'Courier New, monospace' }}
          >
            {/* Cabecera */}
            <div className="text-center mb-3">
              <div style={{ fontSize: '15px', fontWeight: 'bold', marginBottom: '4px' }}>{storeName}</div>
              <div style={{ fontSize: '12px' }}>{storeAddress}</div>
              <div style={{ fontSize: '12px' }}>Tel: {storePhone}</div>
              <div style={{ fontSize: '12px' }}>RUC: {storeRUC}</div>
            </div>

            <div style={{ borderTop: '2px solid black', borderBottom: '2px solid black', margin: '6px 0', padding: '5px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span>Ticket:</span>
                <span style={{ fontWeight: 'bold' }}>{saleNumber}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span>Fecha:</span>
                <span>{formattedDate}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span>Hora:</span>
                <span>{formattedTime}</span>
              </div>
            </div>

            {customer && (
              <div style={{ borderBottom: '2px solid black', margin: '6px 0', paddingBottom: '6px' }}>
                <div style={{ fontWeight: 'bold', fontSize: '12px', marginBottom: '3px' }}>DATOS DEL CLIENTE:</div>
                <div style={{ fontSize: '12px' }}>Cliente: {customer.razon_social}</div>
                <div style={{ fontSize: '12px' }}>Cedula/RUC: {customer.identificacion}</div>
                {customer.telefono && <div style={{ fontSize: '12px' }}>Telefono: {customer.telefono}</div>}
                {customer.email && <div style={{ fontSize: '12px' }}>Email: {customer.email}</div>}
                {customer.direccion && <div style={{ fontSize: '12px' }}>Direccion: {customer.direccion}</div>}
              </div>
            )}

            {/* Encabezado de columnas */}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 'bold', margin: '6px 0 3px 0', borderBottom: '1px solid black', paddingBottom: '3px' }}>
              <span style={{ flex: 1 }}>DESCRIPCION</span>
              <span style={{ width: '52px', textAlign: 'right' }}>PRECIO</span>
              <span style={{ width: '30px', textAlign: 'right' }}>CT</span>
              <span style={{ width: '54px', textAlign: 'right' }}>TOTAL</span>
            </div>

            {/* Items */}
            <div style={{ marginBottom: '6px' }}>
              {items.map((item, index) => {
                const basePrecio = item.has_iva ? item.unit_price / 1.15 : item.unit_price;
                const baseSubtotal = item.has_iva ? item.subtotal / 1.15 : item.subtotal;
                return (
                  <div key={index} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', fontWeight: 'bold', margin: '5px 0', borderBottom: '1px dashed #ccc', paddingBottom: '4px' }}>
                    <span style={{ flex: 1, paddingRight: '4px', wordBreak: 'break-word', lineHeight: '1.3' }}>
                      {item.product_name}{item.has_iva ? ' *' : ''}
                    </span>
                    <span style={{ width: '52px', textAlign: 'right', flexShrink: 0 }}>{fmt(basePrecio)}</span>
                    <span style={{ width: '30px', textAlign: 'right', flexShrink: 0 }}>{item.quantity}</span>
                    <span style={{ width: '54px', textAlign: 'right', flexShrink: 0 }}>{fmt(baseSubtotal)}</span>
                  </div>
                );
              })}
            </div>

            <div style={{ fontSize: '11px', marginBottom: '4px' }}>* Precio sin IVA</div>

            {/* Subtotal */}
            <div style={{ borderTop: '2px solid black', paddingTop: '6px', marginTop: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 'bold', margin: '4px 0' }}>
                <span>SUBTOTAL:</span>
                <span>{fmt(subtotalSinIva)}</span>
              </div>
            </div>

            {/* Detalle impuestos */}
            <div style={{ borderTop: '1px solid black', borderBottom: '1px solid black', padding: '6px 0', margin: '4px 0' }}>
              <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '13px', marginBottom: '5px', letterSpacing: '0.5px' }}>
                DETALLE DE IMPUESTOS
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 'bold', margin: '3px 0' }}>
                <span>EXENTO:</span>
                <span>{fmt(exento)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 'bold', margin: '3px 0' }}>
                <span>GRABADO:</span>
                <span>{fmt(grabado)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 'bold', margin: '3px 0' }}>
                <span>IVA 15%:</span>
                <span>{fmt(ivaTotal)}</span>
              </div>
            </div>

            {/* Total */}
            <div style={{ borderBottom: '2px solid black', padding: '6px 0', margin: '4px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: 'bold', margin: '4px 0' }}>
                <span>TOTAL:</span>
                <span>{fmt(total)}</span>
              </div>
            </div>

            {/* Pago */}
            <div style={{ padding: '6px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 'bold', margin: '3px 0' }}>
                <span>{paymentMethodMap[paymentMethod] || paymentMethod}:</span>
                <span>{fmt(total)}</span>
              </div>
              {paymentMethod === 'cash' && amountReceived !== undefined && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 'bold', margin: '3px 0' }}>
                    <span>EFECTIVO:</span>
                    <span>{fmt(amountReceived)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 'bold', margin: '3px 0' }}>
                    <span>CAMBIO:</span>
                    <span>{fmt(changeGiven || 0)}</span>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div style={{ textAlign: 'center', marginTop: '10px', paddingTop: '8px', borderTop: '2px solid black' }}>
              <div style={{ fontWeight: 'bold', fontSize: '13px' }}>GRACIAS POR SU COMPRA</div>
            </div>
          </div>
        </div>

        <div className="bg-gray-50 border-t border-gray-200 px-4 py-3 space-y-2 flex-shrink-0">
          <button
            onClick={handleCopyText}
            className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-semibold flex items-center justify-center gap-2"
          >
            {copied ? (
              <><Check className="w-4 h-4" />Copiado</>
            ) : (
              <><Copy className="w-4 h-4" />Copiar Texto</>
            )}
          </button>
          <button
            onClick={onClose}
            className="w-full px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors font-semibold"
          >
            Cerrar Vista Previa
          </button>
        </div>
      </div>
    </div>
  );
}
