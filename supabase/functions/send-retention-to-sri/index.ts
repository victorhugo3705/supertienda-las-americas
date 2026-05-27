import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface SendRetentionData {
  invoice_number: string;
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

    const { invoice_number }: SendRetentionData = await req.json();

    if (!invoice_number) {
      return new Response(
        JSON.stringify({ error: 'invoice_number es requerido' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Obtener el XML de retención ya generado
    const { data: entries, error: entriesError } = await supabase
      .from('product_entries')
      .select('retention_xml, retention_clave_acceso, retention_numero')
      .eq('invoice_number', invoice_number)
      .not('retention_xml', 'is', null)
      .limit(1);

    if (entriesError || !entries || entries.length === 0) {
      return new Response(
        JSON.stringify({ error: 'No se encontró XML de retención. Genere el XML primero.' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const entry = entries[0];

    if (!entry.retention_xml) {
      return new Response(
        JSON.stringify({ error: 'Debe generar el XML de retención primero' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Obtener configuración SRI
    const { data: sriConfig, error: configError } = await supabase
      .from('sri_configuration')
      .select('ambiente, url_recepcion, url_autorizacion')
      .maybeSingle();

    if (configError || !sriConfig) {
      return new Response(
        JSON.stringify({ error: 'Configuración del SRI no encontrada' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const xmlBase64 = btoa(unescape(encodeURIComponent(entry.retention_xml)));

    const recepcionUrl = sriConfig.url_recepcion ||
      (sriConfig.ambiente === 'produccion'
        ? 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline'
        : 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline');

    const soapEnvelope = `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.recepcion">
  <soap:Body>
    <ec:validarComprobante>
      <xml>${xmlBase64}</xml>
    </ec:validarComprobante>
  </soap:Body>
</soap:Envelope>`;

    try {
      const recepcionResponse = await fetch(recepcionUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml;charset=UTF-8',
          'SOAPAction': 'validarComprobante',
        },
        body: soapEnvelope,
      });

      const recepcionText = await recepcionResponse.text();
      const estadoMatch = recepcionText.match(/<estado>(.*?)<\/estado>/);
      const estado = estadoMatch ? estadoMatch[1] : 'DEVUELTA';

      if (estado === 'RECIBIDA') {
        // Esperar y luego consultar autorización
        await new Promise(resolve => setTimeout(resolve, 3000));

        const autorizacionUrl = sriConfig.url_autorizacion ||
          (sriConfig.ambiente === 'produccion'
            ? 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline'
            : 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline');

        const autorizacionEnvelope = `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.autorizacion">
  <soap:Body>
    <ec:autorizacionComprobante>
      <claveAccesoComprobante>${entry.retention_clave_acceso}</claveAccesoComprobante>
    </ec:autorizacionComprobante>
  </soap:Body>
</soap:Envelope>`;

        const autorizacionResponse = await fetch(autorizacionUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'text/xml;charset=UTF-8',
            'SOAPAction': 'autorizacionComprobante',
          },
          body: autorizacionEnvelope,
        });

        const autorizacionText = await autorizacionResponse.text();
        const estadoAutMatch = autorizacionText.match(/<estado>(.*?)<\/estado>/);
        const estadoAutorizacion = estadoAutMatch ? estadoAutMatch[1] : 'NO AUTORIZADO';

        const numeroAutMatch = autorizacionText.match(/<numeroAutorizacion>(.*?)<\/numeroAutorizacion>/);
        const numeroAutorizacion = numeroAutMatch ? numeroAutMatch[1] : null;

        const fechaAutMatch = autorizacionText.match(/<fechaAutorizacion>(.*?)<\/fechaAutorizacion>/);
        const fechaAutorizacion = fechaAutMatch ? fechaAutMatch[1] : null;

        if (estadoAutorizacion === 'AUTORIZADO' && numeroAutorizacion) {
          await supabase
            .from('product_entries')
            .update({
              retention_sri_status: 'aprobado',
              retention_numero_autorizacion: numeroAutorizacion,
              retention_fecha_autorizacion: fechaAutorizacion || new Date().toISOString(),
              retention_xml_respuesta: autorizacionText,
            })
            .eq('invoice_number', invoice_number);

          return new Response(
            JSON.stringify({
              success: true,
              estado: 'aprobado',
              numero_autorizacion: numeroAutorizacion,
              fecha_autorizacion: fechaAutorizacion,
              message: 'Comprobante de retención autorizado por el SRI',
            }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        } else {
          const mensajesMatch = autorizacionText.match(/<mensaje>(.*?)<\/mensaje>/g);
          const mensajes = mensajesMatch
            ? mensajesMatch.map(m => m.replace(/<\/?mensaje>/g, '')).join(', ')
            : 'Error de autorización';

          await supabase
            .from('product_entries')
            .update({
              retention_sri_status: 'rechazado',
              retention_xml_respuesta: autorizacionText,
            })
            .eq('invoice_number', invoice_number);

          return new Response(
            JSON.stringify({
              success: false,
              estado: 'rechazado',
              message: 'Comprobante de retención rechazado por el SRI',
              error: mensajes,
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      } else {
        const mensajesMatch = recepcionText.match(/<mensaje>(.*?)<\/mensaje>/g);
        const mensajes = mensajesMatch
          ? mensajesMatch.map(m => m.replace(/<\/?mensaje>/g, '')).join(', ')
          : 'Comprobante devuelto por el SRI';

        await supabase
          .from('product_entries')
          .update({
            retention_sri_status: 'rechazado',
            retention_xml_respuesta: recepcionText,
          })
          .eq('invoice_number', invoice_number);

        return new Response(
          JSON.stringify({
            success: false,
            estado: 'devuelta',
            message: 'El SRI devolvió el comprobante con errores',
            error: mensajes,
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    } catch (sriError: unknown) {
      const msg = sriError instanceof Error ? sriError.message : String(sriError);
      await supabase
        .from('product_entries')
        .update({ retention_xml_respuesta: `Error de comunicación: ${msg}` })
        .eq('invoice_number', invoice_number);

      return new Response(
        JSON.stringify({
          success: false,
          error: 'Error de comunicación con el SRI',
          details: msg,
          message: 'Verifique su conexión y la configuración del SRI',
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return new Response(
      JSON.stringify({ error: 'Error al procesar la solicitud', details: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
