import { useState, useEffect } from 'react';
import { DollarSign, Calendar, ChevronDown, ChevronUp, Banknote, Coins, TrendingUp, TrendingDown, CheckCircle, AlertCircle, CreditCard, Smartphone, ShoppingCart, User, Clock, ArrowRightLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../contexts/StoreContext';

interface CashSession {
  id: string;
  employee_name: string;
  type: 'apertura' | 'cierre';
  opened_at: string;
  closed_at: string | null;
  coins_1c: number;
  coins_5c: number;
  coins_10c: number;
  coins_25c: number;
  coins_50c: number;
  coins_1d: number;
  bills_1: number;
  bills_5: number;
  bills_10: number;
  bills_20: number;
  total_coins: number;
  total_bills: number;
  total_amount: number;
  total_sales: number | null;
  total_cash_sales: number | null;
  total_card_sales: number | null;
  total_transfer_sales: number | null;
  sales_count: number | null;
  opening_amount: number | null;
  expected_amount: number | null;
  difference: number | null;
  notes: string | null;
  register_number: number;
}

interface PairedSession {
  apertura: CashSession;
  cierre: CashSession | null;
}

type PeriodType = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

const COIN_LABELS: { key: keyof CashSession; label: string; value: number }[] = [
  { key: 'coins_1c', label: '1¢', value: 0.01 },
  { key: 'coins_5c', label: '5¢', value: 0.05 },
  { key: 'coins_10c', label: '10¢', value: 0.10 },
  { key: 'coins_25c', label: '25¢', value: 0.25 },
  { key: 'coins_50c', label: '50¢', value: 0.50 },
  { key: 'coins_1d', label: '$1 moneda', value: 1.00 },
];

const BILL_LABELS: { key: keyof CashSession; label: string; value: number }[] = [
  { key: 'bills_1', label: '$1', value: 1 },
  { key: 'bills_5', label: '$5', value: 5 },
  { key: 'bills_10', label: '$10', value: 10 },
  { key: 'bills_20', label: '$20', value: 20 },
];

function fmt(n: number | null | undefined) {
  return `$${Number(n || 0).toFixed(2)}`;
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
}

// ─── Per-register day summary card ──────────────────────────────────────────
function RegisterDayCard({ registerNum, sessions }: { registerNum: number; sessions: CashSession[] }) {
  const aperturas = sessions.filter(s => s.type === 'apertura' && (s.register_number || 1) === registerNum);
  const cierres   = sessions.filter(s => s.type === 'cierre'   && (s.register_number || 1) === registerNum);

  const hasActivity = aperturas.length > 0 || cierres.length > 0;

  // Latest apertura → latest cierre pair for this register
  const lastOpen  = aperturas[0];
  const lastClose = cierres[0];

  const totalSales    = cierres.reduce((s, c) => s + Number(c.total_sales || 0), 0);
  const totalEfectivo = cierres.reduce((s, c) => s + Number(c.total_cash_sales || 0), 0);
  const totalTarjeta  = cierres.reduce((s, c) => s + Number(c.total_card_sales || 0), 0);
  const totalTransf   = cierres.reduce((s, c) => s + Number(c.total_transfer_sales || 0), 0);
  const totalVentas   = cierres.reduce((s, c) => s + Number(c.sales_count || 0), 0);

  // Cuadre status
  const diff = lastClose?.difference;
  const hasDiff = diff !== null && diff !== undefined;
  const isBalanced = hasDiff && Math.abs(diff!) < 0.01;
  const wasClosedToday = cierres.length > 0;

  const employee = lastOpen?.employee_name || lastClose?.employee_name || null;

  const registerColors = [
    { bg: 'bg-blue-700',   light: 'bg-blue-50',   border: 'border-blue-200',   text: 'text-blue-700',   badge: 'bg-blue-100 text-blue-800' },
    { bg: 'bg-teal-700',   light: 'bg-teal-50',   border: 'border-teal-200',   text: 'text-teal-700',   badge: 'bg-teal-100 text-teal-800' },
    { bg: 'bg-slate-700',  light: 'bg-slate-50',  border: 'border-slate-200',  text: 'text-slate-700',  badge: 'bg-slate-100 text-slate-800' },
  ];
  const col = registerColors[registerNum - 1];

  return (
    <div className={`bg-white rounded-2xl border ${col.border} shadow-sm overflow-hidden`}>
      {/* Header */}
      <div className={`${col.bg} px-5 py-4`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 bg-white/20 rounded-xl flex items-center justify-center">
              <ShoppingCart className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-white font-bold text-base leading-tight">Caja {registerNum}</p>
              {employee && (
                <p className="text-white/80 text-xs flex items-center gap-1 mt-0.5">
                  <User className="w-3 h-3" /> {employee}
                </p>
              )}
            </div>
          </div>
          {hasActivity ? (
            wasClosedToday ? (
              isBalanced ? (
                <span className="flex items-center gap-1 bg-green-400 text-green-900 text-xs font-black px-2.5 py-1 rounded-full">
                  <CheckCircle className="w-3.5 h-3.5" /> Cuadrada
                </span>
              ) : (
                <span className="flex items-center gap-1 bg-red-400 text-white text-xs font-black px-2.5 py-1 rounded-full">
                  <AlertCircle className="w-3.5 h-3.5" /> Dif: {fmt(diff)}
                </span>
              )
            ) : (
              <span className="flex items-center gap-1 bg-amber-400 text-amber-900 text-xs font-black px-2.5 py-1 rounded-full">
                <Clock className="w-3.5 h-3.5" /> Sin cierre
              </span>
            )
          ) : (
            <span className="bg-white/20 text-white/80 text-xs font-medium px-2.5 py-1 rounded-full">Sin actividad</span>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3">
        {/* Horario */}
        {(lastOpen || lastClose) && (
          <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2">
            <Clock className="w-4 h-4 text-gray-400 flex-shrink-0" />
            <div className="flex items-center gap-2 text-sm flex-wrap">
              {lastOpen && (
                <span className="flex items-center gap-1">
                  <TrendingUp className="w-3 h-3 text-green-500" />
                  <span className="text-gray-500">Apertura:</span>
                  <span className="font-bold text-gray-800">{fmtTime(lastOpen.opened_at)}</span>
                </span>
              )}
              {lastOpen && lastClose && <span className="text-gray-300">→</span>}
              {lastClose && (
                <span className="flex items-center gap-1">
                  <TrendingDown className="w-3 h-3 text-orange-500" />
                  <span className="text-gray-500">Cierre:</span>
                  <span className="font-bold text-gray-800">{fmtTime(lastClose.opened_at)}</span>
                </span>
              )}
            </div>
          </div>
        )}

        {!hasActivity ? (
          <div className="text-center py-6 text-gray-400">
            <ShoppingCart className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p className="text-sm">No hubo actividad</p>
          </div>
        ) : (
          <>
            {/* Total ventas destacado */}
            <div className={`${col.light} ${col.border} border rounded-xl p-3`}>
              <p className="text-xs text-gray-500 mb-0.5">Total Ventas del Turno</p>
              <p className={`text-2xl font-black ${col.text}`}>{fmt(totalSales)}</p>
              <p className="text-xs text-gray-400 mt-0.5">{totalVentas} transacciones</p>
            </div>

            {/* Desglose por método de pago */}
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-green-50 border border-green-100 rounded-xl p-2.5 text-center">
                <Banknote className="w-4 h-4 text-green-600 mx-auto mb-1" />
                <p className="text-xs text-gray-500 leading-tight">Efectivo</p>
                <p className="font-black text-green-700 text-sm">{fmt(totalEfectivo)}</p>
              </div>
              <div className="bg-gray-50 border border-gray-100 rounded-xl p-2.5 text-center">
                <CreditCard className="w-4 h-4 text-gray-500 mx-auto mb-1" />
                <p className="text-xs text-gray-500 leading-tight">Tarjeta</p>
                <p className="font-black text-gray-700 text-sm">{fmt(totalTarjeta)}</p>
              </div>
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-2.5 text-center">
                <ArrowRightLeft className="w-4 h-4 text-blue-500 mx-auto mb-1" />
                <p className="text-xs text-gray-500 leading-tight">Transfer.</p>
                <p className="font-black text-blue-700 text-sm">{fmt(totalTransf)}</p>
              </div>
            </div>

            {/* Fondo de apertura */}
            {lastOpen && (
              <div className="flex justify-between items-center text-xs text-gray-500 px-1">
                <span>Fondo apertura:</span>
                <span className="font-bold text-gray-700">{fmt(lastOpen.total_amount)}</span>
              </div>
            )}

            {/* Cuadre detalle */}
            {lastClose && lastClose.expected_amount !== null && (
              <div className={`rounded-xl p-3 text-xs space-y-1 ${isBalanced ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                <div className="flex justify-between">
                  <span className="text-gray-500">Esperado en caja:</span>
                  <span className="font-bold">{fmt(lastClose.expected_amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Contado:</span>
                  <span className="font-bold">{fmt(lastClose.total_amount)}</span>
                </div>
                <div className={`flex justify-between font-black pt-1 border-t ${isBalanced ? 'border-green-200 text-green-700' : 'border-red-200 text-red-700'}`}>
                  <span>{isBalanced ? 'Caja cuadrada' : 'Diferencia:'}</span>
                  <span>{isBalanced ? '✓ $0.00' : `${diff! > 0 ? '+' : ''}${fmt(diff)}`}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────
export default function CashRegisterHistory() {
  const { activeStore, isConsolidatedView } = useStore();
  const [sessions, setSessions] = useState<CashSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [periodType, setPeriodType] = useState<PeriodType>('today');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [registerFilter, setRegisterFilter] = useState<number | null>(null);

  useEffect(() => {
    loadSessions();
  }, [periodType, dateFrom, dateTo, activeStore?.id, isConsolidatedView]);

  const getDateRange = () => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd   = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

    switch (periodType) {
      case 'today':
        return { from: todayStart.toISOString(), to: todayEnd.toISOString() };
      case 'yesterday': {
        const y = new Date(todayStart); y.setDate(y.getDate() - 1);
        const ye = new Date(todayEnd);  ye.setDate(ye.getDate() - 1);
        return { from: y.toISOString(), to: ye.toISOString() };
      }
      case 'week': {
        const w = new Date(todayStart); w.setDate(w.getDate() - 6);
        return { from: w.toISOString(), to: todayEnd.toISOString() };
      }
      case 'month': {
        const m = new Date(todayStart); m.setDate(1);
        return { from: m.toISOString(), to: todayEnd.toISOString() };
      }
      case 'custom':
        return {
          from: dateFrom ? new Date(dateFrom).toISOString()              : todayStart.toISOString(),
          to:   dateTo   ? new Date(dateTo + 'T23:59:59').toISOString()  : todayEnd.toISOString(),
        };
      default:
        return { from: todayStart.toISOString(), to: todayEnd.toISOString() };
    }
  };

  const loadSessions = async () => {
    if (periodType === 'custom' && (!dateFrom || !dateTo)) return;
    setLoading(true);
    try {
      const { from, to } = getDateRange();
      let q = supabase
        .from('cash_register_sessions')
        .select('*')
        .gte('opened_at', from)
        .lte('opened_at', to)
        .order('opened_at', { ascending: false });
      if (!isConsolidatedView && activeStore?.id) q = q.eq('store_id', activeStore.id);
      const { data, error } = await q;
      if (!error && data) setSessions(data);
    } finally {
      setLoading(false);
    }
  };

  // Summary totals (all registers combined)
  const allClosings  = sessions.filter(s => s.type === 'cierre');
  const allOpenings  = sessions.filter(s => s.type === 'apertura');
  const grandSales   = allClosings.reduce((s, c) => s + Number(c.total_sales || 0), 0);
  const grandCash    = allClosings.reduce((s, c) => s + Number(c.total_cash_sales || 0), 0);
  const grandCard    = allClosings.reduce((s, c) => s + Number(c.total_card_sales || 0), 0);
  const grandTransf  = allClosings.reduce((s, c) => s + Number(c.total_transfer_sales || 0), 0);

  // Detailed list (paired aperturas/cierres)
  const filteredSessions = registerFilter !== null
    ? sessions.filter(s => (s.register_number || 1) === registerFilter)
    : sessions;

  const aperturas = filteredSessions.filter(s => s.type === 'apertura');
  const cierres   = filteredSessions.filter(s => s.type === 'cierre');

  const paired: PairedSession[] = aperturas.map(a => ({
    apertura: a,
    cierre: cierres.find(c =>
      c.employee_name === a.employee_name &&
      (c.register_number || 1) === (a.register_number || 1) &&
      new Date(c.opened_at) >= new Date(a.opened_at)
    ) || null,
  }));

  const standalone = cierres.filter(c => !aperturas.some(a =>
    a.employee_name === c.employee_name &&
    (a.register_number || 1) === (c.register_number || 1) &&
    new Date(a.opened_at) <= new Date(c.opened_at)
  ));

  const periodLabels: Record<PeriodType, string> = {
    today: 'Hoy', yesterday: 'Ayer', week: 'Esta semana', month: 'Este mes', custom: 'Personalizado',
  };

  return (
    <div className="space-y-6">
      {/* ── Toolbar ─────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
        <div className="flex items-center gap-3 mb-5">
          <div className="bg-green-100 p-2.5 rounded-xl">
            <DollarSign className="w-5 h-5 text-green-700" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-900">Control de Cajas</h2>
            <p className="text-sm text-gray-500">Ventas, personal y cuadre por caja</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Periodo</label>
            <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
              {(['today', 'yesterday', 'week', 'month', 'custom'] as PeriodType[]).map(p => (
                <button key={p} onClick={() => setPeriodType(p)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${periodType === p ? 'bg-white shadow text-blue-600' : 'text-gray-600 hover:text-gray-900'}`}>
                  {periodLabels[p]}
                </button>
              ))}
            </div>
          </div>

          {periodType === 'custom' && (
            <div className="flex gap-2 items-end">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Desde</label>
                <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Hasta</label>
                <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm" />
              </div>
              <button onClick={loadSessions}
                className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors">
                Buscar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── 3-register summary cards ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[1, 2, 3].map(n => (
          <RegisterDayCard key={n} registerNum={n} sessions={sessions} />
        ))}
      </div>

      {/* ── Grand total row ──────────────────────────────────────────────── */}
      {(allClosings.length > 0 || allOpenings.length > 0) && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-3">Resumen Total — Todas las Cajas</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-center">
              <p className="text-xs text-gray-500 mb-1">Total Ventas</p>
              <p className="text-2xl font-black text-blue-800">{fmt(grandSales)}</p>
              <p className="text-xs text-gray-400">{allClosings.reduce((s,c)=>s+Number(c.sales_count||0),0)} transacciones</p>
            </div>
            <div className="bg-green-50 border border-green-100 rounded-xl p-4 text-center">
              <Banknote className="w-5 h-5 text-green-600 mx-auto mb-1" />
              <p className="text-xs text-gray-500 mb-0.5">Efectivo</p>
              <p className="text-xl font-black text-green-800">{fmt(grandCash)}</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-center">
              <CreditCard className="w-5 h-5 text-gray-500 mx-auto mb-1" />
              <p className="text-xs text-gray-500 mb-0.5">Tarjeta</p>
              <p className="text-xl font-black text-gray-800">{fmt(grandCard)}</p>
            </div>
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-center">
              <ArrowRightLeft className="w-5 h-5 text-blue-500 mx-auto mb-1" />
              <p className="text-xs text-gray-500 mb-0.5">Transferencias</p>
              <p className="text-xl font-black text-blue-800">{fmt(grandTransf)}</p>
            </div>
          </div>
        </div>
      )}

      {/* ── Filter by register for detail list ───────────────────────────── */}
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-gray-500">Ver detalle:</span>
        <div className="flex gap-1">
          <button onClick={() => setRegisterFilter(null)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${registerFilter === null ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>
            Todas
          </button>
          {[1, 2, 3].map(n => (
            <button key={n} onClick={() => setRegisterFilter(registerFilter === n ? null : n)}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${registerFilter === n ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>
              <ShoppingCart className="w-3 h-3" /> Caja {n}
            </button>
          ))}
        </div>
      </div>

      {/* ── Detailed session list ─────────────────────────────────────────── */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mr-3"></div>
          <span className="text-gray-500">Cargando registros...</span>
        </div>
      ) : sessions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
          <DollarSign className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">No hay registros para este periodo</p>
          <p className="text-gray-400 text-sm mt-1">Usa los botones Apertura / Cierre Caja en el Punto de Venta</p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">Detalle de sesiones</p>
          {paired.map(({ apertura, cierre }) => (
            <SessionPair key={apertura.id} apertura={apertura} cierre={cierre}
              expanded={expandedId === apertura.id}
              onToggle={() => setExpandedId(expandedId === apertura.id ? null : apertura.id)} />
          ))}
          {standalone.map(c => (
            <SessionPair key={c.id} apertura={null} cierre={c}
              expanded={expandedId === c.id}
              onToggle={() => setExpandedId(expandedId === c.id ? null : c.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Session pair detail row ──────────────────────────────────────────────────
function SessionPair({ apertura, cierre, expanded, onToggle }: {
  apertura: CashSession | null;
  cierre: CashSession | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const main = apertura || cierre!;
  const diff = cierre?.difference;
  const hasDiff = diff !== null && diff !== undefined;
  const isBalanced = hasDiff && Math.abs(diff!) < 0.01;

  const regColors = ['bg-blue-700', 'bg-teal-700', 'bg-slate-700'];
  const regColor = regColors[(main.register_number || 1) - 1] || 'bg-blue-700';

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <button onClick={onToggle} className="w-full text-left p-4 hover:bg-gray-50 transition-colors">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 ${regColor} rounded-xl flex items-center justify-center flex-shrink-0`}>
              <span className="text-white font-black text-sm">{main.register_number || 1}</span>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-bold text-gray-900">{main.employee_name}</p>
                <span className="text-xs text-gray-400 font-medium">Caja {main.register_number || 1}</span>
                {apertura && <span className="px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-bold">Apertura</span>}
                {cierre   && <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 text-xs font-bold">Cierre</span>}
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {new Date(main.opened_at).toLocaleDateString('es-EC', { weekday: 'short', day: 'numeric', month: 'short' })}
                {' · '}
                {apertura && <><TrendingUp className="inline w-3 h-3 text-green-500" /> {fmtTime(apertura.opened_at)}</>}
                {apertura && cierre && ' → '}
                {cierre   && <><TrendingDown className="inline w-3 h-3 text-orange-500" /> {fmtTime(cierre.opened_at)}</>}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {cierre?.total_sales != null && (
              <div className="text-right">
                <p className="text-xs text-gray-400">Ventas</p>
                <p className="font-black text-blue-700 text-base">{fmt(cierre.total_sales)}</p>
              </div>
            )}
            {cierre?.total_cash_sales != null && (
              <div className="text-right">
                <p className="text-xs text-gray-400">Efectivo</p>
                <p className="font-bold text-green-700">{fmt(cierre.total_cash_sales)}</p>
              </div>
            )}
            {cierre?.total_transfer_sales != null && Number(cierre.total_transfer_sales) > 0 && (
              <div className="text-right">
                <p className="text-xs text-gray-400">Transfer.</p>
                <p className="font-bold text-blue-600">{fmt(cierre.total_transfer_sales)}</p>
              </div>
            )}
            {hasDiff && (
              <span className={`flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${isBalanced ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {isBalanced
                  ? <><CheckCircle className="w-3.5 h-3.5" /> Cuadrada</>
                  : <><AlertCircle className="w-3.5 h-3.5" /> {diff! > 0 ? '+' : ''}{fmt(diff)}</>}
              </span>
            )}
            {expanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
          </div>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-gray-100 p-4 bg-gray-50 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {apertura && <DenominationDetail session={apertura} label="Apertura de Caja" color="green" />}
            {cierre   && <DenominationDetail session={cierre}   label="Cierre de Caja"  color="orange" />}
          </div>

          {cierre && cierre.total_sales !== null && (
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <h4 className="font-bold text-gray-800 mb-3 text-sm">Resumen de Ventas del Turno</h4>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-blue-50 rounded-xl p-3 text-center">
                  <p className="text-xs text-blue-500">Total Ventas</p>
                  <p className="text-xl font-black text-blue-800">{fmt(cierre.total_sales)}</p>
                  <p className="text-xs text-blue-400">{cierre.sales_count} ventas</p>
                </div>
                <div className="bg-green-50 rounded-xl p-3 text-center">
                  <Banknote className="w-4 h-4 text-green-600 mx-auto mb-1" />
                  <p className="text-xs text-gray-500">Efectivo</p>
                  <p className="font-bold text-green-800">{fmt(cierre.total_cash_sales)}</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-3 text-center">
                  <CreditCard className="w-4 h-4 text-gray-500 mx-auto mb-1" />
                  <p className="text-xs text-gray-500">Tarjeta</p>
                  <p className="font-bold text-gray-800">{fmt(cierre.total_card_sales)}</p>
                </div>
                <div className="bg-blue-50 rounded-xl p-3 text-center">
                  <ArrowRightLeft className="w-4 h-4 text-blue-500 mx-auto mb-1" />
                  <p className="text-xs text-gray-500">Transferencia</p>
                  <p className="font-bold text-blue-800">{fmt(cierre.total_transfer_sales)}</p>
                </div>
              </div>

              {cierre.opening_amount !== null && (
                <div className={`mt-3 rounded-xl p-3 ${isBalanced ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                  <div className="flex flex-wrap gap-4 items-center justify-between text-sm">
                    <div><span className="text-gray-500">Apertura:</span> <span className="font-bold">{fmt(cierre.opening_amount)}</span></div>
                    <div><span className="text-gray-500">+ Efectivo ventas:</span> <span className="font-bold">{fmt(cierre.total_cash_sales)}</span></div>
                    <div><span className="text-gray-500">= Esperado:</span> <span className="font-bold text-blue-700">{fmt(cierre.expected_amount)}</span></div>
                    <div><span className="text-gray-500">Contado:</span> <span className="font-bold">{fmt(cierre.total_amount)}</span></div>
                    <div className={`font-black ${isBalanced ? 'text-green-700' : 'text-red-700'}`}>
                      {isBalanced
                        ? <span className="flex items-center gap-1"><CheckCircle className="w-4 h-4" /> Caja cuadrada</span>
                        : <span className="flex items-center gap-1"><AlertCircle className="w-4 h-4" /> Diferencia: {diff! > 0 ? '+' : ''}{fmt(diff)}</span>}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {(apertura?.notes || cierre?.notes) && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
              <p className="text-xs font-bold text-amber-700 mb-1">Notas:</p>
              {apertura?.notes && <p className="text-sm text-amber-800">Apertura: {apertura.notes}</p>}
              {cierre?.notes   && <p className="text-sm text-amber-800">Cierre: {cierre.notes}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Denomination detail ──────────────────────────────────────────────────────
function DenominationDetail({ session, label, color }: { session: CashSession; label: string; color: 'green' | 'orange' }) {
  const bgColor   = color === 'green' ? 'bg-green-50 border-green-200'   : 'bg-orange-50 border-orange-200';
  const titleColor= color === 'green' ? 'text-green-800'                 : 'text-orange-800';
  const coinColor = 'bg-amber-100 text-amber-800';
  const billColor = color === 'green' ? 'bg-green-100 text-green-800'    : 'bg-orange-100 text-orange-800';

  return (
    <div className={`border rounded-xl p-4 ${bgColor}`}>
      <div className="flex items-center justify-between mb-3">
        <h4 className={`font-bold text-sm ${titleColor}`}>{label}</h4>
        <span className="text-xs text-gray-500">{fmtTime(session.opened_at)}</span>
      </div>

      <div className="mb-3">
        <p className="text-xs font-semibold text-gray-500 mb-2 flex items-center gap-1"><Coins className="w-3 h-3" /> Monedas</p>
        <div className="grid grid-cols-3 gap-1">
          {COIN_LABELS.map(c => {
            const count = Number(session[c.key]);
            if (!count) return null;
            return (
              <div key={c.key} className={`rounded px-2 py-1 text-center ${coinColor}`}>
                <p className="text-xs font-bold">{c.label}</p>
                <p className="text-sm font-black">{count}</p>
                <p className="text-xs opacity-70">${(count * c.value).toFixed(2)}</p>
              </div>
            );
          })}
          {COIN_LABELS.every(c => !Number(session[c.key])) && <p className="text-xs text-gray-400 col-span-3">Sin monedas</p>}
        </div>
      </div>

      <div className="mb-3">
        <p className="text-xs font-semibold text-gray-500 mb-2 flex items-center gap-1"><Banknote className="w-3 h-3" /> Billetes</p>
        <div className="grid grid-cols-2 gap-1">
          {BILL_LABELS.map(b => {
            const count = Number(session[b.key]);
            if (!count) return null;
            return (
              <div key={b.key} className={`rounded px-2 py-1 text-center ${billColor}`}>
                <p className="text-xs font-bold">{b.label}</p>
                <p className="text-sm font-black">{count}</p>
                <p className="text-xs opacity-70">${(count * b.value).toFixed(2)}</p>
              </div>
            );
          })}
          {BILL_LABELS.every(b => !Number(session[b.key])) && <p className="text-xs text-gray-400 col-span-2">Sin billetes</p>}
        </div>
      </div>

      <div className="border-t border-white/60 pt-2 flex justify-between text-sm font-bold">
        <span className={titleColor}>TOTAL:</span>
        <span className={`text-lg ${titleColor}`}>{fmt(session.total_amount)}</span>
      </div>
      <div className="flex justify-between text-xs text-gray-500 mt-1">
        <span>Monedas: {fmt(session.total_coins)}</span>
        <span>Billetes: {fmt(session.total_bills)}</span>
      </div>
    </div>
  );
}
