import { useState, useEffect } from 'react';
import { Calculator, FileText, CheckCircle, AlertTriangle, Info, Printer, Save, X, ChevronDown, ChevronRight, Download, Clock, XCircle, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';

// ─── Tablas vigentes de retención Ecuador 2024-2026 ─────────────────────────
// Fuente: Resolución NAC-DGERCGC14-00787 y reformas LORTI
export interface CodigoRetencion {
  codigo: string;
  concepto: string;
  porcentaje: number;
  aplica_a: string[]; // 'sociedad' | 'persona_natural' | 'persona_natural_no_obligada' | 'contribuyente_especial'
  tipo: 'bienes' | 'servicios' | 'ambos';
}

export const CODIGOS_RETENCION_RENTA: CodigoRetencion[] = [
  // ── Bienes / mercadería ──────────────────────────────────────────────────────
  { codigo: '312',  concepto: 'Transferencia de bienes muebles de naturaleza corporal', porcentaje: 2, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'bienes' },
  { codigo: '312A', concepto: 'Compras al productor: bienes bioacuáticos, forestales y del art. 27.1 LRTI', porcentaje: 1, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'bienes' },
  { codigo: '312C', concepto: 'Compras al comercializador: bienes bioacuáticos, forestales y del art. 27.1 LRTI', porcentaje: 1.75, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'bienes' },
  { codigo: '311',  concepto: 'Pagos a través de liquidación de compra (nivel cultural o rusticidad)', porcentaje: 3, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'bienes' },
  { codigo: '332',  concepto: 'Otras compras no sujetas a retención (incluye RIMPE Negocios Populares)', porcentaje: 0, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'ambos' },
  { codigo: '332B', concepto: 'Compra de bienes inmuebles', porcentaje: 0, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'bienes' },
  // ── Honorarios y servicios profesionales ────────────────────────────────────
  { codigo: '303',  concepto: 'Honorarios profesionales y demás pagos por servicios relacionados con el título profesional', porcentaje: 10, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '303A', concepto: 'Servicios profesionales prestados por sociedades residentes', porcentaje: 5, aplica_a: ['sociedad'], tipo: 'servicios' },
  { codigo: '304',  concepto: 'Servicios predomina intelecto — no relacionados con el título profesional', porcentaje: 10, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '304A', concepto: 'Comisiones y demás pagos por servicios predomina intelecto — no relacionados con el título', porcentaje: 10, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '304B', concepto: 'Pagos a notarios y registradores de la propiedad/mercantil por sus actividades', porcentaje: 10, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '304C', concepto: 'Pagos a deportistas, entrenadores, árbitros y cuerpo técnico por sus actividades', porcentaje: 10, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '304D', concepto: 'Pagos a artistas por sus actividades', porcentaje: 10, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '304E', concepto: 'Honorarios y demás pagos por servicios de docencia', porcentaje: 10, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  // ── Servicios generales ──────────────────────────────────────────────────────
  { codigo: '307',  concepto: 'Servicios predomina la mano de obra', porcentaje: 3, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '308',  concepto: 'Utilización o aprovechamiento de imagen o renombre (influencers, personas naturales, sociedades)', porcentaje: 10, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '309',  concepto: 'Servicios prestados por medios de comunicación y agencias de publicidad', porcentaje: 3, aplica_a: ['sociedad', 'persona_natural'], tipo: 'servicios' },
  { codigo: '310',  concepto: 'Servicio de transporte privado de pasajeros o transporte público/privado de carga', porcentaje: 1, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '319',  concepto: 'Cuotas de arrendamiento mercantil (prestado por sociedades), inclusive opción de compra', porcentaje: 2, aplica_a: ['sociedad'], tipo: 'servicios' },
  { codigo: '320',  concepto: 'Arrendamiento de bienes inmuebles', porcentaje: 10, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '322',  concepto: 'Seguros y reaseguros (primas y cesiones)', porcentaje: 2, aplica_a: ['sociedad'], tipo: 'servicios' },
  // ── Regalías / cánones ───────────────────────────────────────────────────────
  { codigo: '314A', concepto: 'Regalías por franquicias COESCCI — personas naturales', porcentaje: 10, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '314B', concepto: 'Cánones, derechos de autor, marcas, patentes COESCCI — personas naturales', porcentaje: 10, aplica_a: ['persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '314C', concepto: 'Regalías por franquicias COESCCI — sociedades', porcentaje: 10, aplica_a: ['sociedad'], tipo: 'servicios' },
  { codigo: '314D', concepto: 'Cánones, derechos de autor, marcas, patentes COESCCI — sociedades', porcentaje: 10, aplica_a: ['sociedad'], tipo: 'servicios' },
  // ── Rendimientos financieros ─────────────────────────────────────────────────
  { codigo: '323',  concepto: 'Rendimientos financieros pagados a naturales y sociedades (no IFIs)', porcentaje: 3, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '323A', concepto: 'Rendimientos financieros — depósitos Cta. Corriente', porcentaje: 3, aplica_a: ['sociedad', 'persona_natural'], tipo: 'servicios' },
  { codigo: '323E', concepto: 'Rendimientos financieros — depósito a plazo fijo gravados', porcentaje: 3, aplica_a: ['sociedad', 'persona_natural'], tipo: 'servicios' },
  { codigo: '323Q', concepto: 'Otros intereses y rendimientos financieros gravados', porcentaje: 3, aplica_a: ['sociedad', 'persona_natural'], tipo: 'servicios' },
  // ── Dividendos ───────────────────────────────────────────────────────────────
  { codigo: '325',  concepto: 'Anticipo dividendos', porcentaje: 25, aplica_a: ['persona_natural', 'sociedad'], tipo: 'servicios' },
  // ── Contribuyente especial ───────────────────────────────────────────────────
  { codigo: '320CE', concepto: 'Bienes — Contribuyente Especial (código 320)', porcentaje: 1, aplica_a: ['contribuyente_especial', 'grandes_contribuyentes'], tipo: 'bienes' },
  // ── Energía / construcción / otros ──────────────────────────────────────────
  { codigo: '343',  concepto: 'Otras retenciones aplicables al 1% (incluye RIMPE Emprendedores)', porcentaje: 1, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'ambos' },
  { codigo: '343A', concepto: 'Energía eléctrica', porcentaje: 2, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '343B', concepto: 'Actividades de construcción de obra material inmueble, urbanización, lotización o similares', porcentaje: 2, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'servicios' },
  { codigo: '343C', concepto: 'Recepción de botellas plásticas no retornables de PET', porcentaje: 2, aplica_a: ['sociedad', 'persona_natural'], tipo: 'bienes' },
  { codigo: '3440', concepto: 'Otras retenciones aplicables al 3%', porcentaje: 3, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'ambos' },
  { codigo: '344A', concepto: 'Pago local tarjeta crédito/débito reportada por emisora / entidades del sistema financiero', porcentaje: 2, aplica_a: ['sociedad', 'persona_natural'], tipo: 'servicios' },
  { codigo: '344B', concepto: 'Adquisición de sustancias minerales dentro del territorio nacional', porcentaje: 2, aplica_a: ['sociedad', 'persona_natural'], tipo: 'bienes' },
  { codigo: '346',  concepto: 'Otras retenciones aplicables a otros porcentajes', porcentaje: 0, aplica_a: ['sociedad', 'persona_natural', 'persona_natural_no_obligada'], tipo: 'ambos' },
];

// Porcentajes retención IVA vigentes
export const PORCENTAJES_RETENCION_IVA = [
  { valor: 0,   label: '0% — No aplica retención IVA' },
  { valor: 10,  label: '10% — Bienes (liquidación de compras)' },
  { valor: 20,  label: '20% — Servicios (liquidación de compras)' },
  { valor: 30,  label: '30% — Bienes' },
  { valor: 70,  label: '70% — Servicios' },
  { valor: 100, label: '100% — Honorarios, servicios profesionales' },
];

// Reglas automáticas por tipo de proveedor y actividad
function calcularRetencionAutomatica(
  supplierType: string,
  activityType: string,
  baseGravada: number,
  baseIva: number,
  ivaTotal: number
): {
  codigoRenta: string;
  conceptoRenta: string;
  pctRenta: number;
  valorRenta: number;
  pctIva: number;
  valorIva: number;
  notas: string;
} {
  // RIMPE: sin retención
  if (supplierType === 'rise') {
    return { codigoRenta: '', conceptoRenta: 'RIMPE — No aplica retención', pctRenta: 0, valorRenta: 0, pctIva: 0, valorIva: 0, notas: 'Proveedor RIMPE: exento de retención en la fuente' };
  }
  // Entidad pública
  if (supplierType === 'publico') {
    return { codigoRenta: '', conceptoRenta: 'Entidad Pública — No aplica', pctRenta: 0, valorRenta: 0, pctIva: 0, valorIva: 0, notas: 'Entidad pública: no sujeta a retención' };
  }
  // Grandes Contribuyentes: ellos retienen a quien les compra, nosotros NO les retenemos
  if (supplierType === 'grandes_contribuyentes') {
    return { codigoRenta: '', conceptoRenta: 'Grandes Contribuyentes — No aplica retención (ellos retienen)', pctRenta: 0, valorRenta: 0, pctIva: 0, valorIva: 0, notas: 'Grandes Contribuyentes: son agentes de retención. Ellos nos retienen a nosotros, no aplica emitirles retención.' };
  }
  // APC (Agente de Percepción y Contribución): aplica retención igual que Contribuyente Especial
  if (supplierType === 'apc') {
    return { codigoRenta: '320', conceptoRenta: 'APC — Agente Percepción y Contribución (bienes)', pctRenta: 1, valorRenta: parseFloat((baseGravada * 1 / 100).toFixed(2)), pctIva: 30, valorIva: parseFloat((ivaTotal * 30 / 100).toFixed(2)), notas: 'APC: aplica 1% renta (código 320) + 30% IVA. Verificar con su contador los códigos específicos.' };
  }

  let codigoRenta = '';
  let conceptoRenta = '';
  let pctRenta = 0;
  let pctIva = 0;
  let notas = '';

  if (supplierType === 'contribuyente_especial') {
    codigoRenta = '320CE';
    conceptoRenta = 'Contribuyente Especial — bienes (código 320)';
    pctRenta = 1;
    pctIva = 30;
    notas = 'Contribuyente Especial: retiene 1% renta (código 320) + 30% IVA en compra de bienes';
  } else if (activityType === 'servicios') {
    if (supplierType === 'persona_natural' || supplierType === 'persona_natural_no_obligada') {
      codigoRenta = '304';
      conceptoRenta = 'Servicios predomina intelecto — no relacionados con el título profesional';
      pctRenta = 10;
      pctIva = 100;
      notas = 'Persona Natural servicios: 10% renta (cód. 304) + 100% IVA';
    } else {
      codigoRenta = '303A';
      conceptoRenta = 'Servicios profesionales prestados por sociedades residentes';
      pctRenta = 5;
      pctIva = 70;
      notas = 'Sociedad servicios: 5% renta (cód. 303A) + 70% IVA';
    }
  } else {
    // Bienes / mercadería — caso más común en supermercados
    codigoRenta = '312';
    conceptoRenta = 'Transferencia de bienes muebles de naturaleza corporal';
    pctRenta = 2;
    if (supplierType === 'sociedad') {
      pctIva = 30;
      notas = 'Sociedad — bienes: 2% renta (cód. 312) + 30% IVA';
    } else {
      pctIva = 30;
      notas = 'Persona Natural — bienes: 2% renta (cód. 312) + 30% IVA';
    }
  }

  const valorRenta = parseFloat((baseGravada * pctRenta / 100).toFixed(2));
  const valorIva = parseFloat((ivaTotal * pctIva / 100).toFixed(2));

  return { codigoRenta, conceptoRenta, pctRenta, valorRenta, pctIva, valorIva, notas };
}

interface InvoiceGroup {
  invoice_number: string;
  supplier: string;
  supplier_id: string | null;
  supplier_ruc: string;
  date: string;
  subtotal: number;
  iva_total: number;
  grand_total: number;
  // retention fields
  retention_base_gravada?: number;
  retention_renta_codigo?: string;
  retention_renta_porcentaje?: number;
  retention_renta_valor?: number;
  retention_iva_porcentaje?: number;
  retention_iva_valor?: number;
  retention_numero?: string;
  retention_fecha_emision?: string;
  retention_calculated?: boolean;
  retention_sri_status?: string | null;
  // segunda línea retención renta
  retention_renta2_codigo?: string;
  retention_renta2_porcentaje?: number;
  retention_renta2_base?: number;
  retention_renta2_valor?: number;
  // supplier info
  supplier_type?: string;
  activity_type?: string;
}

interface Props {
  invoice: InvoiceGroup;
  onSaved?: () => void;
  onClose?: () => void;
  embedded?: boolean;
  expenseId?: string; // cuando se usa desde Egresos
}

export default function RetentionCalculator({ invoice, onSaved, onClose, embedded = false, expenseId }: Props) {
  const [supplierType, setSupplierType] = useState('sociedad');
  const [activityType, setActivityType] = useState('bienes');
  const [baseGravada, setBaseGravada] = useState('');
  const [baseIva, setBaseIva] = useState('');
  const [ivaTotal, setIvaTotal] = useState('');
  // Desglose multi-tasa IVA
  const [subtotal5, setSubtotal5] = useState('');
  const [iva5, setIva5] = useState('');
  const [subtotal15, setSubtotal15] = useState('');
  const [iva15, setIva15] = useState('');
  const [showMultiIva, setShowMultiIva] = useState(false);
  const [codigoRenta, setCodigoRenta] = useState('312');
  const [conceptoRenta, setConceptoRenta] = useState('Transferencia de bienes muebles de naturaleza corporal');
  const [pctRenta, setPctRenta] = useState('2'); // 312 bienes = 2% desde marzo 2026
  const [pctIva, setPctIva] = useState('30');
  const [retentionNumber, setRetentionNumber] = useState('');
  const [emissionDate, setEmissionDate] = useState(new Date().toLocaleDateString('en-CA'));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sriStatus, setSriStatus] = useState<'sin_procesar' | 'aprobado' | 'rechazado' | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [loadingSupplier, setLoadingSupplier] = useState(false);
  const [generatingXml, setGeneratingXml] = useState(false);
  const [sendingSri, setSendingSri] = useState(false);
  const [xmlGenerated, setXmlGenerated] = useState(false);
  const [xmlError, setXmlError] = useState<string | null>(null);
  const [sriSendResult, setSriSendResult] = useState<{ success: boolean; message: string; numero_autorizacion?: string } | null>(null);
  const [showCodesTable, setShowCodesTable] = useState(false);
  const [showCodesTable2, setShowCodesTable2] = useState(false);
  const [supplierName, setSupplierName] = useState(invoice.supplier || '');
  const [supplierRuc, setSupplierRuc] = useState(invoice.supplier_ruc || '');
  const [rucInput, setRucInput] = useState('');
  const [companyData, setCompanyData] = useState<{ ruc: string; razon_social: string; establecimiento: string; punto_emision: string; secuencial_retencion: number } | null>(null);

  // Segunda línea de retención renta (ej: 312A + 312 simultáneos)
  const [useSecondRenta, setUseSecondRenta] = useState(false);
  const [codigoRenta2, setCodigoRenta2] = useState('312');
  const [conceptoRenta2, setConceptoRenta2] = useState('Transferencia de bienes muebles de naturaleza corporal');
  const [pctRenta2, setPctRenta2] = useState('2');
  const [baseGravada2, setBaseGravada2] = useState('');

  // Computed values
  const bgNum = parseFloat(baseGravada) || 0;
  const bgNum2 = parseFloat(baseGravada2) || 0;
  const biNum = parseFloat(baseIva) || 0;
  const ivaNum = parseFloat(ivaTotal) || 0;
  const pctRentaNum = parseFloat(pctRenta) || 0;
  const pctRenta2Num = parseFloat(pctRenta2) || 0;
  const pctIvaNum = parseFloat(pctIva) || 0;
  const valorRenta = parseFloat((bgNum * pctRentaNum / 100).toFixed(2));
  const valorRenta2 = useSecondRenta ? parseFloat((bgNum2 * pctRenta2Num / 100).toFixed(2)) : 0;
  const valorIva = parseFloat((ivaNum * pctIvaNum / 100).toFixed(2));
  const totalRetenido = parseFloat((valorRenta + valorRenta2 + valorIva).toFixed(2));
  const valorAPagar = parseFloat((invoice.grand_total - totalRetenido).toFixed(2));

  useEffect(() => {
    loadCompanyData();
    loadSupplierData();
    // Pre-fill from invoice data
    const subtotal = invoice.subtotal || 0;
    const iva = invoice.iva_total || 0;
    setBaseGravada(subtotal.toFixed(2));
    setBaseIva(iva > 0 ? subtotal.toFixed(2) : '0');
    setIvaTotal(iva.toFixed(2));
    // If already calculated, restore values
    if (invoice.retention_calculated) {
      if (invoice.retention_renta_codigo) setCodigoRenta(invoice.retention_renta_codigo);
      if (invoice.retention_renta_porcentaje != null) setPctRenta(invoice.retention_renta_porcentaje.toString());
      if (invoice.retention_iva_porcentaje != null) setPctIva(invoice.retention_iva_porcentaje.toString());
      if (invoice.retention_numero) setRetentionNumber(invoice.retention_numero);
      if (invoice.retention_fecha_emision) setEmissionDate(invoice.retention_fecha_emision);
      // Restaurar segunda línea de retención si existe
      if (invoice.retention_renta2_codigo) {
        setUseSecondRenta(true);
        setCodigoRenta2(invoice.retention_renta2_codigo);
        if (invoice.retention_renta2_porcentaje != null) setPctRenta2(invoice.retention_renta2_porcentaje.toString());
        if (invoice.retention_renta2_base != null) setBaseGravada2(invoice.retention_renta2_base.toString());
      }
      setSaved(true);
    }
    if (invoice.retention_sri_status) {
      setSriStatus(invoice.retention_sri_status as any);
    } else if (invoice.retention_calculated) {
      setSriStatus('sin_procesar');
    }
  }, []);

  const loadCompanyData = async () => {
    const { data } = await supabase.from('sri_configuration').select('ruc, razon_social, establecimiento, punto_emision, secuencial_retencion').maybeSingle();
    if (data) {
      setCompanyData(data as any);
      // Auto-generate the retention number only if not already set
      if (!invoice.retention_numero) {
        const est = (data as any).establecimiento || '001';
        const pto = (data as any).punto_emision || '001';
        const seq = (data as any).secuencial_retencion || 1;
        setRetentionNumber(`${est}-${pto}-${String(seq).padStart(9, '0')}`);
      }
    }
  };

  const loadSupplierData = async () => {
    setLoadingSupplier(true);
    try {
      let data: { id?: string; name: string; ruc: string; supplier_type: string | null; activity_type: string | null } | null = null;

      // 1. Buscar por supplier_id (más preciso)
      if (invoice.supplier_id) {
        const { data: d } = await supabase
          .from('suppliers')
          .select('id, name, ruc, supplier_type, activity_type')
          .eq('id', invoice.supplier_id)
          .maybeSingle();
        data = d as typeof data;
      }

      // 2. Buscar por RUC guardado en la factura (cubre facturas sin supplier_id)
      if (!data && invoice.supplier_ruc) {
        const { data: d } = await supabase
          .from('suppliers')
          .select('id, name, ruc, supplier_type, activity_type')
          .eq('ruc', invoice.supplier_ruc)
          .maybeSingle();
        if (d) data = d as typeof data;
      }

      // 3. Fallback: buscar por nombre parcial
      if (!data && invoice.supplier) {
        const { data: d } = await supabase
          .from('suppliers')
          .select('id, name, ruc, supplier_type, activity_type')
          .ilike('name', `%${invoice.supplier.trim()}%`)
          .limit(1)
          .maybeSingle();
        if (d) data = d as typeof data;
      }

      if (data) {
        if (data.name) setSupplierName(data.name);

        // RUC: prioridad → suppliers.ruc > invoice.supplier_ruc
        const resolvedRuc = data.ruc || invoice.supplier_ruc || '';
        setSupplierRuc(resolvedRuc);

        // Si la factura no tiene supplier_id pero encontramos el supplier, vincularlo
        if (!invoice.supplier_id && data.id && invoice.invoice_number) {
          await supabase.from('product_entries')
            .update({ supplier_id: data.id, supplier_ruc: resolvedRuc || null } as any)
            .eq('invoice_number', invoice.invoice_number);
          await supabase.from('expenses')
            .update({ supplier_id: data.id, supplier_ruc: resolvedRuc || null } as any)
            .eq('invoice_number', invoice.invoice_number);
        }

        // Si la factura tiene ruc guardado en BD pero el supplier no lo tiene, actualizar supplier
        if (invoice.supplier_ruc && !data.ruc && data.id) {
          await supabase.from('suppliers').update({ ruc: invoice.supplier_ruc }).eq('id', data.id);
        }

        // Aplicar tipo y actividad guardados
        const st = data.supplier_type || null;
        const at = data.activity_type || null;
        if (st) setSupplierType(st);
        if (at) setActivityType(at);

        if (st || at) {
          applyAutoCalc(st || supplierType, at || activityType, invoice.subtotal || 0, invoice.iva_total || 0);
        }
      } else if (invoice.supplier_ruc) {
        // No se encontró en suppliers pero hay RUC en la factura — mostrarlo igual
        setSupplierRuc(invoice.supplier_ruc);
      }
    } finally {
      setLoadingSupplier(false);
    }
  };

  const applyAutoCalc = (st: string, at: string, subtotal: number, iva: number) => {
    const result = calcularRetencionAutomatica(st, at, subtotal, subtotal, iva);
    setCodigoRenta(result.codigoRenta);
    setConceptoRenta(result.conceptoRenta);
    setPctRenta(result.pctRenta.toString());
    setPctIva(result.pctIva.toString());
  };

  const handleAutoCalc = () => {
    applyAutoCalc(supplierType, activityType, bgNum, ivaNum);
  };

  const handleApplyMultiIva = () => {
    const s5 = parseFloat(subtotal5) || 0;
    const i5 = parseFloat(iva5) || 0;
    const s15 = parseFloat(subtotal15) || 0;
    const i15 = parseFloat(iva15) || 0;
    const totalBase = s5 + s15;
    const totalIva = i5 + i15;
    setBaseGravada(totalBase.toFixed(2));
    setBaseIva(totalBase.toFixed(2));
    setIvaTotal(totalIva.toFixed(2));
  };

  const handleSelectCodigo = (cod: CodigoRetencion) => {
    setCodigoRenta(cod.codigo);
    setConceptoRenta(cod.concepto);
    setPctRenta(cod.porcentaje.toString());
    setShowCodesTable(false);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const retentionData = {
        retention_base_gravada: bgNum,
        retention_base_iva: biNum,
        retention_renta_codigo: codigoRenta,
        retention_renta_porcentaje: pctRentaNum,
        retention_renta_valor: valorRenta,
        retention_iva_porcentaje: pctIvaNum,
        retention_iva_valor: valorIva,
        retention_numero: retentionNumber,
        retention_fecha_emision: emissionDate || null,
        retention_calculated: true,
        retention_sri_status: sriStatus || 'sin_procesar',
        // Segunda línea de retención renta
        retention_renta2_codigo: useSecondRenta ? codigoRenta2 : null,
        retention_renta2_porcentaje: useSecondRenta ? pctRenta2Num : 0,
        retention_renta2_base: useSecondRenta ? bgNum2 : 0,
        retention_renta2_valor: useSecondRenta ? valorRenta2 : 0,
      };

      if (expenseId) {
        const { error } = await supabase
          .from('expenses')
          .update(retentionData)
          .eq('id', expenseId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('product_entries')
          .update({ ...retentionData, tax_retention_done: true, tax_retention_date: new Date().toISOString() })
          .eq('invoice_number', invoice.invoice_number);
        if (error) throw error;
      }

      // Guardar tipo de contribuyente y actividad en el registro del proveedor
      if (invoice.supplier_id) {
        await supabase
          .from('suppliers')
          .update({ supplier_type: supplierType, activity_type: activityType })
          .eq('id', invoice.supplier_id);
      } else if (invoice.supplier) {
        await supabase
          .from('suppliers')
          .update({ supplier_type: supplierType, activity_type: activityType })
          .ilike('name', invoice.supplier.trim());
      }

      // Si el proveedor ya tiene RUC, propagarlo a facturas anteriores que no lo tengan
      if (supplierRuc && invoice.supplier_id) {
        await supabase
          .from('product_entries')
          .update({ supplier_ruc: supplierRuc } as any)
          .eq('supplier_id', invoice.supplier_id)
          .or('supplier_ruc.is.null,supplier_ruc.eq.');
        await supabase
          .from('expenses')
          .update({ supplier_ruc: supplierRuc } as any)
          .eq('supplier_id', invoice.supplier_id)
          .or('supplier_ruc.is.null,supplier_ruc.eq.');
      }

      // Incrementar secuencial en sri_configuration
      if (retentionNumber && companyData) {
        const nextSeq = (companyData.secuencial_retencion || 0) + 1;
        await supabase.from('sri_configuration').update({ secuencial_retencion: nextSeq } as any).eq('ruc', companyData.ruc);
      }

      setSaved(true);
      if (!sriStatus) setSriStatus('sin_procesar');
      onSaved?.();
    } catch (err: any) {
      alert('Error al guardar retención: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSriStatus = async (newStatus: 'sin_procesar' | 'aprobado' | 'rechazado') => {
    setSavingStatus(true);
    try {
      if (expenseId) {
        await supabase.from('expenses').update({ retention_sri_status: newStatus }).eq('id', expenseId);
      } else {
        await supabase.from('product_entries').update({ retention_sri_status: newStatus }).eq('invoice_number', invoice.invoice_number);
      }
      setSriStatus(newStatus);
      onSaved?.();
    } catch (err: any) {
      alert('Error al actualizar estado: ' + err.message);
    } finally {
      setSavingStatus(false);
    }
  };

  const handleDownloadPdf = () => {
    const printContent = document.getElementById('retention-print-area');
    if (!printContent) return;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`<html><head><title>Comprobante Retención ${retentionNumber}</title>
      <style>
        body { font-family: Arial, sans-serif; font-size: 12px; padding: 24px; color: #000; }
        h2 { font-size: 16px; margin: 0 0 4px; }
        table { width: 100%; border-collapse: collapse; margin-top: 12px; }
        th, td { border: 1px solid #333; padding: 5px 8px; text-align: left; font-size: 11px; }
        th { background: #e8e8e8; font-weight: bold; }
        .header { text-align: center; margin-bottom: 16px; border-bottom: 2px solid #333; padding-bottom: 12px; }
        .row { display: flex; gap: 20px; margin-bottom: 5px; font-size: 11px; }
        .label { font-weight: bold; min-width: 160px; }
        .total-box { border: 2px solid #000; padding: 10px 14px; margin-top: 16px; text-align: right; font-size: 13px; }
        .status-badge { display:inline-block; padding: 3px 10px; border-radius: 12px; font-weight: bold; font-size: 11px; margin-left: 8px; }
        .status-aprobado { background: #d1fae5; color: #065f46; border: 1px solid #6ee7b7; }
        .status-rechazado { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
        .status-sin_procesar { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
        @media print { body { margin: 0; } }
      </style>
      <script>window.onload = function() { window.print(); }<\/script>
    </head><body>`);
    win.document.write(printContent.innerHTML);
    if (sriStatus) {
      win.document.write(`<div class="row" style="margin-top:10px"><span class="label">Estado SRI:</span><span class="status-badge status-${sriStatus}">${sriStatus === 'aprobado' ? 'APROBADO' : sriStatus === 'rechazado' ? 'RECHAZADO' : 'SIN PROCESAR'}</span></div>`);
    }
    win.document.write('</body></html>');
    win.document.close();
  };

  const handlePrint = () => {
    const printContent = document.getElementById('retention-print-area');
    if (!printContent) return;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`<html><head><title>Comprobante Retención</title>
      <style>
        body { font-family: Arial, sans-serif; font-size: 12px; padding: 20px; color: #000; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        th, td { border: 1px solid #333; padding: 4px 8px; text-align: left; }
        th { background: #f0f0f0; }
        .header { text-align: center; margin-bottom: 16px; }
        .header h2 { font-size: 16px; margin: 0; }
        .row { display: flex; gap: 20px; margin-bottom: 4px; }
        .label { font-weight: bold; min-width: 160px; }
        .total-box { border: 2px solid #000; padding: 8px; margin-top: 12px; text-align: right; font-size: 14px; }
        @media print { body { margin: 0; } }
      </style>
    </head><body>`);
    win.document.write(printContent.innerHTML);
    win.document.write('</body></html>');
    win.document.close();
    win.print();
  };

  const handleGenerateXml = async () => {
    setGeneratingXml(true);
    setXmlError(null);
    setSriSendResult(null);
    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const res = await fetch(`${supabaseUrl}/functions/v1/generate-retention-xml`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${supabaseKey}` },
        body: JSON.stringify({ invoice_number: invoice.invoice_number }),
      });
      const data = await res.json();
      if (data.success) {
        setXmlGenerated(true);
        setSriSendResult(null);
      } else {
        setXmlError(data.error || 'Error al generar XML');
      }
    } catch (err: any) {
      setXmlError('Error de conexión al generar XML: ' + err.message);
    } finally {
      setGeneratingXml(false);
    }
  };

  const handleSendToSri = async () => {
    setSendingSri(true);
    setSriSendResult(null);
    setXmlError(null);
    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const res = await fetch(`${supabaseUrl}/functions/v1/send-retention-to-sri`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${supabaseKey}` },
        body: JSON.stringify({ invoice_number: invoice.invoice_number }),
      });
      const data = await res.json();
      setSriSendResult({ success: data.success, message: data.message || data.error || '', numero_autorizacion: data.numero_autorizacion });
      if (data.success) {
        setSriStatus('aprobado');
        onSaved?.();
      } else {
        setSriStatus('rechazado');
      }
    } catch (err: any) {
      setSriSendResult({ success: false, message: 'Error de conexión con el SRI: ' + err.message });
    } finally {
      setSendingSri(false);
    }
  };

  const getRetentionBadge = () => {
    if (supplierType === 'rise') return { color: 'gray', label: 'RIMPE — Sin retención' };
    if (totalRetenido === 0) return { color: 'gray', label: 'Sin retención' };
    if (saved) return { color: 'green', label: 'Retención guardada' };
    return { color: 'amber', label: 'Pendiente de guardar' };
  };

  const badge = getRetentionBadge();

  const codigosFiltrados = CODIGOS_RETENCION_RENTA.filter(c =>
    c.aplica_a.includes(supplierType) || supplierType === 'contribuyente_especial' || supplierType === 'grandes_contribuyentes'
  );

  return (
    <div className={embedded ? '' : 'fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4'}>
      <div className={`bg-white rounded-2xl shadow-2xl ${embedded ? 'w-full' : 'w-full max-w-2xl max-h-[95vh] overflow-y-auto'}`}>
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-700 to-blue-600 rounded-t-2xl px-6 py-4 flex items-center gap-3">
          <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0">
            <Calculator className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-white font-bold text-lg leading-tight">Calculadora de Retenciones</h2>
            <p className="text-blue-200 text-xs truncate">
              Factura: {invoice.invoice_number} · {supplierName}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`text-xs font-bold px-2 py-1 rounded-full ${badge.color === 'green' ? 'bg-green-400 text-green-900' : badge.color === 'amber' ? 'bg-amber-400 text-amber-900' : 'bg-gray-300 text-gray-700'}`}>
              {badge.label}
            </span>
            {onClose && (
              <button onClick={onClose} className="text-white/70 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Banner retención ya hecha */}
          {saved && (
            <div className="flex items-start gap-3 bg-emerald-50 border-2 border-emerald-400 rounded-xl p-4">
              <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center flex-shrink-0">
                <CheckCircle className="w-5 h-5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-emerald-800 text-sm">Esta retencion ya fue realizada y guardada</p>
                <p className="text-emerald-700 text-xs mt-0.5">
                  Comprobante: <span className="font-mono font-bold">{retentionNumber || '—'}</span>
                  {emissionDate && <> · Fecha: <span className="font-semibold">{emissionDate}</span></>}
                </p>
                <p className="text-emerald-600 text-xs mt-1">Puedes ver los datos pero si la vuelves a guardar actualizara los valores.</p>
              </div>
            </div>
          )}
          {/* Datos de la factura */}
          <div className="bg-gray-50 rounded-xl p-4 space-y-2 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div><span className="text-gray-500">Proveedor:</span> <span className="font-semibold">{supplierName}</span></div>
              <div className="flex items-center gap-2">
                <span className="text-gray-500 flex-shrink-0">RUC:</span>
                {supplierRuc ? (
                  <span className="font-semibold font-mono text-gray-900">{supplierRuc}</span>
                ) : (
                  <span className="text-amber-600 font-semibold">Sin RUC</span>
                )}
              </div>
            </div>
            {!supplierRuc && (
              <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 space-y-2">
                <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                  <span>⚠</span> Este proveedor no tiene RUC registrado — sin RUC la retención no es valida para el SRI
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={rucInput}
                    onChange={e => setRucInput(e.target.value.replace(/\D/g, '').slice(0, 13))}
                    placeholder="Ingresa el RUC / Cédula (13 dígitos)"
                    className="flex-1 px-3 py-1.5 border-2 border-amber-400 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                    maxLength={13}
                  />
                  <button
                    type="button"
                    disabled={rucInput.length < 10}
                    onClick={async () => {
                      if (!rucInput || rucInput.length < 10) return;
                      // Actualizar RUC y tipo en la tabla suppliers
                      if (invoice.supplier_id) {
                        await supabase.from('suppliers')
                          .update({ ruc: rucInput, supplier_type: supplierType, activity_type: activityType })
                          .eq('id', invoice.supplier_id);
                        // Propagar RUC a TODAS las facturas anteriores de este proveedor
                        await supabase.from('product_entries').update({ supplier_ruc: rucInput } as any)
                          .eq('supplier_id', invoice.supplier_id);
                        await supabase.from('expenses').update({ supplier_ruc: rucInput } as any)
                          .eq('supplier_id', invoice.supplier_id);
                      } else if (invoice.supplier) {
                        await supabase.from('suppliers')
                          .update({ ruc: rucInput, supplier_type: supplierType, activity_type: activityType })
                          .ilike('name', invoice.supplier.trim());
                      }
                      // También actualizar la factura actual
                      if (invoice.invoice_number) {
                        await supabase.from('product_entries').update({ supplier_ruc: rucInput } as any)
                          .eq('invoice_number', invoice.invoice_number);
                        await supabase.from('expenses').update({ supplier_ruc: rucInput } as any)
                          .eq('invoice_number', invoice.invoice_number);
                      }
                      setSupplierRuc(rucInput);
                      setRucInput('');
                    }}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    Guardar RUC
                  </button>
                </div>
                <p className="text-xs text-amber-700">Al guardar, el RUC y tipo de proveedor quedarán registrados y se aplicarán a todas las facturas anteriores de este proveedor.</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div><span className="text-gray-500">N° Factura:</span> <span className="font-semibold">{invoice.invoice_number}</span></div>
              <div><span className="text-gray-500">Fecha:</span> <span className="font-semibold">{invoice.date}</span></div>
              <div><span className="text-gray-500">Subtotal:</span> <span className="font-semibold">${invoice.subtotal.toFixed(2)}</span></div>
              <div><span className="text-gray-500">IVA:</span> <span className="font-semibold">${invoice.iva_total.toFixed(2)}</span></div>
              <div className="col-span-2"><span className="text-gray-500">Total factura:</span> <span className="font-bold text-lg text-gray-900">${invoice.grand_total.toFixed(2)}</span></div>
            </div>
          </div>

          {/* Clasificación del proveedor */}
          <div className="border border-blue-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-blue-800">Clasificacion del proveedor</p>
              {loadingSupplier && <span className="text-xs text-blue-500 animate-pulse">Cargando datos...</span>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-600 mb-1 font-medium">Tipo de contribuyente</label>
                <select
                  value={supplierType}
                  onChange={e => { setSupplierType(e.target.value); }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                >
                  <option value="sociedad">Sociedad / Empresa</option>
                  <option value="persona_natural">Persona Natural (obligada)</option>
                  <option value="persona_natural_no_obligada">Persona Natural (no obligada)</option>
                  <option value="contribuyente_especial">Contribuyente Especial</option>
                  <option value="grandes_contribuyentes">Grandes Contribuyentes (retención 0%)</option>
                  <option value="apc">APC — Agente de Percepción y Contribución</option>
                  <option value="rise">RIMPE (Emprendedor / Negocios Populares)</option>
                  <option value="publico">Entidad Publica</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1 font-medium">Tipo de transaccion</label>
                <select
                  value={activityType}
                  onChange={e => { setActivityType(e.target.value); }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                >
                  <option value="bienes">Compra de bienes / mercaderia</option>
                  <option value="servicios">Servicios</option>
                  <option value="mixto">Mixto</option>
                </select>
              </div>
            </div>
            <button
              onClick={handleAutoCalc}
              className="w-full py-2 bg-blue-600 text-white rounded-lg text-sm font-bold hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
            >
              <Calculator className="w-4 h-4" />
              Calcular retencion automaticamente
            </button>
          </div>

          {/* Desglose multi-tasa IVA (5% + 15%) */}
          <div className="border border-blue-200 bg-blue-50 rounded-xl overflow-hidden">
            <button
              onClick={() => setShowMultiIva(v => !v)}
              className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-blue-100 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-bold text-blue-800">Factura con dos tasas de IVA (5% y 15%)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-blue-600 font-medium">Ferreteria / mixto</span>
                {showMultiIva ? <ChevronDown className="w-4 h-4 text-blue-600" /> : <ChevronRight className="w-4 h-4 text-blue-600" />}
              </div>
            </button>
            {showMultiIva && (
              <div className="px-4 pb-4 space-y-3">
                <p className="text-xs text-blue-700">Ingresa los subtotales e IVA por tasa segun la factura. El sistema sumara todo y llenara las bases imponibles automaticamente.</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-white rounded-lg p-3 border border-blue-200">
                    <p className="text-xs font-bold text-blue-700 mb-2">Productos gravados con IVA 5%</p>
                    <div className="space-y-2">
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Subtotal 5% (base)</label>
                        <div className="relative">
                          <span className="absolute left-2.5 top-2 text-gray-400 text-sm">$</span>
                          <input
                            type="number"
                            value={subtotal5}
                            onChange={e => setSubtotal5(e.target.value)}
                            placeholder="0.00"
                            className="w-full pl-6 pr-2 py-1.5 border border-gray-300 rounded-lg text-sm text-right"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">IVA 5%</label>
                        <div className="relative">
                          <span className="absolute left-2.5 top-2 text-gray-400 text-sm">$</span>
                          <input
                            type="number"
                            value={iva5}
                            onChange={e => setIva5(e.target.value)}
                            placeholder="0.00"
                            className="w-full pl-6 pr-2 py-1.5 border border-gray-300 rounded-lg text-sm text-right"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded-lg p-3 border border-blue-200">
                    <p className="text-xs font-bold text-blue-700 mb-2">Productos gravados con IVA 15%</p>
                    <div className="space-y-2">
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Subtotal 15% (base)</label>
                        <div className="relative">
                          <span className="absolute left-2.5 top-2 text-gray-400 text-sm">$</span>
                          <input
                            type="number"
                            value={subtotal15}
                            onChange={e => setSubtotal15(e.target.value)}
                            placeholder="0.00"
                            className="w-full pl-6 pr-2 py-1.5 border border-gray-300 rounded-lg text-sm text-right"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">IVA 15%</label>
                        <div className="relative">
                          <span className="absolute left-2.5 top-2 text-gray-400 text-sm">$</span>
                          <input
                            type="number"
                            value={iva15}
                            onChange={e => setIva15(e.target.value)}
                            placeholder="0.00"
                            className="w-full pl-6 pr-2 py-1.5 border border-gray-300 rounded-lg text-sm text-right"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* Preview del consolidado */}
                {((parseFloat(subtotal5) || 0) + (parseFloat(subtotal15) || 0)) > 0 && (
                  <div className="bg-white rounded-lg p-3 border border-blue-300 text-xs space-y-1">
                    <p className="font-bold text-blue-800">Resumen consolidado:</p>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Base gravada total (5% + 15%):</span>
                      <span className="font-bold">${((parseFloat(subtotal5) || 0) + (parseFloat(subtotal15) || 0)).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">IVA total (5% + 15%):</span>
                      <span className="font-bold">${((parseFloat(iva5) || 0) + (parseFloat(iva15) || 0)).toFixed(2)}</span>
                    </div>
                    <p className="text-blue-600 text-xs mt-1">La retencion de IVA se aplica sobre el IVA total combinado segun el porcentaje que corresponda.</p>
                  </div>
                )}
                <button
                  onClick={handleApplyMultiIva}
                  className="w-full py-2 bg-blue-600 text-white rounded-lg text-sm font-bold hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
                >
                  <Calculator className="w-4 h-4" />
                  Aplicar desglose a las bases imponibles
                </button>
              </div>
            )}
          </div>

          {/* Bases imponibles */}
          <div className="border border-gray-200 rounded-xl p-4 space-y-3">
            <p className="text-sm font-bold text-gray-700">Bases imponibles</p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Base gravada renta</label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-gray-400 text-sm">$</span>
                  <input
                    type="number"
                    value={baseGravada}
                    onChange={e => setBaseGravada(e.target.value)}
                    className="w-full pl-6 pr-2 py-2 border border-gray-300 rounded-lg text-sm text-right"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Base IVA para reten.</label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-gray-400 text-sm">$</span>
                  <input
                    type="number"
                    value={baseIva}
                    onChange={e => setBaseIva(e.target.value)}
                    className="w-full pl-6 pr-2 py-2 border border-gray-300 rounded-lg text-sm text-right"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">IVA total factura</label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-gray-400 text-sm">$</span>
                  <input
                    type="number"
                    value={ivaTotal}
                    onChange={e => setIvaTotal(e.target.value)}
                    className="w-full pl-6 pr-2 py-2 border border-gray-300 rounded-lg text-sm text-right"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Retención en la Fuente (Renta) */}
          {supplierType !== 'rise' && supplierType !== 'publico' && supplierType !== 'grandes_contribuyentes' && supplierType !== 'apc' && (
            <div className="border border-orange-200 bg-orange-50 rounded-xl p-4 space-y-3">
              <p className="text-sm font-bold text-orange-800">Retencion en la Fuente — Impuesto a la Renta</p>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="block text-xs text-gray-600 mb-1 font-medium">Codigo SRI</label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={codigoRenta}
                      onChange={e => setCodigoRenta(e.target.value)}
                      className="w-20 px-2 py-2 border border-gray-300 rounded-lg text-sm font-mono"
                    />
                    <button
                      onClick={() => setShowCodesTable(v => !v)}
                      className="flex-1 px-2 py-2 border border-gray-300 rounded-lg text-xs text-left truncate hover:bg-gray-50 flex items-center justify-between"
                    >
                      <span className="truncate text-gray-700">{conceptoRenta || 'Seleccionar codigo...'}</span>
                      {showCodesTable ? <ChevronDown className="w-3 h-3 flex-shrink-0 ml-1" /> : <ChevronRight className="w-3 h-3 flex-shrink-0 ml-1" />}
                    </button>
                  </div>
                </div>
                <div className="w-24">
                  <label className="block text-xs text-gray-600 mb-1 font-medium">% Retencion</label>
                  <div className="relative">
                    <input
                      type="number"
                      value={pctRenta}
                      onChange={e => setPctRenta(e.target.value)}
                      className="w-full pr-6 pl-2 py-2 border border-gray-300 rounded-lg text-sm text-right"
                    />
                    <span className="absolute right-2 top-2 text-gray-400 text-sm">%</span>
                  </div>
                </div>
              </div>

              {showCodesTable && (
                <div className="border border-orange-200 rounded-lg overflow-hidden max-h-48 overflow-y-auto">
                  {codigosFiltrados.map(c => (
                    <button
                      key={c.codigo}
                      onClick={() => handleSelectCodigo(c)}
                      className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-orange-100 border-b border-orange-100 last:border-0"
                    >
                      <span className="font-mono font-bold text-orange-700 w-10 flex-shrink-0">{c.codigo}</span>
                      <span className="flex-1 text-xs text-gray-700">{c.concepto}</span>
                      <span className="font-bold text-orange-600 text-sm">{c.porcentaje}%</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="bg-white rounded-lg p-3 flex justify-between items-center border border-orange-200">
                <span className="text-sm text-gray-600">Valor retención renta:</span>
                <span className="text-xl font-bold text-orange-700">${valorRenta.toFixed(2)}</span>
              </div>
              <p className="text-xs text-orange-600">Base ${bgNum.toFixed(2)} × {pctRentaNum}% = ${valorRenta.toFixed(2)}</p>

              {/* Botón para agregar segunda línea */}
              {!useSecondRenta ? (
                <button
                  onClick={() => { setUseSecondRenta(true); setCodigoRenta2('312A'); setConceptoRenta2('Compras al productor: bienes bioacuáticos, forestales y del art. 27.1 LRTI'); setPctRenta2('1'); }}
                  className="w-full py-2 border-2 border-dashed border-orange-300 text-orange-600 rounded-lg text-xs font-semibold hover:bg-orange-50 transition-colors flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Agregar 2da línea de retención renta (ej: 312A + 312)
                </button>
              ) : (
                <div className="border-2 border-orange-300 rounded-xl p-3 space-y-3 bg-orange-50/50">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-orange-800">Segunda línea retención renta</p>
                    <button onClick={() => { setUseSecondRenta(false); setBaseGravada2(''); }} className="text-xs text-red-500 hover:text-red-700 font-medium">Quitar</button>
                  </div>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-xs text-gray-600 mb-1 font-medium">Código SRI</label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={codigoRenta2}
                          onChange={e => setCodigoRenta2(e.target.value)}
                          className="w-20 px-2 py-2 border border-gray-300 rounded-lg text-sm font-mono"
                        />
                        <button
                          onClick={() => setShowCodesTable2(v => !v)}
                          className="flex-1 px-2 py-2 border border-gray-300 rounded-lg text-xs text-left truncate hover:bg-gray-50 flex items-center justify-between"
                        >
                          <span className="truncate text-gray-700">{conceptoRenta2 || 'Seleccionar...'}</span>
                          {showCodesTable2 ? <ChevronDown className="w-3 h-3 flex-shrink-0 ml-1" /> : <ChevronRight className="w-3 h-3 flex-shrink-0 ml-1" />}
                        </button>
                      </div>
                    </div>
                    <div className="w-24">
                      <label className="block text-xs text-gray-600 mb-1 font-medium">% Retención</label>
                      <div className="relative">
                        <input
                          type="number"
                          value={pctRenta2}
                          onChange={e => setPctRenta2(e.target.value)}
                          className="w-full pr-6 pl-2 py-2 border border-gray-300 rounded-lg text-sm text-right"
                        />
                        <span className="absolute right-2 top-2 text-gray-400 text-sm">%</span>
                      </div>
                    </div>
                  </div>
                  {showCodesTable2 && (
                    <div className="border border-orange-200 rounded-lg overflow-hidden max-h-40 overflow-y-auto">
                      {CODIGOS_RETENCION_RENTA.map(c => (
                        <button
                          key={c.codigo}
                          onClick={() => { setCodigoRenta2(c.codigo); setConceptoRenta2(c.concepto); setPctRenta2(c.porcentaje.toString()); setShowCodesTable2(false); }}
                          className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-orange-100 border-b border-orange-100 last:border-0"
                        >
                          <span className="font-mono font-bold text-orange-700 w-10 flex-shrink-0">{c.codigo}</span>
                          <span className="flex-1 text-xs text-gray-700">{c.concepto}</span>
                          <span className="font-bold text-orange-600 text-sm">{c.porcentaje}%</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div>
                    <label className="block text-xs text-gray-600 mb-1 font-medium">Base gravada 2da línea</label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-gray-400 text-sm">$</span>
                      <input
                        type="number"
                        value={baseGravada2}
                        onChange={e => setBaseGravada2(e.target.value)}
                        placeholder="0.00"
                        className="w-full pl-6 pr-2 py-2 border-2 border-orange-300 rounded-lg text-sm text-right"
                      />
                    </div>
                  </div>
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center border border-orange-200">
                    <span className="text-sm text-gray-600">Valor retención 2da línea:</span>
                    <span className="text-xl font-bold text-orange-700">${valorRenta2.toFixed(2)}</span>
                  </div>
                  <p className="text-xs text-orange-600">Base ${bgNum2.toFixed(2)} × {pctRenta2Num}% = ${valorRenta2.toFixed(2)}</p>
                </div>
              )}
            </div>
          )}

          {/* Retención IVA */}
          {supplierType !== 'rise' && supplierType !== 'publico' && supplierType !== 'grandes_contribuyentes' && supplierType !== 'apc' && ivaNum > 0 && (
            <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-4 space-y-3">
              <p className="text-sm font-bold text-emerald-800">Retencion de IVA</p>
              <div>
                <label className="block text-xs text-gray-600 mb-1 font-medium">% Retencion IVA</label>
                <div className="grid grid-cols-3 gap-2">
                  {PORCENTAJES_RETENCION_IVA.map(p => (
                    <button
                      key={p.valor}
                      onClick={() => setPctIva(p.valor.toString())}
                      className={`px-2 py-1.5 rounded-lg text-xs font-bold border transition-colors ${pctIvaNum === p.valor ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-gray-700 border-gray-300 hover:border-emerald-400'}`}
                    >
                      {p.valor}%
                    </button>
                  ))}
                </div>
              </div>
              <div className="bg-white rounded-lg p-3 flex justify-between items-center border border-emerald-200">
                <span className="text-sm text-gray-600">Valor retención IVA:</span>
                <span className="text-xl font-bold text-emerald-700">${valorIva.toFixed(2)}</span>
              </div>
              <p className="text-xs text-emerald-600">IVA ${ivaNum.toFixed(2)} × {pctIvaNum}% = ${valorIva.toFixed(2)}</p>
            </div>
          )}

          {/* RIMPE / Público / Grandes Contribuyentes — sin retención */}
          {(supplierType === 'rise' || supplierType === 'publico' || supplierType === 'grandes_contribuyentes') && (
            <div className={`border rounded-xl p-4 flex items-start gap-3 ${supplierType === 'grandes_contribuyentes' ? 'bg-amber-50 border-amber-200' : 'bg-gray-50 border-gray-200'}`}>
              <Info className={`w-5 h-5 flex-shrink-0 mt-0.5 ${supplierType === 'grandes_contribuyentes' ? 'text-amber-500' : 'text-gray-400'}`} />
              <div>
                <p className={`text-sm font-bold ${supplierType === 'grandes_contribuyentes' ? 'text-amber-800' : 'text-gray-700'}`}>
                  {supplierType === 'rise' ? 'RIMPE — Sin retención' : supplierType === 'publico' ? 'Entidad Pública — Sin retención' : 'Grandes Contribuyentes — Retención 0%'}
                </p>
                <p className={`text-xs mt-1 ${supplierType === 'grandes_contribuyentes' ? 'text-amber-700' : 'text-gray-500'}`}>
                  {supplierType === 'rise'
                    ? 'Proveedor RIMPE (Emprendedor o Negocios Populares): exento de retención en la fuente e IVA.'
                    : supplierType === 'publico'
                    ? 'Entidad pública: no aplica retención.'
                    : 'Los Grandes Contribuyentes son agentes de retención. Ellos nos retienen a nosotros al pagar. No se les emite comprobante de retención — la retención es 0 de nuestra parte.'}
                </p>
              </div>
            </div>
          )}

          {/* APC — retención especial con resumen directo */}
          {supplierType === 'apc' && (
            <div className="border-2 border-blue-300 bg-blue-50 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-3">
                <Info className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-blue-800">APC — Agente de Percepción y Contribución</p>
                  <p className="text-xs text-blue-700 mt-1">Los APC son designados por el SRI. Se les aplica <strong>1% renta (código 320) + 30% IVA</strong> en compra de bienes. Verifique con su contador los códigos exactos según la resolución aplicable.</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 bg-white rounded-lg p-3 border border-blue-200">
                <div className="text-center">
                  <p className="text-xs text-gray-500">Retención Renta (cód. 320)</p>
                  <p className="text-xl font-bold text-orange-600">${valorRenta.toFixed(2)}</p>
                  <p className="text-xs text-gray-400">Base ${bgNum.toFixed(2)} × 1%</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-gray-500">Retención IVA (30%)</p>
                  <p className="text-xl font-bold text-emerald-600">${valorIva.toFixed(2)}</p>
                  <p className="text-xs text-gray-400">IVA ${ivaNum.toFixed(2)} × 30%</p>
                </div>
              </div>
            </div>
          )}

          {/* Resumen total retenido */}
          <div className="bg-blue-700 rounded-xl p-4 text-white">
            <div className="flex justify-between items-center mb-2">
              <span className="text-blue-200 text-sm">Total factura</span>
              <span className="font-bold">${invoice.grand_total.toFixed(2)}</span>
            </div>
            <div className="flex justify-between items-center mb-2 text-sm">
              <span className="text-blue-200">Ret. renta {codigoRenta} ({pctRentaNum}%)</span>
              <span className="text-orange-300 font-bold">- ${valorRenta.toFixed(2)}</span>
            </div>
            {useSecondRenta && valorRenta2 > 0 && (
              <div className="flex justify-between items-center mb-2 text-sm">
                <span className="text-blue-200">Ret. renta {codigoRenta2} ({pctRenta2Num}%)</span>
                <span className="text-orange-300 font-bold">- ${valorRenta2.toFixed(2)}</span>
              </div>
            )}
            {ivaNum > 0 && (
              <div className="flex justify-between items-center mb-2 text-sm">
                <span className="text-blue-200">Retencion IVA ({pctIvaNum}%)</span>
                <span className="text-orange-300 font-bold">- ${valorIva.toFixed(2)}</span>
              </div>
            )}
            <div className="border-t border-blue-500 pt-2 mt-2 flex justify-between items-center">
              <span className="font-bold text-lg">VALOR A PAGAR AL PROVEEDOR</span>
              <span className="font-bold text-2xl text-green-300">${valorAPagar.toFixed(2)}</span>
            </div>
            <div className="text-right text-xs text-blue-300 mt-1">
              Total retenido: ${totalRetenido.toFixed(2)}
            </div>
          </div>

          {/* Comprobante */}
          <div className="border-2 border-blue-300 bg-blue-50 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-700" />
              <p className="text-sm font-bold text-blue-800">Numero del Comprobante de Retencion</p>
            </div>
            <div className="bg-white rounded-lg p-3 border border-blue-200 text-xs text-blue-700 space-y-1">
              <p className="font-bold">¿De donde sale este numero?</p>
              <p>Este numero lo <strong>genera TU negocio</strong>. Es el numero correlativo de tus comprobantes de retencion, igual que el numero de tus facturas de venta.</p>
              <p>Formato: <span className="font-mono font-bold">ESTABLECIMIENTO - PUNTO EMISION - SECUENCIAL</span></p>
              <p>Ejemplo: <span className="font-mono font-bold">001-001-000000001</span> (el sistema lo sube automaticamente cada vez que guardas)</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-700 mb-1 font-semibold">N° Comprobante (generado automatico)</label>
                <input
                  type="text"
                  value={retentionNumber}
                  onChange={e => setRetentionNumber(e.target.value)}
                  placeholder={companyData ? `${companyData.establecimiento}-${companyData.punto_emision}-${String((companyData.secuencial_retencion || 1)).padStart(9, '0')}` : 'ej: 001-001-000000001'}
                  className="w-full px-3 py-2 border-2 border-blue-400 rounded-lg text-sm font-mono font-bold bg-white focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-700 mb-1 font-semibold">Fecha emision retencion</label>
                <input
                  type="date"
                  value={emissionDate}
                  onChange={e => setEmissionDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
            </div>
            <p className="text-xs text-gray-400">La retención debe emitirse dentro de los 5 dias habiles siguientes a la fecha de la factura.</p>
          </div>

          {/* Regla que aplica */}
          {supplierType !== 'rise' && supplierType !== 'publico' && supplierType !== 'grandes_contribuyentes' && supplierType !== 'apc' && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-amber-700 space-y-1">
                <p className="font-bold">Regla aplicada:</p>
                <p>{conceptoRenta} — {pctRentaNum}% renta | {pctIvaNum}% IVA</p>
                <p>Codigo SRI renta: <span className="font-mono font-bold">{codigoRenta}</span></p>
              </div>
            </div>
          )}

          {/* Estado SRI de la retención */}
          {saved && (
            <div className="border border-gray-200 rounded-xl p-4 space-y-2">
              <p className="text-sm font-bold text-gray-700">Estado en el SRI</p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => handleSaveSriStatus('sin_procesar')}
                  disabled={savingStatus}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border-2 font-bold text-sm transition-colors ${sriStatus === 'sin_procesar' ? 'border-amber-500 bg-amber-100 text-amber-800' : 'border-gray-200 bg-gray-50 text-gray-500 hover:border-amber-300 hover:bg-amber-50'}`}
                >
                  <Clock className="w-4 h-4" />
                  Sin Procesar
                </button>
                <button
                  onClick={() => handleSaveSriStatus('aprobado')}
                  disabled={savingStatus}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border-2 font-bold text-sm transition-colors ${sriStatus === 'aprobado' ? 'border-green-500 bg-green-100 text-green-800' : 'border-gray-200 bg-gray-50 text-gray-500 hover:border-green-300 hover:bg-green-50'}`}
                >
                  <CheckCircle className="w-4 h-4" />
                  Aprobado
                </button>
                <button
                  onClick={() => handleSaveSriStatus('rechazado')}
                  disabled={savingStatus}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border-2 font-bold text-sm transition-colors ${sriStatus === 'rechazado' ? 'border-red-500 bg-red-100 text-red-800' : 'border-gray-200 bg-gray-50 text-gray-500 hover:border-red-300 hover:bg-red-50'}`}
                >
                  <XCircle className="w-4 h-4" />
                  Rechazado
                </button>
              </div>
              {sriStatus && (
                <p className="text-xs text-gray-500">
                  Estado actual: <span className={`font-bold ${sriStatus === 'aprobado' ? 'text-green-700' : sriStatus === 'rechazado' ? 'text-red-700' : 'text-amber-700'}`}>
                    {sriStatus === 'aprobado' ? 'Aprobado por SRI' : sriStatus === 'rechazado' ? 'Rechazado por SRI' : 'Sin procesar en SRI'}
                  </span>
                </p>
              )}
            </div>
          )}

          {/* Acciones principales */}
          <div className="flex gap-2 pt-2 flex-wrap">
            <button
              onClick={handleDownloadPdf}
              className="flex items-center gap-2 px-4 py-2.5 border-2 border-red-300 text-red-700 rounded-xl font-semibold text-sm hover:bg-red-50 transition-colors"
              title="Descargar comprobante como PDF"
            >
              <Download className="w-4 h-4" /> PDF
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2.5 border-2 border-gray-300 text-gray-700 rounded-xl font-semibold text-sm hover:bg-gray-50 transition-colors"
            >
              <Printer className="w-4 h-4" /> Imprimir
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-sm transition-colors ${saved ? 'bg-green-600 hover:bg-green-700' : 'bg-blue-600 hover:bg-blue-700'} text-white`}
            >
              {saving ? (
                <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              ) : saved ? (
                <><CheckCircle className="w-4 h-4" /> Guardado — Actualizar</>
              ) : (
                <><Save className="w-4 h-4" /> Guardar Retencion</>
              )}
            </button>
          </div>

          {/* Envío electrónico al SRI */}
          {saved && (
            <div className="border-2 border-gray-200 rounded-xl overflow-hidden">
              <div className="bg-gray-800 px-4 py-3 flex items-center gap-2">
                <FileText className="w-4 h-4 text-gray-300" />
                <p className="text-sm font-bold text-white">Comprobante Electrónico SRI</p>
                <span className="ml-auto text-xs text-gray-400">Opcional — requiere certificado digital</span>
              </div>
              <div className="p-4 space-y-3">
                <p className="text-xs text-gray-600">
                  Genera el XML del comprobante de retención en formato SRI Ecuador y envíalo para su autorización electrónica. Requiere certificado digital configurado en Administración → Configuración SRI.
                </p>

                {/* Resultado del envío */}
                {sriSendResult && (
                  <div className={`rounded-lg p-3 flex items-start gap-2 ${sriSendResult.success ? 'bg-green-50 border border-green-300' : 'bg-red-50 border border-red-300'}`}>
                    {sriSendResult.success
                      ? <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0 mt-0.5" />
                      : <XCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                    }
                    <div>
                      <p className={`text-xs font-bold ${sriSendResult.success ? 'text-green-800' : 'text-red-800'}`}>{sriSendResult.message}</p>
                      {sriSendResult.numero_autorizacion && (
                        <p className="text-xs text-green-700 mt-0.5">N° Autorización: <span className="font-mono font-bold">{sriSendResult.numero_autorizacion}</span></p>
                      )}
                    </div>
                  </div>
                )}

                {xmlError && (
                  <div className="bg-red-50 border border-red-300 rounded-lg p-3 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-red-800">{xmlError}</p>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={handleGenerateXml}
                    disabled={generatingXml || sendingSri}
                    className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-sm transition-colors border-2 ${xmlGenerated ? 'border-green-500 bg-green-50 text-green-700 hover:bg-green-100' : 'border-gray-400 bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                  >
                    {generatingXml ? (
                      <span className="animate-spin w-4 h-4 border-2 border-gray-500 border-t-transparent rounded-full" />
                    ) : xmlGenerated ? (
                      <><CheckCircle className="w-4 h-4" /> XML Generado</>
                    ) : (
                      <><FileText className="w-4 h-4" /> 1. Generar XML</>
                    )}
                  </button>
                  <button
                    onClick={handleSendToSri}
                    disabled={!xmlGenerated || sendingSri || generatingXml}
                    className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-sm transition-colors ${!xmlGenerated ? 'bg-gray-100 text-gray-400 cursor-not-allowed border-2 border-gray-200' : sriSendResult?.success ? 'bg-green-600 hover:bg-green-700 text-white border-2 border-green-600' : 'bg-gray-800 hover:bg-gray-900 text-white border-2 border-gray-800'}`}
                  >
                    {sendingSri ? (
                      <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                    ) : sriSendResult?.success ? (
                      <><CheckCircle className="w-4 h-4" /> Autorizado SRI</>
                    ) : (
                      <>2. Enviar al SRI</>
                    )}
                  </button>
                </div>
                <p className="text-xs text-gray-400 text-center">Paso 1: generar XML → Paso 2: enviar al SRI para autorización</p>
              </div>
            </div>
          )}
        </div>

        {/* Área invisible para impresión */}
        <div id="retention-print-area" style={{ display: 'none' }}>
          <div className="header">
            <h2>COMPROBANTE DE RETENCIÓN EN LA FUENTE</h2>
            <p>{companyData?.razon_social}</p>
            <p>RUC: {companyData?.ruc}</p>
          </div>
          <div className="row"><span className="label">N° Comprobante:</span><span>{retentionNumber}</span></div>
          <div className="row"><span className="label">Fecha emisión:</span><span>{emissionDate}</span></div>
          <div className="row"><span className="label">Proveedor:</span><span>{supplierName}</span></div>
          <div className="row"><span className="label">RUC Proveedor:</span><span>{supplierRuc}</span></div>
          <div className="row"><span className="label">N° Factura sujeta:</span><span>{invoice.invoice_number}</span></div>
          <div className="row"><span className="label">Fecha factura:</span><span>{invoice.date}</span></div>
          <table>
            <thead>
              <tr><th>Ejercicio Fiscal</th><th>Codigo</th><th>Concepto</th><th>Base Imponible</th><th>%</th><th>Valor Retenido</th></tr>
            </thead>
            <tbody>
              {valorRenta > 0 && (
                <tr>
                  <td>{new Date().getFullYear()}</td>
                  <td>{codigoRenta}</td>
                  <td>{conceptoRenta}</td>
                  <td>${bgNum.toFixed(2)}</td>
                  <td>{pctRentaNum}%</td>
                  <td>${valorRenta.toFixed(2)}</td>
                </tr>
              )}
              {useSecondRenta && valorRenta2 > 0 && (
                <tr>
                  <td>{new Date().getFullYear()}</td>
                  <td>{codigoRenta2}</td>
                  <td>{conceptoRenta2}</td>
                  <td>${bgNum2.toFixed(2)}</td>
                  <td>{pctRenta2Num}%</td>
                  <td>${valorRenta2.toFixed(2)}</td>
                </tr>
              )}
              {valorIva > 0 && (
                <tr>
                  <td>{new Date().getFullYear()}</td>
                  <td>IVA</td>
                  <td>Retención IVA</td>
                  <td>${ivaNum.toFixed(2)}</td>
                  <td>{pctIvaNum}%</td>
                  <td>${valorIva.toFixed(2)}</td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="total-box">
            <p>Total Retenido: <strong>${totalRetenido.toFixed(2)}</strong></p>
            <p>Valor a pagar al proveedor: <strong>${valorAPagar.toFixed(2)}</strong></p>
          </div>
        </div>
      </div>
    </div>
  );
}