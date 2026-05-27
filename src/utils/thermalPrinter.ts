interface SaleItem {
  product_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  has_iva?: boolean;
}

interface SaleData {
  sale_number: string;
  created_at: string;
  subtotal: number;
  tax: number;
  total: number;
  payment_method: string;
  amount_received?: number;
  change_given?: number;
  items: SaleItem[];
  customer?: {
    identificacion: string;
    razon_social: string;
    email?: string;
    telefono?: string;
    direccion?: string;
  };
}

interface PrinterSettings {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  storeRUC: string;
  paperWidth: number;
  cashierName?: string;
}

const ESC = '\x1B';
const GS = '\x1D';

const COMMANDS = {
  INIT: ESC + '@',
  ALIGN_LEFT: ESC + 'a' + '\x00',
  ALIGN_CENTER: ESC + 'a' + '\x01',
  ALIGN_RIGHT: ESC + 'a' + '\x02',
  BOLD_ON: ESC + 'E' + '\x01',
  BOLD_OFF: ESC + 'E' + '\x00',
  DOUBLE_HEIGHT_ON: GS + '!' + '\x01',
  DOUBLE_SIZE_ON: GS + '!' + '\x11',
  NORMAL_SIZE: GS + '!' + '\x00',
  UNDERLINE_ON: ESC + '-' + '\x01',
  UNDERLINE_OFF: ESC + '-' + '\x00',
  CUT_PAPER: GS + 'V' + '\x41' + '\x03',
  FEED_LINE: '\n',
  FEED_LINES: (n: number) => ESC + 'd' + String.fromCharCode(n),
  FEEDS_LINES: ESC + 'd' + '\x03',
};

function formatText(text: string, width: number, align: 'left' | 'center' | 'right' = 'left'): string {
  const padding = width - text.length;
  if (padding <= 0) return text.substring(0, width);

  switch (align) {
    case 'center':
      const leftPad = Math.floor(padding / 2);
      return ' '.repeat(leftPad) + text + ' '.repeat(padding - leftPad);
    case 'right':
      return ' '.repeat(padding) + text;
    default:
      return text + ' '.repeat(padding);
  }
}

function formatLine(left: string, right: string, width: number): string {
  const availableSpace = width - left.length - right.length;
  if (availableSpace < 0) {
    return left.substring(0, width);
  }
  return left + ' '.repeat(availableSpace) + right;
}

function formatCurrency(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function separator(width: number, char: string = '-'): string {
  return char.repeat(width);
}

export function generateThermalReceipt(saleData: SaleData, settings: PrinterSettings): string {
  const width = settings.paperWidth === 58 ? 32 : 48;
  let receipt = '';

  receipt += COMMANDS.INIT;

  receipt += COMMANDS.ALIGN_CENTER;
  receipt += COMMANDS.DOUBLE_SIZE_ON;
  receipt += COMMANDS.BOLD_ON;
  receipt += settings.storeName + COMMANDS.FEED_LINE;
  receipt += COMMANDS.BOLD_OFF;
  receipt += COMMANDS.NORMAL_SIZE;

  receipt += COMMANDS.FEED_LINE;
  receipt += settings.storeAddress + COMMANDS.FEED_LINE;
  receipt += 'Tel: ' + settings.storePhone + COMMANDS.FEED_LINE;
  receipt += 'RUC: ' + settings.storeRUC + COMMANDS.FEED_LINE;

  receipt += COMMANDS.FEED_LINE;
  receipt += separator(width, '=') + COMMANDS.FEED_LINE;

  receipt += COMMANDS.ALIGN_LEFT;
  const date = new Date(saleData.created_at);
  receipt += formatLine('Ticket:', saleData.sale_number, width) + COMMANDS.FEED_LINE;
  receipt += formatLine('Fecha:', date.toLocaleDateString('es-ES'), width) + COMMANDS.FEED_LINE;
  receipt += formatLine('Hora:', date.toLocaleTimeString('es-ES'), width) + COMMANDS.FEED_LINE;

  receipt += separator(width, '=') + COMMANDS.FEED_LINE;

  receipt += COMMANDS.BOLD_ON;
  if (width >= 48) {
    receipt += formatLine('Producto', 'Cant  Precio  Total', width) + COMMANDS.FEED_LINE;
  } else {
    receipt += 'PRODUCTO' + COMMANDS.FEED_LINE;
    receipt += 'Cant x Precio = Total' + COMMANDS.FEED_LINE;
  }
  receipt += COMMANDS.BOLD_OFF;
  receipt += separator(width, '-') + COMMANDS.FEED_LINE;

  for (const item of saleData.items) {
    const productName = (item.has_iva ? '* ' : '') + item.product_name;

    if (productName.length > width) {
      receipt += productName.substring(0, width) + COMMANDS.FEED_LINE;
    } else {
      receipt += productName + COMMANDS.FEED_LINE;
    }

    const qty = item.quantity.toString();
    const price = formatCurrency(item.unit_price);
    const total = formatCurrency(item.subtotal);

    if (width >= 48) {
      const quantityLine = ' '.repeat(2) + formatLine(`Und:${price} Cant:${qty}`, total, width - 2);
      receipt += quantityLine + COMMANDS.FEED_LINE;
    } else {
      receipt += `  Und:${price} x${qty} = ${total}` + COMMANDS.FEED_LINE;
    }
  }

  receipt += separator(width, '-') + COMMANDS.FEED_LINE;

  receipt += formatLine('Subtotal:', formatCurrency(saleData.subtotal), width) + COMMANDS.FEED_LINE;
  receipt += formatLine('IVA 15%:', formatCurrency(saleData.tax), width) + COMMANDS.FEED_LINE;

  receipt += COMMANDS.BOLD_ON;
  receipt += COMMANDS.DOUBLE_HEIGHT_ON;
  receipt += formatLine('TOTAL:', formatCurrency(saleData.total), width) + COMMANDS.FEED_LINE;
  receipt += COMMANDS.NORMAL_SIZE;
  receipt += COMMANDS.BOLD_OFF;

  receipt += separator(width, '-') + COMMANDS.FEED_LINE;

  const paymentMethodMap: Record<string, string> = {
    cash: 'Efectivo',
    card: 'Tarjeta',
    transfer: 'Transferencia',
  };

  const paymentMethodText = paymentMethodMap[saleData.payment_method] || saleData.payment_method;
  receipt += formatLine('Pago:', paymentMethodText, width) + COMMANDS.FEED_LINE;

  if (saleData.payment_method === 'cash' && saleData.amount_received && saleData.change_given !== undefined) {
    receipt += formatLine('Recibido:', formatCurrency(saleData.amount_received), width) + COMMANDS.FEED_LINE;
    receipt += formatLine('Cambio:', formatCurrency(saleData.change_given), width) + COMMANDS.FEED_LINE;
  }

  receipt += COMMANDS.FEED_LINE;
  receipt += separator(width, '=') + COMMANDS.FEED_LINE;

  receipt += COMMANDS.ALIGN_CENTER;
  receipt += COMMANDS.FEED_LINE;
  receipt += 'GRACIAS POR SU COMPRA' + COMMANDS.FEED_LINE;
  receipt += COMMANDS.FEED_LINE;

  receipt += COMMANDS.FEEDS_LINES(3);

  receipt += COMMANDS.CUT_PAPER;

  return receipt;
}

export function printWithBrowserDialog(saleData: SaleData, settings: PrinterSettings): void {
  const date = new Date(saleData.created_at);

  const paymentMethodMap: Record<string, string> = {
    cash: 'EFECTIVO',
    card: 'Tarjeta',
    transfer: 'Transferencia',
  };

  const paymentMethodText = paymentMethodMap[saleData.payment_method] || saleData.payment_method;

  const totalItems = saleData.items.reduce((sum, item) => sum + item.quantity, 0);

  // Exento: productos sin IVA
  const exento = saleData.items
    .filter(item => !item.has_iva)
    .reduce((sum, item) => sum + item.subtotal, 0);

  // Grabado: base sin IVA de productos con IVA (precio almacenado incluye IVA)
  const grabadoConIva = saleData.items
    .filter(item => item.has_iva)
    .reduce((sum, item) => sum + item.subtotal, 0);

  const grabado = grabadoConIva / 1.15;
  const ivaCalculado = grabadoConIva - grabado;
  const subtotalSinIva = exento + grabado;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.top = '-10000px';
  iframe.style.left = '-10000px';
  iframe.style.width = '80mm';
  iframe.style.height = '100%';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc) {
    alert('No se pudo crear el documento de impresión');
    document.body.removeChild(iframe);
    return;
  }

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Ticket ${saleData.sale_number}</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        @media print {
          @page { size: 80mm auto; margin: 0; }
          body {
            margin: 0 !important;
            padding: 1mm 2mm !important;
            background: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
        @media screen {
          body { padding: 8px; background: white; }
        }
        body {
          font-family: 'Courier New', Courier, monospace;
          font-size: 11px;
          line-height: 1.25;
          width: 72mm;
          max-width: 72mm;
          color: #000;
          background: white;
        }
        .sep-dash { border-top: 1px dashed #000; margin: 2px 0; }
        .sep-solid { border-top: 2px solid #000; margin: 2px 0; }
        .row { display: flex; justify-content: space-between; width: 100%; }
        .bold { font-weight: bold; }
        .center { text-align: center; }
        /* product table */
        table.items { width: 100%; border-collapse: collapse; }
        table.items td { vertical-align: top; padding: 1px 0; font-size: 11px; }
        table.items .col-name { width: auto; font-weight: bold; }
        table.items .col-price { width: 38px; text-align: right; white-space: nowrap; }
        table.items .col-qty   { width: 22px; text-align: right; white-space: nowrap; }
        table.items .col-total { width: 42px; text-align: right; white-space: nowrap; font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="center bold" style="font-size:13px; letter-spacing:0.3px;">${settings.storeName}</div>
      <div style="font-size:10px; margin-top:1px;">DIRECCION: ${settings.storeAddress}</div>
      <div style="font-size:10px;">Tel: ${settings.storePhone} &nbsp; RUC: ${settings.storeRUC}</div>
      <div style="font-size:10px;">Fecha: ${date.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
      <div style="font-size:10px;">Doc: ${saleData.sale_number} &nbsp; Caja: ${settings.cashierName || 'N/A'}</div>

      <div class="sep-dash"></div>
      <div class="bold" style="font-size:11px;">CLIENTE: ${saleData.customer?.razon_social || 'CONSUMIDOR FINAL'}</div>
      <div style="font-size:10px;">RUC: ${saleData.customer?.identificacion || '9999999999'} &nbsp; Tel: ${saleData.customer?.telefono || '9999999999'}</div>
      <div class="sep-dash"></div>

      <div class="row bold" style="font-size:10px; margin-bottom:1px;">
        <span style="flex:1;">DESCRIPCION</span>
        <span style="width:38px; text-align:right;">PRECIO</span>
        <span style="width:22px; text-align:right;">CNT</span>
        <span style="width:42px; text-align:right;">TOTAL</span>
      </div>
      <div class="sep-dash"></div>

      <table class="items">
        <tbody>
          ${saleData.items.map(item => {
            const ivaPrefix = item.has_iva ? '* ' : '';
            const basePrecio = item.has_iva ? item.unit_price / 1.15 : item.unit_price;
            const baseSubtotal = item.has_iva ? item.subtotal / 1.15 : item.subtotal;
            return `<tr>
              <td class="col-name">${ivaPrefix}${item.product_name}</td>
              <td class="col-price">$${basePrecio.toFixed(2)}</td>
              <td class="col-qty">${item.quantity}</td>
              <td class="col-total">$${baseSubtotal.toFixed(2)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>

      <div class="sep-dash"></div>
      <div class="row bold" style="font-size:11px;">
        <span>TOTAL PRODUCTOS: ${totalItems}</span>
        <span style="font-size:10px; font-weight:normal;">(*) con IVA</span>
      </div>
      <div class="sep-dash"></div>

      <div class="row" style="font-size:11px; font-weight:bold;">
        <span>SUBTOTAL:</span><span>${subtotalSinIva.toFixed(2)}</span>
      </div>
      <div class="sep-dash"></div>

      <div class="center bold" style="font-size:10px; letter-spacing:1px;">DETALLE DE IMPUESTOS</div>
      <div class="row" style="font-size:11px;"><span>EXENTO:</span><span>${exento.toFixed(2)}</span></div>
      <div class="row" style="font-size:11px;"><span>GRABADO:</span><span>${grabado.toFixed(2)}</span></div>
      <div class="row" style="font-size:11px;"><span>IVA 15%:</span><span>${ivaCalculado.toFixed(2)}</span></div>

      <div class="sep-solid"></div>
      <div class="row bold" style="font-size:14px;">
        <span>TOTAL:</span><span>${saleData.total.toFixed(2)}</span>
      </div>
      <div class="row bold" style="font-size:11px; margin-top:1px;">
        <span>${paymentMethodText}:</span><span>${saleData.total.toFixed(2)}</span>
      </div>

      ${saleData.payment_method === 'cash' && saleData.amount_received ? `
        <div class="sep-dash"></div>
        <div class="row bold" style="font-size:11px;"><span>EFECTIVO:</span><span>${saleData.amount_received.toFixed(2)}</span></div>
        <div class="row bold" style="font-size:13px;"><span>CAMBIO:</span><span>${(saleData.change_given || 0).toFixed(2)}</span></div>
      ` : ''}

      <div class="sep-dash"></div>
      <div class="center bold" style="font-size:10px;">DEDUCCION GASTOS PERSONALES</div>
      <div class="center" style="font-size:10px;">ALIMENTACION ${exento.toFixed(2)} &nbsp; EDUCACION 0 &nbsp; SALUD 0 &nbsp; VESTIMENTA 0</div>

      <div class="sep-dash"></div>
      ${settings.cashierName && settings.cashierName !== 'N/A' ? `<div class="center bold" style="font-size:10px;">CAJERO/A: ${settings.cashierName.toUpperCase()}</div>` : ''}
      <div class="center bold" style="font-size:11px; margin-top:2px;">MUCHAS GRACIAS POR SU COMPRA</div>
      <div class="center" style="font-size:10px;">NO SE ACEPTAN CAMBIOS NI DEVOLUCIONES</div>
      <div class="center bold" style="font-size:10px;">* APLICA A TODAS LAS FACTURAS</div>
    </body>
    </html>
  `;

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  // Print immediately after write — no setTimeout needed since write() is synchronous
  try {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
  } catch (error) {
    console.error('Error al imprimir:', error);
  } finally {
    // Remove iframe after a short delay to ensure print dialog has launched
    setTimeout(() => {
      if (document.body.contains(iframe)) document.body.removeChild(iframe);
    }, 300);
  }
}

export async function printThermalReceipt(saleData: SaleData, settings: PrinterSettings): Promise<void> {
  printWithBrowserDialog(saleData, settings);
}

export function downloadReceiptAsText(saleData: SaleData, settings: PrinterSettings): void {
  const receiptText = generateThermalReceipt(saleData, settings);

  const blob = new Blob([receiptText], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ticket_${saleData.sale_number}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
