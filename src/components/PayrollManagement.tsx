import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { Plus, Printer, ChevronDown, ChevronRight, CheckCircle, Clock, AlertTriangle, RefreshCw, X, DollarSign, Users, TrendingDown, TrendingUp } from 'lucide-react';
import type { User } from '../types/auth';

// ─── Constants ────────────────────────────────────────────────────────────────

const SUELDO_BASICO_2024 = 460.00;
const IESS_PERSONAL_PCT = 9.45;
const IESS_PATRONAL_PCT = 12.15;
const FONDOS_RESERVA_PCT = 8.33;
const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

// ─── Types ────────────────────────────────────────────────────────────────────

interface PayrollPeriod {
  id: string;
  periodo_mes: number;
  periodo_anio: number;
  fecha_inicio: string;
  fecha_fin: string;
  fecha_pago: string | null;
  estado: string;
  total_sueldos: number;
  total_horas_extras: number;
  total_bonos: number;
  total_iess_personal: number;
  total_iess_patronal: number;
  total_fondos_reserva: number;
  total_descuentos: number;
  total_liquido: number;
  notas: string;
  created_at: string;
}

interface PayrollDetail {
  id: string;
  payroll_period_id: string;
  user_id: string;
  nombre_empleado: string;
  cedula: string;
  cargo: string;
  sueldo_basico: number;
  dias_trabajados: number;
  horas_extras_25: number;
  horas_extras_100: number;
  valor_horas_extras: number;
  bono_responsabilidad: number;
  comisiones: number;
  otros_ingresos: number;
  total_ingresos: number;
  iess_personal_pct: number;
  iess_personal_valor: number;
  anticipo_quincena: number;
  prestamo_iess: number;
  multas: number;
  otros_descuentos: number;
  total_descuentos: number;
  liquido_a_pagar: number;
  iess_patronal_pct: number;
  iess_patronal_valor: number;
  decimo_tercero_acumulado: number;
  decimo_cuarto_acumulado: number;
  fondos_reserva_acumulado: number;
  vacaciones_acumuladas: number;
  metodo_pago: string;
  fecha_pago: string | null;
  comprobante_numero: string;
  estado: string;
  notas: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (n: number) => `$${Number(n || 0).toFixed(2)}`;
const pad2 = (n: number) => String(n).padStart(2, '0');

function calcHoraExtra(sueldoBasico: number, horas25: number, horas100: number): number {
  const valorHoraNormal = sueldoBasico / 30 / 8;
  return valorHoraNormal * horas25 * 1.25 + valorHoraNormal * horas100 * 2;
}

function calcDetail(emp: User, form: Partial<PayrollDetail>): Partial<PayrollDetail> {
  const sueldo = parseFloat(String(emp.sueldo_basico || 0));
  const diasTrabajados = parseFloat(String(form.dias_trabajados ?? 30));
  const sueldoProporcional = (sueldo / 30) * diasTrabajados;
  const he25 = parseFloat(String(form.horas_extras_25 ?? 0));
  const he100 = parseFloat(String(form.horas_extras_100 ?? 0));
  const valorHE = calcHoraExtra(sueldo, he25, he100);
  const bono = parseFloat(String(form.bono_responsabilidad ?? 0));
  const comis = parseFloat(String(form.comisiones ?? 0));
  const otrosI = parseFloat(String(form.otros_ingresos ?? 0));
  const totalIngresos = sueldoProporcional + valorHE + bono + comis + otrosI;
  const iessP = totalIngresos * (IESS_PERSONAL_PCT / 100);
  const iessE = totalIngresos * (IESS_PATRONAL_PCT / 100);
  const anticipo = parseFloat(String(form.anticipo_quincena ?? 0));
  const prestamo = parseFloat(String(form.prestamo_iess ?? 0));
  const multas = parseFloat(String(form.multas ?? 0));
  const otrosD = parseFloat(String(form.otros_descuentos ?? 0));
  const totalDesc = iessP + anticipo + prestamo + multas + otrosD;
  const liquido = totalIngresos - totalDesc;
  const fr = sueldo * (FONDOS_RESERVA_PCT / 100);
  const d13 = sueldo / 12;
  const d14 = SUELDO_BASICO_2024 / 12;
  const vac = sueldo / 24;
  return {
    sueldo_basico: sueldo,
    dias_trabajados: diasTrabajados,
    horas_extras_25: he25,
    horas_extras_100: he100,
    valor_horas_extras: valorHE,
    bono_responsabilidad: bono,
    comisiones: comis,
    otros_ingresos: otrosI,
    total_ingresos: totalIngresos,
    iess_personal_pct: IESS_PERSONAL_PCT,
    iess_personal_valor: iessP,
    iess_patronal_pct: IESS_PATRONAL_PCT,
    iess_patronal_valor: iessE,
    anticipo_quincena: anticipo,
    prestamo_iess: prestamo,
    multas,
    otros_descuentos: otrosD,
    total_descuentos: totalDesc,
    liquido_a_pagar: liquido,
    fondos_reserva_acumulado: fr,
    decimo_tercero_acumulado: d13,
    decimo_cuarto_acumulado: d14,
    vacaciones_acumuladas: vac,
  };
}

function getAvailableMonths() {
  const result: { year: number; month: number }[] = [];
  const now = new Date();
  for (let i = 0; i < 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    result.push({ year: d.getFullYear(), month: d.getMonth() + 1 });
  }
  return result;
}

// ─── Print helpers ────────────────────────────────────────────────────────────

function printRolDePago(period: PayrollPeriod, details: PayrollDetail[], companyName: string, ruc: string) {
  const rows = details.map(d => `
    <tr>
      <td>${d.nombre_empleado}</td>
      <td class="center">${d.cedula}</td>
      <td class="right">${d.sueldo_basico.toFixed(2)}</td>
      <td class="right">${d.valor_horas_extras.toFixed(2)}</td>
      <td class="right">${(d.bono_responsabilidad + d.comisiones + d.otros_ingresos).toFixed(2)}</td>
      <td class="right bold">${d.total_ingresos.toFixed(2)}</td>
      <td class="right red">${d.iess_personal_valor.toFixed(2)}</td>
      <td class="right red">${(d.anticipo_quincena + d.prestamo_iess + d.multas + d.otros_descuentos).toFixed(2)}</td>
      <td class="right bold green">${d.liquido_a_pagar.toFixed(2)}</td>
      <td>${d.metodo_pago === 'transferencia' ? 'Transferencia' : d.metodo_pago === 'efectivo' ? 'Efectivo' : 'Cheque'}</td>
    </tr>
  `).join('');

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
  <title>Rol de Pagos ${MESES[period.periodo_mes - 1]} ${period.periodo_anio}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; font-size: 11px; color: #111; padding: 20px; }
    h1 { font-size: 16px; margin-bottom: 2px; }
    .header { margin-bottom: 16px; border-bottom: 2px solid #333; padding-bottom: 10px; }
    .sub { font-size: 12px; color: #555; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th { background: #1e40af; color: white; padding: 6px 8px; text-align: left; font-size: 10px; white-space: nowrap; }
    td { padding: 5px 8px; border-bottom: 1px solid #e5e7eb; }
    tr:nth-child(even) td { background: #f8fafc; }
    .right { text-align: right; }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .red { color: #dc2626; }
    .green { color: #16a34a; }
    .totals td { background: #f0f9ff !important; font-weight: bold; border-top: 2px solid #1e40af; }
    .benefits { margin-top: 20px; }
    .benefits h3 { font-size: 13px; margin-bottom: 8px; color: #1e40af; }
    .benefits table th { background: #0e7490; }
    .firma { margin-top: 40px; display: flex; gap: 80px; }
    .firma div { text-align: center; }
    .firma .line { border-top: 1px solid #333; width: 180px; margin: 0 auto 4px; }
    @media print { body { padding: 10px; } }
  </style></head><body>
  <div class="header">
    <h1>${companyName}</h1>
    <div class="sub">RUC: ${ruc}</div>
    <div class="sub"><strong>ROL DE PAGOS — ${MESES[period.periodo_mes - 1].toUpperCase()} ${period.periodo_anio}</strong></div>
    <div class="sub">Período: ${period.fecha_inicio} al ${period.fecha_fin}</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Empleado</th><th>Cédula</th><th class="right">Sueldo</th><th class="right">H.Extras</th>
        <th class="right">Otros ing.</th><th class="right">TOTAL ING.</th>
        <th class="right">IESS (9.45%)</th><th class="right">Otros desc.</th>
        <th class="right">LÍQUIDO</th><th>Forma pago</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
      <tr class="totals">
        <td colspan="2">TOTALES</td>
        <td class="right">${period.total_sueldos.toFixed(2)}</td>
        <td class="right">${period.total_horas_extras.toFixed(2)}</td>
        <td class="right">${period.total_bonos.toFixed(2)}</td>
        <td class="right">${(period.total_sueldos + period.total_horas_extras + period.total_bonos).toFixed(2)}</td>
        <td class="right red">${period.total_iess_personal.toFixed(2)}</td>
        <td class="right red">${(period.total_descuentos - period.total_iess_personal).toFixed(2)}</td>
        <td class="right green">${period.total_liquido.toFixed(2)}</td>
        <td></td>
      </tr>
    </tbody>
  </table>

  <div class="benefits">
    <h3>Resumen de Beneficios Sociales Acumulados en el Período</h3>
    <table>
      <thead>
        <tr>
          <th>Empleado</th>
          <th class="right">Aporte Patronal (12.15%)</th>
          <th class="right">Fondo Reserva (8.33%)</th>
          <th class="right">Décimo 13° (prov.)</th>
          <th class="right">Décimo 14° (prov.)</th>
          <th class="right">Vacaciones (prov.)</th>
        </tr>
      </thead>
      <tbody>
        ${details.map(d => `<tr>
          <td>${d.nombre_empleado}</td>
          <td class="right">${d.iess_patronal_valor.toFixed(2)}</td>
          <td class="right">${d.fondos_reserva_acumulado.toFixed(2)}</td>
          <td class="right">${d.decimo_tercero_acumulado.toFixed(2)}</td>
          <td class="right">${d.decimo_cuarto_acumulado.toFixed(2)}</td>
          <td class="right">${d.vacaciones_acumuladas.toFixed(2)}</td>
        </tr>`).join('')}
        <tr class="totals">
          <td>TOTALES</td>
          <td class="right">${period.total_iess_patronal.toFixed(2)}</td>
          <td class="right">${period.total_fondos_reserva.toFixed(2)}</td>
          <td class="right">${details.reduce((s, d) => s + d.decimo_tercero_acumulado, 0).toFixed(2)}</td>
          <td class="right">${details.reduce((s, d) => s + d.decimo_cuarto_acumulado, 0).toFixed(2)}</td>
          <td class="right">${details.reduce((s, d) => s + d.vacaciones_acumuladas, 0).toFixed(2)}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="firma">
    <div><div class="line"></div><div>Elaborado por</div></div>
    <div><div class="line"></div><div>Aprobado por</div></div>
    <div><div class="line"></div><div>Gerente General</div></div>
  </div>
  <script>window.onload = () => window.print();</script>
  </body></html>`;

  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); }
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function PayrollManagement() {
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [details, setDetails] = useState<Record<string, PayrollDetail[]>>({});
  const [employees, setEmployees] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedPeriod, setExpandedPeriod] = useState<string | null>(null);
  const [showNewPeriodModal, setShowNewPeriodModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [editingDetail, setEditingDetail] = useState<{ emp: User; detail: Partial<PayrollDetail>; periodId: string } | null>(null);
  const [sriConfig, setSriConfig] = useState<{ razon_social: string; ruc: string } | null>(null);

  const [newPeriodForm, setNewPeriodForm] = useState({
    mes: String(new Date().getMonth() + 1),
    anio: String(new Date().getFullYear()),
    fecha_pago: '',
  });

  const availableMonths = getAvailableMonths();

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    const [{ data: periodsData }, { data: empsData }, { data: sriData }] = await Promise.all([
      supabase.from('payroll_periods').select('*').order('periodo_anio', { ascending: false }).order('periodo_mes', { ascending: false }),
      supabase.from('users').select('*').eq('active', true).order('first_name'),
      supabase.from('sri_configuration').select('razon_social, ruc').maybeSingle(),
    ]);
    setPeriods((periodsData || []) as PayrollPeriod[]);
    setEmployees((empsData || []) as User[]);
    if (sriData) setSriConfig(sriData as any);
    setLoading(false);
  };

  const loadPeriodDetails = async (periodId: string) => {
    const { data } = await supabase.from('payroll_details').select('*').eq('payroll_period_id', periodId).order('nombre_empleado');
    setDetails(prev => ({ ...prev, [periodId]: (data || []) as PayrollDetail[] }));
  };

  const togglePeriod = async (id: string) => {
    if (expandedPeriod === id) { setExpandedPeriod(null); return; }
    setExpandedPeriod(id);
    if (!details[id]) await loadPeriodDetails(id);
  };

  const createPeriod = async () => {
    const mes = parseInt(newPeriodForm.mes);
    const anio = parseInt(newPeriodForm.anio);
    const lastDay = new Date(anio, mes, 0).getDate();
    const { data, error } = await supabase.from('payroll_periods').insert([{
      periodo_mes: mes,
      periodo_anio: anio,
      fecha_inicio: `${anio}-${pad2(mes)}-01`,
      fecha_fin: `${anio}-${pad2(mes)}-${lastDay}`,
      fecha_pago: newPeriodForm.fecha_pago || null,
      estado: 'pendiente',
    }]).select().maybeSingle();
    if (error) { alert('Ya existe un rol para ese período o hubo un error.'); return; }
    setShowNewPeriodModal(false);
    await loadAll();
    if (data) {
      setExpandedPeriod(data.id);
      // Auto-create details for active employees
      await autoCreateDetails(data.id);
    }
  };

  const autoCreateDetails = async (periodId: string) => {
    const period = await supabase.from('payroll_periods').select('*').eq('id', periodId).maybeSingle();
    const emps = await supabase.from('users').select('*').eq('active', true);
    if (!emps.data) return;
    const inserts = emps.data.map((emp: any) => {
      const sueldo = parseFloat(emp.sueldo_basico) || 0;
      const iessP = sueldo * (IESS_PERSONAL_PCT / 100);
      const iessE = sueldo * (IESS_PATRONAL_PCT / 100);
      const fr = sueldo * (FONDOS_RESERVA_PCT / 100);
      return {
        payroll_period_id: periodId,
        user_id: emp.id,
        nombre_empleado: `${emp.first_name} ${emp.last_name}`,
        cedula: emp.cedula,
        cargo: emp.sector || '',
        sueldo_basico: sueldo,
        dias_trabajados: 30,
        total_ingresos: sueldo,
        iess_personal_pct: IESS_PERSONAL_PCT,
        iess_personal_valor: iessP,
        iess_patronal_pct: IESS_PATRONAL_PCT,
        iess_patronal_valor: iessE,
        total_descuentos: iessP,
        liquido_a_pagar: sueldo - iessP,
        fondos_reserva_acumulado: fr,
        decimo_tercero_acumulado: sueldo / 12,
        decimo_cuarto_acumulado: SUELDO_BASICO_2024 / 12,
        vacaciones_acumuladas: sueldo / 24,
        metodo_pago: emp.cuenta_bancaria ? 'transferencia' : 'efectivo',
        estado: 'pendiente',
      };
    });
    await supabase.from('payroll_details').insert(inserts);
    await loadPeriodDetails(periodId);
    await updatePeriodTotals(periodId);
  };

  const updatePeriodTotals = async (periodId: string) => {
    const { data } = await supabase.from('payroll_details').select('*').eq('payroll_period_id', periodId);
    if (!data) return;
    const totals = {
      total_sueldos: data.reduce((s: number, d: any) => s + (parseFloat(d.sueldo_basico) || 0), 0),
      total_horas_extras: data.reduce((s: number, d: any) => s + (parseFloat(d.valor_horas_extras) || 0), 0),
      total_bonos: data.reduce((s: number, d: any) => s + (parseFloat(d.bono_responsabilidad) || 0) + (parseFloat(d.comisiones) || 0) + (parseFloat(d.otros_ingresos) || 0), 0),
      total_iess_personal: data.reduce((s: number, d: any) => s + (parseFloat(d.iess_personal_valor) || 0), 0),
      total_iess_patronal: data.reduce((s: number, d: any) => s + (parseFloat(d.iess_patronal_valor) || 0), 0),
      total_fondos_reserva: data.reduce((s: number, d: any) => s + (parseFloat(d.fondos_reserva_acumulado) || 0), 0),
      total_descuentos: data.reduce((s: number, d: any) => s + (parseFloat(d.total_descuentos) || 0), 0),
      total_liquido: data.reduce((s: number, d: any) => s + (parseFloat(d.liquido_a_pagar) || 0), 0),
    };
    await supabase.from('payroll_periods').update(totals).eq('id', periodId);
    setPeriods(prev => prev.map(p => p.id === periodId ? { ...p, ...totals } : p));
  };

  const openDetailModal = (emp: User, detail: PayrollDetail | undefined, periodId: string) => {
    const base = detail || {
      payroll_period_id: periodId,
      user_id: emp.id,
      nombre_empleado: `${emp.first_name} ${emp.last_name}`,
      cedula: emp.cedula,
      cargo: emp.sector || '',
      sueldo_basico: emp.sueldo_basico || 0,
      dias_trabajados: 30,
      horas_extras_25: 0,
      horas_extras_100: 0,
      bono_responsabilidad: 0,
      comisiones: 0,
      otros_ingresos: 0,
      anticipo_quincena: 0,
      prestamo_iess: 0,
      multas: 0,
      otros_descuentos: 0,
      metodo_pago: emp.cuenta_bancaria ? 'transferencia' : 'efectivo',
      estado: 'pendiente',
      notas: '',
    };
    setEditingDetail({ emp, detail: { ...base }, periodId });
    setShowDetailModal(true);
  };

  const saveDetail = async () => {
    if (!editingDetail) return;
    const { emp, detail, periodId } = editingDetail;
    const calculated = calcDetail(emp, detail);
    const payload = { ...detail, ...calculated };
    if (payload.id) {
      await supabase.from('payroll_details').update(payload).eq('id', payload.id);
    } else {
      await supabase.from('payroll_details').insert([payload]);
    }
    await loadPeriodDetails(periodId);
    await updatePeriodTotals(periodId);
    setShowDetailModal(false);
    setEditingDetail(null);
  };

  const markPeriodPaid = async (periodId: string) => {
    await supabase.from('payroll_periods').update({ estado: 'pagado' }).eq('id', periodId);
    await supabase.from('payroll_details').update({ estado: 'pagado' }).eq('payroll_period_id', periodId);
    setPeriods(prev => prev.map(p => p.id === periodId ? { ...p, estado: 'pagado' } : p));
  };

  const deletePeriod = async (periodId: string) => {
    if (!confirm('¿Eliminar este período y todos sus detalles?')) return;
    await supabase.from('payroll_details').delete().eq('payroll_period_id', periodId);
    await supabase.from('payroll_periods').delete().eq('id', periodId);
    setPeriods(prev => prev.filter(p => p.id !== periodId));
    if (expandedPeriod === periodId) setExpandedPeriod(null);
  };

  const statusColor = (estado: string) => {
    if (estado === 'pagado') return 'bg-green-100 text-green-700';
    if (estado === 'procesado') return 'bg-blue-100 text-blue-700';
    return 'bg-amber-100 text-amber-700';
  };

  const detailForm = editingDetail?.detail;
  const detailEmp = editingDetail?.emp;
  const previewCalc = detailEmp && detailForm ? calcDetail(detailEmp, detailForm) : null;

  const numField = (label: string, key: keyof PayrollDetail, note?: string) => (
    <div>
      <label className="block text-xs font-semibold text-gray-600 mb-1">{label}{note && <span className="text-gray-400 font-normal ml-1">{note}</span>}</label>
      <input
        type="number"
        step="0.01"
        min="0"
        value={String((detailForm as any)?.[key] ?? 0)}
        onChange={e => setEditingDetail(prev => prev ? { ...prev, detail: { ...prev.detail, [key]: parseFloat(e.target.value) || 0 } } : prev)}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
      />
    </div>
  );

  if (loading) return <div className="flex items-center justify-center py-20 text-gray-500"><RefreshCw className="w-5 h-5 animate-spin mr-2" />Cargando nómina...</div>;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Rol de Pagos — Nómina</h1>
          <p className="text-sm text-gray-500 mt-0.5">{employees.length} empleados activos · IESS personal 9.45% · Patronal 12.15%</p>
        </div>
        <button
          onClick={() => setShowNewPeriodModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition-colors"
        >
          <Plus className="w-4 h-4" /> Nuevo Período
        </button>
      </div>

      {employees.filter(e => !e.sueldo_basico || e.sueldo_basico === 0).length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-amber-800">
            <strong>Empleados sin sueldo configurado:</strong>{' '}
            {employees.filter(e => !e.sueldo_basico || e.sueldo_basico === 0).map(e => `${e.first_name} ${e.last_name}`).join(', ')}.
            {' '}Ve a <strong>Gestión de Personal</strong> y configura el sueldo básico de cada empleado.
          </div>
        </div>
      )}

      {/* Summary cards */}
      {periods.length > 0 && (() => {
        const ultimo = periods[0];
        return (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs text-gray-500 font-medium uppercase tracking-wide flex items-center gap-1"><Users className="w-3 h-3" /> Empleados</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">{employees.length}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs text-gray-500 font-medium uppercase tracking-wide">Último período</p>
              <p className="text-lg font-bold text-gray-900 mt-1">{MESES[ultimo.periodo_mes - 1]} {ultimo.periodo_anio}</p>
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${statusColor(ultimo.estado)}`}>{ultimo.estado}</span>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs text-gray-500 font-medium uppercase tracking-wide flex items-center gap-1"><TrendingUp className="w-3 h-3" /> Total sueldos</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">{fmt(ultimo.total_sueldos)}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs text-gray-500 font-medium uppercase tracking-wide flex items-center gap-1"><TrendingDown className="w-3 h-3" /> Líquido a pagar</p>
              <p className="text-2xl font-bold text-green-700 mt-1">{fmt(ultimo.total_liquido)}</p>
            </div>
          </div>
        );
      })()}

      {/* Periods list */}
      <div className="space-y-3">
        {periods.map(period => (
          <div key={period.id} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div
              className="flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-gray-50 transition-colors"
              onClick={() => togglePeriod(period.id)}
            >
              <div className="flex items-center gap-4">
                {expandedPeriod === period.id ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
                <div>
                  <span className="font-bold text-gray-900">{MESES[period.periodo_mes - 1]} {period.periodo_anio}</span>
                  <span className="text-xs text-gray-400 ml-2">{period.fecha_inicio} → {period.fecha_fin}</span>
                </div>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${statusColor(period.estado)}`}>{period.estado}</span>
              </div>
              <div className="flex items-center gap-4 text-sm">
                <span className="text-gray-500">Sueldos: <strong className="text-gray-900">{fmt(period.total_sueldos)}</strong></span>
                <span className="text-gray-500">IESS: <strong className="text-red-600">{fmt(period.total_iess_personal)}</strong></span>
                <span className="text-gray-500">Líquido: <strong className="text-green-700">{fmt(period.total_liquido)}</strong></span>
              </div>
            </div>

            {expandedPeriod === period.id && (
              <div className="border-t border-gray-200">
                {/* Action bar */}
                <div className="flex items-center gap-3 px-5 py-3 bg-gray-50 border-b border-gray-100">
                  <button
                    onClick={() => {
                      const d = details[period.id] || [];
                      printRolDePago(period, d, sriConfig?.razon_social || 'Mi Empresa', sriConfig?.ruc || '');
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" /> Imprimir Rol
                  </button>
                  {period.estado !== 'pagado' && (
                    <button
                      onClick={() => markPeriodPaid(period.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      <CheckCircle className="w-3.5 h-3.5" /> Marcar como Pagado
                    </button>
                  )}
                  <button
                    onClick={() => deletePeriod(period.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold rounded-lg border border-red-200 transition-colors ml-auto"
                  >
                    Eliminar período
                  </button>
                </div>

                {/* Details table */}
                <div className="overflow-x-auto">
                  <table className="min-w-full text-xs">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-2 text-left font-semibold text-gray-600">Empleado</th>
                        <th className="px-4 py-2 text-right font-semibold text-gray-600">Sueldo</th>
                        <th className="px-4 py-2 text-right font-semibold text-gray-600">H.Extras</th>
                        <th className="px-4 py-2 text-right font-semibold text-gray-600">Otros ing.</th>
                        <th className="px-4 py-2 text-right font-semibold text-gray-600 bg-blue-50">Total Ing.</th>
                        <th className="px-4 py-2 text-right font-semibold text-gray-600">IESS 9.45%</th>
                        <th className="px-4 py-2 text-right font-semibold text-gray-600">Otros desc.</th>
                        <th className="px-4 py-2 text-right font-semibold text-gray-600 bg-green-50">Líquido</th>
                        <th className="px-4 py-2 text-right font-semibold text-gray-600">Pat. 12.15%</th>
                        <th className="px-4 py-2 text-right font-semibold text-gray-600">F.Reserva</th>
                        <th className="px-4 py-2 text-left font-semibold text-gray-600">Estado</th>
                        <th className="px-4 py-2 text-center font-semibold text-gray-600">Editar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(details[period.id] || []).map(det => (
                        <tr key={det.id} className="hover:bg-gray-50">
                          <td className="px-4 py-2">
                            <div className="font-semibold text-gray-900">{det.nombre_empleado}</div>
                            <div className="text-gray-400">{det.cedula}</div>
                          </td>
                          <td className="px-4 py-2 text-right text-gray-700">{fmt(det.sueldo_basico)}</td>
                          <td className="px-4 py-2 text-right text-gray-700">{det.valor_horas_extras > 0 ? fmt(det.valor_horas_extras) : '—'}</td>
                          <td className="px-4 py-2 text-right text-gray-700">{(det.bono_responsabilidad + det.comisiones + det.otros_ingresos) > 0 ? fmt(det.bono_responsabilidad + det.comisiones + det.otros_ingresos) : '—'}</td>
                          <td className="px-4 py-2 text-right font-bold text-gray-900 bg-blue-50">{fmt(det.total_ingresos)}</td>
                          <td className="px-4 py-2 text-right text-red-600">{fmt(det.iess_personal_valor)}</td>
                          <td className="px-4 py-2 text-right text-red-600">{(det.anticipo_quincena + det.prestamo_iess + det.multas + det.otros_descuentos) > 0 ? fmt(det.anticipo_quincena + det.prestamo_iess + det.multas + det.otros_descuentos) : '—'}</td>
                          <td className="px-4 py-2 text-right font-bold text-green-700 bg-green-50">{fmt(det.liquido_a_pagar)}</td>
                          <td className="px-4 py-2 text-right text-gray-500">{fmt(det.iess_patronal_valor)}</td>
                          <td className="px-4 py-2 text-right text-gray-500">{fmt(det.fondos_reserva_acumulado)}</td>
                          <td className="px-4 py-2">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${statusColor(det.estado)}`}>{det.estado}</span>
                          </td>
                          <td className="px-4 py-2 text-center">
                            <button
                              onClick={() => {
                                const emp = employees.find(e => e.id === det.user_id) || employees[0];
                                if (emp) openDetailModal(emp, det, period.id);
                              }}
                              className="text-blue-600 hover:text-blue-800 hover:bg-blue-50 p-1 rounded transition-colors"
                            >
                              ✏️
                            </button>
                          </td>
                        </tr>
                      ))}
                      {/* Totals */}
                      <tr className="bg-gray-100 font-semibold text-xs">
                        <td className="px-4 py-2 text-gray-700 uppercase tracking-wide">TOTALES</td>
                        <td className="px-4 py-2 text-right">{fmt(period.total_sueldos)}</td>
                        <td className="px-4 py-2 text-right">{fmt(period.total_horas_extras)}</td>
                        <td className="px-4 py-2 text-right">{fmt(period.total_bonos)}</td>
                        <td className="px-4 py-2 text-right bg-blue-100">{fmt(period.total_sueldos + period.total_horas_extras + period.total_bonos)}</td>
                        <td className="px-4 py-2 text-right text-red-700">{fmt(period.total_iess_personal)}</td>
                        <td className="px-4 py-2 text-right text-red-700">{fmt(period.total_descuentos - period.total_iess_personal)}</td>
                        <td className="px-4 py-2 text-right text-green-700 bg-green-100">{fmt(period.total_liquido)}</td>
                        <td className="px-4 py-2 text-right text-gray-600">{fmt(period.total_iess_patronal)}</td>
                        <td className="px-4 py-2 text-right text-gray-600">{fmt(period.total_fondos_reserva)}</td>
                        <td colSpan={2} />
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Benefits summary */}
                <div className="px-5 py-4 bg-blue-50/50 border-t border-blue-100">
                  <p className="text-xs font-semibold text-blue-700 mb-2 uppercase tracking-wide">Costo total para la empresa este período</p>
                  <div className="flex flex-wrap gap-6 text-sm">
                    <span className="text-gray-600">Sueldos: <strong className="text-gray-900">{fmt(period.total_sueldos)}</strong></span>
                    <span className="text-gray-600">Aporte patronal IESS: <strong className="text-gray-900">{fmt(period.total_iess_patronal)}</strong></span>
                    <span className="text-gray-600">Fondos de reserva: <strong className="text-gray-900">{fmt(period.total_fondos_reserva)}</strong></span>
                    <span className="text-gray-600 font-bold">Costo total empresa: <strong className="text-blue-900">{fmt(period.total_sueldos + period.total_iess_patronal + period.total_fondos_reserva)}</strong></span>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}

        {periods.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <DollarSign className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-base">No hay períodos de nómina</p>
            <p className="text-sm mt-1">Crea el primer período para comenzar</p>
          </div>
        )}
      </div>

      {/* New period modal */}
      {showNewPeriodModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <h3 className="text-lg font-bold text-gray-900">Nuevo Período de Nómina</h3>
              <button onClick={() => setShowNewPeriodModal(false)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">&times;</button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Mes y Año</label>
                <select
                  value={`${newPeriodForm.anio}-${newPeriodForm.mes}`}
                  onChange={e => {
                    const [y, m] = e.target.value.split('-');
                    setNewPeriodForm(p => ({ ...p, anio: y, mes: m }));
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                >
                  {availableMonths.map(m => (
                    <option key={`${m.year}-${m.month}`} value={`${m.year}-${m.month}`}>
                      {MESES[m.month - 1]} {m.year}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Fecha de Pago (opcional)</label>
                <input type="date" value={newPeriodForm.fecha_pago} onChange={e => setNewPeriodForm(p => ({ ...p, fecha_pago: e.target.value }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
              </div>
              <div className="bg-blue-50 rounded-xl p-3 text-xs text-blue-700">
                Se crearán automáticamente los registros para los <strong>{employees.length} empleados activos</strong> con sus sueldos configurados.
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-gray-200">
              <button onClick={() => setShowNewPeriodModal(false)} className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 text-sm font-medium hover:bg-gray-50 transition-colors">Cancelar</button>
              <button onClick={createPeriod} className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition-colors">Crear Período</button>
            </div>
          </div>
        </div>
      )}

      {/* Detail edit modal */}
      {showDetailModal && editingDetail && detailEmp && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Editar Rol de Pago</h3>
                <p className="text-sm text-gray-500">{detailEmp.first_name} {detailEmp.last_name} · {detailEmp.cedula}</p>
              </div>
              <button onClick={() => setShowDetailModal(false)} className="text-gray-400 hover:text-gray-600 text-xl font-bold"><X className="w-5 h-5" /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Ingresos */}
              <div>
                <h4 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-green-500" /> Ingresos</h4>
                <div className="grid grid-cols-2 gap-3">
                  {numField('Días trabajados', 'dias_trabajados')}
                  {numField('H. extras al 25%', 'horas_extras_25', '(horas)')}
                  {numField('H. extras al 100%', 'horas_extras_100', '(horas)')}
                  {numField('Bono responsabilidad', 'bono_responsabilidad', '($)')}
                  {numField('Comisiones', 'comisiones', '($)')}
                  {numField('Otros ingresos', 'otros_ingresos', '($)')}
                </div>
              </div>

              {/* Descuentos */}
              <div>
                <h4 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2"><TrendingDown className="w-4 h-4 text-red-500" /> Descuentos adicionales</h4>
                <div className="grid grid-cols-2 gap-3">
                  {numField('Anticipo / quincena', 'anticipo_quincena', '($)')}
                  {numField('Préstamo IESS', 'prestamo_iess', '($)')}
                  {numField('Multas / atrasos', 'multas', '($)')}
                  {numField('Otros descuentos', 'otros_descuentos', '($)')}
                </div>
              </div>

              {/* Forma de pago */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Forma de pago</label>
                <select
                  value={detailForm?.metodo_pago || 'transferencia'}
                  onChange={e => setEditingDetail(prev => prev ? { ...prev, detail: { ...prev.detail, metodo_pago: e.target.value } } : prev)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                >
                  <option value="transferencia">Transferencia bancaria</option>
                  <option value="efectivo">Efectivo</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>

              {/* Preview */}
              {previewCalc && (
                <div className="bg-gray-50 rounded-xl border border-gray-200 overflow-hidden">
                  <div className="bg-gray-100 px-4 py-2 text-xs font-semibold text-gray-600 uppercase tracking-wide">Resumen calculado</div>
                  <div className="grid grid-cols-3 divide-x divide-gray-200">
                    <div className="p-3 text-center">
                      <p className="text-xs text-gray-500">Total ingresos</p>
                      <p className="text-base font-bold text-gray-900">{fmt(previewCalc.total_ingresos || 0)}</p>
                    </div>
                    <div className="p-3 text-center">
                      <p className="text-xs text-gray-500">Total descuentos</p>
                      <p className="text-base font-bold text-red-600">{fmt(previewCalc.total_descuentos || 0)}</p>
                    </div>
                    <div className="p-3 text-center">
                      <p className="text-xs text-gray-500">Líquido a pagar</p>
                      <p className="text-base font-bold text-green-700">{fmt(previewCalc.liquido_a_pagar || 0)}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-gray-200 border-t border-gray-200 text-xs">
                    <div className="p-2 text-center text-gray-500">Aporte patronal: <strong>{fmt(previewCalc.iess_patronal_valor || 0)}</strong></div>
                    <div className="p-2 text-center text-gray-500">Fondo reserva: <strong>{fmt(previewCalc.fondos_reserva_acumulado || 0)}</strong></div>
                    <div className="p-2 text-center text-gray-500">Décimo 13°: <strong>{fmt(previewCalc.decimo_tercero_acumulado || 0)}</strong></div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-3 p-5 border-t border-gray-200 bg-gray-50">
              <button onClick={() => setShowDetailModal(false)} className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 text-sm font-medium hover:bg-gray-50 transition-colors">Cancelar</button>
              <button onClick={saveDetail} className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition-colors">Guardar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
