import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface SendCreditNoteData {
  credit_note_id: string;
  table: 'customer_credit_notes' | 'supplier_credit_notes';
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

    const { credit_note_id, table }: SendCreditNoteData = await req.json();

    if (!credit_note_id || !table) {
      return new Response(
        JSON.stringify({ error: 'credit_note_id y table son requeridos' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: note, error: noteError } = await supabase
      .from(table)
      .select('xml_generado, clave_acceso, credit_note_number')
      .eq('id', credit_note_id)
      .maybeSingle();

    if (noteError || !note) {
      return new Response(
        JSON.stringify({ error: 'Nota de crédito no encontrada' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!note.xml_generado) {
      return new Response(
        JSON.stringify({ error: 'Debe generar el XML primero antes de enviar al SRI' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: sriConfig } = await supabase
      .from('sri_configuration')
      .select('ambiente, url_recepcion, url_autorizacion')
      .maybeSingle();

    const recepcionUrl = sriConfig?.url_recepcion ||
      (sriConfig?.ambiente === 'produccion'
        ? 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline'
        : 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline');

    const xmlBase64 = btoa(unescape(encodeURIComponent(note.xml_generado)));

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
        headers: { 'Content-Type': 'text/xml;charset=UTF-8', 'SOAPAction': 'validarComprobante' },
        body: soapEnvelope,
      });

      const recepcionText = await recepcionResponse.text();
      const estadoMatch = recepcionText.match(/<estado>(.*?)<\/estado>/);
      const estado = estadoMatch ? estadoMatch[1] : 'DEVUELTA';

      if (estado === 'RECIBIDA') {
        await new Promise(resolve => setTimeout(resolve, 3000));

        const autorizacionUrl = sriConfig?.url_autorizacion ||
          (sriConfig?.ambiente === 'produccion'
            ? 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline'
            : 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline');

        const autEnvelope = `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.autorizacion">
  <soap:Body>
    <ec:autorizacionComprobante>
      <claveAccesoComprobante>${note.clave_acceso}</claveAccesoComprobante>
    </ec:autorizacionComprobante>
  </soap:Body>
</soap:Envelope>`;

        const autResponse = await fetch(autorizacionUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/xml;charset=UTF-8', 'SOAPAction': 'autorizacionComprobante' },
          body: autEnvelope,
        });

        const autText = await autResponse.text();
        const estadoAut = (autText.match(/<estado>(.*?)<\/estado>/) || [])[1] || 'NO AUTORIZADO';
        const numeroAut = (autText.match(/<numeroAutorizacion>(.*?)<\/numeroAutorizacion>/) || [])[1] || null;
        const fechaAut = (autText.match(/<fechaAutorizacion>(.*?)<\/fechaAutorizacion>/) || [])[1] || null;

        if (estadoAut === 'AUTORIZADO' && numeroAut) {
          await supabase.from(table).update({
            estado_sri: 'aprobado',
            numero_autorizacion: numeroAut,
            fecha_autorizacion: fechaAut || new Date().toISOString(),
            xml_respuesta_sri: autText,
          }).eq('id', credit_note_id);

          return new Response(JSON.stringify({
            success: true,
            estado: 'aprobado',
            numero_autorizacion: numeroAut,
            fecha_autorizacion: fechaAut,
            message: 'Nota de crédito autorizada por el SRI',
          }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        } else {
          const mensajes = (autText.match(/<mensaje>(.*?)<\/mensaje>/g) || [])
            .map((m: string) => m.replace(/<\/?mensaje>/g, '')).join(', ') || 'Error de autorización';

          await supabase.from(table).update({
            estado_sri: 'rechazado',
            xml_respuesta_sri: autText,
          }).eq('id', credit_note_id);

          return new Response(JSON.stringify({
            success: false,
            estado: 'rechazado',
            message: 'Nota de crédito rechazada por el SRI',
            error: mensajes,
          }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }
      } else {
        const mensajes = (recepcionText.match(/<mensaje>(.*?)<\/mensaje>/g) || [])
          .map((m: string) => m.replace(/<\/?mensaje>/g, '')).join(', ') || 'Comprobante devuelto';

        await supabase.from(table).update({
          estado_sri: 'rechazado',
          xml_respuesta_sri: recepcionText,
        }).eq('id', credit_note_id);

        return new Response(JSON.stringify({
          success: false,
          estado: 'devuelta',
          message: 'El SRI devolvió el comprobante con errores',
          error: mensajes,
        }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    } catch (sriError: unknown) {
      const msg = sriError instanceof Error ? sriError.message : String(sriError);
      await supabase.from(table).update({ xml_respuesta_sri: `Error: ${msg}` }).eq('id', credit_note_id);
      return new Response(JSON.stringify({
        success: false,
        error: 'Error de comunicación con el SRI',
        details: msg,
      }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return new Response(
      JSON.stringify({ error: 'Error al procesar la solicitud', details: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
