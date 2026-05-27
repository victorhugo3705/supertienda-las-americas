import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface InvoiceData {
  invoice_id: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { invoice_id }: InvoiceData = await req.json();

    if (!invoice_id) {
      return new Response(
        JSON.stringify({ error: 'invoice_id es requerido' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const { data: invoice, error: invoiceError } = await supabase
      .from('invoices')
      .select(`
        *,
        invoice_items(*)
      `)
      .eq('id', invoice_id)
      .single();

    if (invoiceError || !invoice) {
      return new Response(
        JSON.stringify({ error: 'Factura no encontrada' }),
        {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const { data: sriConfig, error: configError } = await supabase
      .from('sri_configuration')
      .select('*')
      .single();

    if (configError || !sriConfig) {
      return new Response(
        JSON.stringify({ error: 'Configuración del SRI no encontrada' }),
        {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const fecha = new Date(invoice.fecha_emision);
    const fechaFormato = `${String(fecha.getDate()).padStart(2, '0')}/${String(fecha.getMonth() + 1).padStart(2, '0')}/${fecha.getFullYear()}`;

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<factura id="comprobante" version="1.0.0">
  <infoTributaria>
    <ambiente>${sriConfig.ambiente === 'produccion' ? '2' : '1'}</ambiente>
    <tipoEmision>${sriConfig.tipo_emision === 'normal' ? '1' : '2'}</tipoEmision>
    <razonSocial>${escapeXml(sriConfig.razon_social)}</razonSocial>
    <nombreComercial>${escapeXml(sriConfig.nombre_comercial || sriConfig.razon_social)}</nombreComercial>
    <ruc>${sriConfig.ruc}</ruc>
    <claveAcceso>${invoice.clave_acceso}</claveAcceso>
    <codDoc>01</codDoc>
    <estab>${invoice.establecimiento}</estab>
    <ptoEmi>${invoice.punto_emision}</ptoEmi>
    <secuencial>${invoice.secuencial.padStart(9, '0')}</secuencial>
    <dirMatriz>${escapeXml(sriConfig.direccion_matriz)}</dirMatriz>
  </infoTributaria>
  <infoFactura>
    <fechaEmision>${fechaFormato}</fechaEmision>
    <dirEstablecimiento>${escapeXml(sriConfig.direccion_sucursal || sriConfig.direccion_matriz)}</dirEstablecimiento>
    ${sriConfig.contribuyente_especial ? `<contribuyenteEspecial>${sriConfig.contribuyente_especial}</contribuyenteEspecial>` : ''}
    <obligadoContabilidad>${sriConfig.obligado_contabilidad ? 'SI' : 'NO'}</obligadoContabilidad>
    <tipoIdentificacionComprador>${getTipoIdentificacion(invoice.customer_identificacion)}</tipoIdentificacionComprador>
    <razonSocialComprador>${escapeXml(invoice.customer_razon_social)}</razonSocialComprador>
    <identificacionComprador>${invoice.customer_identificacion}</identificacionComprador>
    ${invoice.customer_direccion ? `<direccionComprador>${escapeXml(invoice.customer_direccion)}</direccionComprador>` : ''}
    <totalSinImpuestos>${invoice.subtotal_sin_impuestos.toFixed(2)}</totalSinImpuestos>
    <totalDescuento>${invoice.total_descuento.toFixed(2)}</totalDescuento>
    <totalConImpuestos>
      ${invoice.subtotal_iva_0 > 0 ? `<totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>0</codigoPorcentaje>
        <baseImponible>${invoice.subtotal_iva_0.toFixed(2)}</baseImponible>
        <valor>0.00</valor>
      </totalImpuesto>` : ''}
      ${invoice.subtotal_iva > 0 ? `<totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>${invoice.invoice_items[0]?.codigo_porcentaje || '2'}</codigoPorcentaje>
        <baseImponible>${invoice.subtotal_iva.toFixed(2)}</baseImponible>
        <valor>${invoice.iva_12.toFixed(2)}</valor>
      </totalImpuesto>` : ''}
    </totalConImpuestos>
    <propina>${invoice.propina.toFixed(2)}</propina>
    <importeTotal>${invoice.importe_total.toFixed(2)}</importeTotal>
    <moneda>DOLAR</moneda>
  </infoFactura>
  <detalles>
    ${invoice.invoice_items.map((item: any) => `<detalle>
      <codigoPrincipal>${escapeXml(item.codigo_principal)}</codigoPrincipal>
      ${item.codigo_auxiliar ? `<codigoAuxiliar>${escapeXml(item.codigo_auxiliar)}</codigoAuxiliar>` : ''}
      <descripcion>${escapeXml(item.descripcion)}</descripcion>
      <cantidad>${item.cantidad.toFixed(2)}</cantidad>
      <precioUnitario>${item.precio_unitario.toFixed(6)}</precioUnitario>
      <descuento>${item.descuento.toFixed(2)}</descuento>
      <precioTotalSinImpuesto>${item.precio_total_sin_impuesto.toFixed(2)}</precioTotalSinImpuesto>
      <impuestos>
        <impuesto>
          <codigo>${item.codigo_impuesto}</codigo>
          <codigoPorcentaje>${item.codigo_porcentaje}</codigoPorcentaje>
          <tarifa>${item.tarifa.toFixed(2)}</tarifa>
          <baseImponible>${item.base_imponible.toFixed(2)}</baseImponible>
          <valor>${item.valor_impuesto.toFixed(2)}</valor>
        </impuesto>
      </impuestos>
    </detalle>`).join('\n    ')}
  </detalles>
  <infoAdicional>
    ${invoice.customer_email ? `<campoAdicional nombre="Email">${escapeXml(invoice.customer_email)}</campoAdicional>` : ''}
    ${invoice.customer_telefono ? `<campoAdicional nombre="Teléfono">${escapeXml(invoice.customer_telefono)}</campoAdicional>` : ''}
  </infoAdicional>
</factura>`;

    await supabase
      .from('invoices')
      .update({
        xml_generado: xml,
        updated_at: new Date().toISOString(),
      })
      .eq('id', invoice_id);

    return new Response(
      JSON.stringify({
        success: true,
        xml,
        message: 'XML generado exitosamente. Nota: La firma digital debe realizarse con el certificado .p12'
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('Error generating XML:', error);
    return new Response(
      JSON.stringify({ error: 'Error al generar el XML', details: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});

function escapeXml(unsafe: string): string {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getTipoIdentificacion(identificacion: string): string {
  const len = identificacion.length;
  if (len === 10) return '05';
  if (len === 13) return '04';
  return '06';
}
