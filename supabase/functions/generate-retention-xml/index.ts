import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface RetentionData {
  invoice_number: string;
}

// Porcentaje canónico por código — tabla vigente desde marzo 2026
const PCT_CANONICO: Record<string, number> = {
  '303': 10, '303A': 5,
  '304': 10, '304A': 10, '304B': 10, '304C': 10, '304D': 10, '304E': 10,
  '307': 3,
  '308': 10,
  '309': 3,
  '310': 1,
  '311': 3,
  '312': 2, '312A': 1, '312C': 1.75,
  '314A': 10, '314B': 10, '314C': 10, '314D': 10,
  '319': 2,
  '320': 10, '320CE': 1,
  '322': 2,
  '323': 3, '323A': 3, '323E': 3, '323Q': 3,
  '325': 25,
  '332': 0, '332B': 0,
  '343': 1, '343A': 2, '343B': 2, '343C': 2,
  '3440': 3, '344A': 2, '344B': 2,
};

// Resuelve el porcentaje a usar: usa el guardado si es coherente, si no usa el canónico
function resolverPorcentaje(codigo: string, pctGuardado: number): number {
  if (codigo in PCT_CANONICO) {
    const canon = PCT_CANONICO[codigo];
    // Si el guardado difiere más de 0.5% del canónico, usa el canónico
    if (pctGuardado <= 0 || Math.abs(pctGuardado - canon) > 0.5) return canon;
  }
  return pctGuardado > 0 ? pctGuardado : 0;
}

// Recalcula el valor de retención si está en 0 pero hay base y código
function resolverValor(codigo: string, pct: number, base: number, valorGuardado: number): number {
  if (valorGuardado > 0) return valorGuardado;
  if (base > 0 && pct > 0) return Math.round(base * pct / 100 * 100) / 100;
  return 0;
}

// Calcula el dígito verificador módulo 11 para la clave de acceso SRI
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

// Genera la clave de acceso de 49 dígitos para comprobante de retención (tipo 07)
function generarClaveAcceso(
  fechaEmision: string, // DD/MM/YYYY
  ruc: string,
  ambiente: string,
  establecimiento: string,
  puntoEmision: string,
  secuencial: string,
  tipoEmision: string
): string {
  const partesFecha = fechaEmision.split('/');
  const dd = partesFecha[0].padStart(2, '0');
  const mm = partesFecha[1].padStart(2, '0');
  const aaaa = partesFecha[2];
  const fechaParte = `${dd}${mm}${aaaa}`;
  const tipoComprobante = '07';
  const rucParte = ruc.padStart(13, '0');
  const serieParte = `${establecimiento.padStart(3, '0')}${puntoEmision.padStart(3, '0')}`;
  const secuencialParte = secuencial.padStart(9, '0');
  const codigoNumerico = '12345678';
  const clave48 = `${fechaParte}${tipoComprobante}${rucParte}${ambiente}${serieParte}${secuencialParte}${codigoNumerico}${tipoEmision}`;
  const digito = calcularDigitoVerificador(clave48);
  return `${clave48}${digito}`;
}

function esc(s: string): string {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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

    const { invoice_number }: RetentionData = await req.json();

    if (!invoice_number) {
      return new Response(
        JSON.stringify({ error: 'invoice_number es requerido' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Buscar retención primero en product_entries, luego en expenses
    let entry: Record<string, any> | null = null;
    let sourceTable: 'product_entries' | 'expenses' = 'product_entries';

    const { data: entries } = await supabase
      .from('product_entries')
      .select('*')
      .eq('invoice_number', invoice_number)
      .not('retention_calculated', 'is', null)
      .limit(1);

    if (entries && entries.length > 0 && entries[0].retention_calculated) {
      entry = entries[0];
    } else {
      // Buscar en expenses
      const { data: exps } = await supabase
        .from('expenses')
        .select('*')
        .eq('invoice_number', invoice_number)
        .not('retention_calculated', 'is', null)
        .limit(1);

      if (exps && exps.length > 0 && exps[0].retention_calculated) {
        entry = exps[0];
        sourceTable = 'expenses';
        // Normalizar campos de expenses al mismo formato que product_entries
        entry.entry_date = entry.entry_date || entry.date;
        entry.supplier = entry.supplier || entry.supplier_name;
      }
    }

    if (!entry) {
      return new Response(
        JSON.stringify({ error: 'No se encontró retención calculada para esta factura. Calcule y guarde la retención primero.' }),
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
        JSON.stringify({ error: 'Configuración del SRI no encontrada. Configure el RUC y datos fiscales.' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Obtener datos del proveedor
    let supplierRuc = entry.supplier_ruc || '';
    let supplierRazonSocial = entry.supplier || '';

    if (entry.supplier_id) {
      const { data: supplier } = await supabase
        .from('suppliers')
        .select('ruc, name')
        .eq('id', entry.supplier_id)
        .maybeSingle();
      if (supplier) {
        supplierRuc = supplier.ruc || supplierRuc;
        supplierRazonSocial = supplier.name || supplierRazonSocial;
      }
    }

    if (!supplierRuc) supplierRuc = '9999999999999';

    // Parsear número de retención: EST-PTO-SECUENCIAL
    const retNumParts = (entry.retention_numero || '001-001-000000001').split('-');
    const estRet = retNumParts[0]?.padStart(3, '0') || '001';
    const ptoRet = retNumParts[1]?.padStart(3, '0') || '001';
    const seqRet = retNumParts[2]?.padStart(9, '0') || '000000001';
    const seqNum = parseInt(retNumParts[2] || '1');

    // Formatear fecha de emisión de la retención
    const fechaRet = entry.retention_fecha_emision || new Date().toLocaleDateString('en-CA');
    const fechaPartes = fechaRet.split('-');
    let fechaFormato = fechaRet;
    if (fechaPartes.length === 3) {
      fechaFormato = `${fechaPartes[2]}/${fechaPartes[1]}/${fechaPartes[0]}`;
    }

    // Formatear fecha de la factura del proveedor
    const fechaFactura = entry.entry_date || entry.date || new Date().toLocaleDateString('en-CA');
    const fechaFactPartes = fechaFactura.split('-');
    let fechaFactFormato = fechaFactura;
    if (fechaFactPartes.length === 3) {
      fechaFactFormato = `${fechaFactPartes[2]}/${fechaFactPartes[1]}/${fechaFactPartes[0]}`;
    }

    const ambiente = sriConfig.ambiente === 'produccion' ? '2' : '1';
    const tipoEmision = sriConfig.tipo_emision === 'normal' ? '1' : '2';
    const establecimiento = (sriConfig.establecimiento || '001').padStart(3, '0');
    const puntoEmision = (sriConfig.punto_emision || '001').padStart(3, '0');

    const claveAcceso = generarClaveAcceso(
      fechaFormato,
      sriConfig.ruc,
      ambiente,
      establecimiento,
      puntoEmision,
      seqNum.toString(),
      tipoEmision
    );

    const tipoIdSujeto = supplierRuc.length === 13 ? '04' : supplierRuc.length === 10 ? '05' : '04';

    // Construir impuestos retenidos con recálculo automático si valor = 0
    const impuestosRetenidos: string[] = [];
    const baseGravada = parseFloat(entry.retention_base_gravada || '0');

    // Línea 1 retención renta
    const cod1 = entry.retention_renta_codigo || '';
    if (cod1) {
      const pct1 = resolverPorcentaje(cod1, parseFloat(entry.retention_renta_porcentaje || '0'));
      const val1 = resolverValor(cod1, pct1, baseGravada, parseFloat(entry.retention_renta_valor || '0'));
      if (val1 > 0 || pct1 > 0) {
        impuestosRetenidos.push(`
      <impuestoRetenido>
        <codigo>1</codigo>
        <codigoRetencion>${cod1}</codigoRetencion>
        <baseImponible>${baseGravada.toFixed(2)}</baseImponible>
        <porcentajeRetener>${pct1}</porcentajeRetener>
        <valorRetenido>${val1.toFixed(2)}</valorRetenido>
        <codDocSustento>01</codDocSustento>
        <numDocSustento>${invoice_number}</numDocSustento>
        <fechaEmisionDocSustento>${fechaFactFormato}</fechaEmisionDocSustento>
      </impuestoRetenido>`);
      }
    }

    // Línea 2 retención renta (facturas con doble código, ej: 312 + 312A)
    const cod2 = entry.retention_renta2_codigo || '';
    if (cod2) {
      const base2 = parseFloat(entry.retention_renta2_base || entry.retention_base_gravada || '0');
      const pct2 = resolverPorcentaje(cod2, parseFloat(entry.retention_renta2_porcentaje || '0'));
      const val2 = resolverValor(cod2, pct2, base2, parseFloat(entry.retention_renta2_valor || '0'));
      if (val2 > 0 || pct2 > 0) {
        impuestosRetenidos.push(`
      <impuestoRetenido>
        <codigo>1</codigo>
        <codigoRetencion>${cod2}</codigoRetencion>
        <baseImponible>${base2.toFixed(2)}</baseImponible>
        <porcentajeRetener>${pct2}</porcentajeRetener>
        <valorRetenido>${val2.toFixed(2)}</valorRetenido>
        <codDocSustento>01</codDocSustento>
        <numDocSustento>${invoice_number}</numDocSustento>
        <fechaEmisionDocSustento>${fechaFactFormato}</fechaEmisionDocSustento>
      </impuestoRetenido>`);
      }
    }

    // Retención IVA
    const ivaVal = parseFloat(entry.retention_iva_valor || '0');
    const ivaPct = parseFloat(entry.retention_iva_porcentaje || '0');
    if (ivaVal > 0) {
      const ivaBase = parseFloat(entry.retention_base_iva || entry.retention_base_gravada || '0');
      const ivaCodeRet = ivaPct === 100 ? '725' : ivaPct === 70 ? '723' : ivaPct === 30 ? '721' : ivaPct === 20 ? '720' : ivaPct === 10 ? '719' : '721';
      impuestosRetenidos.push(`
      <impuestoRetenido>
        <codigo>2</codigo>
        <codigoRetencion>${ivaCodeRet}</codigoRetencion>
        <baseImponible>${ivaBase.toFixed(2)}</baseImponible>
        <porcentajeRetener>${ivaPct}</porcentajeRetener>
        <valorRetenido>${ivaVal.toFixed(2)}</valorRetenido>
        <codDocSustento>01</codDocSustento>
        <numDocSustento>${invoice_number}</numDocSustento>
        <fechaEmisionDocSustento>${fechaFactFormato}</fechaEmisionDocSustento>
      </impuestoRetenido>`);
    }

    if (impuestosRetenidos.length === 0) {
      return new Response(
        JSON.stringify({
          error: 'No hay impuestos retenidos para generar el XML. La retención debe tener al menos un código con porcentaje > 0 y base imponible > 0.',
          detalle: `Código renta: "${cod1}" | Base gravada: ${baseGravada} | Porcentaje guardado: ${entry.retention_renta_porcentaje} | Valor guardado: ${entry.retention_renta_valor}`
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<comprobanteRetencion id="comprobante" version="1.0.0">
  <infoTributaria>
    <ambiente>${ambiente}</ambiente>
    <tipoEmision>${tipoEmision}</tipoEmision>
    <razonSocial>${esc(sriConfig.razon_social || '')}</razonSocial>
    <nombreComercial>${esc(sriConfig.nombre_comercial || sriConfig.razon_social || '')}</nombreComercial>
    <ruc>${sriConfig.ruc}</ruc>
    <claveAcceso>${claveAcceso}</claveAcceso>
    <codDoc>07</codDoc>
    <estab>${establecimiento}</estab>
    <ptoEmi>${puntoEmision}</ptoEmi>
    <secuencial>${seqRet}</secuencial>
    <dirMatriz>${esc(sriConfig.direccion_matriz || '')}</dirMatriz>
  </infoTributaria>
  <infoCompRetencion>
    <fechaEmision>${fechaFormato}</fechaEmision>
    <dirEstablecimiento>${esc(sriConfig.direccion_sucursal || sriConfig.direccion_matriz || '')}</dirEstablecimiento>
    <obligadoContabilidad>${sriConfig.obligado_contabilidad ? 'SI' : 'NO'}</obligadoContabilidad>
    <tipoIdentificacionSujetoRetenido>${tipoIdSujeto}</tipoIdentificacionSujetoRetenido>
    <razonSocialSujetoRetenido>${esc(supplierRazonSocial)}</razonSocialSujetoRetenido>
    <identificacionSujetoRetenido>${supplierRuc}</identificacionSujetoRetenido>
    <periodoFiscal>${fechaPartes.length === 3 ? `${fechaPartes[1]}/${fechaPartes[0]}` : new Date().toLocaleDateString('en-CA').substring(0, 7).replace('-', '/')}</periodoFiscal>
  </infoCompRetencion>
  <impuestos>${impuestosRetenidos.join('')}
  </impuestos>
  <infoAdicional>
    <campoAdicional nombre="Factura proveedor">${invoice_number}</campoAdicional>
    <campoAdicional nombre="Proveedor">${esc(supplierRazonSocial).substring(0, 50)}</campoAdicional>
  </infoAdicional>
</comprobanteRetencion>`;

    // Guardar XML y clave de acceso
    if (sourceTable === 'product_entries') {
      await supabase
        .from('product_entries')
        .update({
          retention_xml: xml,
          retention_clave_acceso: claveAcceso,
          retention_sri_status: 'sin_procesar',
        })
        .eq('invoice_number', invoice_number);
    } else {
      await supabase
        .from('expenses')
        .update({
          retention_xml: xml,
          retention_clave_acceso: claveAcceso,
          retention_sri_status: 'sin_procesar',
        })
        .eq('invoice_number', invoice_number);
    }

    return new Response(
      JSON.stringify({
        success: true,
        xml,
        clave_acceso: claveAcceso,
        numero_retencion: `${establecimiento}-${puntoEmision}-${seqRet}`,
        message: 'XML de retención generado correctamente',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return new Response(
      JSON.stringify({ error: 'Error al generar XML de retención', details: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
