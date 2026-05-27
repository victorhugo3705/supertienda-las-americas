import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface LookupResult {
  barcode: string | null;
  productName: string | null;
  brand: string | null;
  candidates: { barcode: string; name: string; brand: string }[];
  foundBy: "barcode" | "name" | null;
}

async function lookupByBarcode(barcode: string): Promise<LookupResult> {
  const url = `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(barcode)}.json`;
  const res = await fetch(url, { headers: { "User-Agent": "SupertiendaApp/1.0" } });
  if (!res.ok) return { barcode: null, productName: null, brand: null, candidates: [], foundBy: null };
  const data = await res.json();
  if (data.status !== 1 || !data.product) return { barcode: null, productName: null, brand: null, candidates: [], foundBy: null };
  const p = data.product;
  const name = p.product_name_es || p.product_name || p.generic_name || null;
  const brand = p.brands || null;
  return {
    barcode,
    productName: name,
    brand,
    candidates: name ? [{ barcode, name, brand: brand || "" }] : [],
    foundBy: "barcode",
  };
}

async function lookupByName(productName: string): Promise<LookupResult> {
  const query = encodeURIComponent(productName.trim());
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${query}&search_simple=1&action=process&json=1&page_size=5&fields=code,product_name,product_name_es,brands`;
  const res = await fetch(url, { headers: { "User-Agent": "SupertiendaApp/1.0" } });
  if (!res.ok) return { barcode: null, productName: null, brand: null, candidates: [], foundBy: null };
  const data = await res.json();
  const products = (data.products || []).filter((p: any) => p.code && p.code.length >= 8);
  if (products.length === 0) return { barcode: null, productName: null, brand: null, candidates: [], foundBy: null };
  const candidates = products.slice(0, 5).map((p: any) => ({
    barcode: p.code,
    name: p.product_name_es || p.product_name || "",
    brand: p.brands || "",
  }));
  return {
    barcode: candidates[0].barcode,
    productName: candidates[0].name,
    brand: candidates[0].brand,
    candidates,
    foundBy: "name",
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { productName, barcode: inputBarcode } = body as { productName?: string; barcode?: string };

    let result: LookupResult = { barcode: null, productName: null, brand: null, candidates: [], foundBy: null };

    // Extract all numeric codes from barcode string (may be "13753, 7861038057342")
    const numericCodes = inputBarcode
      ? inputBarcode.split(/[,\s]+/).map((s: string) => s.trim()).filter((s: string) => /^\d{8,}$/.test(s))
      : [];

    // 1. Try each long barcode (EAN-13, EAN-8 etc) against Open Food Facts
    for (const code of numericCodes) {
      result = await lookupByBarcode(code);
      if (result.productName) break;
    }

    // 2. If not found by barcode, try by product name
    if (!result.productName && productName) {
      result = await lookupByName(productName);
    }

    // If found by barcode search but no productName, still return the barcode
    if (!result.barcode && numericCodes.length > 0) {
      result.barcode = numericCodes[numericCodes.length - 1]; // prefer longest barcode
    }

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: String(err), barcode: null, productName: null, brand: null, candidates: [], foundBy: null }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
