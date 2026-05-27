import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface CreditNoteData {
  credit_note_id: string;
  table: 'customer_credit_notes' | 'supplier_credit_notes';
}

function calcularDigitoVerificador(clave48: string): number {
  const coefficients = [2, 3, 4, 5, 6, 7];
  let sum = 0;
  for (let i = clave48.length - 1; i >= 0; i--) {
    const coeff = coefficients[(clave48.length - 1 - i) % 6];
    sum += parseInt(clave48[i]) * coeff;
  }
  const residuo = sum % 11;
  if (residuo === 0) return 0;
  if (residuo === 1) return 1;
  return 11 - residuo;
}

function generarClaveAcceso(
  fechaDDMMYYYY: string,
  ruc: string,
  ambiente: string,
  establecimiento: string,
  puntoEmision: string,
  secuencial: number,
  tipoEmision: string
): string {
  const tipoComprobante = '04'; // nota de crédito
  const rucParte = ruc.padStart(13, '0');
  const serieParte = `${establecimiento.padStart(3, '0')}${puntoEmision.padStart(3, '0')}`;
  const seqParte = String(secuencial).padStart(9, '0');
  const codigoNumerico = '12345678';
  const clave48 = `${fechaDDMMYYYY}${tipoComprobante}${rucParte}${ambiente}${serieParte}${seqParte}${codigoNumerico}${tipoEmision}`;
  const digito = calcularDigitoVerificador(clave48);
  return `${clave48}${digito}`;
}

function formatFechaDDMMYYYY(isoDate: string): string {
  // isoDate puede ser YYYY-MM-DD o ISO full
  const d = isoDate.split('T')[0].split('-');
  if (d.length === 3) return `${d[2].padStart(2,'0')}/${d[1].padStart(2,'0')}/${d[0]}`;
  return isoDate;
}

function escapeXml(str: string): string {
  return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { credit_note_id, table }: CreditNoteData = await req.json();

    if (!credit_note_id || !table) {
      return new Response(
        JSON.stringify({ error: 'credit_note_id y table son requeridos' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Obtener la nota de crédito
    const { data: note, error: noteError } = await supabase
      .from(table)
      .select('*')
      .eq('id', credit_note_id)
      .maybeSingle();

    if (noteError || !note) {
      return new Response(
        JSON.stringify({ error: 'Nota de crédito no encontrada' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Obtener configuración SRI
    const { data: sriConfig, error: configError } = await supabase
      .from('sri_configuration')
      .select('*')
      .maybeSingle();

    if (configError || !sriConfig) {
      return new Response(
        JSON.stringify({ error: 'Configure el RUC y datos del SRI en Administración → Configuración SRI' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const ambiente = sriConfig.ambiente === 'produccion' ? '2' : '1';
    const tipoEmision = sriConfig.tipo_emision === 'normal' ? '1' : '2';
    const establecimiento = (sriConfig.establecimiento || '001').padStart(3, '0');
    const puntoEmision = (sriConfig.punto_emision || '001').padStart(3, '0');

    // Secuencial: usar el guardado en la nota o incrementar el de sri_configuration
    let secuencial = note.secuencial_nota;
    if (!secuencial) {
      secuencial = (sriConfig.secuencial_nota_credito || 1);
    }
    const seqStr = String(secuencial).padStart(9, '0');

    // Fecha de emisión de la nota de crédito
    const fechaEmision = note.created_at ? note.created_at.split('T')[0] : new Date().toLocaleDateString('en-CA');
    const fechaDDMMYYYY = formatFechaDDMMYYYY(fechaEmision);

    const claveAcceso = generarClaveAcceso(fechaDDMMYYYY, sriConfig.ruc, ambiente, establecimiento, puntoEmision, secuencial, tipoEmision);

    // Datos del adquirente (cliente o proveedor)
    let adquirenteRuc = '';
    let adquirenteRazon = '';
    let tipoIdAdquirente = '05'; // 05=cédula por defecto

    if (table === 'customer_credit_notes') {
      adquirenteRuc = note.customer_identification || '9999999999';
      adquirenteRazon = note.customer_name || 'CONSUMIDOR FINAL';
      if (adquirenteRuc.length === 13) tipoIdAdquirente = '04';
      else if (adquirenteRuc.length === 10) tipoIdAdquirente = '05';
    } else {
      // supplier credit note — el proveedor es quien emite, nosotros somos el adquirente
      // Pero la nota la EMITE nuestro negocio hacia el proveedor (devolución de mercadería)
      adquirenteRuc = sriConfig.ruc; // En devolución a proveedor, la NC es hacia nosotros mismos o hacia el proveedor
      adquirenteRazon = note.supplier_name || 'PROVEEDOR';
      tipoIdAdquirente = '04';
    }

    // Factura de referencia (documento que se modifica)
    const numDocModificado = note.invoice_number || note.original_sale_id || 'SIN-REFERENCIA';
    const fechaDocSustento = fechaDDMMYYYY; // Si no hay fecha original disponible, usar la misma

    // Motivo de modificación
    const reasonMap: Record<string, string> = {
      return: 'Devolución de mercadería',
      exchange: 'Cambio de producto',
      partial_delivery: 'Entrega parcial',
      damaged: 'Mercadería en mal estado',
      other: 'Ajuste de precio / corrección',
    };
    const motivo = reasonMap[note.reason] || note.reason_description || 'Nota de crédito';

    // Total a modificar
    const valorModificacion = parseFloat(note.total_amount || '0').toFixed(2);

    // Items de la nota de crédito
    const items = note.items || [];
    let detallesXml = '';
    let subtotalSinImpuestos = 0;
    let totalIva = 0;

    if (Array.isArray(items) && items.length > 0) {
      for (const item of items) {
        const qty = parseFloat(item.quantity || item.qty || '1');
        const price = parseFloat(item.price || item.unit_price || item.sale_price || '0');
        const subtotal = qty * price;
        const hasIva = item.has_iva !== false;
        const ivaRate = hasIva ? 15 : 0; // Ecuador IVA 15% (2024+)
        const ivaAmount = hasIva ? subtotal * ivaRate / 100 : 0;
        subtotalSinImpuestos += subtotal;
        totalIva += ivaAmount;

        const impuestosDetalle = hasIva ? `
          <impuesto>
            <codigo>2</codigo>
            <codigoPorcentaje>4</codigoPorcentaje>
            <tarifa>${ivaRate}</tarifa>
            <baseImponible>${subtotal.toFixed(2)}</baseImponible>
            <valor>${ivaAmount.toFixed(2)}</valor>
          </impuesto>` : `
          <impuesto>
            <codigo>2</codigo>
            <codigoPorcentaje>0</codigoPorcentaje>
            <tarifa>0</tarifa>
            <baseImponible>${subtotal.toFixed(2)}</baseImponible>
            <valor>0.00</valor>
          </impuesto>`;

        detallesXml += `
    <detalle>
      <codigoInterno>${escapeXml(item.code || item.product_code || 'PROD')}</codigoInterno>
      <descripcion>${escapeXml(item.name || item.product_name || item.description || 'Producto')}</descripcion>
      <cantidad>${qty.toFixed(2)}</cantidad>
      <precioUnitario>${price.toFixed(6)}</precioUnitario>
      <descuento>0.00</descuento>
      <precioTotalSinImpuesto>${subtotal.toFixed(2)}</precioTotalSinImpuesto>
      <impuestos>${impuestosDetalle}
      </impuestos>
    </detalle>`;
      }
    } else {
      // Si no hay items detallados, crear un ítem genérico con el total
      const total = parseFloat(valorModificacion);
      // Asumir que el total incluye IVA 15%
      const baseConIva = total / 1.15;
      const ivaVal = total - baseConIva;
      subtotalSinImpuestos = baseConIva;
      totalIva = ivaVal;
      detallesXml = `
    <detalle>
      <codigoInterno>NC</codigoInterno>
      <descripcion>${escapeXml(motivo)}</descripcion>
      <cantidad>1.00</cantidad>
      <precioUnitario>${baseConIva.toFixed(6)}</precioUnitario>
      <descuento>0.00</descuento>
      <precioTotalSinImpuesto>${baseConIva.toFixed(2)}</precioTotalSinImpuesto>
      <impuestos>
        <impuesto>
          <codigo>2</codigo>
          <codigoPorcentaje>4</codigoPorcentaje>
          <tarifa>15</tarifa>
          <baseImponible>${baseConIva.toFixed(2)}</baseImponible>
          <valor>${ivaVal.toFixed(2)}</valor>
        </impuesto>
      </impuestos>
    </detalle>`;
    }

    const importeTotal = (subtotalSinImpuestos + totalIva).toFixed(2);

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<notaCredito id="comprobante" version="1.0.0">
  <infoTributaria>
    <ambiente>${ambiente}</ambiente>
    <tipoEmision>${tipoEmision}</tipoEmision>
    <razonSocial>${escapeXml(sriConfig.razon_social)}</razonSocial>
    <nombreComercial>${escapeXml(sriConfig.nombre_comercial || sriConfig.razon_social)}</nombreComercial>
    <ruc>${sriConfig.ruc}</ruc>
    <claveAcceso>${claveAcceso}</claveAcceso>
    <codDoc>04</codDoc>
    <estab>${establecimiento}</estab>
    <ptoEmi>${puntoEmision}</ptoEmi>
    <secuencial>${seqStr}</secuencial>
    <dirMatriz>${escapeXml(sriConfig.direccion_matriz || '')}</dirMatriz>
  </infoTributaria>
  <infoNotaCredito>
    <fechaEmision>${fechaDDMMYYYY}</fechaEmision>
    <dirEstablecimiento>${escapeXml(sriConfig.direccion_sucursal || sriConfig.direccion_matriz || '')}</dirEstablecimiento>
    <tipoIdentificacionComprador>${tipoIdAdquirente}</tipoIdentificacionComprador>
    <razonSocialComprador>${escapeXml(adquirenteRazon)}</razonSocialComprador>
    <identificacionComprador>${adquirenteRuc}</identificacionComprador>
    <obligadoContabilidad>${sriConfig.obligado_contabilidad ? 'SI' : 'NO'}</obligadoContabilidad>
    <codDocModificado>01</codDocModificado>
    <numDocModificado>${escapeXml(numDocModificado)}</numDocModificado>
    <fechaEmisionDocSustento>${fechaDocSustento}</fechaEmisionDocSustento>
    <totalSinImpuestos>${subtotalSinImpuestos.toFixed(2)}</totalSinImpuestos>
    <valorModificacion>${importeTotal}</valorModificacion>
    <motivo>${escapeXml(motivo)}</motivo>
    <impuestos>
      <impuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>4</codigoPorcentaje>
        <tarifa>15</tarifa>
        <baseImponible>${subtotalSinImpuestos.toFixed(2)}</baseImponible>
        <valor>${totalIva.toFixed(2)}</valor>
      </impuesto>
    </impuestos>
  </infoNotaCredito>
  <detalles>${detallesXml}
  </detalles>
  <infoAdicional>
    <campoAdicional nombre="N° Nota">${note.credit_note_number || ''}</campoAdicional>
    <campoAdicional nombre="Motivo">${escapeXml(motivo)}</campoAdicional>
  </infoAdicional>
</notaCredito>`;

    // Guardar XML y clave de acceso
    await supabase
      .from(table)
      .update({
        xml_generado: xml,
        clave_acceso: claveAcceso,
        secuencial_nota: secuencial,
        estado_sri: 'sin_procesar',
      })
      .eq('id', credit_note_id);

    // Incrementar secuencial en sri_configuration si es nuevo
    if (!note.secuencial_nota) {
      await supabase
        .from('sri_configuration')
        .update({ secuencial_nota_credito: secuencial + 1 } as any)
        .eq('ruc', sriConfig.ruc);
    }

    return new Response(
      JSON.stringify({
        success: true,
        xml,
        clave_acceso: claveAcceso,
        numero_nota: `${establecimiento}-${puntoEmision}-${seqStr}`,
        message: 'XML de nota de crédito generado correctamente',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return new Response(
      JSON.stringify({ error: 'Error al generar XML de nota de crédito', details: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
