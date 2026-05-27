import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { FileText, Download, RefreshCw, ChevronDown, ChevronRight, AlertTriangle, CheckCircle, Info, CreditCard as Edit2, Save, X } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface SRIConfig {
  ruc: string;
  razon_social: string;
  nombre_comercial: string;
  obligado_contabilidad: boolean;
  establecimiento: string;
  punto_emision: string;
  tarifa_iva: number;
}

// Tipos de comprobante SRI vigentes
const TIPOS_COMPROBANTE_LABEL: Record<string, string> = {
  '01': 'Factura',
  '02': 'Nota de Venta / RIMPE',
  '03': 'Liquidación de Compra',
  '04': 'Nota de Crédito',
  '05': 'Nota de Débito',
  '18': 'Factura Electrónica',
  '20': 'Liquidación de Compra de Bienes',
  '41': 'Comprobante exterior',
};

// codSustento según tipo de proveedor — SRI Tabla 5 vigente
function getCodSustento(tipoContrib: string, activityType?: string): string {
  if (tipoContrib === 'rimpe_popular') return '19';   // RIMPE Negocios Populares (sin ret.)
  if (tipoContrib === 'rimpe') return '01';           // RIMPE Emprendedor
  if (activityType === 'activo_fijo') return '04';    // Activo fijo - Costo o gasto
  if (activityType === 'costos_gastos') return '02';  // Costo o gasto para declaración de IR
  return '01'; // Crédito tributario IVA (default)
}

// Mapa de métodos de pago a códigos SRI (Tabla 2 formaPago)
function getFormaPago(method: string | null | undefined): string {
  if (!method) return '20';
  switch (method.toLowerCase()) {
    case 'efectivo': case 'cash':                         return '01';
    case 'cheque': case 'check':                          return '02';
    case 'debito': case 'tarjeta_debito': case 'debit':   return '16';
    case 'tarjeta_credito': case 'credit_card':           return '19';
    case 'transferencia': case 'transfer': case 'deposito': case 'deposit': return '17';
    case 'credito': case 'credit':                        return '20'; // crédito comercial
    default:                                              return '20';
  }
}

interface CompraRow {
  id: string;
  fecha: string;
  tipo_comprobante: string;
  serie: string;
  numero: string;
  numero_autorizacion: string;
  ruc_proveedor: string;
  razon_social_proveedor: string;
  tipo_id_proveedor: string;
  base_no_objeto: number;
  base_exenta: number;
  base_0: number;
  base_imponible: number;
  base_imponible_5: number;
  base_imponible_15: number;
  monto_iva: number;
  monto_iva5: number;
  monto_ice: number;
  ret_renta_codigo: string;
  ret_renta_base: number;
  ret_renta_pct: number;
  ret_renta_valor: number;
  ret_renta2_codigo: string;
  ret_renta2_base: number;
  ret_renta2_pct: number;
  ret_renta2_valor: number;
  ret_iva_pct: number;
  ret_iva_valor: number;
  ret_numero: string;
  ret_fecha: string;
  ret_autorizacion: string;
  fuente: string;
  tipo_contrib_proveedor: string;
  tipo_comprobante_label: string;
  activity_type: string;
  forma_pago: string;
  // docModificado — required for tipo_comprobante '04' (notas de crédito)
  cod_doc_modificado: string;
  estab_doc_modificado: string;
  pto_emi_doc_modificado: string;
  sec_doc_modificado: string;
  aut_doc_modificado: string;
}

interface VentaRow {
  id: string;
  fecha: string;
  tipo_comprobante: string;
  tipo_emision: string;
  serie_numero: string;
  establecimiento: string;
  punto_emision: string;
  secuencial: string;
  numero_autorizacion: string;
  tipo_id_cliente: string;
  id_cliente: string;
  razon_social_cliente: string;
  base_no_objeto: number;
  base_exenta: number;
  base_0: number;
  base_imponible: number;
  base_imponible_5: number;
  monto_iva: number;
  monto_iva5: number;
  total: number;
  tipo_pago: string;
}

interface AnoMes { year: number; month: number }

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

const fmt2 = (n: number) => n.toFixed(2);
const escXml = (s: string) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');
const fmtDate = (s: string) => {
  if (!s) return '';
  const d = s.substring(0, 10); // YYYY-MM-DD
  const [y, m, day] = d.split('-');
  if (!y || !m || !day) return d;
  return `${day}/${m}/${y}`;
};
const padLeft = (v: string | number, n: number, ch = '0') => String(v).padStart(n, ch);

function getAvailableMonths(): AnoMes[] {
  const result: AnoMes[] = [];
  const now = new Date();
  for (let i = 0; i < 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    result.push({ year: d.getFullYear(), month: d.getMonth() + 1 });
  }
  return result;
}

function monthRange(year: number, month: number) {
  const start = `${year}-${padLeft(month, 2)}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const end = `${year}-${padLeft(month, 2)}-${lastDay}`;
  return { start, end };
}

// Tabla 2 SRI para tpIdProv en COMPRAS: 01=RUC, 02=Cédula, 03=Pasaporte, 06=Consumidor final
// Infer SRI retention code from percentage (Tabla 25 SRI vigente desde marzo 2026)
// Se usa cuando el código no fue guardado en la BD (retenciones antiguas)
function inferRetCodigo(pct: number): string {
  const r = Math.round(pct * 100) / 100;
  if (r <= 0) return '';
  // Bienes corporal: 2% (antes 1%) — código 312
  if (Math.abs(r - 2) < 0.15) return '312';
  // Productor bioacuático/forestal: 1% — código 312A
  if (Math.abs(r - 1) < 0.15) return '312A';
  // Comercializador bioacuático/forestal: 1.75% — código 312C
  if (Math.abs(r - 1.75) < 0.1) return '312C';
  // Servicios mano de obra: 3% — código 307
  if (Math.abs(r - 3) < 0.15) return '307';
  // Sociedades servicios profesionales: 5% — código 303A
  if (Math.abs(r - 5) < 0.3) return '303A';
  // Honorarios/servicios intelecto PN: 10% — código 303 / 304
  if (Math.abs(r - 10) < 0.5) return '303';
  // Arrendamiento mercantil: 2% / Seguros: 2% — código 319/322 (ya incluido en 2% arriba)
  // Anticipo dividendos: 25% — código 325
  if (Math.abs(r - 25) < 0.5) return '325';
  // Sin retención RIMPE / otros: 0%
  if (r < 1) return '332';
  // Fallback servicios genérico
  return '307';
}

// Porcentaje canónico por código — tabla vigente marzo 2026
// Se usa para corregir registros donde el % guardado difiere del oficial del código
const PCT_CANONICO: Record<string, number> = {
  '303':  10,  '303A': 5,
  '304':  10,  '304A': 10, '304B': 10, '304C': 10, '304D': 10, '304E': 10,
  '307':  3,
  '308':  10,
  '309':  3,
  '310':  1,
  '311':  3,
  '312':  2,   '312A': 1,  '312C': 1.75,
  '314A': 10,  '314B': 10, '314C': 10, '314D': 10,
  '319':  2,
  '320':  10,  '320CE': 1,
  '322':  2,
  '323':  3,   '323A': 3,  '323E': 3,  '323Q': 3,
  '325':  25,
  '332':  0,   '332B': 0,
  '343':  1,   '343A': 2,  '343B': 2,  '343C': 2,
  '3440': 3,   '344A': 2,  '344B': 2,
};

function pctCanonPorCodigo(cod: string, storedPct: number): number {
  if (cod in PCT_CANONICO) return PCT_CANONICO[cod];
  return storedPct > 0 ? storedPct : 2;
}

function detectTipoIdProv(id: string): '01' | '02' | '03' | '06' {
  if (!id) return '06';
  const clean = id.replace(/[^0-9A-Za-z]/g, '');
  if (clean.length === 13) return '01'; // RUC
  if (clean.length === 10) return '02'; // Cédula
  if (/^[A-Za-z]/.test(clean)) return '03'; // Pasaporte
  return '06';
}

// Tabla 2 SRI para tipo_id_cliente en VENTAS: 04=RUC, 05=Cédula, 06=Pasaporte/consumidor final
function detectTipoIdCliente(id: string): '04' | '05' | '06' {
  if (!id) return '06';
  const clean = id.replace(/[^0-9A-Za-z]/g, '');
  if (clean.length === 13) return '04'; // RUC
  if (clean.length === 10) return '05'; // Cédula
  if (/^[A-Za-z]/.test(clean)) return '06'; // Pasaporte
  return '06';
}

// Normalise invoice number to parts: serie (001-001) + secuencial (000000001)
function parseInvoiceNumber(n: string): { serie: string; secuencial: string } {
  if (!n) return { serie: '001-001', secuencial: '000000000' };
  const parts = n.split('-');
  if (parts.length >= 3) {
    return { serie: `${parts[0]}-${parts[1]}`, secuencial: parts.slice(2).join('-') };
  }
  return { serie: '001-001', secuencial: n };
}

function n(v: number | undefined | null): number {
  const x = Number(v);
  return isFinite(x) ? x : 0;
}

function pushDetalleCompras(lines: string[], r: CompraRow, config: SRIConfig) {
  const { serie, secuencial } = parseInvoiceNumber(r.numero);
  const estab  = padLeft(serie.split('-')[0] || '001', 3);
  const ptoEmi = padLeft(serie.split('-')[1] || '001', 3);

  // Bases numéricas seguras
  const baseNoObj  = n(r.base_no_objeto);
  const baseExe    = n(r.base_exenta);
  const base0      = n(r.base_0);
  const baseGrav   = n(r.base_imponible) + n(r.base_imponible_5);
  const montoIce   = n(r.monto_ice);
  const montoIva   = n(r.monto_iva) + n(r.monto_iva5);

  // Retención IVA
  const ivaRetPct    = n(r.ret_iva_pct) > 0 ? n(r.ret_iva_pct) : (n(r.ret_iva_valor) > 0 ? 30 : 0);
  const ivaRetVal    = n(r.ret_iva_valor);
  const valRetBien10   = ivaRetPct === 10  ? ivaRetVal : 0;
  const valRetServ20   = ivaRetPct === 20  ? ivaRetVal : 0;
  const valorRetBienes = ivaRetPct === 30  ? ivaRetVal : 0;
  const valRetServ50   = ivaRetPct === 50  ? ivaRetVal : 0;
  const valorRetServ   = ivaRetPct === 70  ? ivaRetVal : 0;
  const valRetServ100  = ivaRetPct === 100 ? ivaRetVal : 0;

  // Retención Renta
  const rentaVal  = n(r.ret_renta_valor);
  const renta2Val = n(r.ret_renta2_valor);
  const hasRenta  = !!(r.ret_renta_codigo || rentaVal > 0);
  const hasRenta2 = !!(r.ret_renta2_codigo || renta2Val > 0);

  // Total para determinar si requiere <pagos>
  const totalFactura = baseNoObj + baseExe + base0 + baseGrav + montoIce + montoIva;

  // — Inicio del registro —
  lines.push('    <detalleCompras>');
  lines.push(`      <codSustento>${getCodSustento(r.tipo_contrib_proveedor, r.activity_type)}</codSustento>`);
  lines.push(`      <tpIdProv>${escXml(r.tipo_id_proveedor)}</tpIdProv>`);
  lines.push(`      <idProv>${escXml(r.ruc_proveedor)}</idProv>`);
  lines.push(`      <tipoComprobante>${escXml(r.tipo_comprobante)}</tipoComprobante>`);
  lines.push(`      <parteRel>NO</parteRel>`);
  lines.push(`      <fechaRegistro>${fmtDate(r.fecha)}</fechaRegistro>`);
  lines.push(`      <establecimiento>${escXml(estab)}</establecimiento>`);
  lines.push(`      <puntoEmision>${escXml(ptoEmi)}</puntoEmision>`);
  lines.push(`      <secuencial>${escXml(secuencial)}</secuencial>`);
  lines.push(`      <fechaEmision>${fmtDate(r.fecha)}</fechaEmision>`);
  lines.push(`      <autorizacion>${escXml(r.numero_autorizacion || '0000000000')}</autorizacion>`);
  lines.push(`      <baseNoGraIva>${fmt2(baseNoObj)}</baseNoGraIva>`);
  lines.push(`      <baseImponible>${fmt2(base0)}</baseImponible>`);
  lines.push(`      <baseImpGrav>${fmt2(baseGrav)}</baseImpGrav>`);
  lines.push(`      <baseImpExe>${fmt2(baseExe)}</baseImpExe>`);
  lines.push(`      <montoIce>${fmt2(montoIce)}</montoIce>`);
  lines.push(`      <montoIva>${fmt2(montoIva)}</montoIva>`);
  lines.push(`      <valRetBien10>${fmt2(valRetBien10)}</valRetBien10>`);
  lines.push(`      <valRetServ20>${fmt2(valRetServ20)}</valRetServ20>`);
  lines.push(`      <valorRetBienes>${fmt2(valorRetBienes)}</valorRetBienes>`);
  lines.push(`      <valRetServ50>${fmt2(valRetServ50)}</valRetServ50>`);
  lines.push(`      <valorRetServicios>${fmt2(valorRetServ)}</valorRetServicios>`);
  lines.push(`      <valRetServ100>${fmt2(valRetServ100)}</valRetServ100>`);
  lines.push(`      <totbasesImpReemb>0.00</totbasesImpReemb>`);
  lines.push('      <pagoExterior>');
  lines.push('        <pagoLocExt>01</pagoLocExt>');
  lines.push('        <aplicConvDobTrib>NA</aplicConvDobTrib>');
  lines.push('        <pagExtSujRetNorLeg>NA</pagExtSujRetNorLeg>');
  lines.push('      </pagoExterior>');

  // <formasDePago>: obligatorio cuando total > $500 (desde dic 2023).
  // Debe ir ANTES de <air> según el XSD del SRI. Solo contiene <formaPago>XX</formaPago>.
  if (totalFactura > 500) {
    const rawFp = r.forma_pago || '';
    const fp = /^\d+$/.test(rawFp) ? rawFp : getFormaPago(rawFp);
    lines.push('      <formasDePago>');
    lines.push(`        <formaPago>${fp}</formaPago>`);
    lines.push('      </formasDePago>');
  }

  // <air> — retención en la fuente de renta (va DESPUÉS de formasDePago según XSD)
  if (hasRenta || hasRenta2) {
    lines.push('      <air>');
    if (hasRenta) {
      const cod  = escXml(r.ret_renta_codigo || inferRetCodigo(n(r.ret_renta_pct) || 2));
      const pct  = pctCanonPorCodigo(cod, n(r.ret_renta_pct));
      // baseImpAir must satisfy: round(base * pct/100, 2) = valRetAir
      // So derive base from valRetAir to guarantee DIMM consistency
      const base = pct > 0 && rentaVal > 0
        ? Math.round((rentaVal / (pct / 100)) * 100) / 100
        : (n(r.ret_renta_base) > 0 ? n(r.ret_renta_base) : (base0 > 0 ? base0 : n(r.base_imponible)));
      lines.push('        <detalleAir>');
      lines.push(`          <codRetAir>${cod}</codRetAir>`);
      lines.push(`          <baseImpAir>${fmt2(base)}</baseImpAir>`);
      lines.push(`          <porcentajeAir>${fmt2(pct)}</porcentajeAir>`);
      lines.push(`          <valRetAir>${fmt2(rentaVal)}</valRetAir>`);
      lines.push('        </detalleAir>');
    }
    if (hasRenta2) {
      const cod2 = escXml(r.ret_renta2_codigo || inferRetCodigo(n(r.ret_renta2_pct) || 2));
      const pct2  = pctCanonPorCodigo(cod2, n(r.ret_renta2_pct));
      // Same: derive base from valRetAir
      const base2 = pct2 > 0 && renta2Val > 0
        ? Math.round((renta2Val / (pct2 / 100)) * 100) / 100
        : (n(r.ret_renta2_base) > 0 ? n(r.ret_renta2_base) : baseGrav);
      lines.push('        <detalleAir>');
      lines.push(`          <codRetAir>${cod2}</codRetAir>`);
      lines.push(`          <baseImpAir>${fmt2(base2)}</baseImpAir>`);
      lines.push(`          <porcentajeAir>${fmt2(pct2)}</porcentajeAir>`);
      lines.push(`          <valRetAir>${fmt2(renta2Val)}</valRetAir>`);
      lines.push('        </detalleAir>');
    }
    lines.push('      </air>');
    const retParts  = (r.ret_numero || '').split('-');
    const retEstab  = retParts[0] ? padLeft(retParts[0], 3) : padLeft(config.establecimiento || '001', 3);
    const retPto    = retParts[1] ? padLeft(retParts[1], 3) : padLeft(config.punto_emision || '001', 3);
    const retSecNum = retParts[2] ? parseInt(retParts[2], 10) : 0;
    const retAuthRaw = (r.ret_autorizacion || '').replace(/\s/g, '');
    const retAuth = retAuthRaw.length > 49 ? retAuthRaw.slice(0, 49) : retAuthRaw;
    if (retSecNum > 0 && retAuth.length >= 3) {
      lines.push(`      <estabRetencion1>${escXml(retEstab)}</estabRetencion1>`);
      lines.push(`      <ptoEmiRetencion1>${escXml(retPto)}</ptoEmiRetencion1>`);
      lines.push(`      <secRetencion1>${retSecNum}</secRetencion1>`);
      lines.push(`      <autRetencion1>${escXml(retAuth)}</autRetencion1>`);
      lines.push(`      <fechaEmiRet1>${fmtDate(r.ret_fecha || r.fecha)}</fechaEmiRet1>`);
    }
  }

  // <docModificado> — obligatorio para notas de crédito (tipo_comprobante '04')
  if (r.tipo_comprobante === '04' && r.cod_doc_modificado) {
    lines.push('      <docModificado>');
    lines.push(`        <tipoDocMod>${escXml(r.cod_doc_modificado)}</tipoDocMod>`);
    lines.push(`        <estabDocMod>${escXml(padLeft(r.estab_doc_modificado || '001', 3))}</estabDocMod>`);
    lines.push(`        <ptoEmiDocMod>${escXml(padLeft(r.pto_emi_doc_modificado || '001', 3))}</ptoEmiDocMod>`);
    lines.push(`        <secDocMod>${escXml(r.sec_doc_modificado || '000000000')}</secDocMod>`);
    lines.push(`        <autDocMod>${escXml(r.aut_doc_modificado || '')}</autDocMod>`);
    lines.push('      </docModificado>');
  }

  lines.push('    </detalleCompras>');
}

function pushDetalleVentas(lines: string[], group: VentaRow[], config: SRIConfig) {
  const first = group[0];
  const numComp = group.length;
  const sumBase0 = group.reduce((s, v) => s + v.base_0, 0);
  const sumBase5 = group.reduce((s, v) => s + v.base_imponible_5, 0);
  const sumBaseGrav = group.reduce((s, v) => s + v.base_imponible, 0);
  const sumIva = group.reduce((s, v) => s + v.monto_iva, 0);
  const sumIva5 = group.reduce((s, v) => s + v.monto_iva5, 0);
  const sumNoObj = group.reduce((s, v) => s + v.base_no_objeto, 0);
  lines.push('    <detalleVentas>');
  lines.push(`      <tpIdCliente>${escXml(first.tipo_id_cliente)}</tpIdCliente>`);
  lines.push(`      <idCliente>${escXml(first.id_cliente)}</idCliente>`);
  lines.push(`      <parteRelVtas>NO</parteRelVtas>`);
  lines.push(`      <tipoComprobante>${escXml(first.tipo_comprobante)}</tipoComprobante>`);
  lines.push(`      <tipoEmision>${escXml(first.tipo_emision)}</tipoEmision>`);
  lines.push(`      <numeroComprobantes>${numComp}</numeroComprobantes>`);
  lines.push(`      <baseNoGraIva>${fmt2(sumNoObj)}</baseNoGraIva>`);
  lines.push(`      <baseImponible>${fmt2(sumBase0)}</baseImponible>`);
  lines.push(`      <baseImpGrav>${fmt2(sumBaseGrav + sumBase5)}</baseImpGrav>`);
  lines.push(`      <montoIva>${fmt2(sumIva + sumIva5)}</montoIva>`);
  lines.push(`      <montoIce>0.00</montoIce>`);
  lines.push(`      <valorRetIva>0.00</valorRetIva>`);
  lines.push(`      <valorRetRenta>0.00</valorRetRenta>`);
  lines.push('      <pagos>');
  lines.push('        <pago>');
  lines.push(`          <formaPago>${escXml(first.tipo_pago || '20')}</formaPago>`);
  lines.push(`          <total>${fmt2(sumBaseGrav + sumBase5 + sumBase0 + sumNoObj + sumIva + sumIva5)}</total>`);
  lines.push('        </pago>');
  lines.push('      </pagos>');
  lines.push('    </detalleVentas>');
}

function groupVentas(ventas: VentaRow[]): Map<string, VentaRow[]> {
  const grouped = new Map<string, VentaRow[]>();
  for (const v of ventas) {
    const key = `${v.tipo_id_cliente}|${v.id_cliente}|${v.tipo_comprobante}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(v);
  }
  return grouped;
}

function xmlHeader(config: SRIConfig, year: number, month: number, totalVentas: number): string[] {
  return [
    '<?xml version="1.0" encoding="ISO-8859-1"?>',
    '<iva>',
    '  <TipoIDInformante>R</TipoIDInformante>',
    `  <IdInformante>${escXml(config.ruc)}</IdInformante>`,
    `  <razonSocial>${escXml(config.razon_social)}</razonSocial>`,
    `  <Anio>${year}</Anio>`,
    `  <Mes>${padLeft(month, 2)}</Mes>`,
    `  <numEstabRuc>${padLeft(config.establecimiento || '001', 3)}</numEstabRuc>`,
    `  <totalVentas>${fmt2(totalVentas)}</totalVentas>`,
    '  <codigoOperativo>IVA</codigoOperativo>',
  ];
}

function validateXmlBalance(xml: string): string[] {
  const errors: string[] = [];

  // Use a real XML parser (DOMParser) when available
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      // Extract concise message
      const msg = parseErr.textContent || 'XML mal formado';
      const firstLine = msg.split('\n').find(l => l.trim()) || msg;
      errors.push(firstLine.trim().slice(0, 200));
    }
    return errors;
  } catch {
    // DOMParser not available — fall back to counter
  }

  // Fallback: count total opens vs closes (not per-line)
  const opens  = (xml.match(/<detalleCompras>/g) || []).length;
  const closes = (xml.match(/<\/detalleCompras>/g) || []).length;
  if (opens !== closes) {
    errors.push(`detalleCompras desbalanceado: ${opens} aperturas vs ${closes} cierres`);
  }
  return errors;
}

function buildXmlCompleto(config: SRIConfig, year: number, month: number, compras: CompraRow[], ventas: VentaRow[]): string {
  const totalVentas = ventas.reduce((s, v) => s + (isFinite(v.total) ? v.total : 0), 0);
  const lines: string[] = [
    ...xmlHeader(config, year, month, totalVentas),
  ];

  if (compras.length > 0) {
    lines.push('  <compras>');
    for (const r of compras) pushDetalleCompras(lines, r, config);
    lines.push('  </compras>');
  }

  if (ventas.length > 0) {
    lines.push('  <ventas>');
    for (const [, group] of groupVentas(ventas)) pushDetalleVentas(lines, group, config);
    lines.push('  </ventas>');
  }
  if (ventas.length > 0) {
    const totalVentasEstab = totalVentas;
    const primerEstab = padLeft(ventas[0]?.establecimiento || config.establecimiento || '001', 3);
    lines.push('  <ventasEstablecimiento>');
    lines.push(`    <codEstab>${escXml(primerEstab)}</codEstab>`);
    lines.push(`    <ventasEstab>${fmt2(totalVentasEstab)}</ventasEstab>`);
    lines.push(`    <ivaComp>0.00</ivaComp>`);
    lines.push('  </ventasEstablecimiento>');
  }

  lines.push('</iva>');
  return lines.join('\n');
}

function downloadXml(xml: string, filename: string) {
  // SRI DIMM requires ISO-8859-1. Replace any non-Latin-1 chars before encoding.
  const declared = xml.replace(/[^\x00-\xFF]/g, '?');
  const bytes = new Uint8Array(declared.length);
  for (let i = 0; i < declared.length; i++) {
    bytes[i] = declared.charCodeAt(i) & 0xff;
  }
  const blob = new Blob([bytes], { type: 'text/xml;charset=iso-8859-1' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ATSReport() {
  const months = getAvailableMonths();
  const [selectedMonth, setSelectedMonth] = useState<AnoMes>(months[0]);
  const [loading, setLoading] = useState(false);
  const [config, setConfig] = useState<SRIConfig | null>(null);
  const [compras, setCompras] = useState<CompraRow[]>([]);
  const [ventas, setVentas] = useState<VentaRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [expandedSection, setExpandedSection] = useState<'compras' | 'ventas' | null>('compras');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [showDocModModal, setShowDocModModal] = useState(false);
  const [docModEdits, setDocModEdits] = useState<Record<string, { cod: string; estab: string; ptoEmi: string; sec: string; aut: string }>>({});
  const [savingDocMod, setSavingDocMod] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{ matched: number; unmatched: string[] } | null>(null);

  useEffect(() => { loadSRIConfig(); }, []);

  const loadSRIConfig = async () => {
    const { data } = await supabase.from('sri_configuration').select('ruc, razon_social, nombre_comercial, obligado_contabilidad, establecimiento, punto_emision, tarifa_iva').maybeSingle();
    if (data) setConfig({ ...data, tarifa_iva: (data as any).tarifa_iva ?? 15 } as SRIConfig);
  };

  const loadData = async () => {
    setLoading(true);
    setWarnings([]);
    const { start, end } = monthRange(selectedMonth.year, selectedMonth.month);
    const warn: string[] = [];

    try {
      // ── Cargar todos los proveedores para lookup por nombre cuando no hay supplier_id ──
      const { data: allSuppliers } = await supabase
        .from('suppliers')
        .select('id, name, ruc, supplier_type');

      // Mapa: nombre normalizado → { ruc, supplier_type }
      const norm = (s: string) => s?.toLowerCase().replace(/[^a-z0-9]/g, '') || '';
      const supplierByName = new Map<string, { ruc: string; supplier_type: string }>();
      for (const s of (allSuppliers || [])) {
        if (s.ruc) supplierByName.set(norm(s.name), { ruc: s.ruc, supplier_type: s.supplier_type || 'sociedad' });
      }
      // Mapa adicional: ruc → { ruc, supplier_type } para búsqueda directa por RUC
      const supplierByRuc = new Map<string, { ruc: string; supplier_type: string }>();
      for (const s of (allSuppliers || [])) {
        if (s.ruc) supplierByRuc.set(s.ruc.trim(), { ruc: s.ruc, supplier_type: s.supplier_type || 'sociedad' });
      }

      const lookupSupplier = (name: string, linked: { ruc?: string; supplier_type?: string } | null, directRuc?: string) => {
        // 1. Prioridad: join directo con suppliers (supplier_id presente)
        if (linked?.ruc) return { ruc: linked.ruc, supplier_type: linked.supplier_type || 'sociedad' };
        // 2. RUC guardado directamente en la factura (supplier_ruc)
        if (directRuc) {
          const byRuc = supplierByRuc.get(directRuc.trim());
          return { ruc: directRuc, supplier_type: byRuc?.supplier_type || 'sociedad' };
        }
        // 3. Búsqueda por nombre normalizado
        const hit = supplierByName.get(norm(name));
        return hit || { ruc: '', supplier_type: 'sociedad' };
      };

      // ── COMPRAS: product_entries (join con suppliers para obtener RUC y tipo) ─
      const { data: entries } = await supabase
        .from('product_entries')
        .select('id, invoice_number, entry_date, supplier, supplier_id, supplier_ruc, iva_percentage, invoice_value, ice_valor, payment_method, retention_calculated, retention_base_gravada, retention_base_iva, retention_renta_codigo, retention_renta_porcentaje, retention_renta_valor, retention_iva_porcentaje, retention_iva_valor, retention_numero, retention_fecha_emision, retention_renta2_codigo, retention_renta2_porcentaje, retention_renta2_base, retention_renta2_valor, retention_numero_autorizacion, suppliers(ruc, supplier_type)')
        .gte('entry_date', start)
        .lte('entry_date', end)
        .not('entry_type', 'in', '("promo","promo_free")')
        .order('entry_date');

      // ── COMPRAS: expenses ─────────────────────────────────────────────────
      const { data: expRows } = await supabase
        .from('expenses')
        .select('id, invoice_number, date, supplier, supplier_ruc, amount, subtotal, subtotal_iva5, subtotal_iva15, iva_amount, iva5_amount, payment_method, auth_number, supplier_type, activity_type, document_type, retention_calculated, retention_base_gravada, retention_base_iva, retention_renta_codigo, retention_renta_porcentaje, retention_renta_valor, retention_iva_porcentaje, retention_iva_valor, retention_numero, retention_fecha_emision, retention_renta2_codigo, retention_renta2_porcentaje, retention_renta2_base, retention_renta2_valor, retention_numero_autorizacion, cod_doc_modificado, estab_doc_modificado, pto_emi_doc_modificado, sec_doc_modificado, aut_doc_modificado')
        .gte('date', start)
        .lte('date', end)
        .order('date');

      // ── VENTAS: invoices (electrónicas) ───────────────────────────────────
      const { data: invoiceRows } = await supabase
        .from('invoices')
        .select('id, numero_factura, establecimiento, punto_emision, secuencial, fecha_emision, customer_identificacion, customer_razon_social, subtotal_sin_impuestos, subtotal_iva_0, subtotal_iva, iva_12, importe_total, estado, numero_autorizacion')
        .gte('fecha_emision', start)
        .lte('fecha_emision', end + 'T23:59:59')
        .order('fecha_emision');

      // Build compras rows
      const comprasRows: CompraRow[] = [];
      const tarifaIva = config?.tarifa_iva ?? 15;

      // From product_entries (facturas de proveedores) — una fila por factura única
      const seenInvoices = new Set<string>();
      for (const e of (entries || [])) {
        const key = `${e.invoice_number}-${e.supplier}`;
        if (seenInvoices.has(key)) continue;
        seenInvoices.add(key);

        const linked = (e as any).suppliers as { ruc?: string; supplier_type?: string } | null;
        const directRuc = (e as any).supplier_ruc as string | undefined;
        const { ruc, supplier_type: tipoContrib } = lookupSupplier(e.supplier, linked, directRuc);

        // invoice_value por fila es el valor de cada producto — sumar todos los de la misma factura
        const allInFacura = (entries || []).filter(x => x.invoice_number === e.invoice_number && x.supplier === e.supplier);
        const totalFactura = allInFacura.reduce((s, x) => s + (parseFloat(x.invoice_value as any) || 0), 0);

        const ivaPct = parseFloat(e.iva_percentage as any) || 0;
        const retBaseGravada = allInFacura.find(x => parseFloat(x.retention_base_gravada as any) > 0);
        const baseImponible = ivaPct > 0
          ? (retBaseGravada ? parseFloat(retBaseGravada.retention_base_gravada as any) : totalFactura / (1 + ivaPct / 100))
          : 0;
        const base0 = ivaPct === 0 ? totalFactura : 0;
        const retBaseIva = allInFacura.find(x => parseFloat(x.retention_base_iva as any) > 0);
        const monto_iva = ivaPct > 0
          ? (retBaseIva ? parseFloat(retBaseIva.retention_base_iva as any) : parseFloat((totalFactura - baseImponible).toFixed(2)))
          : 0;
        const montoIce = allInFacura.reduce((s, x) => s + (parseFloat((x as any).ice_valor as any) || 0), 0);

        if (!ruc) warn.push(`Factura "${e.invoice_number}" (${e.supplier}) sin RUC — agrega el RUC en Gestión de Proveedores para completar el ATS.`);

        const retRow = allInFacura.find(x => x.retention_renta_codigo) || e;
        const retAuth = (retRow as any).retention_numero_autorizacion || '';

        comprasRows.push({
          id: e.id,
          fecha: fmtDate(e.entry_date || ''),
          tipo_comprobante: '01',
          tipo_comprobante_label: 'Factura',
          serie: '',
          numero: e.invoice_number || '',
          numero_autorizacion: '',
          ruc_proveedor: ruc,
          razon_social_proveedor: e.supplier || '',
          tipo_id_proveedor: detectTipoIdProv(ruc),
          base_no_objeto: 0,
          base_exenta: 0,
          base_0: base0,
          base_imponible: baseImponible,
          base_imponible_5: 0,
          base_imponible_15: 0,
          monto_iva,
          monto_iva5: 0,
          monto_ice: montoIce,
          ret_renta_codigo: retRow.retention_renta_codigo || '',
          ret_renta_base: parseFloat(retRow.retention_base_gravada as any) || baseImponible,
          ret_renta_pct: parseFloat(retRow.retention_renta_porcentaje as any) || 0,
          ret_renta_valor: parseFloat(retRow.retention_renta_valor as any) || 0,
          ret_renta2_codigo: retRow.retention_renta2_codigo || '',
          ret_renta2_base: parseFloat(retRow.retention_renta2_base as any) || 0,
          ret_renta2_pct: parseFloat(retRow.retention_renta2_porcentaje as any) || 0,
          ret_renta2_valor: parseFloat(retRow.retention_renta2_valor as any) || 0,
          ret_iva_pct: parseFloat(retRow.retention_iva_porcentaje as any) || 0,
          ret_iva_valor: parseFloat(retRow.retention_iva_valor as any) || 0,
          ret_numero: retRow.retention_numero || '',
          ret_fecha: fmtDate(retRow.retention_fecha_emision || ''),
          ret_autorizacion: retAuth,
          fuente: 'Factura Proveedor',
          tipo_contrib_proveedor: tipoContrib,
          activity_type: '',
          forma_pago: getFormaPago((e as any).payment_method),
          cod_doc_modificado: '',
          estab_doc_modificado: '',
          pto_emi_doc_modificado: '',
          sec_doc_modificado: '',
          aut_doc_modificado: '',
        });
      }

      // From expenses (gastos operativos)
      for (const ex of (expRows || [])) {
        const total = parseFloat(ex.amount) || 0;
        const subtotalIva15 = parseFloat((ex as any).subtotal_iva15) || 0;
        const subtotalIva5 = parseFloat((ex as any).subtotal_iva5) || 0;
        const subtotalRaw = parseFloat(ex.subtotal) || 0;
        const ivaAmount = parseFloat(ex.iva_amount) || 0;
        const iva5Amount = parseFloat((ex as any).iva5_amount) || 0;

        // subtotal_iva15 = base gravada 15% (solo base12)
        // subtotal = base0 + base12 (total sin IVA, campo legado)
        // Priority: if subtotal_iva15 is set, use it directly as base imponible
        let baseImponible: number;
        let base0: number;
        if (subtotalIva15 > 0 || ivaAmount > 0) {
          // Has IVA — use subtotal_iva15 as base gravada, rest is base0
          baseImponible = subtotalIva15 > 0
            ? subtotalIva15
            : (ivaAmount > 0 ? parseFloat((ivaAmount / (tarifaIva / 100)).toFixed(2)) : 0);
          // base0 = subtotal - base12. If subtotalRaw covers both, subtract
          base0 = subtotalRaw > 0 ? Math.max(0, parseFloat((subtotalRaw - baseImponible).toFixed(2))) : 0;
        } else {
          // No IVA at all — entire amount is base0
          baseImponible = 0;
          base0 = total > 0 ? total : subtotalRaw;
        }
        const baseImponible5 = subtotalIva5 > 0 ? subtotalIva5 : 0;
        const rucExpDirect = (ex as any).supplier_ruc || '';
        const { ruc: rucExpLookup, supplier_type: tipoContribLookup } = lookupSupplier(ex.supplier, rucExpDirect ? { ruc: rucExpDirect } : null);
        const rucExp = rucExpDirect || rucExpLookup;
        const tipoContrib = (ex as any).supplier_type || tipoContribLookup || 'sociedad';
        // Use stored document_type from import (01=Factura, 02=Nota de Venta, 04=Nota de Crédito)
        // Fall back to inferring from supplier_type for old records without document_type
        const storedDocType = (ex as any).document_type;
        const notesStr = ((ex as any).notes || '').toLowerCase();
        const isLiquidacion = !storedDocType && tipoContrib === 'persona_natural' && notesStr.includes('microsam');
        const tipoCompExp = storedDocType || (isLiquidacion ? '02' : '01');
        const COMP_LABELS: Record<string, string> = { '01': 'Factura', '02': 'Nota de Venta', '04': 'Nota de Crédito', '03': 'Liquidación de Compra' };
        const tipoCompLabel = COMP_LABELS[tipoCompExp] || 'Factura';
        if (!rucExp) warn.push(`Egreso "${ex.invoice_number || 'sin número'}" (${ex.supplier}) sin RUC — ingresa el RUC del proveedor en el módulo de Gastos.`);
        comprasRows.push({
          id: ex.id,
          fecha: fmtDate(ex.date || ''),
          tipo_comprobante: tipoCompExp,
          tipo_comprobante_label: tipoCompLabel,
          serie: '',
          numero: ex.invoice_number || '',
          numero_autorizacion: (ex as any).auth_number || '',
          ruc_proveedor: rucExp,
          razon_social_proveedor: ex.supplier || '',
          tipo_id_proveedor: detectTipoIdProv(rucExp),
          base_no_objeto: 0,
          base_exenta: 0,
          base_0: base0,
          base_imponible: baseImponible,
          base_imponible_5: baseImponible5,
          base_imponible_15: 0,
          monto_iva: ivaAmount,
          monto_iva5: iva5Amount,
          monto_ice: 0,
          ret_renta_codigo: ex.retention_renta_codigo || '',
          ret_renta_base: parseFloat(ex.retention_base_gravada) || baseImponible,
          ret_renta_pct: parseFloat(ex.retention_renta_porcentaje) || 0,
          ret_renta_valor: parseFloat(ex.retention_renta_valor) || 0,
          ret_renta2_codigo: ex.retention_renta2_codigo || '',
          ret_renta2_base: parseFloat(ex.retention_renta2_base) || 0,
          ret_renta2_pct: parseFloat(ex.retention_renta2_porcentaje) || 0,
          ret_renta2_valor: parseFloat(ex.retention_renta2_valor) || 0,
          ret_iva_pct: parseFloat(ex.retention_iva_porcentaje) || 0,
          ret_iva_valor: parseFloat(ex.retention_iva_valor) || 0,
          ret_numero: ex.retention_numero || '',
          ret_fecha: fmtDate(ex.retention_fecha_emision || ''),
          ret_autorizacion: (ex as any).retention_numero_autorizacion || '',
          fuente: 'Egreso',
          tipo_contrib_proveedor: tipoContrib,
          activity_type: (ex as any).activity_type || '',
          forma_pago: getFormaPago((ex as any).payment_method),
          cod_doc_modificado: (ex as any).cod_doc_modificado || '',
          estab_doc_modificado: (ex as any).estab_doc_modificado || '',
          pto_emi_doc_modificado: (ex as any).pto_emi_doc_modificado || '',
          sec_doc_modificado: (ex as any).sec_doc_modificado || '',
          aut_doc_modificado: (ex as any).aut_doc_modificado || '',
        });
      }

      // Sort compras by date
      comprasRows.sort((a, b) => a.fecha.localeCompare(b.fecha));

      // Build ventas rows (from electronic invoices)
      const ventasRows: VentaRow[] = [];
      for (const inv of (invoiceRows || [])) {
        const baseGrav = parseFloat(inv.subtotal_iva) || 0;
        const base0 = parseFloat(inv.subtotal_iva_0) || 0;
        const iva = parseFloat(inv.iva_12) || 0;
        const total = parseFloat(inv.importe_total) || 0;
        const clientId = inv.customer_identificacion || '9999999999999';
        // tipoEmision: E si tiene número de autorización (electrónica), F si no
        const isElectronic = !!(inv.numero_autorizacion && inv.numero_autorizacion.length >= 37);
        ventasRows.push({
          id: inv.id,
          fecha: fmtDate(inv.fecha_emision || ''),
          tipo_comprobante: '01', // facturas de venta — código 01 en ATS
          tipo_emision: isElectronic ? 'E' : 'F',
          serie_numero: inv.numero_factura || '',
          establecimiento: (inv as any).establecimiento || '',
          punto_emision: (inv as any).punto_emision || '',
          secuencial: (inv as any).secuencial || '',
          numero_autorizacion: inv.numero_autorizacion || '',
          tipo_id_cliente: detectTipoIdCliente(clientId),
          id_cliente: clientId,
          razon_social_cliente: inv.customer_razon_social || 'CONSUMIDOR FINAL',
          base_no_objeto: 0,
          base_exenta: 0,
          base_0: base0,
          base_imponible: baseGrav,
          base_imponible_5: 0,
          monto_iva: iva,
          monto_iva5: 0,
          total,
          tipo_pago: '01',
        });
      }

      setCompras(comprasRows);
      setVentas(ventasRows);
      setWarnings(warn);
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  };

  const [debugXml, setDebugXml] = useState<string | null>(null);

  // Sin filtros — todas las compras del período van al XML
  const comprasParaXml = compras.filter(r => {
    const baseGrav = isFinite(Number(r.base_imponible)) ? Number(r.base_imponible) : 0;
    const baseNoObj = isFinite(Number(r.base_no_objeto)) ? Number(r.base_no_objeto) : 0;
    const montoIva = isFinite(Number(r.monto_iva)) ? Number(r.monto_iva) : 0;
    const montoIce = isFinite(Number(r.monto_ice)) ? Number(r.monto_ice) : 0;
    const base0 = isFinite(Number(r.base_0)) ? Number(r.base_0) : 0;
    const total = baseGrav + baseNoObj + montoIva + montoIce + base0;
    if (!isFinite(total)) return false;
    return true;
  });

  const handleDownload = (tipo: 'compras' | 'ventas' | 'completo') => {
    if (!config) return;
    const { year, month } = selectedMonth;
    const mesStr = `${year}${padLeft(month, 2)}`;
    let xml = '';
    if (tipo === 'compras') {
      xml = buildXmlCompleto(config, year, month, comprasParaXml, []);
    } else if (tipo === 'ventas') {
      xml = buildXmlCompleto(config, year, month, [], ventas);
    } else {
      xml = buildXmlCompleto(config, year, month, comprasParaXml, ventas);
    }
    // Validar balance de etiquetas antes de exportar
    const balanceErrors = validateXmlBalance(xml);
    if (balanceErrors.length > 0) {
      alert(`ERROR en el XML generado:\n${balanceErrors.join('\n')}\n\nNo se descargará el archivo hasta resolver estos errores.`);
      return;
    }
    // Log lineas 110-125 para diagnostico DIMM
    const dl = xml.split('\n');
    let dbg = `=== XML REAL — LINEAS 110-125 (diagnostico DIMM) ===\nTotal lineas: ${dl.length}\n`;
    for (let i = 109; i <= Math.min(124, dl.length - 1); i++) {
      dbg += `L${i + 1} [${dl[i].length}chars]: ${JSON.stringify(dl[i])}\n`;
    }
    dbg += `\n=== ULTIMAS 5 LINEAS ===\n`;
    for (let i = Math.max(0, dl.length - 5); i < dl.length; i++) {
      dbg += `L${i + 1}: ${JSON.stringify(dl[i])}\n`;
    }
    setDebugXml(dbg);
    downloadXml(xml, `ATS_${tipo.toUpperCase()}_${mesStr}.xml`);
  };

  const handleShowDebug = () => {
    if (!config) return;
    const { year, month } = selectedMonth;
    const xml = buildXmlCompleto(config, year, month, comprasParaXml, ventas);
    const allLines = xml.split('\n');
    const balErrors = validateXmlBalance(xml);
    let out = `TOTAL LINES: ${allLines.length}\n`;
    out += `FACTURAS EN XML: ${comprasParaXml.length} (de ${compras.length} totales)\n`;
    out += `BALANCE ETIQUETAS: ${balErrors.length === 0 ? 'OK' : balErrors.join('; ')}\n\n`;
    const errorLines = [1023, 2305, 4825, 5554, 5669];
    for (const errLine of errorLines) {
      out += `=== AROUND LINE ${errLine} ===\n`;
      const start = Math.max(0, errLine - 5);
      const end = Math.min(allLines.length, errLine + 3);
      out += allLines.slice(start, end).map((l, i) => `${String(i + start + 1).padStart(5, ' ')}: ${l}`).join('\n');
      out += '\n\n';
    }
    setDebugXml(out);
  };

  const handlePruebaAbril = () => {
    if (!config) return;
    // 3 facturas sinteticas para probar la generacion de XML
    const pruebas: CompraRow[] = [
      {
        // Caso 1: proveedor con Ñ y tilde — sin retencion, total < 500
        id: 'test-1',
        fecha: '07/04/2026',
        tipo_comprobante: '01',
        serie: '001-001',
        numero: '001-001-000000101',
        numero_autorizacion: '2304202601179151636900110010010000001014000000011',
        ruc_proveedor: '0190452190001',
        razon_social_proveedor: 'DISTRIBUIDORA SEÑOR DE LA BUENA ESPERANZA CÍA.',
        tipo_id_proveedor: '01',
        base_no_objeto: 0, base_exenta: 0, base_0: 120.00,
        base_imponible: 0, base_imponible_5: 0, base_imponible_15: 0,
        monto_iva: 0, monto_iva5: 0, monto_ice: 0,
        ret_renta_codigo: '', ret_renta_base: 0, ret_renta_pct: 0, ret_renta_valor: 0,
        ret_renta2_codigo: '', ret_renta2_base: 0, ret_renta2_pct: 0, ret_renta2_valor: 0,
        ret_iva_pct: 0, ret_iva_valor: 0,
        ret_numero: '', ret_fecha: '', ret_autorizacion: '',
        fuente: 'test', tipo_contrib_proveedor: 'sociedad',
        tipo_comprobante_label: 'Factura', activity_type: '', forma_pago: 'credito',
      },
      {
        // Caso 2: retencion codigo 307 al 3.00%, total < 500
        id: 'test-2',
        fecha: '14/04/2026',
        tipo_comprobante: '01',
        serie: '001-001',
        numero: '001-001-000000202',
        numero_autorizacion: '1404202601179151636900110010010000002024000000021',
        ruc_proveedor: '1390012949001',
        razon_social_proveedor: 'LA FABRIL S.A.',
        tipo_id_proveedor: '01',
        base_no_objeto: 0, base_exenta: 0, base_0: 0,
        base_imponible: 200.00, base_imponible_5: 0, base_imponible_15: 0,
        monto_iva: 30.00, monto_iva5: 0, monto_ice: 0,
        ret_renta_codigo: '307', ret_renta_base: 200.00, ret_renta_pct: 3.00, ret_renta_valor: 6.00,
        ret_renta2_codigo: '', ret_renta2_base: 0, ret_renta2_pct: 0, ret_renta2_valor: 0,
        ret_iva_pct: 30, ret_iva_valor: 9.00,
        ret_numero: '001-001-000000010',
        ret_fecha: '14/04/2026',
        ret_autorizacion: '1404202607139001294900110010010000000101234567811',
        fuente: 'test', tipo_contrib_proveedor: 'sociedad',
        tipo_comprobante_label: 'Factura', activity_type: '', forma_pago: 'credito',
      },
      {
        // Caso 3: total > $500, debe generar <pagos><formaPago>20</formaPago>
        id: 'test-3',
        fecha: '21/04/2026',
        tipo_comprobante: '01',
        serie: '001-001',
        numero: '001-001-000000303',
        numero_autorizacion: '2104202601179151636900110010010000003034000000031',
        ruc_proveedor: '0990018491001',
        razon_social_proveedor: 'UNILEVER ECUADOR S.A.',
        tipo_id_proveedor: '01',
        base_no_objeto: 0, base_exenta: 0, base_0: 0,
        base_imponible: 600.00, base_imponible_5: 0, base_imponible_15: 0,
        monto_iva: 90.00, monto_iva5: 0, monto_ice: 0,
        ret_renta_codigo: '', ret_renta_base: 0, ret_renta_pct: 0, ret_renta_valor: 0,
        ret_renta2_codigo: '', ret_renta2_base: 0, ret_renta2_pct: 0, ret_renta2_valor: 0,
        ret_iva_pct: 0, ret_iva_valor: 0,
        ret_numero: '', ret_fecha: '', ret_autorizacion: '',
        fuente: 'test', tipo_contrib_proveedor: 'sociedad',
        tipo_comprobante_label: 'Factura', activity_type: '', forma_pago: 'credito',
      },
    ];

    const xml = buildXmlCompleto(config, 2026, 4, pruebas, []);
    const balErrors = validateXmlBalance(xml);

    // Verificaciones especificas de los 3 casos
    const checks: { label: string; ok: boolean; detalle: string }[] = [];

    // A) Sin CDATA en el XML — razonSocial usa escXml, no CDATA
    const sinCdata = !xml.includes('CDATA');
    checks.push({ label: 'Caso 1: sin CDATA (razonSocial usa escXml)', ok: sinCdata, detalle: sinCdata ? 'correcto — sin CDATA' : 'CDATA encontrado — incorrecto' });

    // B) Codigo 307 con 3.00%
    const has307 = xml.includes('<codRetAir>307</codRetAir>');
    const hasPct3 = xml.includes('<porcentajeAir>3.00</porcentajeAir>');
    checks.push({ label: 'Caso 2: codRetAir=307 presente', ok: has307, detalle: has307 ? 'encontrado' : 'NO encontrado' });
    checks.push({ label: 'Caso 2: porcentajeAir=3.00', ok: hasPct3, detalle: hasPct3 ? 'encontrado' : 'NO encontrado' });

    // C) Caso 3 (sin air): detalleCompras del proveedor 0990018491001 debe tener formasDePago
    const caso3Block = xml.match(/<detalleCompras>[\s\S]*?0990018491001[\s\S]*?<\/detalleCompras>/);
    const caso3HasFormas = !!(caso3Block && caso3Block[0].includes('<formasDePago>'));
    const caso3FormasBeforeAir = !caso3Block || !caso3Block[0].includes('<air>') ||
      caso3Block[0].indexOf('<formasDePago>') < caso3Block[0].indexOf('<air>');
    checks.push({ label: 'Caso 3: <formasDePago> en detalleCompras >$500', ok: caso3HasFormas, detalle: caso3HasFormas ? 'encontrado' : 'NO encontrado' });
    checks.push({ label: 'Caso 3: formasDePago va ANTES de air (orden XSD)', ok: caso3FormasBeforeAir, detalle: caso3FormasBeforeAir ? 'correcto' : 'FAIL — air aparece primero' });

    // D) Balance de etiquetas — contar aperturas y cierres
    const opens  = (xml.match(/<detalleCompras>/g) || []).length;
    const closes = (xml.match(/<\/detalleCompras>/g) || []).length;
    const balanced = opens === 3 && closes === 3;
    checks.push({ label: `Balance <detalleCompras>: ${opens} aperturas / ${closes} cierres`, ok: balanced, detalle: balanced ? 'OK — 3/3' : `FAIL — ${opens} aperturas, ${closes} cierres` });

    // E) autRetencion1 exactamente 49 digitos
    const authMatch = xml.match(/<autRetencion1>([^<]+)<\/autRetencion1>/);
    if (authMatch) {
      const authLen = authMatch[1].length;
      checks.push({ label: `autRetencion1 tiene ${authLen} digitos (debe ser 49)`, ok: authLen === 49, detalle: authLen === 49 ? 'OK' : `FAIL — tiene ${authLen}` });
    } else {
      checks.push({ label: 'autRetencion1 presente en XML', ok: false, detalle: 'NO encontrado — revisar caso 2' });
    }

    const allOk = checks.every(c => c.ok);
    let out = `=== PRUEBA ATS ABRIL 2026 ===\n`;
    out += `RESULTADO GLOBAL: ${allOk ? '✓ TODOS LOS CHECKS PASAN' : '✗ HAY FALLOS'}\n\n`;
    out += `CHECKS:\n`;
    checks.forEach(c => { out += `  ${c.ok ? '[OK]' : '[FAIL]'} ${c.label}: ${c.detalle}\n`; });
    // Mostrar lineas 110-125 para diagnostico DIMM
    const xmlLines = xml.split('\n');
    out += `\n=== LINEAS 110-125 (diagnostico DIMM) ===\n`;
    for (let i = 109; i <= Math.min(124, xmlLines.length - 1); i++) {
      out += `L${i + 1}: ${xmlLines[i]}\n`;
    }
    out += `Total lineas: ${xmlLines.length}\n`;
    out += `\n=== XML COMPLETO ===\n`;
    out += xml;
    setDebugXml(out);
    downloadXml(xml, 'ATS_PRUEBA_ABRIL_2026.xml');
  };

  const downloadDocModTemplate = () => {
    const ncRows = compras.filter(r => r.tipo_comprobante === '04' && !r.cod_doc_modificado);
    const header = 'ruc_proveedor,proveedor,nc_numero,nc_estab,nc_ptoemi,nc_sec,docModifica,estabModifi,ptoEmiModi,secModifica,autModifica';
    const rows = ncRows.map(r => {
      const parts = r.numero.split('-');
      const estab  = parts[0] || '';
      const ptoEmi = parts[1] || '';
      const sec    = parts[2] || '';
      return `"${r.ruc_proveedor}","${r.razon_social_proveedor}","${r.numero}","${estab}","${ptoEmi}","${sec}",01,,,, `;
    });
    const csv = [header, ...rows].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla_docModificado.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDocModCsvImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const lines = text.split(/\r?\n/).filter(l => l.trim());
      if (lines.length < 2) return;

      const splitLine = (line: string): string[] => {
        const result: string[] = [];
        let cur = '';
        let inQ = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
          else if ((ch === ',' || ch === '\t') && !inQ) { result.push(cur.trim()); cur = ''; }
          else cur += ch;
        }
        result.push(cur.trim());
        return result;
      };

      const header = splitLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const col = (names: string[]) => names.reduce((found, n) => found >= 0 ? found : header.findIndex(h => h.includes(n)), -1);

      // Column detection — works for Microsam export AND for the downloaded template
      const iRuc    = col(['rucprov', 'ruc', 'identificacion']);
      const iNcNum  = col(['ncnumero', 'numeronc', 'nrocomp', 'comprobante', 'numero']);
      const iNcEstab= col(['ncestab', 'establecimiento', 'estabcomp']);
      const iNcPto  = col(['ncptoemi', 'ptoemicomp', 'ptoemicomp']);
      const iNcSec  = col(['ncsec', 'seccomp']);
      const iDocMod = col(['docmodifica', 'coddocmod', 'tipodoc', 'docmod']);
      const iEstab  = col(['estabmodifi', 'estabmod']);
      const iPtoEmi = col(['ptoemimodi', 'ptoemimod']);
      const iSec    = col(['secmodifica', 'secmod']);
      const iAut    = col(['autmodifica', 'autmod', 'autorizacion', 'auth']);

      type DocModVal = { cod: string; estab: string; ptoEmi: string; sec: string; aut: string };

      // Build TWO lookup maps:
      // 1. by "ruc|estab|ptoemi|sec" (for template — most reliable)
      // 2. by "ruc|rowIndex" — fallback to match by RUC+position when NC_number not in Microsam
      const byKey  = new Map<string, DocModVal>();
      const byRucAndSeq = new Map<string, DocModVal[]>();

      for (let i = 1; i < lines.length; i++) {
        const cols = splitLine(lines[i]);
        if (cols.length < 4) continue;
        const codRaw = iDocMod >= 0 ? (cols[iDocMod] || '01') : '01';
        const cod    = codRaw.replace(/\D/g, '').padStart(2, '0') || '01';
        const estab  = iEstab >= 0  ? (cols[iEstab] || '').replace(/\D/g, '').padStart(3, '0') : '';
        const ptoEmi = iPtoEmi >= 0 ? (cols[iPtoEmi] || '').replace(/\D/g, '').padStart(3, '0') : '';
        const sec    = iSec >= 0    ? (cols[iSec] || '').replace(/\D/g, '').padStart(9, '0') : '';
        const aut    = iAut >= 0    ? (cols[iAut] || '') : '';
        if (!estab && !ptoEmi && !sec && !aut) continue;
        const val: DocModVal = { cod, estab, ptoEmi, sec, aut };

        // Key by full NC number (from template nc_numero column)
        if (iNcNum >= 0) {
          const ncNum = (cols[iNcNum] || '').trim();
          if (ncNum) byKey.set(ncNum, val);
        }

        // Key by ruc+nc_estab+nc_ptoemi+nc_sec (from template)
        if (iRuc >= 0 && iNcEstab >= 0 && iNcPto >= 0 && iNcSec >= 0) {
          const ruc  = (cols[iRuc] || '').trim();
          const ne   = (cols[iNcEstab] || '').replace(/\D/g, '').padStart(3, '0');
          const np   = (cols[iNcPto]   || '').replace(/\D/g, '').padStart(3, '0');
          const ns   = (cols[iNcSec]   || '').replace(/\D/g, '').padStart(9, '0');
          if (ruc) byKey.set(`${ruc}|${ne}|${np}|${ns}`, val);
        }

        // Group by RUC for Microsam fallback (same order as DB rows)
        if (iRuc >= 0) {
          const ruc = (cols[iRuc] || '').trim();
          if (ruc) {
            if (!byRucAndSeq.has(ruc)) byRucAndSeq.set(ruc, []);
            byRucAndSeq.get(ruc)!.push(val);
          }
        }
      }

      const ncRows = compras.filter(r => r.tipo_comprobante === '04' && !r.cod_doc_modificado);
      const newEdits = { ...docModEdits };
      let matched = 0;
      const unmatched: string[] = [];
      const rucUsedIdx = new Map<string, number>();

      for (const r of ncRows) {
        // 1. Match by full invoice number
        let hit = byKey.get(r.numero) || byKey.get(r.numero.replace(/\s/g, ''));

        // 2. Match by ruc|estab|ptoemi|sec
        if (!hit) {
          const parts = r.numero.split('-');
          const ke = (parts[0] || '').padStart(3, '0');
          const kp = (parts[1] || '').padStart(3, '0');
          const ks = (parts[2] || '').padStart(9, '0');
          hit = byKey.get(`${r.ruc_proveedor}|${ke}|${kp}|${ks}`);
        }

        // 3. Microsam fallback: match by RUC in order of rows
        if (!hit && byRucAndSeq.has(r.ruc_proveedor)) {
          const list = byRucAndSeq.get(r.ruc_proveedor)!;
          const idx = rucUsedIdx.get(r.ruc_proveedor) || 0;
          if (idx < list.length) {
            hit = list[idx];
            rucUsedIdx.set(r.ruc_proveedor, idx + 1);
          }
        }

        if (hit) {
          newEdits[r.id] = hit;
          matched++;
        } else {
          unmatched.push(r.numero);
        }
      }

      setDocModEdits(newEdits);
      setImportFeedback({ matched, unmatched });
    };
    reader.readAsText(file, 'UTF-8');
  };

  const openDocModModal = () => {
    const ncSinDatos = compras.filter(r => r.tipo_comprobante === '04' && !r.cod_doc_modificado);
    const initial: typeof docModEdits = {};
    for (const r of ncSinDatos) {
      initial[r.id] = { cod: '01', estab: '', ptoEmi: '', sec: '', aut: '' };
    }
    setDocModEdits(initial);
    setImportFeedback(null);
    setShowDocModModal(true);
  };

  const saveDocMod = async () => {
    setSavingDocMod(true);
    try {
      const ids = Object.keys(docModEdits);
      for (const id of ids) {
        const e = docModEdits[id];
        if (!e.estab || !e.ptoEmi || !e.sec || !e.aut) continue;
        await supabase.from('expenses').update({
          cod_doc_modificado: e.cod,
          estab_doc_modificado: e.estab,
          pto_emi_doc_modificado: e.ptoEmi,
          sec_doc_modificado: e.sec,
          aut_doc_modificado: e.aut,
        }).eq('id', id);
      }
      setShowDocModModal(false);
      // Reload data to refresh compras state
      await loadData();
    } finally {
      setSavingDocMod(false);
    }
  };

  // ── Totals ──────────────────────────────────────────────────────────────────
  const totCompras = {
    base0: compras.reduce((s, r) => s + r.base_0, 0),
    baseIva: compras.reduce((s, r) => s + r.base_imponible, 0),
    iva: compras.reduce((s, r) => s + r.monto_iva, 0),
    retRenta: compras.reduce((s, r) => s + r.ret_renta_valor + r.ret_renta2_valor, 0),
    retIva: compras.reduce((s, r) => s + r.ret_iva_valor, 0),
  };
  const totVentas = {
    base0: ventas.reduce((s, r) => s + r.base_0, 0),
    baseIva: ventas.reduce((s, r) => s + r.base_imponible, 0),
    iva: ventas.reduce((s, r) => s + r.monto_iva, 0),
    total: ventas.reduce((s, r) => s + r.total, 0),
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Anexo Transaccional Simplificado (ATS)</h1>
          <p className="text-sm text-gray-500 mt-1">Genera el archivo XML para subir al SRI en Servicios en Línea</p>
        </div>
        {config && (
          <div className="text-right text-sm text-gray-600">
            <div className="font-semibold text-gray-800">{config.razon_social}</div>
            <div className="font-mono text-gray-500">{config.ruc}</div>
          </div>
        )}
      </div>

      {!config && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-amber-800">
            <strong>Configura el SRI primero:</strong> Ve a Configuración SRI e ingresa tu RUC y razón social para poder generar el ATS.
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
        <div className="flex flex-wrap gap-4 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Período</label>
            <select
              value={`${selectedMonth.year}-${selectedMonth.month}`}
              onChange={e => {
                const [y, m] = e.target.value.split('-').map(Number);
                setSelectedMonth({ year: y, month: m });
                setLoaded(false);
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              {months.map(m => (
                <option key={`${m.year}-${m.month}`} value={`${m.year}-${m.month}`}>
                  {MESES[m.month - 1]} {m.year}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={loadData}
            disabled={loading || !config}
            className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold rounded-lg text-sm transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Cargando...' : 'Cargar datos'}
          </button>
        </div>
      </div>

      {/* Warnings */}
      {warnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <span className="text-sm font-semibold text-amber-800">Datos incompletos — revisar antes de presentar</span>
          </div>
          {warnings.map((w, i) => (
            <p key={i} className="text-xs text-amber-700 pl-6">• {w}</p>
          ))}
        </div>
      )}

      {/* DocModificado missing alert */}
      {loaded && compras.filter(r => r.tipo_comprobante === '04' && !r.cod_doc_modificado).length > 0 && (
        <div className="bg-red-50 border border-red-300 rounded-xl p-4 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-800">
                {compras.filter(r => r.tipo_comprobante === '04' && !r.cod_doc_modificado).length} Notas de Crédito (tipo 04) sin datos de documento modificado
              </p>
              <p className="text-xs text-red-600 mt-0.5">
                El DIMM rechazara el ATS con ERR:1. Haz clic en "Completar datos" para ingresar el documento original que modifica cada nota de credito.
              </p>
            </div>
          </div>
          <button
            onClick={openDocModModal}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg text-sm transition-colors flex-shrink-0"
          >
            <Edit2 className="w-4 h-4" />
            Completar datos
          </button>
        </div>
      )}

      {/* DocModificado edit modal */}
      {showDocModModal && (
        <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl my-8">
            <div className="flex items-start justify-between px-6 py-4 border-b border-gray-200 gap-4">
              <div className="flex-1">
                <h2 className="text-lg font-bold text-gray-900">Completar datos de documentos modificados</h2>
                <p className="text-sm text-gray-500 mt-0.5">
                  <strong className="text-gray-700">Opcion rapida:</strong> Descarga la plantilla CSV → abre en Excel → pega los 5 campos de Microsam (columnas amarillas) → guarda como CSV → importa aqui.
                </p>
                {importFeedback && (
                  <div className={`mt-2 text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-2 ${importFeedback.matched > 0 ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                    <CheckCircle className="w-3.5 h-3.5" />
                    {importFeedback.matched} filas importadas correctamente.
                    {importFeedback.unmatched.length > 0 && (
                      <span className="text-amber-700"> {importFeedback.unmatched.length} sin match: {importFeedback.unmatched.slice(0, 3).join(', ')}{importFeedback.unmatched.length > 3 ? '...' : ''}</span>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={downloadDocModTemplate}
                  className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg text-sm transition-colors border border-gray-300"
                  title="Descarga un CSV con las 56 NC prellenadas. Solo agrega los 5 campos de docModificado y vuelve a importar."
                >
                  <Download className="w-4 h-4" />
                  Descargar plantilla
                </button>
                <label className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm cursor-pointer transition-colors">
                  <FileText className="w-4 h-4" />
                  Importar CSV
                  <input type="file" accept=".csv,.txt" className="hidden" onChange={handleDocModCsvImport} />
                </label>
                <button onClick={() => { setShowDocModModal(false); setImportFeedback(null); }} className="text-gray-400 hover:text-gray-600 p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-6 overflow-x-auto">
              <table className="min-w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-50">
                    <th className="px-3 py-2 text-left font-semibold text-gray-600 border border-gray-200">Proveedor</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600 border border-gray-200">N° Nota Credito</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-700 bg-amber-50 border border-gray-200 w-20">Tipo Doc<br/><span className="font-normal text-gray-400">ej: 01</span></th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-700 bg-amber-50 border border-gray-200 w-20">Estab.<br/><span className="font-normal text-gray-400">ej: 001</span></th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-700 bg-amber-50 border border-gray-200 w-20">Pto. Emision<br/><span className="font-normal text-gray-400">ej: 001</span></th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-700 bg-amber-50 border border-gray-200 w-32">Secuencial<br/><span className="font-normal text-gray-400">ej: 000037238</span></th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-700 bg-amber-50 border border-gray-200 w-56">Num. Autorizacion<br/><span className="font-normal text-gray-400">49 digitos</span></th>
                  </tr>
                </thead>
                <tbody>
                  {compras.filter(r => r.tipo_comprobante === '04' && !r.cod_doc_modificado).map(r => {
                    const ed = docModEdits[r.id] || { cod: '01', estab: '', ptoEmi: '', sec: '', aut: '' };
                    const set = (field: keyof typeof ed, val: string) => setDocModEdits(prev => ({ ...prev, [r.id]: { ...ed, [field]: val } }));
                    return (
                      <tr key={r.id} className="hover:bg-gray-50">
                        <td className="px-3 py-2 border border-gray-200 text-gray-800 max-w-[160px] truncate">{r.razon_social_proveedor}</td>
                        <td className="px-3 py-2 border border-gray-200 font-mono text-gray-600">{r.numero}</td>
                        <td className="px-2 py-1.5 border border-gray-200 bg-amber-50">
                          <select
                            value={ed.cod}
                            onChange={e => set('cod', e.target.value)}
                            className="w-full px-1.5 py-1 border border-amber-300 rounded text-xs focus:ring-1 focus:ring-amber-500 bg-white"
                          >
                            <option value="01">01 - Factura</option>
                            <option value="02">02 - Nota Venta</option>
                            <option value="03">03 - Liq. Compra</option>
                            <option value="04">04 - Nota Credito</option>
                            <option value="05">05 - Nota Debito</option>
                          </select>
                        </td>
                        <td className="px-2 py-1.5 border border-gray-200 bg-amber-50">
                          <input
                            type="text"
                            value={ed.estab}
                            onChange={e => set('estab', e.target.value)}
                            placeholder="001"
                            maxLength={3}
                            className="w-full px-1.5 py-1 border border-amber-300 rounded text-xs focus:ring-1 focus:ring-amber-500"
                          />
                        </td>
                        <td className="px-2 py-1.5 border border-gray-200 bg-amber-50">
                          <input
                            type="text"
                            value={ed.ptoEmi}
                            onChange={e => set('ptoEmi', e.target.value)}
                            placeholder="001"
                            maxLength={3}
                            className="w-full px-1.5 py-1 border border-amber-300 rounded text-xs focus:ring-1 focus:ring-amber-500"
                          />
                        </td>
                        <td className="px-2 py-1.5 border border-gray-200 bg-amber-50">
                          <input
                            type="text"
                            value={ed.sec}
                            onChange={e => set('sec', e.target.value)}
                            placeholder="000000000"
                            maxLength={9}
                            className="w-full px-1.5 py-1 border border-amber-300 rounded text-xs focus:ring-1 focus:ring-amber-500"
                          />
                        </td>
                        <td className="px-2 py-1.5 border border-gray-200 bg-amber-50">
                          <input
                            type="text"
                            value={ed.aut}
                            onChange={e => set('aut', e.target.value)}
                            placeholder="49 digitos"
                            className="w-full px-1.5 py-1 border border-amber-300 rounded text-xs focus:ring-1 focus:ring-amber-500 font-mono"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-between gap-4">
              <p className="text-xs text-gray-500">
                Solo se guardaran las filas donde completes todos los campos (Estab., Pto. Emision, Secuencial y Autorizacion).
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => { setShowDocModModal(false); setImportFeedback(null); }}
                  className="px-4 py-2 border border-gray-300 text-gray-700 font-medium rounded-lg text-sm hover:bg-gray-50"
                >
                  Cancelar
                </button>
                <button
                  onClick={saveDocMod}
                  disabled={savingDocMod}
                  className="flex items-center gap-2 px-5 py-2 bg-green-600 hover:bg-green-700 disabled:bg-green-400 text-white font-semibold rounded-lg text-sm transition-colors"
                >
                  <Save className="w-4 h-4" />
                  {savingDocMod ? 'Guardando...' : 'Guardar y recargar ATS'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {loaded && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs text-gray-500 font-medium uppercase tracking-wide">Compras</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">{compras.length}</p>
              <p className="text-xs text-gray-500 mt-0.5">registros</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs text-gray-500 font-medium uppercase tracking-wide">Base Gravada Compras</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">${fmt2(totCompras.baseIva)}</p>
              <p className="text-xs text-gray-500 mt-0.5">IVA: ${fmt2(totCompras.iva)}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs text-gray-500 font-medium uppercase tracking-wide">Ventas</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">{ventas.length}</p>
              <p className="text-xs text-gray-500 mt-0.5">facturas electrónicas</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs text-gray-500 font-medium uppercase tracking-wide">Total Ventas</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">${fmt2(totVentas.total)}</p>
              <p className="text-xs text-gray-500 mt-0.5">IVA: ${fmt2(totVentas.iva)}</p>
            </div>
          </div>

          {/* Retention summary */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-wrap gap-6 text-sm">
            <div>
              <span className="text-blue-600 font-semibold">Ret. Renta total:</span>
              <span className="ml-2 font-bold text-blue-900">${fmt2(totCompras.retRenta)}</span>
            </div>
            <div>
              <span className="text-blue-600 font-semibold">Ret. IVA total:</span>
              <span className="ml-2 font-bold text-blue-900">${fmt2(totCompras.retIva)}</span>
            </div>
            <div>
              <span className="text-blue-600 font-semibold">Compras con retención:</span>
              <span className="ml-2 font-bold text-blue-900">{compras.filter(r => r.ret_renta_codigo || r.ret_renta_valor > 0 || r.ret_iva_pct > 0 || r.ret_iva_valor > 0).length} de {compras.length}</span>
            </div>
          </div>

          {/* Download buttons */}
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => handleDownload('completo')}
              className="flex items-center gap-2 px-5 py-2.5 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg text-sm transition-colors shadow-sm"
            >
              <Download className="w-4 h-4" />
              Descargar ATS Completo (XML)
            </button>
            <button
              onClick={() => handleDownload('compras')}
              className="flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-gray-50 text-gray-700 font-semibold rounded-lg text-sm border border-gray-300 transition-colors"
            >
              <Download className="w-4 h-4" />
              Solo Compras
            </button>
            <button
              onClick={() => handleDownload('ventas')}
              className="flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-gray-50 text-gray-700 font-semibold rounded-lg text-sm border border-gray-300 transition-colors"
            >
              <Download className="w-4 h-4" />
              Solo Ventas
            </button>
            <button
              onClick={handleShowDebug}
              className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-700 font-semibold rounded-lg text-sm border border-amber-300 transition-colors"
            >
              <FileText className="w-4 h-4" />
              Ver XML debug
            </button>
            <button
              onClick={handlePruebaAbril}
              className="flex items-center gap-2 px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold rounded-lg text-sm border border-emerald-300 transition-colors"
            >
              <CheckCircle className="w-4 h-4" />
              Prueba XML Abril (3 casos)
            </button>
          </div>

          {debugXml && (
            <div className="bg-gray-900 rounded-xl p-4 overflow-auto max-h-96">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs text-gray-400 font-mono">Resultado de validacion XML</span>
                <button onClick={() => setDebugXml(null)} className="text-xs text-gray-400 hover:text-white">Cerrar</button>
              </div>
              <pre className="text-xs text-green-300 font-mono whitespace-pre">{debugXml}</pre>
            </div>
          )}

          {/* Instructions */}
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 flex items-start gap-3 text-sm text-gray-600">
            <Info className="w-4 h-4 text-gray-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div>
                Para presentar el ATS: Descarga el XML → abre <strong>DIM Formularios</strong> del SRI → importa el archivo → valida y sube en <strong>Servicios en Línea &gt; Declaraciones &gt; Anexos</strong>.
              </div>
              <div className="text-xs text-gray-500">
                Tarifa IVA vigente: <strong className="text-gray-700">{config?.tarifa_iva ?? 15}%</strong>.
                Si el SRI cambia la tarifa, actualízala en <strong>Configuración SRI</strong> y los cálculos se ajustarán automáticamente.
              </div>
            </div>
          </div>

          {/* Detail tables */}
          {/* COMPRAS */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <button
              onClick={() => setExpandedSection(expandedSection === 'compras' ? null : 'compras')}
              className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <span className="font-semibold text-gray-900">Detalle Compras</span>
                <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full">{compras.length}</span>
              </div>
              {expandedSection === 'compras' ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
            </button>
            {expandedSection === 'compras' && (
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs">
                  <thead className="bg-gray-50 border-t border-gray-200">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">Fecha</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">Tipo</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">N° Comprobante</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">Proveedor</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">RUC</th>
                      <th className="px-3 py-2 text-right font-semibold text-gray-600">Base 0%</th>
                      <th className="px-3 py-2 text-right font-semibold text-gray-600">Base Grav.</th>
                      <th className="px-3 py-2 text-right font-semibold text-gray-600">IVA</th>
                      <th className="px-3 py-2 text-right font-semibold text-gray-600">Ret. Renta</th>
                      <th className="px-3 py-2 text-right font-semibold text-gray-600">Ret. IVA</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">N° Ret.</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-600">Fuente</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {compras.map(r => (
                      <tr key={r.id} className="hover:bg-gray-50">
                        <td className="px-3 py-2 font-mono text-gray-700">{r.fecha}</td>
                        <td className="px-3 py-2">
                          <span className="inline-block px-1.5 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700" title={r.tipo_comprobante_label}>
                            {r.tipo_comprobante} — {r.tipo_comprobante_label}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-gray-700">{r.numero}</td>
                        <td className="px-3 py-2 text-gray-900 max-w-[200px] truncate">{r.razon_social_proveedor}</td>
                        <td className={`px-3 py-2 font-mono ${r.ruc_proveedor ? 'text-gray-700' : 'text-red-500 font-semibold'}`}>{r.ruc_proveedor || 'SIN RUC'}</td>
                        <td className="px-3 py-2 text-right text-gray-700">{r.base_0 > 0 ? `$${fmt2(r.base_0)}` : '—'}</td>
                        <td className="px-3 py-2 text-right text-gray-700">{r.base_imponible > 0 ? `$${fmt2(r.base_imponible)}` : '—'}</td>
                        <td className="px-3 py-2 text-right text-gray-700">{r.monto_iva > 0 ? `$${fmt2(r.monto_iva)}` : '—'}</td>
                        <td className="px-3 py-2 text-right">
                          {r.ret_renta_valor > 0 || r.ret_renta2_valor > 0 ? (
                            <span className="text-red-700 font-semibold">${fmt2(r.ret_renta_valor + r.ret_renta2_valor)}</span>
                          ) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {r.ret_iva_valor > 0 ? (
                            <span className="text-red-700 font-semibold">${fmt2(r.ret_iva_valor)}</span>
                          ) : '—'}
                        </td>
                        <td className="px-3 py-2 font-mono text-gray-500">{r.ret_numero || '—'}</td>
                        <td className="px-3 py-2">
                          <span className={`inline-block px-1.5 py-0.5 rounded text-xs font-medium ${r.fuente === 'Egreso' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>
                            {r.fuente}
                          </span>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-gray-100 font-semibold">
                      <td colSpan={5} className="px-3 py-2 text-right text-gray-700 text-xs uppercase tracking-wide">TOTALES</td>
                      <td className="px-3 py-2 text-right text-gray-900">${fmt2(totCompras.base0)}</td>
                      <td className="px-3 py-2 text-right text-gray-900">${fmt2(totCompras.baseIva)}</td>
                      <td className="px-3 py-2 text-right text-gray-900">${fmt2(totCompras.iva)}</td>
                      <td className="px-3 py-2 text-right text-red-700">${fmt2(totCompras.retRenta)}</td>
                      <td className="px-3 py-2 text-right text-red-700">${fmt2(totCompras.retIva)}</td>
                      <td colSpan={2} />
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* VENTAS */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <button
              onClick={() => setExpandedSection(expandedSection === 'ventas' ? null : 'ventas')}
              className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <span className="font-semibold text-gray-900">Detalle Ventas</span>
                <span className="text-xs bg-green-100 text-green-700 font-semibold px-2 py-0.5 rounded-full">{ventas.length}</span>
                {ventas.length === 0 && (
                  <span className="text-xs text-gray-400">(solo facturas electrónicas emitidas)</span>
                )}
              </div>
              {expandedSection === 'ventas' ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
            </button>
            {expandedSection === 'ventas' && (
              <div className="overflow-x-auto">
                {ventas.length === 0 ? (
                  <div className="px-5 py-8 text-center text-sm text-gray-500">
                    No hay facturas electrónicas emitidas en este período.<br />
                    <span className="text-xs text-gray-400 mt-1 block">Las ventas en efectivo sin factura electrónica no se incluyen automáticamente en el ATS.</span>
                  </div>
                ) : (
                  <table className="min-w-full text-xs">
                    <thead className="bg-gray-50 border-t border-gray-200">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold text-gray-600">Fecha</th>
                        <th className="px-3 py-2 text-left font-semibold text-gray-600">N° Factura</th>
                        <th className="px-3 py-2 text-left font-semibold text-gray-600">Cliente</th>
                        <th className="px-3 py-2 text-left font-semibold text-gray-600">RUC/CI</th>
                        <th className="px-3 py-2 text-right font-semibold text-gray-600">Base 0%</th>
                        <th className="px-3 py-2 text-right font-semibold text-gray-600">Base Grav.</th>
                        <th className="px-3 py-2 text-right font-semibold text-gray-600">IVA</th>
                        <th className="px-3 py-2 text-right font-semibold text-gray-600">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {ventas.map(v => (
                        <tr key={v.id} className="hover:bg-gray-50">
                          <td className="px-3 py-2 font-mono text-gray-700">{v.fecha}</td>
                          <td className="px-3 py-2 font-mono text-gray-700">{v.serie_numero}</td>
                          <td className="px-3 py-2 text-gray-900 max-w-[180px] truncate">{v.razon_social_cliente}</td>
                          <td className="px-3 py-2 font-mono text-gray-500">{v.id_cliente}</td>
                          <td className="px-3 py-2 text-right text-gray-700">{v.base_0 > 0 ? `$${fmt2(v.base_0)}` : '—'}</td>
                          <td className="px-3 py-2 text-right text-gray-700">{v.base_imponible > 0 ? `$${fmt2(v.base_imponible)}` : '—'}</td>
                          <td className="px-3 py-2 text-right text-gray-700">{v.monto_iva > 0 ? `$${fmt2(v.monto_iva)}` : '—'}</td>
                          <td className="px-3 py-2 text-right font-semibold text-gray-900">${fmt2(v.total)}</td>
                        </tr>
                      ))}
                      <tr className="bg-gray-100 font-semibold">
                        <td colSpan={4} className="px-3 py-2 text-right text-gray-700 text-xs uppercase tracking-wide">TOTALES</td>
                        <td className="px-3 py-2 text-right text-gray-900">${fmt2(totVentas.base0)}</td>
                        <td className="px-3 py-2 text-right text-gray-900">${fmt2(totVentas.baseIva)}</td>
                        <td className="px-3 py-2 text-right text-gray-900">${fmt2(totVentas.iva)}</td>
                        <td className="px-3 py-2 text-right text-green-700">${fmt2(totVentas.total)}</td>
                      </tr>
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
