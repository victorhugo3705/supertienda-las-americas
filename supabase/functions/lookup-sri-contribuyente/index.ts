import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

// Validate Ecuadorian cedula using Luhn-like algorithm
function validateCedula(cedula: string): boolean {
  if (cedula.length !== 10) return false;
  const provincia = parseInt(cedula.substring(0, 2));
  if (provincia < 1 || provincia > 24) return false;
  const tercerDigito = parseInt(cedula[2]);
  if (tercerDigito >= 6) return false;

  const coeficientes = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let suma = 0;
  for (let i = 0; i < 9; i++) {
    let val = parseInt(cedula[i]) * coeficientes[i];
    if (val >= 10) val -= 9;
    suma += val;
  }
  const digitoVerificador = suma % 10 === 0 ? 0 : 10 - (suma % 10);
  return digitoVerificador === parseInt(cedula[9]);
}

// Validate RUC (13 digits): first 10 must be valid cedula or society rules, last 3 = "001"
function validateRuc(ruc: string): boolean {
  if (ruc.length !== 13) return false;
  if (!ruc.endsWith("001")) return false;
  const base = ruc.substring(0, 10);
  const tercerDigito = parseInt(ruc[2]);
  if (tercerDigito < 6) {
    return validateCedula(base);
  }
  // Societies (tercerDigito === 6) or public entities (tercerDigito === 9)
  return tercerDigito === 6 || tercerDigito === 9;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const identificacion = (url.searchParams.get("identificacion") || "").trim().replace(/\s/g, "");

    if (!identificacion) {
      return new Response(
        JSON.stringify({ error: "Identificacion requerida" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const len = identificacion.length;

    // Validate format first
    if (len === 10) {
      if (!validateCedula(identificacion)) {
        return new Response(
          JSON.stringify({ error: "Cedula invalida. Verifique el numero ingresado." }),
          { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    } else if (len === 13) {
      if (!validateRuc(identificacion)) {
        return new Response(
          JSON.stringify({ error: "RUC invalido. Verifique el numero ingresado." }),
          { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    } else {
      return new Response(
        JSON.stringify({ error: "Numero de identificacion incompleto. Debe tener 10 digitos (cedula) o 13 digitos (RUC)." }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let razonSocial = "";
    let direccion = "";
    let estado = "";
    let tipoContribuyente = "";

    if (len === 13) {
      // RUC lookup
      const sriUrl = `https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/ConsolidadoContribuyente/obtenerPorNumerosRuc?ruc=${identificacion}`;
      const resp = await fetch(sriUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept": "application/json",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (resp.ok) {
        const data = await resp.json();
        const contribuyente = Array.isArray(data) ? data[0] : data;
        if (contribuyente) {
          razonSocial = contribuyente.razonSocial || contribuyente.nombreComercial || "";
          estado = contribuyente.estadoContribuyente || "";
          tipoContribuyente = contribuyente.claseContribuyente || "";
          // Try to get address from establishments
          const estUrl = `https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/Establecimiento/consultarPorNumeroRuc?numeroRuc=${identificacion}`;
          const estResp = await fetch(estUrl, {
            headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" },
            signal: AbortSignal.timeout(5000),
          }).catch(() => null);
          if (estResp && estResp.ok) {
            const estData = await estResp.json().catch(() => null);
            if (Array.isArray(estData) && estData[0]) {
              direccion = estData[0].direccionCompleta || "";
            }
          }
        }
      } else if (resp.status === 404 || resp.status === 204) {
        return new Response(
          JSON.stringify({ error: "RUC no encontrado en el SRI. Verifique el numero." }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    } else {
      // Cedula lookup via Registro Civil / SRI
      const sriUrl = `https://srienlinea.sri.gob.ec/sri-registro-civil-servicio-internet/rest/DatosRegistroCivil/obtenerPorNumeroIdentificacion?numeroIdentificacion=${identificacion}`;
      const resp = await fetch(sriUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept": "application/json",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (resp.ok) {
        const data = await resp.json();
        if (data) {
          const nombres = data.nombreCompleto || [data.nombres, data.apellidos].filter(Boolean).join(" ");
          razonSocial = nombres;
        }
      } else if (resp.status === 404 || resp.status === 204) {
        return new Response(
          JSON.stringify({ error: "Cedula no encontrada en el Registro Civil. Verifique el numero." }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    if (!razonSocial) {
      return new Response(
        JSON.stringify({ error: "No se encontraron datos para esta identificacion en el SRI." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        identificacion,
        razonSocial,
        direccion,
        estado,
        tipoContribuyente,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      return new Response(
        JSON.stringify({ error: "El SRI no respondio a tiempo. Intente de nuevo." }),
        { status: 504, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({ error: "Error al consultar el SRI: " + (err.message || "error desconocido") }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
