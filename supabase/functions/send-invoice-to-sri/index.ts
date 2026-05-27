import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface SendInvoiceData {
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

    const { invoice_id }: SendInvoiceData = await req.json();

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
      .select('*')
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

    if (!invoice.xml_generado) {
      return new Response(
        JSON.stringify({ error: 'Debe generar el XML primero' }),
        {
          status: 400,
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

    if (!sriConfig.certificado_digital || !sriConfig.clave_certificado) {
      return new Response(
        JSON.stringify({
          error: 'Certificado digital no configurado',
          message: 'Debe cargar el certificado digital (.p12) en la configuración del SRI'
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const xmlBase64 = btoa(unescape(encodeURIComponent(invoice.xml_generado)));

    const soapEnvelope = `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.recepcion">
  <soap:Body>
    <ec:validarComprobante>
      <xml>${xmlBase64}</xml>
    </ec:validarComprobante>
  </soap:Body>
</soap:Envelope>`;

    const recepcionUrl = sriConfig.url_recepcion ||
      (sriConfig.ambiente === 'produccion'
        ? 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline?wsdl'
        : 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline?wsdl');

    try {
      const recepcionResponse = await fetch(recepcionUrl.replace('?wsdl', ''), {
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
        const autorizacionUrl = sriConfig.url_autorizacion ||
          (sriConfig.ambiente === 'produccion'
            ? 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline?wsdl'
            : 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline?wsdl');

        const autorizacionEnvelope = `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.autorizacion">
  <soap:Body>
    <ec:autorizacionComprobante>
      <claveAccesoComprobante>${invoice.clave_acceso}</claveAccesoComprobante>
    </ec:autorizacionComprobante>
  </soap:Body>
</soap:Envelope>`;

        await new Promise(resolve => setTimeout(resolve, 3000));

        const autorizacionResponse = await fetch(autorizacionUrl.replace('?wsdl', ''), {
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
            .from('invoices')
            .update({
              estado: 'autorizada',
              numero_autorizacion: numeroAutorizacion,
              fecha_autorizacion: fechaAutorizacion || new Date().toISOString(),
              xml_respuesta_sri: autorizacionText,
              updated_at: new Date().toISOString(),
            })
            .eq('id', invoice_id);

          return new Response(
            JSON.stringify({
              success: true,
              estado: 'autorizada',
              numero_autorizacion: numeroAutorizacion,
              fecha_autorizacion: fechaAutorizacion,
              message: 'Factura autorizada por el SRI exitosamente',
            }),
            {
              status: 200,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
          );
        } else {
          const mensajesMatch = autorizacionText.match(/<mensaje>(.*?)<\/mensaje>/g);
          const mensajes = mensajesMatch ? mensajesMatch.map(m => m.replace(/<\/?mensaje>/g, '')).join(', ') : 'Error desconocido';

          await supabase
            .from('invoices')
            .update({
              estado: 'rechazada',
              mensaje_error: mensajes,
              xml_respuesta_sri: autorizacionText,
              updated_at: new Date().toISOString(),
            })
            .eq('id', invoice_id);

          return new Response(
            JSON.stringify({
              success: false,
              estado: 'rechazada',
              message: 'Factura rechazada por el SRI',
              error: mensajes,
            }),
            {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
          );
        }
      } else {
        const mensajesMatch = recepcionText.match(/<mensaje>(.*?)<\/mensaje>/g);
        const mensajes = mensajesMatch ? mensajesMatch.map(m => m.replace(/<\/?mensaje>/g, '')).join(', ') : 'Error desconocido';

        await supabase
          .from('invoices')
          .update({
            estado: 'error',
            mensaje_error: mensajes,
            xml_respuesta_sri: recepcionText,
            updated_at: new Date().toISOString(),
          })
          .eq('id', invoice_id);

        return new Response(
          JSON.stringify({
            success: false,
            estado: 'error',
            message: 'Error en la recepción del comprobante',
            error: mensajes,
          }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }
    } catch (sriError) {
      await supabase
        .from('invoices')
        .update({
          estado: 'error',
          mensaje_error: `Error de comunicación con el SRI: ${sriError.message}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', invoice_id);

      return new Response(
        JSON.stringify({
          success: false,
          error: 'Error de comunicación con el SRI',
          details: sriError.message,
          message: 'Verifique su conexión a internet y la configuración del SRI',
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }
  } catch (error) {
    console.error('Error sending invoice to SRI:', error);
    return new Response(
      JSON.stringify({
        error: 'Error al procesar la solicitud',
        details: error.message
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
