import { useState, useEffect, useRef } from 'react';
import { Search, Package, ArrowRight, Plus, Trash2, CheckCircle, History, ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  stock_warehouse: number;
  stock_exhibition: number;
  units_per_box: number;
  price_pv_sta: number;
  price_pv: number;
}

interface ConversionLine {
  sourceProduct: Product | null;
  targetProduct: Product | null;
  sourceQty: string;         // how many bulk units to open (e.g. 3 quintales)
  unitsPerSource: string;    // units per bulk (e.g. 100 lbs)
  targetQtyComputed: number; // sourceQty × unitsPerSource
  notes: string;
  // search state
  sourceQuery: string;
  sourceResults: Product[];
  sourceOpen: boolean;
  targetQuery: string;
  targetResults: Product[];
  targetOpen: boolean;
}

interface ConversionRecord {
  id: string;
  conversion_date: string;
  source_product_name: string;
  source_qty: number;
  target_product_name: string;
  target_qty: number;
  units_per_source: number;
  notes: string;
  user_name: string;
  created_at: string;
}

function emptyLine(): ConversionLine {
  return {
    sourceProduct: null,
    targetProduct: null,
    sourceQty: '',
    unitsPerSource: '',
    targetQtyComputed: 0,
    notes: '',
    sourceQuery: '',
    sourceResults: [],
    sourceOpen: false,
    targetQuery: '',
    targetResults: [],
    targetOpen: false,
  };
}

interface Props {
  currentUser?: { id: string; first_name: string; last_name: string };
}

export default function UnitConversion({ currentUser }: Props) {
  const [tab, setTab] = useState<'new' | 'history'>('new');
  const [lines, setLines] = useState<ConversionLine[]>([emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ConversionRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [expandedHistory, setExpandedHistory] = useState<Set<string>>(new Set());
  const searchTimeouts = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    if (tab === 'history') loadHistory();
  }, [tab]);

  const loadHistory = async () => {
    setLoadingHistory(true);
    const { data } = await supabase
      .from('unit_conversions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    setHistory(data || []);
    setLoadingHistory(false);
  };

  const searchProducts = async (query: string): Promise<Product[]> => {
    if (query.trim().length < 2) return [];
    const q = query.trim();
    const fields = 'id, name, sku, barcode, stock_warehouse, stock_exhibition, units_per_box, price_pv_sta, price_pv';
    const { data } = await supabase
      .from('products')
      .select(fields)
      .ilike('name', `%${q}%`)
      .eq('active', true)
      .order('name')
      .limit(12);
    return (data || []) as Product[];
  };

  const updateLine = (idx: number, patch: Partial<ConversionLine>) => {
    setLines(prev => prev.map((l, i) => {
      if (i !== idx) return l;
      const updated = { ...l, ...patch };
      // Recompute target qty whenever source qty or ratio changes
      const sq = parseFloat(updated.sourceQty) || 0;
      const ratio = parseFloat(updated.unitsPerSource) || 0;
      updated.targetQtyComputed = parseFloat((sq * ratio).toFixed(4));
      return updated;
    }));
  };

  const handleSourceSearch = (idx: number, query: string) => {
    updateLine(idx, { sourceQuery: query, sourceOpen: true });
    const key = `src-${idx}`;
    if (searchTimeouts.current[key]) clearTimeout(searchTimeouts.current[key]);
    searchTimeouts.current[key] = setTimeout(async () => {
      const results = await searchProducts(query);
      setLines(prev => prev.map((l, i) => i === idx ? { ...l, sourceResults: results, sourceOpen: true } : l));
    }, 250);
  };

  const handleTargetSearch = (idx: number, query: string) => {
    updateLine(idx, { targetQuery: query, targetOpen: true });
    const key = `tgt-${idx}`;
    if (searchTimeouts.current[key]) clearTimeout(searchTimeouts.current[key]);
    searchTimeouts.current[key] = setTimeout(async () => {
      const results = await searchProducts(query);
      setLines(prev => prev.map((l, i) => i === idx ? { ...l, targetResults: results, targetOpen: true } : l));
    }, 250);
  };

  const selectSource = (idx: number, prod: Product) => {
    const ratio = prod.units_per_box > 1 ? prod.units_per_box.toString() : '';
    updateLine(idx, {
      sourceProduct: prod,
      sourceQuery: prod.name,
      sourceResults: [],
      sourceOpen: false,
      unitsPerSource: ratio,
    });
  };

  const selectTarget = (idx: number, prod: Product) => {
    updateLine(idx, {
      targetProduct: prod,
      targetQuery: prod.name,
      targetResults: [],
      targetOpen: false,
    });
  };

  const removeLine = (idx: number) => {
    setLines(prev => prev.filter((_, i) => i !== idx));
  };

  const totalValid = lines.filter(l => l.sourceProduct && l.targetProduct && parseFloat(l.sourceQty) > 0 && parseFloat(l.unitsPerSource) > 0);

  const handleSave = async () => {
    if (totalValid.length === 0) {
      setError('Agrega al menos una conversión válida.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const userName = currentUser ? `${currentUser.first_name} ${currentUser.last_name}` : 'Sistema';
      for (const line of totalValid) {
        const src = line.sourceProduct!;
        const tgt = line.targetProduct!;
        const srcQty = parseFloat(line.sourceQty);
        const ratio = parseFloat(line.unitsPerSource);
        const tgtQty = parseFloat((srcQty * ratio).toFixed(4));

        // Validate source has enough stock
        const totalSrcStock = (src.stock_warehouse || 0) + (src.stock_exhibition || 0);
        if (srcQty > totalSrcStock) {
          throw new Error(`No hay suficiente stock de "${src.name}". Disponible: ${totalSrcStock}, solicitado: ${srcQty}`);
        }

        // Deduct from source (warehouse first, then exhibition)
        let remaining = srcQty;
        let newSrcWarehouse = src.stock_warehouse || 0;
        let newSrcExhibition = src.stock_exhibition || 0;

        if (newSrcWarehouse >= remaining) {
          newSrcWarehouse -= remaining;
          remaining = 0;
        } else {
          remaining -= newSrcWarehouse;
          newSrcWarehouse = 0;
          newSrcExhibition = Math.max(0, newSrcExhibition - remaining);
          remaining = 0;
        }

        await supabase.from('products').update({
          stock_warehouse: newSrcWarehouse,
          stock_exhibition: newSrcExhibition,
        }).eq('id', src.id);

        // Add to target (warehouse)
        const newTgtWarehouse = (tgt.stock_warehouse || 0) + tgtQty;
        await supabase.from('products').update({
          stock_warehouse: newTgtWarehouse,
        }).eq('id', tgt.id);

        // Record conversion
        await supabase.from('unit_conversions').insert({
          conversion_date: new Date().toISOString().split('T')[0],
          source_product_id: src.id,
          source_product_name: src.name,
          source_qty: srcQty,
          target_product_id: tgt.id,
          target_product_name: tgt.name,
          target_qty: tgtQty,
          units_per_source: ratio,
          notes: line.notes || '',
          user_name: userName,
        });
      }

      setSavedCount(totalValid.length);
      setLines([emptyLine()]);
    } catch (err: any) {
      setError(err.message || 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
          <div className="bg-amber-100 p-2 rounded-xl">
            <Package className="w-6 h-6 text-amber-600" />
          </div>
          Abrir Sacos / Conversión de Unidades
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Convierte unidades a granel (quintales, sacos, cajas) en unidades individuales (libras, unidades, etc.)
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 mb-6">
        <button
          onClick={() => setTab('new')}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-bold border-b-2 transition-colors ${tab === 'new' ? 'border-amber-500 text-amber-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
        >
          <Plus className="w-4 h-4" />
          Nueva Conversión
        </button>
        <button
          onClick={() => setTab('history')}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-bold border-b-2 transition-colors ${tab === 'history' ? 'border-amber-500 text-amber-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
        >
          <History className="w-4 h-4" />
          Historial
        </button>
      </div>

      {/* ── NEW CONVERSION TAB ── */}
      {tab === 'new' && (
        <div className="space-y-4">
          {savedCount !== null && (
            <div className="flex items-center gap-3 bg-green-50 border border-green-200 rounded-xl px-4 py-3">
              <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
              <div>
                <p className="text-sm font-bold text-green-800">{savedCount} conversión(es) guardadas exitosamente</p>
                <p className="text-xs text-green-600">El stock fue actualizado en el inventario.</p>
              </div>
              <button onClick={() => setSavedCount(null)} className="ml-auto text-green-400 hover:text-green-600 text-lg font-bold">×</button>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0" />
              <p className="text-sm font-semibold text-red-700">{error}</p>
              <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-600 text-lg font-bold">×</button>
            </div>
          )}

          {/* Info card */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-800">
            <strong>Ejemplo:</strong> Llegan 10 quintales de arroz (1000 lbs). Decides abrir 3 quintales para vender por libra.
            Pon <strong>Producto de Origen:</strong> ARROCILLO QQ 100 lbrs · <strong>Cantidad a Abrir:</strong> 3 · <strong>Unidades por Saco:</strong> 100 ·
            <strong> Producto Destino:</strong> ARROCILLO LBR → Se descuentan 3 quintales y se agregan 300 lbs.
          </div>

          {/* Conversion lines */}
          {lines.map((line, idx) => (
            <div key={idx} className="bg-white rounded-2xl border-2 border-gray-200 shadow-sm overflow-hidden">
              {/* Line header */}
              <div className="bg-gray-50 px-4 py-2 flex items-center justify-between border-b border-gray-200">
                <span className="text-xs font-bold text-gray-600 uppercase tracking-wide">Conversión #{idx + 1}</span>
                {lines.length > 1 && (
                  <button onClick={() => removeLine(idx)} className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="p-4 space-y-4">
                {/* Source + Target row */}
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-start">
                  {/* Source product */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide">Producto de Origen (el saco/quintal)</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                      <input
                        type="text"
                        value={line.sourceQuery}
                        onChange={e => handleSourceSearch(idx, e.target.value)}
                        onFocus={() => updateLine(idx, { sourceOpen: line.sourceResults.length > 0 })}
                        onBlur={() => setTimeout(() => updateLine(idx, { sourceOpen: false }), 150)}
                        placeholder="Buscar producto (ej: ARROCILLO QQ)..."
                        className="w-full pl-9 pr-3 py-2.5 border-2 border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
                      />
                      {line.sourceOpen && line.sourceResults.length > 0 && (
                        <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border-2 border-amber-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                          {line.sourceResults.map(p => (
                            <button key={p.id} onMouseDown={() => selectSource(idx, p)} className="w-full text-left px-3 py-2.5 hover:bg-amber-50 border-b border-gray-100 last:border-0 transition-colors">
                              <p className="text-sm font-semibold text-gray-900">{p.name}</p>
                              <p className="text-xs text-gray-500">
                                Stock: <strong className={(p.stock_warehouse + p.stock_exhibition) > 0 ? 'text-green-600' : 'text-red-600'}>{p.stock_warehouse + p.stock_exhibition}</strong> uds
                                {p.units_per_box > 1 && <span className="ml-2 text-amber-600">· {p.units_per_box} uds/caja</span>}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {line.sourceProduct && (
                      <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg">
                        <CheckCircle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-amber-900 truncate">{line.sourceProduct.name}</p>
                          <p className="text-xs text-amber-700">
                            Bodega: <strong>{line.sourceProduct.stock_warehouse}</strong> · Exhibición: <strong>{line.sourceProduct.stock_exhibition}</strong>
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Arrow */}
                  <div className="flex items-center justify-center pt-8 text-gray-400">
                    <ArrowRight className="w-6 h-6" />
                  </div>

                  {/* Target product */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide">Producto Destino (la unidad suelta)</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                      <input
                        type="text"
                        value={line.targetQuery}
                        onChange={e => handleTargetSearch(idx, e.target.value)}
                        onFocus={() => updateLine(idx, { targetOpen: line.targetResults.length > 0 })}
                        onBlur={() => setTimeout(() => updateLine(idx, { targetOpen: false }), 150)}
                        placeholder="Buscar producto (ej: ARROCILLO LBR)..."
                        className="w-full pl-9 pr-3 py-2.5 border-2 border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
                      />
                      {line.targetOpen && line.targetResults.length > 0 && (
                        <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border-2 border-amber-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                          {line.targetResults.map(p => (
                            <button key={p.id} onMouseDown={() => selectTarget(idx, p)} className="w-full text-left px-3 py-2.5 hover:bg-amber-50 border-b border-gray-100 last:border-0 transition-colors">
                              <p className="text-sm font-semibold text-gray-900">{p.name}</p>
                              <p className="text-xs text-gray-500">
                                Stock actual: <strong className={(p.stock_warehouse + p.stock_exhibition) > 0 ? 'text-green-600' : 'text-gray-600'}>{p.stock_warehouse + p.stock_exhibition}</strong> uds
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {line.targetProduct && (
                      <div className="flex items-center gap-2 px-3 py-2 bg-green-50 border border-green-200 rounded-lg">
                        <CheckCircle className="w-3.5 h-3.5 text-green-600 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-green-900 truncate">{line.targetProduct.name}</p>
                          <p className="text-xs text-green-700">
                            Stock actual: <strong>{line.targetProduct.stock_warehouse + line.targetProduct.stock_exhibition}</strong> uds
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Quantities row */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Cantidad a Abrir
                      {line.sourceProduct && (
                        <span className="ml-1 font-normal text-gray-500">(máx: {line.sourceProduct.stock_warehouse + line.sourceProduct.stock_exhibition})</span>
                      )}
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={line.sourceQty}
                      onChange={e => updateLine(idx, { sourceQty: e.target.value })}
                      placeholder="ej: 3"
                      className={`w-full px-3 py-2.5 border-2 rounded-xl text-sm font-bold text-center focus:ring-2 focus:ring-amber-400 focus:border-amber-400 ${
                        line.sourceProduct && parseFloat(line.sourceQty) > (line.sourceProduct.stock_warehouse + line.sourceProduct.stock_exhibition)
                          ? 'border-red-400 bg-red-50'
                          : 'border-gray-300'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Unidades por Saco/Quintal</label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={line.unitsPerSource}
                      onChange={e => updateLine(idx, { unitsPerSource: e.target.value })}
                      placeholder="ej: 100"
                      className="w-full px-3 py-2.5 border-2 border-gray-300 rounded-xl text-sm font-bold text-center focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-xs font-bold text-gray-700 mb-1">Total Unidades Destino</label>
                    <div className={`w-full px-3 py-2.5 border-2 rounded-xl text-sm font-black text-center ${line.targetQtyComputed > 0 ? 'bg-blue-50 border-blue-400 text-blue-700' : 'bg-gray-50 border-gray-200 text-gray-400'}`}>
                      {line.targetQtyComputed > 0 ? line.targetQtyComputed.toFixed(line.targetQtyComputed % 1 === 0 ? 0 : 2) : '—'}
                    </div>
                  </div>
                </div>

                {/* Preview summary */}
                {line.sourceProduct && line.targetProduct && parseFloat(line.sourceQty) > 0 && parseFloat(line.unitsPerSource) > 0 && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
                    <p className="text-sm text-blue-800">
                      Se descontarán <strong>{line.sourceQty} {line.sourceProduct.name}</strong> del inventario
                      y se agregarán <strong>{line.targetQtyComputed.toFixed(line.targetQtyComputed % 1 === 0 ? 0 : 2)} {line.targetProduct.name}</strong> a bodega.
                    </p>
                    <p className="text-xs text-blue-600 mt-1">
                      Stock restante de origen: <strong>{Math.max(0, (line.sourceProduct.stock_warehouse + line.sourceProduct.stock_exhibition) - parseFloat(line.sourceQty))}</strong> uds
                    </p>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Nota (opcional)</label>
                  <input
                    type="text"
                    value={line.notes}
                    onChange={e => updateLine(idx, { notes: e.target.value })}
                    placeholder="ej: Abiertos para venta al detalle esta semana"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 focus:ring-2 focus:ring-amber-300"
                  />
                </div>
              </div>
            </div>
          ))}

          {/* Add line */}
          <button
            onClick={() => setLines(prev => [...prev, emptyLine()])}
            className="w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed border-gray-300 rounded-xl text-sm font-semibold text-gray-500 hover:border-amber-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Agregar otra conversión
          </button>

          {/* Save */}
          <div className="flex items-center justify-between pt-2">
            <p className="text-sm text-gray-500">
              {totalValid.length} conversión(es) lista(s) para guardar
            </p>
            <button
              onClick={handleSave}
              disabled={saving || totalValid.length === 0}
              className="flex items-center gap-2 px-8 py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold rounded-xl shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed text-sm"
            >
              {saving ? (
                <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />Guardando...</>
              ) : (
                <><CheckCircle className="w-4 h-4" />Confirmar Conversión</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ── HISTORY TAB ── */}
      {tab === 'history' && (
        <div className="space-y-3">
          {loadingHistory ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-8 h-8 border-3 border-amber-400 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : history.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <History className="w-12 h-12 mx-auto mb-3 opacity-40" />
              <p className="font-semibold">No hay conversiones registradas</p>
            </div>
          ) : (
            history.map(rec => {
              const isExpanded = expandedHistory.has(rec.id);
              return (
                <div key={rec.id} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                  <button
                    onClick={() => setExpandedHistory(prev => {
                      const next = new Set(prev);
                      next.has(rec.id) ? next.delete(rec.id) : next.add(rec.id);
                      return next;
                    })}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left"
                  >
                    <div className="bg-amber-100 p-1.5 rounded-lg flex-shrink-0">
                      <Package className="w-4 h-4 text-amber-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-gray-900 truncate">{rec.source_product_name}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                        <span className="text-sm font-bold text-green-700 truncate">{rec.target_product_name}</span>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        <strong>{rec.source_qty}</strong> unidad(es) → <strong>{rec.target_qty}</strong> uds
                        · {rec.user_name && <span>{rec.user_name} · </span>}
                        {new Date(rec.conversion_date).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                  </button>
                  {isExpanded && (
                    <div className="border-t border-gray-100 px-4 py-3 bg-gray-50 space-y-1 text-sm text-gray-700">
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                        <div><span className="text-gray-500">Origen:</span> <strong>{rec.source_product_name}</strong></div>
                        <div><span className="text-gray-500">Destino:</span> <strong>{rec.target_product_name}</strong></div>
                        <div><span className="text-gray-500">Cantidad abierta:</span> <strong>{rec.source_qty}</strong></div>
                        <div><span className="text-gray-500">Unidades generadas:</span> <strong>{rec.target_qty}</strong></div>
                        <div><span className="text-gray-500">Factor:</span> <strong>{rec.units_per_source} uds/unidad</strong></div>
                        <div><span className="text-gray-500">Usuario:</span> <strong>{rec.user_name || '—'}</strong></div>
                      </div>
                      {rec.notes && <p className="text-xs text-gray-500 mt-1 italic">"{rec.notes}"</p>}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
