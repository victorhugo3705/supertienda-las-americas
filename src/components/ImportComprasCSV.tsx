import { useState, useRef } from 'react';
import { Upload, CheckCircle, XCircle, AlertCircle, Download, FileText, X } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface CompraRow {
  numero: string;
  comprobante: string;
  fecha: string;
  ciruc: string;
  formapago: string;
  razon: string;
  total: number;
  retencion: number;
  sconiva: number; // subtotal con IVA (base gravada 12/15%)
  ssiniva: number; // subtotal sin IVA (base 0%)
  subtotal: number;
  valordescuento: number;
  subtotal1: number;
  valoriva: number;
  subtotal2: number;
  masotros: number;
  anulado: string;
  // Microsam-specific fields
  autorizacion?: string;
  tipoComp?: string;
  nroRetencion?: string;
  totalRet?: number;
  retRenta?: number;
  codigos?: string;
  retIva?: number;
  retIva30?: number;
  retIva70?: number;
  retIva100?: number;
  aplicaA?: string;
  autorizacionRet?: string;
  tc?: string;
  isMicrosam?: boolean;
  // docModificado fields for notas de crédito (TComp 04)
  codDocModificado?: string;
  estabDocModificado?: string;
  ptoEmiDocModificado?: string;
  secDocModificado?: string;
  autDocModificado?: string;
}

interface RetencionesCsvRow {
  numero: string;
  nretencion: string;
  fecharegistro: string;
  comprobante: string; // numero factura
  baseimponible: number;
  baseimpgrav: number;
  montoiva: number;
  valrettotal: number;
  idprov: string;
  razon: string;
  tipo: string;
}

interface ImportResult {
  success: number;
  errors: { row: number; error: string; data: any }[];
  duplicates: number;
}

interface ImportProgress {
  current: number;
  total: number;
  currentInvoice: string;
}

interface Props {
  onClose: () => void;
  onImported: () => void;
}

function parseNumber(val: string): number {
  if (!val || val.trim() === '') return 0;
  return parseFloat(val.replace(/,/g, '').trim()) || 0;
}

function parseDateEC(val: string): string {
  if (!val || !val.trim()) return new Date().toISOString().slice(0, 10);
  const months: Record<string, string> = {
    ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06',
    jul: '07', ago: '08', sep: '09', oct: '10', nov: '11', dic: '12',
  };
  // Format: "31/mar/2026 20:38" or "31/mar/2026" or "2026-03-31"
  const clean = val.trim().split(' ')[0];
  // Already ISO format
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const parts = clean.split('/');
  if (parts.length !== 3) return new Date().toISOString().slice(0, 10);
  // Could be dd/mm/yyyy or dd/mon/yyyy
  const day = parts[0].padStart(2, '0');
  let month: string;
  let year: string;
  if (/^\d+$/.test(parts[1])) {
    // Numeric month: dd/mm/yyyy
    month = parts[1].padStart(2, '0');
    year = parts[2];
  } else {
    // Text month: dd/mon/yyyy
    month = months[parts[1].toLowerCase()] || parts[1].padStart(2, '0');
    year = parts[2];
  }
  const dayN = parseInt(day, 10);
  const monthN = parseInt(month, 10);
  const yearN = parseInt(year, 10);
  if (dayN < 1 || dayN > 31 || monthN < 1 || monthN > 12 || yearN < 2000 || yearN > 2100) {
    return new Date().toISOString().slice(0, 10);
  }
  return `${year}-${month}-${day}`;
}

function splitCsvLine(line: string): string[] {
  // Handles both "a","b","c" and a,b,c formats, including fields with commas inside quotes
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function isMicrosamFormat(header: string[]): boolean {
  // Microsam has "Fecha E", "Fecha R", "RUC", "Proveedor/Referencia", "Comprobante(s)", "TComp."
  const h = header.map(x => x.toUpperCase());
  return h.some(x => x.includes('FECHA E') || x.includes('PROVEEDOR/REFERENCIA') || x.includes('TCOMP') || x.includes('NO.RETEN'));
}

function parseComprasCSV(text: string): CompraRow[] {
  const lines = text.split('\n').filter(l => l.trim());
  if (lines.length < 2) return [];

  const header = splitCsvLine(lines[0]).map(h => h.trim());
  const headerUpper = header.map(h => h.toUpperCase());

  // ── Microsam format detection ─────────────────────────────────────────────
  if (isMicrosamFormat(header)) {
    const idx = (name: string) => headerUpper.findIndex(h => h === name || h.includes(name));

    const i_num     = idx('#');
    const i_fechaE  = headerUpper.findIndex(h => h.includes('FECHA E'));
    const i_ruc     = idx('RUC');
    const i_prov    = headerUpper.findIndex(h => h.includes('PROVEEDOR'));
    const i_comp    = headerUpper.findIndex(h => h.includes('COMPROBANTE'));
    const i_tcomp   = headerUpper.findIndex(h => h.includes('TCOMP'));
    const i_autComp = headerUpper.findIndex(h => h.includes('AUTORIZACIÓN COMPRA') || h.includes('AUTORIZACION COMPRA'));
    const i_base0   = headerUpper.findIndex(h => h === 'BASE 0');
    const i_base12  = headerUpper.findIndex(h => h === 'BASE 12');
    const i_iva     = idx('IVA');
    const i_nreten  = headerUpper.findIndex(h => h.includes('NO.RETEN'));
    const i_totret  = headerUpper.findIndex(h => h.includes('TOTALRET') || h.includes('TOTAL RET') || h === 'TOTALRET.');
    const i_retRenta= headerUpper.findIndex(h => h === 'RET.RENTA' || h === 'RETRENTA');
    const i_codigos = headerUpper.findIndex(h => h.includes('CODIGO'));
    const i_retIva  = headerUpper.findIndex(h => h === 'RET.IVA' || h === 'RETIVA');
    const i_ret30   = headerUpper.findIndex(h => h.includes('10-30%') || h === '10-30%');
    const i_ret70   = headerUpper.findIndex(h => h.includes('20-70%') || h === '20-70%');
    const i_ret100  = headerUpper.findIndex(h => h === '100%');
    const i_aplicaA = headerUpper.findIndex(h => h.includes('APLICA A'));
    const i_autRet  = headerUpper.findIndex(h => h.includes('AUTORIZACIÓN RETENC') || h.includes('AUTORIZACION RETENC') || h.includes('AUTORIZACIÓN RET'));
    const i_tc      = headerUpper.findIndex(h => h === 'TC');
    // docModificado fields (for TComp 04 - notas de crédito)
    const i_codDocMod   = headerUpper.findIndex(h => h.includes('CODDOCMODIFICADO') || h === 'CODDOCMOD');
    const i_estabDocMod = headerUpper.findIndex(h => h.includes('ESTABDOCMODIFICADO') || h === 'ESTABDOCMOD');
    const i_ptoEmiDocMod= headerUpper.findIndex(h => h.includes('PTOEMIDOCMODIFICADO') || h.includes('PTOEMIDOCMOD'));
    const i_secDocMod   = headerUpper.findIndex(h => h.includes('SECDOCMODIFICADO') || h === 'SECDOCMOD');
    const i_autDocMod   = headerUpper.findIndex(h => h.includes('AUTDOCMODIFICADO') || h === 'AUTDOCMOD');

    const get = (cols: string[], i: number) => i >= 0 && i < cols.length ? cols[i] : '';

    const rows: CompraRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i]);
      if (cols.length < 8) continue;

      // Skip totals row — first column empty or not numeric ID
      const numVal = get(cols, i_num);
      if (!numVal || !/^\d+$/.test(numVal.replace(/"/g, '').trim())) continue;

      const comprobante = get(cols, i_comp);
      if (!comprobante) continue;

      const base0  = parseNumber(get(cols, i_base0));
      const base12 = parseNumber(get(cols, i_base12));
      const iva    = parseNumber(get(cols, i_iva));
      const total  = base0 + base12 + iva;

      const nroReten = get(cols, i_nreten);
      const totRet   = parseNumber(get(cols, i_totret));
      const retRenta = parseNumber(get(cols, i_retRenta));
      const retIva   = parseNumber(get(cols, i_retIva));
      const codigos  = get(cols, i_codigos);
      const ret30    = parseNumber(get(cols, i_ret30));
      const ret70    = parseNumber(get(cols, i_ret70));
      const ret100   = parseNumber(get(cols, i_ret100));
      const aplicaA  = get(cols, i_aplicaA);
      const autRet   = get(cols, i_autRet);
      const tc       = get(cols, i_tc);

      rows.push({
        numero:          numVal,
        comprobante,
        fecha:           get(cols, i_fechaE),
        ciruc:           get(cols, i_ruc),
        formapago:       tc === 'MO' ? 'credito' : 'efectivo',
        razon:           get(cols, i_prov),
        total,
        retencion:       totRet,
        sconiva:         base12,
        ssiniva:         base0,
        subtotal:        base0 + base12,
        valordescuento:  0,
        subtotal1:       base0 + base12,
        valoriva:        iva,
        subtotal2:       total,
        masotros:        0,
        anulado:         'N',
        autorizacion:    i_autComp >= 0 ? get(cols, i_autComp) : '',
        tipoComp:        i_tcomp >= 0 ? get(cols, i_tcomp) : '01',
        nroRetencion:    nroReten !== '000000000' ? nroReten : '',
        totalRet:        totRet,
        retRenta,
        codigos,
        retIva,
        retIva30:        ret30,
        retIva70:        ret70,
        retIva100:       ret100,
        aplicaA,
        autorizacionRet: autRet !== '0000000000' ? autRet : '',
        tc,
        isMicrosam:      true,
        codDocModificado:  i_codDocMod >= 0  ? get(cols, i_codDocMod)   : '',
        estabDocModificado: i_estabDocMod >= 0 ? get(cols, i_estabDocMod) : '',
        ptoEmiDocModificado: i_ptoEmiDocMod >= 0 ? get(cols, i_ptoEmiDocMod) : '',
        secDocModificado:  i_secDocMod >= 0  ? get(cols, i_secDocMod)   : '',
        autDocModificado:  i_autDocMod >= 0  ? get(cols, i_autDocMod)   : '',
      });
    }
    return rows;
  }

  // ── Legacy format ────────────────────────────────────────────────────────
  const idx = (name: string) => headerUpper.indexOf(name);

  const iNumero    = idx('NUMERO');
  const iComp      = idx('COMPROBANTE');
  const iFecha     = idx('FECHA');
  const iCiruc     = idx('CIRUC');
  const iFormapago = idx('FORMAPAGO');
  const iRazon     = idx('RAZON');
  const iTotal     = idx('TOTAL');
  const iRetencion = idx('RETENCION');
  const iSconiva   = idx('SCONIVA');
  const iSsiniva   = idx('SSINIVA');
  const iSubtotal  = idx('SUBTOTAL');
  const iDescuento = idx('VALORDESCUENTO');
  const iSubtotal1 = idx('SUBTOTAL1');
  const iValoriva  = idx('VALORIVA');
  const iSubtotal2 = idx('SUBTOTAL2');
  const iMasotros  = idx('MASOTROS');
  const iAnulado   = idx('ANULADO');

  const get = (cols: string[], i: number, fallback: number) =>
    i >= 0 && i < cols.length ? cols[i] : (fallback < cols.length ? cols[fallback] : '');

  const rows: CompraRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 10) continue;
    const numero = get(cols, iNumero, 0);
    const comprobante = get(cols, iComp, 1);
    if (!numero && !comprobante) continue;
    const anulado = get(cols, iAnulado, 16) || 'N';
    if (anulado.toUpperCase() === 'S') continue;
    rows.push({
      numero,
      comprobante,
      fecha:          get(cols, iFecha, 2),
      ciruc:          get(cols, iCiruc, 3),
      formapago:      get(cols, iFormapago, 4),
      razon:          get(cols, iRazon, 5),
      total:          parseNumber(get(cols, iTotal, 6)),
      retencion:      parseNumber(get(cols, iRetencion, 7)),
      sconiva:        parseNumber(get(cols, iSconiva, 8)),
      ssiniva:        parseNumber(get(cols, iSsiniva, 9)),
      subtotal:       parseNumber(get(cols, iSubtotal, 10)),
      valordescuento: parseNumber(get(cols, iDescuento, 11)),
      subtotal1:      parseNumber(get(cols, iSubtotal1, 12)),
      valoriva:       parseNumber(get(cols, iValoriva, 13)),
      subtotal2:      parseNumber(get(cols, iSubtotal2, 14)),
      masotros:       parseNumber(get(cols, iMasotros, 15)),
      anulado,
    });
  }
  return rows;
}

function parseRetencionesCSV(text: string): RetencionesCsvRow[] {
  const lines = text.split('\n').filter(l => l.trim());
  if (lines.length < 2) return [];

  const header = splitCsvLine(lines[0]).map(h => h.toUpperCase().trim());
  const idx = (name: string) => header.indexOf(name);

  const iNumero = idx('NUMERO');
  const iNret = idx('NRETENCION');
  const iFecha = idx('FECHAREGISTRO');
  const iComp = idx('COMPROBANTE');
  const iBase = idx('BASEIMPONIBLE');
  const iBaseGrav = idx('BASEIMPGRAV');
  const iMonto = idx('MONTOIVA');
  const iValRet = idx('VALRETTOTAL');
  const iIdprov = idx('IDPROV');
  const iRazon = idx('RAZON');
  const iTipo = idx('TIPO');

  const get = (cols: string[], i: number, fallback: number) =>
    i >= 0 && i < cols.length ? cols[i] : (fallback < cols.length ? cols[fallback] : '');

  const rows: RetencionesCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 8) continue;
    const comprobante = get(cols, iComp, 3);
    if (!comprobante || comprobante === '') continue;
    // Skip totals row (first col empty or non-numeric)
    const numero = get(cols, iNumero, 0);
    if (!numero || numero === '') continue;
    rows.push({
      numero,
      nretencion: get(cols, iNret, 1),
      fecharegistro: get(cols, iFecha, 2),
      comprobante,
      baseimponible: parseNumber(get(cols, iBase, 4)),
      baseimpgrav: parseNumber(get(cols, iBaseGrav, 5)),
      montoiva: parseNumber(get(cols, iMonto, 6)),
      valrettotal: parseNumber(get(cols, iValRet, 7)),
      idprov: get(cols, iIdprov, 8),
      razon: get(cols, iRazon, 9),
      tipo: get(cols, iTipo, 10),
    });
  }
  return rows;
}

// Derive IVA percentage from the row data
function deriveIvaPercentage(row: CompraRow): number {
  if (row.sconiva > 0 && row.valoriva > 0) {
    const pct = (row.valoriva / row.sconiva) * 100;
    if (Math.abs(pct - 15) < 1) return 15;
    if (Math.abs(pct - 12) < 1) return 12;
    if (Math.abs(pct - 5) < 1) return 5;
  }
  if (row.valoriva === 0) return 0;
  return 12;
}

// Infer SRI retention code from percentage (Tabla 25 SRI)
function inferRetCodigoFromPct(pct: number): string {
  const rounded = Math.round(pct * 10) / 10;
  if (rounded <= 0) return '';
  if (Math.abs(rounded - 1) < 0.15) return '312';   // 1% bienes
  if (Math.abs(rounded - 1.75) < 0.2) return '312'; // 1.75% bienes
  if (Math.abs(rounded - 2) < 0.15) return '307';   // 2% servicios entre sociedades
  if (Math.abs(rounded - 2.75) < 0.2) return '307';
  if (Math.abs(rounded - 8) < 0.5) return '320';    // 8% arrendamiento
  if (Math.abs(rounded - 10) < 0.5) return '303';   // 10% honorarios
  if (Math.abs(rounded - 15) < 0.5) return '304';   // 15% otros servicios
  if (Math.abs(rounded - 25) < 0.5) return '343';   // 25%
  if (Math.abs(rounded - 35) < 0.5) return '332';   // 35%
  // Most common default for purchases
  if (rounded < 2) return '312'; // bienes
  return '307'; // servicios
}

export default function ImportComprasCSV({ onClose, onImported }: Props) {
  const [comprasFile, setComprasFile] = useState<File | null>(null);
  const [retencionesFile, setRetencionesFile] = useState<File | null>(null);
  const [comprasData, setComprasData] = useState<CompraRow[]>([]);
  const [retencionesData, setRetencionesData] = useState<RetencionesCsvRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [preview, setPreview] = useState(false);
  const comprasRef = useRef<HTMLInputElement>(null);
  const retencionesRef = useRef<HTMLInputElement>(null);

  function handleComprasFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setComprasFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const rows = parseComprasCSV(text);
      setComprasData(rows);
    };
    reader.readAsText(file, 'utf-8');
  }

  function handleRetencionesFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setRetencionesFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const rows = parseRetencionesCSV(text);
      setRetencionesData(rows);
    };
    reader.readAsText(file, 'utf-8');
  }

  async function handleImport() {
    if (comprasData.length === 0) return;
    setImporting(true);
    setResult(null);

    // Build retenciones map by factura number
    const retMap = new Map<string, RetencionesCsvRow>();
    for (const r of retencionesData) {
      if (r.tipo.toLowerCase().includes('factura')) {
        retMap.set(r.comprobante.trim(), r);
      }
    }

    const errors: { row: number; error: string; data: any }[] = [];
    let success = 0;
    let duplicates = 0;

    for (let i = 0; i < comprasData.length; i++) {
      const row = comprasData[i];
      setProgress({ current: i + 1, total: comprasData.length, currentInvoice: row.comprobante });

      try {
        // Check duplicate
        const { data: existing } = await supabase
          .from('expenses')
          .select('id, document_type')
          .eq('invoice_number', row.comprobante)
          .maybeSingle();

        if (existing) {
          duplicates++;
          // Update document_type and docModificado fields if missing
          if (row.tipoComp) {
            const rawTc = (row.tipoComp || '01').trim().replace(/^0+/, '');
            const docTypeUpd = rawTc === '4' ? '04' : rawTc === '2' ? '02' : '01';
            const updates: Record<string, any> = {};
            if (!existing.document_type) updates.document_type = docTypeUpd;
            if (docTypeUpd === '04' && row.codDocModificado) {
              updates.cod_doc_modificado = row.codDocModificado;
              updates.estab_doc_modificado = row.estabDocModificado;
              updates.pto_emi_doc_modificado = row.ptoEmiDocModificado;
              updates.sec_doc_modificado = row.secDocModificado;
              updates.aut_doc_modificado = row.autDocModificado;
            }
            if (Object.keys(updates).length > 0) {
              await supabase.from('expenses').update(updates).eq('id', existing.id);
            }
          }
          continue;
        }

        const ret = retMap.get(row.comprobante.trim());
        const ivaPct = deriveIvaPercentage(row);
        const dateStr = parseDateEC(row.fecha);

        // Determine retention fields
        let retention_calculated = false;
        let retention_numero: string | null = null;
        let retention_fecha_emision: string | null = null;
        let retention_base_gravada: number | null = null;
        let retention_base_iva: number | null = null;
        let retention_renta_codigo: string | null = null;
        let retention_renta_porcentaje: number | null = null;
        let retention_renta_valor: number | null = null;
        let retention_iva_porcentaje: number | null = null;
        let retention_iva_valor: number | null = null;

        if (row.isMicrosam) {
          // ── Microsam: retención ya viene desglosada en el CSV ──────────────
          const nroRet = (row.nroRetencion || '').trim();
          const hasRet = nroRet && nroRet !== '000000000' && nroRet !== '0' && (row.totalRet ?? 0) > 0;

          if (hasRet) {
            retention_calculated = true;
            // Format retention number: comes as "000024843" → "001-001-000024843" (use aplicaA prefix)
            // Actually nroRetencion in Microsam is just the secuencial, not the full number
            // autorizacionRet contains the full authorization
            const retAuth = (row.autorizacionRet || '').trim();
            retention_numero = nroRet.length === 9
              ? `001-001-${nroRet}`
              : nroRet;

            // Parse fecha retención from autorizacionRet: format "0204202607019045219000120010020000248431501200817"
            // First 8 chars = date: DDMMYYYY
            if (retAuth && retAuth.length >= 8 && /^\d{8}/.test(retAuth)) {
              const dd = retAuth.slice(0, 2);
              const mm = retAuth.slice(2, 4);
              const yyyy = retAuth.slice(4, 8);
              retention_fecha_emision = `${yyyy}-${mm}-${dd}`;
            }

            const retRentaVal = row.retRenta ?? 0;
            const retIvaVal   = row.retIva ?? 0;
            const codigos = row.codigos || '';

            // Parse codigo from "312=2%" or "312A=1%" or "343=1%" etc
            // May have multiple: "312A=1%,312=2%"
            const firstCodigo = codigos.split(',')[0].trim();
            const codigoMatch = firstCodigo.match(/^(\d{3}[A-Z]?)=(\d+\.?\d*)%/);

            if (retRentaVal > 0) {
              retention_renta_valor = retRentaVal;
              const rentaBase = row.ssiniva > 0 ? row.ssiniva : (row.sconiva > 0 ? row.sconiva : row.total);
              retention_base_gravada = rentaBase;

              if (codigoMatch) {
                retention_renta_codigo = codigoMatch[1].replace(/[A-Z]$/, ''); // strip suffix letter → "312", "343"
                retention_renta_porcentaje = parseFloat(codigoMatch[2]);
              } else {
                retention_renta_porcentaje = rentaBase > 0 ? Math.round((retRentaVal / rentaBase) * 100 * 10) / 10 : 2;
                retention_renta_codigo = inferRetCodigoFromPct(retention_renta_porcentaje);
              }
            }

            if (retIvaVal > 0) {
              retention_iva_valor = retIvaVal;
              retention_base_iva = row.sconiva > 0 ? row.sconiva : null;
              // Determine IVA retention %: 30%, 70%, or 100%
              if ((row.retIva100 ?? 0) > 0) retention_iva_porcentaje = 100;
              else if ((row.retIva70 ?? 0) > 0) retention_iva_porcentaje = 70;
              else retention_iva_porcentaje = 30;
            }
          }
        } else if (ret && ret.nretencion && ret.nretencion !== '000-000-000000000' && ret.valrettotal > 0) {
          retention_calculated = true;
          retention_numero = ret.nretencion;
          retention_fecha_emision = parseDateEC(ret.fecharegistro);

          const rentaBase = ret.baseimponible > 0 ? ret.baseimponible : 0;
          const ivaBase = ret.baseimpgrav > 0 ? ret.baseimpgrav : 0;

          let rentaVal = 0;
          let ivaRetVal = 0;

          if (rentaBase > 0 && ivaBase > 0) {
            ivaRetVal = Math.round(ret.montoiva * 0.3 * 100) / 100;
            rentaVal = Math.round((ret.valrettotal - ivaRetVal) * 100) / 100;
            if (rentaVal < 0) { rentaVal = ret.valrettotal; ivaRetVal = 0; }
          } else if (rentaBase > 0) {
            rentaVal = ret.valrettotal;
          } else if (ivaBase > 0) {
            ivaRetVal = ret.valrettotal;
          } else {
            rentaVal = ret.valrettotal;
            retention_base_gravada = row.ssiniva > 0 ? row.ssiniva : (row.sconiva > 0 ? row.sconiva : null);
          }

          if (rentaBase > 0) retention_base_gravada = rentaBase;
          if (ivaBase > 0) retention_base_iva = ivaBase;

          if (rentaBase > 0 && rentaVal > 0) {
            retention_renta_porcentaje = Math.round((rentaVal / rentaBase) * 100 * 10) / 10;
            retention_renta_valor = rentaVal;
            retention_renta_codigo = inferRetCodigoFromPct(retention_renta_porcentaje);
          } else if (rentaVal > 0) {
            retention_renta_valor = rentaVal;
            const fallbackBase = row.ssiniva > 0 ? row.ssiniva : row.total;
            retention_renta_porcentaje = fallbackBase > 0 ? Math.round((rentaVal / fallbackBase) * 100 * 10) / 10 : 1;
            retention_renta_codigo = inferRetCodigoFromPct(retention_renta_porcentaje ?? 1);
            if (!retention_base_gravada) retention_base_gravada = fallbackBase;
          }

          if (ivaBase > 0 && ivaRetVal > 0) {
            retention_iva_porcentaje = Math.round((ivaRetVal / (ret.montoiva || ivaBase * 0.15)) * 100);
            if (retention_iva_porcentaje > 100) retention_iva_porcentaje = 30;
            retention_iva_valor = ivaRetVal;
          }
        } else if (row.retencion > 0) {
          retention_calculated = true;
          retention_renta_valor = row.retencion;
          const fallbackBase = row.ssiniva > 0 ? row.ssiniva : row.total;
          retention_renta_porcentaje = fallbackBase > 0 ? Math.round((row.retencion / fallbackBase) * 100 * 10) / 10 : 1;
          retention_renta_codigo = inferRetCodigoFromPct(retention_renta_porcentaje);
          retention_base_gravada = fallbackBase;
        }

        // For Microsam, formapago is already set in the row
        const formapago = row.isMicrosam
          ? (row.formapago || 'efectivo')
          : (row.formapago === 'C' ? 'credito' : 'efectivo');

        // Supplier type: TComp 02 = liquidacion (persona natural no obligada)
        const supplierType = row.isMicrosam && (row.tipoComp === '02' || row.tipoComp === '2')
          ? 'persona_natural'
          : 'sociedad';

        // Document type from TComp: 01=Factura, 02=Nota de Venta/Liquidación, 04=Nota de Crédito
        const rawTcomp = (row.tipoComp || '01').trim().replace(/^0+/, '');
        const documentType = rawTcomp === '4' ? '04' : rawTcomp === '2' ? '02' : '01';

        const { error } = await supabase.from('expenses').insert({
          expense_number: `IMP-${row.numero || Date.now()}`,
          category: 'compra_mercaderia',
          description: `Compra - ${row.razon}`,
          amount: row.total,
          subtotal: row.ssiniva + row.sconiva,
          subtotal_iva15: row.sconiva > 0 ? row.sconiva : null,
          iva_amount: row.valoriva,
          date: dateStr,
          payment_method: formapago,
          invoice_number: row.comprobante,
          supplier: row.razon,
          supplier_ruc: row.ciruc,
          notes: `Importado desde CSV${row.isMicrosam ? ' (Microsam)' : ''}. ID: ${row.numero}`,
          retention_calculated,
          retention_numero,
          retention_fecha_emision,
          retention_base_gravada,
          retention_base_iva,
          retention_renta_codigo,
          retention_renta_porcentaje,
          retention_renta_valor,
          retention_iva_porcentaje,
          retention_iva_valor,
          supplier_type: supplierType,
          activity_type: 'costos_gastos',
          document_type: documentType,
          cod_doc_modificado: row.codDocModificado || null,
          estab_doc_modificado: row.estabDocModificado || null,
          pto_emi_doc_modificado: row.ptoEmiDocModificado || null,
          sec_doc_modificado: row.secDocModificado || null,
          aut_doc_modificado: row.autDocModificado || null,
        });

        if (error) {
          errors.push({ row: i + 2, error: error.message, data: row });
        } else {
          success++;
        }
      } catch (err: any) {
        errors.push({ row: i + 2, error: err.message, data: row });
      }
    }

    setImporting(false);
    setProgress(null);
    setResult({ success, errors, duplicates });
    if (success > 0) onImported();
  }

  const totalCompras = comprasData.reduce((s, r) => s + r.total, 0);
  const totalRetenciones = comprasData.reduce((s, r) => s + r.retencion, 0);
  const totalBase0 = comprasData.reduce((s, r) => s + r.ssiniva, 0);
  const totalBase12 = comprasData.reduce((s, r) => s + r.sconiva, 0);
  const totalIva = comprasData.reduce((s, r) => s + r.valoriva, 0);
  const totalRetRenta = comprasData.reduce((s, r) => s + (r.retRenta ?? r.retencion), 0);
  const isMicrosamFile = comprasData.length > 0 && !!comprasData[0].isMicrosam;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b bg-gradient-to-r from-blue-600 to-blue-700">
          <div className="flex items-center gap-3 text-white">
            <FileText className="w-6 h-6" />
            <div>
              <h2 className="text-lg font-bold">Importar Compras desde CSV</h2>
              <p className="text-blue-200 text-sm">Formato exportado del sistema contable</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-6 space-y-6">
          {/* File uploads */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Compras CSV */}
            <div
              className={`border-2 border-dashed rounded-xl p-5 cursor-pointer transition-all ${comprasFile ? 'border-blue-400 bg-blue-50' : 'border-gray-300 hover:border-blue-400 hover:bg-blue-50/50'}`}
              onClick={() => comprasRef.current?.click()}
            >
              <input ref={comprasRef} type="file" accept=".csv,.txt" className="hidden" onChange={handleComprasFile} />
              <div className="flex flex-col items-center gap-2 text-center">
                <Upload className={`w-8 h-8 ${comprasFile ? 'text-blue-600' : 'text-gray-400'}`} />
                <div>
                  <p className="font-semibold text-sm text-gray-700">Archivo de Compras</p>
                  <p className="text-xs text-gray-500">COMPRAS-ABRIL.csv, COMPRAS-MARZO.csv, etc.</p>
                </div>
                {comprasFile ? (
                  <div className="flex items-center gap-1 text-blue-700 text-xs font-medium">
                    <CheckCircle className="w-4 h-4" />
                    {comprasFile.name} — {comprasData.length} registros
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">Haz clic para seleccionar</p>
                )}
              </div>
            </div>

            {/* Retenciones CSV */}
            <div
              className={`border-2 border-dashed rounded-xl p-5 cursor-pointer transition-all ${retencionesFile ? 'border-emerald-400 bg-emerald-50' : 'border-gray-300 hover:border-emerald-400 hover:bg-emerald-50/50'}`}
              onClick={() => retencionesRef.current?.click()}
            >
              <input ref={retencionesRef} type="file" accept=".csv,.txt" className="hidden" onChange={handleRetencionesFile} />
              <div className="flex flex-col items-center gap-2 text-center">
                <Upload className={`w-8 h-8 ${retencionesFile ? 'text-emerald-600' : 'text-gray-400'}`} />
                <div>
                  <p className="font-semibold text-sm text-gray-700">Archivo de Retenciones</p>
                  <p className="text-xs text-gray-500">RETENCIONES-DE-ABRIL.csv (opcional)</p>
                </div>
                {retencionesFile ? (
                  <div className="flex items-center gap-1 text-emerald-700 text-xs font-medium">
                    <CheckCircle className="w-4 h-4" />
                    {retencionesFile.name} — {retencionesData.length} registros
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">Haz clic para seleccionar</p>
                )}
              </div>
            </div>
          </div>

          {/* Summary */}
          {comprasData.length > 0 && (
            <div className="bg-gray-50 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-gray-800">Resumen del archivo</h3>
                  {isMicrosamFile && (
                    <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full">Formato Microsam</span>
                  )}
                </div>
                <button
                  onClick={() => setPreview(!preview)}
                  className="text-blue-600 text-sm hover:underline"
                >
                  {preview ? 'Ocultar' : 'Ver'} primeros 10
                </button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-white rounded-lg p-3 border">
                  <p className="text-xs text-gray-500">Facturas</p>
                  <p className="text-xl font-bold text-gray-800">{comprasData.length}</p>
                </div>
                <div className="bg-white rounded-lg p-3 border">
                  <p className="text-xs text-gray-500">Base 0%</p>
                  <p className="text-xl font-bold text-gray-700">${totalBase0.toFixed(2)}</p>
                </div>
                <div className="bg-white rounded-lg p-3 border">
                  <p className="text-xs text-gray-500">Base Grav.</p>
                  <p className="text-xl font-bold text-blue-700">${totalBase12.toFixed(2)}</p>
                </div>
                <div className="bg-white rounded-lg p-3 border">
                  <p className="text-xs text-gray-500">IVA</p>
                  <p className="text-xl font-bold text-amber-600">${totalIva.toFixed(2)}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div className="bg-white rounded-lg p-3 border">
                  <p className="text-xs text-gray-500">Total compras</p>
                  <p className="text-lg font-bold text-gray-800">${totalCompras.toFixed(2)}</p>
                </div>
                <div className="bg-emerald-50 rounded-lg p-3 border border-emerald-200">
                  <p className="text-xs text-emerald-700 font-medium">Ret. Renta total</p>
                  <p className="text-lg font-bold text-emerald-700">${totalRetRenta.toFixed(2)}</p>
                </div>
                <div className="bg-white rounded-lg p-3 border">
                  <p className="text-xs text-gray-500">Ret. IVA total</p>
                  <p className="text-lg font-bold text-gray-700">
                    ${comprasData.reduce((s, r) => s + (r.retIva ?? 0), 0).toFixed(2)}
                  </p>
                </div>
              </div>

              {preview && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-gray-100">
                        <th className="text-left p-2 border">Factura</th>
                        <th className="text-left p-2 border">Fecha</th>
                        <th className="text-left p-2 border">Proveedor</th>
                        <th className="text-right p-2 border">Base 0%</th>
                        <th className="text-right p-2 border">Base 12%</th>
                        <th className="text-right p-2 border">IVA</th>
                        <th className="text-right p-2 border">Ret.Renta</th>
                        <th className="text-right p-2 border">Codigos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comprasData.slice(0, 10).map((r, i) => (
                        <tr key={i} className="hover:bg-gray-50">
                          <td className="p-2 border font-mono text-xs">{r.comprobante}</td>
                          <td className="p-2 border">{parseDateEC(r.fecha)}</td>
                          <td className="p-2 border max-w-[120px] truncate">{r.razon}</td>
                          <td className="p-2 border text-right">{r.ssiniva > 0 ? `$${r.ssiniva.toFixed(2)}` : '—'}</td>
                          <td className="p-2 border text-right">{r.sconiva > 0 ? `$${r.sconiva.toFixed(2)}` : '—'}</td>
                          <td className="p-2 border text-right">{r.valoriva > 0 ? `$${r.valoriva.toFixed(2)}` : '—'}</td>
                          <td className="p-2 border text-right text-emerald-700 font-semibold">{(r.retRenta ?? 0) > 0 ? `$${(r.retRenta ?? 0).toFixed(2)}` : '—'}</td>
                          <td className="p-2 border text-xs text-gray-500">{r.codigos || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Progress */}
          {importing && progress && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-blue-700 font-medium">Importando...</span>
                <span className="text-blue-600">{progress.current} / {progress.total}</span>
              </div>
              <div className="w-full bg-blue-200 rounded-full h-2">
                <div
                  className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${(progress.current / progress.total) * 100}%` }}
                />
              </div>
              <p className="text-xs text-blue-600 truncate">Procesando: {progress.currentInvoice}</p>
            </div>
          )}

          {/* Result */}
          {result && (
            <div className={`rounded-xl p-4 border ${result.errors.length === 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
              <div className="flex items-center gap-2 mb-3">
                {result.errors.length === 0 ? (
                  <CheckCircle className="w-5 h-5 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-amber-600" />
                )}
                <h3 className="font-semibold text-gray-800">Resultado de importacion</h3>
              </div>
              <div className="grid grid-cols-3 gap-3 mb-3">
                <div className="text-center">
                  <p className="text-2xl font-bold text-emerald-700">{result.success}</p>
                  <p className="text-xs text-gray-600">Importadas</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-amber-600">{result.duplicates}</p>
                  <p className="text-xs text-gray-600">Duplicadas</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-red-600">{result.errors.length}</p>
                  <p className="text-xs text-gray-600">Errores</p>
                </div>
              </div>
              {result.errors.length > 0 && (
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {result.errors.map((e, i) => (
                    <div key={i} className="text-xs bg-red-50 border border-red-200 rounded p-2">
                      <span className="font-medium text-red-700">Fila {e.row}:</span> {e.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t bg-gray-50 flex items-center justify-between gap-3">
          <p className="text-xs text-gray-500">
            Las compras se importan como gastos con categoria "compra_mercaderia"
          </p>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors text-sm"
            >
              Cerrar
            </button>
            <button
              onClick={handleImport}
              disabled={comprasData.length === 0 || importing}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold text-sm transition-colors flex items-center gap-2"
            >
              {importing ? (
                <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Importando...</>
              ) : (
                <><Upload className="w-4 h-4" /> Importar {comprasData.length} facturas</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
