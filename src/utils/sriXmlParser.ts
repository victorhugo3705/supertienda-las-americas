export interface SRICreditNoteProduct {
  codigo_principal: string;
  codigo_auxiliar: string;
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  descuento: number;
  precio_total: number;
  iva_porcentaje: number;
  iva_valor: number;
}

export interface SRICreditNote {
  ruc_emisor: string;
  razon_social_emisor: string;
  nombre_comercial_emisor: string;
  numero_nota_credito: string;
  clave_acceso: string;
  fecha_emision: string;
  numero_autorizacion: string;
  ruc_comprador: string;
  razon_social_comprador: string;
  num_doc_modificado: string;
  fecha_emision_doc_sustento: string;
  motivo_modificacion: string;
  valor_modificacion: number;
  subtotal_sin_impuestos: number;
  valor_total: number;
  productos: SRICreditNoteProduct[];
  ambiente: string;
}

export interface SRIProduct {
  codigo_principal: string;
  codigo_auxiliar: string;
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  descuento: number;
  precio_total: number;
  iva_porcentaje: number;
  iva_valor: number;
  ice_valor: number;
  irbpnr_valor: number;
  otros_impuestos_valor: number;
}

export interface SRIInvoice {
  ruc_emisor: string;
  razon_social_emisor: string;
  nombre_comercial_emisor: string;
  numero_factura: string;
  clave_acceso: string;
  fecha_emision: string;
  numero_autorizacion: string;
  ruc_comprador: string;
  razon_social_comprador: string;
  subtotal_sin_impuestos: number;
  subtotal_iva0: number;
  subtotal_iva5: number;
  subtotal_iva15: number;
  subtotal_iva12: number;
  total_descuento: number;
  iva5_valor: number;
  iva15_valor: number;
  iva12_valor: number;
  iva_valor_total: number;
  valor_total: number;
  forma_pago: string;
  productos: SRIProduct[];
  ambiente: string;
}

function getEl(root: Document | Element, tag: string): Element | null {
  const els = root.getElementsByTagName(tag);
  return els.length > 0 ? els[0] : null;
}

function getText(root: Document | Element, tag: string): string {
  const el = getEl(root, tag);
  return el ? (el.textContent || '').trim() : '';
}

function getNum(root: Document | Element, tag: string): number {
  return parseFloat(getText(root, tag)) || 0;
}

function parseXmlString(xmlText: string): Document {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  return doc;
}

function hasParseError(doc: Document): boolean {
  return doc.getElementsByTagName('parsererror').length > 0;
}

export function parseSRIXml(xmlText: string): SRIInvoice {
  const xmlTrimmed = xmlText.trim();
  const doc = parseXmlString(xmlTrimmed);

  if (hasParseError(doc)) {
    const cleanedXml = xmlTrimmed
      .replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    const doc2 = parseXmlString(cleanedXml);
    if (hasParseError(doc2)) {
      throw new Error('Archivo XML inválido o con errores de formato');
    }
    return extractFromDoc(doc2, xmlTrimmed);
  }

  return extractFromDoc(doc, xmlTrimmed);
}

function extractFromDoc(doc: Document, originalText: string): SRIInvoice {
  let facturaDoc = doc;

  const comprobanteEl = doc.getElementsByTagName('comprobante')[0];
  if (comprobanteEl) {
    const cdataContent = comprobanteEl.textContent || '';
    if (cdataContent.trim().startsWith('<')) {
      const innerDoc = parseXmlString(cdataContent.trim());
      if (!hasParseError(innerDoc)) {
        facturaDoc = innerDoc;
      }
    }
  }

  const infoTrib = facturaDoc.getElementsByTagName('infoTributaria')[0];

  if (!infoTrib) {
    throw new Error('Formato XML no reconocido. Asegúrese de que es una factura SRI válida (debe contener infoTributaria).');
  }

  const infoFactura = facturaDoc.getElementsByTagName('infoFactura')[0] || null;

  const ruc = getText(infoTrib, 'ruc');
  const razonSocial = getText(infoTrib, 'razonSocial');
  const nombreComercial = getText(infoTrib, 'nombreComercial');
  const estab = getText(infoTrib, 'estab');
  const ptoEmi = getText(infoTrib, 'ptoEmi');
  const secuencial = getText(infoTrib, 'secuencial');
  const claveAcceso = getText(infoTrib, 'claveAcceso') ||
    getText(doc, 'claveAccesoConsultada') ||
    getText(doc, 'numeroAutorizacion') || '';
  const ambiente = getText(infoTrib, 'ambiente');

  const numeroFactura = [estab, ptoEmi, secuencial].filter(Boolean).join('-') || getText(doc, 'numeroAutorizacion');

  let fechaEmision = '';
  let rucComprador = '';
  let razonSocialComprador = '';
  let totalSinImpuestos = 0;
  let totalDescuento = 0;
  let importeTotal = 0;

  if (infoFactura) {
    fechaEmision = getText(infoFactura, 'fechaEmision');
    rucComprador = getText(infoFactura, 'identificacionComprador');
    razonSocialComprador = getText(infoFactura, 'razonSocialComprador');
    totalSinImpuestos = getNum(infoFactura, 'totalSinImpuestos');
    totalDescuento = getNum(infoFactura, 'totalDescuento');
    importeTotal = getNum(infoFactura, 'importeTotal');
  }

  if (!fechaEmision) {
    fechaEmision = getText(doc, 'fechaAutorizacion').substring(0, 10) || '';
  }

  let subtotalIva0 = 0;
  let subtotalIva5 = 0;
  let subtotalIva12 = 0;
  let subtotalIva15 = 0;
  let iva5Valor = 0;
  let iva12Valor = 0;
  let iva15Valor = 0;
  let ivaValorTotal = 0;

  const totalImpuestos = facturaDoc.getElementsByTagName('totalImpuesto');
  for (let i = 0; i < totalImpuestos.length; i++) {
    const imp = totalImpuestos[i];
    if (imp.parentElement?.tagName !== 'totalConImpuestos') continue;
    const codPct = getText(imp, 'codigoPorcentaje');
    const baseImp = getNum(imp, 'baseImponible');
    const valor = getNum(imp, 'valor');
    if (codPct === '0') subtotalIva0 += baseImp;
    else if (codPct === '3') { subtotalIva5 += baseImp; iva5Valor += valor; ivaValorTotal += valor; }
    else if (codPct === '2') { subtotalIva12 += baseImp; iva12Valor += valor; ivaValorTotal += valor; }
    else if (codPct === '4') { subtotalIva15 += baseImp; iva15Valor += valor; ivaValorTotal += valor; }
    else { ivaValorTotal += valor; }
  }

  if (ivaValorTotal === 0 && infoFactura) {
    const ivaText = getText(infoFactura, 'iva');
    if (ivaText) ivaValorTotal = parseFloat(ivaText) || 0;
  }

  let formaPago = '';
  const pagosEl = facturaDoc.getElementsByTagName('pagos')[0];
  if (pagosEl) {
    const pagoEl = pagosEl.getElementsByTagName('pago')[0];
    if (pagoEl) formaPago = getText(pagoEl, 'formaPago');
  }
  if (!formaPago) {
    const pagoEls = facturaDoc.getElementsByTagName('pago');
    if (pagoEls.length > 0) formaPago = getText(pagoEls[0], 'formaPago');
  }

  const productos: SRIProduct[] = [];
  const detalles = facturaDoc.getElementsByTagName('detalle');

  for (let i = 0; i < detalles.length; i++) {
    const det = detalles[i];
    const codigoPrincipal = getText(det, 'codigoPrincipal');
    const codigoAuxiliar = getText(det, 'codigoAuxiliar');
    const descripcion = getText(det, 'descripcion');
    const cantidad = getNum(det, 'cantidad');
    const precioUnitario = getNum(det, 'precioUnitario');
    const descuento = getNum(det, 'descuento');
    const precioTotalSinImpuesto = getNum(det, 'precioTotalSinImpuesto');

    let ivaPorcentaje = 0;
    let ivaValor = 0;
    let iceValor = 0;
    let irbpnrValor = 0;
    let otrosImpuestosValor = 0;

    // Código tributario 2 = IVA, 3 = ICE, 5 = IRBPNR
    const impuestos = det.getElementsByTagName('impuesto');
    for (let j = 0; j < impuestos.length; j++) {
      const imp = impuestos[j];
      const codTrib = getText(imp, 'codigo');
      const codPct = getText(imp, 'codigoPorcentaje');
      const tarifa = getNum(imp, 'tarifa');
      const valor = getNum(imp, 'valor');

      if (codTrib === '2') {
        // IVA
        ivaValor += valor;
        if (codPct === '4') ivaPorcentaje = 15;
        else if (codPct === '3') ivaPorcentaje = 5;
        else if (codPct === '2') ivaPorcentaje = 12;
        else if (tarifa > 0) ivaPorcentaje = tarifa;
      } else if (codTrib === '3') {
        // ICE
        iceValor += valor;
      } else if (codTrib === '5') {
        // IRBPNR
        irbpnrValor += valor;
      } else {
        otrosImpuestosValor += valor;
      }
    }

    if (descripcion || codigoPrincipal) {
      const r2 = (n: number) => Math.round(n * 100) / 100;
      // Sum first, then round once — avoids accumulated rounding error across items
      const precioTotal = r2(precioTotalSinImpuesto + ivaValor + iceValor + irbpnrValor + otrosImpuestosValor);
      productos.push({
        codigo_principal: codigoPrincipal,
        codigo_auxiliar: codigoAuxiliar,
        descripcion,
        cantidad,
        precio_unitario: precioUnitario,
        descuento,
        precio_total: precioTotal,
        iva_porcentaje: ivaPorcentaje,
        iva_valor: r2(ivaValor),
        ice_valor: r2(iceValor),
        irbpnr_valor: r2(irbpnrValor),
        otros_impuestos_valor: r2(otrosImpuestosValor),
      });
    }
  }

  if (productos.length === 0) {
    throw new Error('No se encontraron productos en la factura. Verifique que el XML sea una factura válida con detalles de productos.');
  }

  return {
    ruc_emisor: ruc,
    razon_social_emisor: razonSocial,
    nombre_comercial_emisor: nombreComercial,
    numero_factura: numeroFactura,
    clave_acceso: claveAcceso,
    fecha_emision: parseFechaEcuador(fechaEmision),
    numero_autorizacion: claveAcceso,
    ruc_comprador: rucComprador,
    razon_social_comprador: razonSocialComprador,
    subtotal_sin_impuestos: totalSinImpuestos,
    subtotal_iva0: subtotalIva0,
    subtotal_iva5: subtotalIva5,
    subtotal_iva15: subtotalIva15,
    subtotal_iva12: subtotalIva12,
    total_descuento: totalDescuento,
    iva5_valor: iva5Valor,
    iva15_valor: iva15Valor,
    iva12_valor: iva12Valor,
    iva_valor_total: ivaValorTotal,
    valor_total: importeTotal,
    forma_pago: formaPago,
    productos,
    ambiente,
  };
}

function parseFechaEcuador(fecha: string): string {
  if (!fecha) return new Date().toISOString().split('T')[0];
  const iso = fecha.match(/^\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  const parts = fecha.split('/');
  if (parts.length === 3) {
    const [dd, mm, yyyy] = parts;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return fecha;
}

export function parseSRICreditNote(xmlText: string): SRICreditNote {
  const xmlTrimmed = xmlText.trim();
  let doc = parseXmlString(xmlTrimmed);

  if (hasParseError(doc)) {
    const cleanedXml = xmlTrimmed
      .replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    const doc2 = parseXmlString(cleanedXml);
    if (hasParseError(doc2)) {
      throw new Error('Archivo XML inválido o con errores de formato');
    }
    doc = doc2;
  }

  let ncDoc = doc;
  const comprobanteEl = doc.getElementsByTagName('comprobante')[0];
  if (comprobanteEl) {
    const cdataContent = comprobanteEl.textContent || '';
    if (cdataContent.trim().startsWith('<')) {
      const innerDoc = parseXmlString(cdataContent.trim());
      if (!hasParseError(innerDoc)) ncDoc = innerDoc;
    }
  }

  const infoTrib = ncDoc.getElementsByTagName('infoTributaria')[0];
  if (!infoTrib) {
    throw new Error('Formato XML no reconocido. Debe ser una Nota de Crédito SRI válida.');
  }

  const ruc = getText(infoTrib, 'ruc');
  const razonSocial = getText(infoTrib, 'razonSocial');
  const nombreComercial = getText(infoTrib, 'nombreComercial');
  const estab = getText(infoTrib, 'estab');
  const ptoEmi = getText(infoTrib, 'ptoEmi');
  const secuencial = getText(infoTrib, 'secuencial');
  const claveAcceso = getText(infoTrib, 'claveAcceso') || getText(doc, 'numeroAutorizacion') || '';
  const ambiente = getText(infoTrib, 'ambiente');
  const numeroNC = [estab, ptoEmi, secuencial].filter(Boolean).join('-');

  const infoNC = ncDoc.getElementsByTagName('infoNotaCredito')[0];
  let fechaEmision = '';
  let rucComprador = '';
  let razonSocialComprador = '';
  let numDocModificado = '';
  let fechaEmisionDocSustento = '';
  let motivoModificacion = '';
  let valorModificacion = 0;
  let totalSinImpuestos = 0;
  let valorTotal = 0;

  if (infoNC) {
    fechaEmision = getText(infoNC, 'fechaEmision');
    rucComprador = getText(infoNC, 'identificacionComprador');
    razonSocialComprador = getText(infoNC, 'razonSocialComprador');
    numDocModificado = getText(infoNC, 'numDocModificado');
    fechaEmisionDocSustento = getText(infoNC, 'fechaEmisionDocSustento');
    motivoModificacion = getText(infoNC, 'motivo') || getText(infoNC, 'razonModificacion') || 'NA';
    valorModificacion = getNum(infoNC, 'valorModificacion');
    totalSinImpuestos = getNum(infoNC, 'totalSinImpuestos');
    valorTotal = getNum(infoNC, 'valorTotal') || getNum(infoNC, 'importeTotal') || valorModificacion || totalSinImpuestos;
  }

  const productos: SRICreditNoteProduct[] = [];
  const detalles = ncDoc.getElementsByTagName('detalle');
  for (let i = 0; i < detalles.length; i++) {
    const det = detalles[i];
    const codigoPrincipal = getText(det, 'codigoPrincipal');
    const codigoAuxiliar = getText(det, 'codigoAuxiliar');
    const descripcion = getText(det, 'descripcion');
    const cantidad = getNum(det, 'cantidad');
    const precioUnitario = getNum(det, 'precioUnitario');
    const descuento = getNum(det, 'descuento');
    const precioTotal = getNum(det, 'precioTotalSinImpuesto');

    let ivaPorcentaje = 0;
    let ivaValor = 0;
    const impuestos = det.getElementsByTagName('impuesto');
    if (impuestos.length > 0) {
      const imp = impuestos[0];
      const codPct = getText(imp, 'codigoPorcentaje');
      const tarifa = getNum(imp, 'tarifa');
      ivaValor = getNum(imp, 'valor');
      if (codPct === '4') ivaPorcentaje = 15;
      else if (codPct === '2') ivaPorcentaje = 12;
      else if (tarifa > 0) ivaPorcentaje = tarifa;
    }

    if (descripcion || codigoPrincipal) {
      productos.push({
        codigo_principal: codigoPrincipal,
        codigo_auxiliar: codigoAuxiliar,
        descripcion,
        cantidad,
        precio_unitario: precioUnitario,
        descuento,
        precio_total: precioTotal + ivaValor,
        iva_porcentaje: ivaPorcentaje,
        iva_valor: ivaValor,
      });
    }
  }

  return {
    ruc_emisor: ruc,
    razon_social_emisor: razonSocial,
    nombre_comercial_emisor: nombreComercial,
    numero_nota_credito: numeroNC,
    clave_acceso: claveAcceso,
    fecha_emision: parseFechaEcuador(fechaEmision),
    numero_autorizacion: claveAcceso,
    ruc_comprador: rucComprador,
    razon_social_comprador: razonSocialComprador,
    num_doc_modificado: numDocModificado,
    fecha_emision_doc_sustento: parseFechaEcuador(fechaEmisionDocSustento),
    motivo_modificacion: motivoModificacion,
    valor_modificacion: valorModificacion,
    subtotal_sin_impuestos: totalSinImpuestos,
    valor_total: valorTotal,
    productos,
    ambiente,
  };
}
