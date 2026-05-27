import React, { useState, useEffect, useRef } from 'react';
import { TrendingUp, TrendingDown, Plus, Trash2, Calendar, DollarSign, FileText, Building, Upload, X, Image as ImageIcon, Download, Receipt, CreditCard as Edit2, ShoppingCart, CreditCard, Banknote, ArrowLeftRight, CheckSquare, Package, ChevronRight, ChevronDown, Pencil, Save, AlertCircle, Gift, Calculator, BarChart2, AlertTriangle, Search, FileX, CheckCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import RetentionCalculator from './RetentionCalculator';
import { useStore } from '../contexts/StoreContext';
import SRIInvoiceImportModal from './SRIInvoiceImportModal';
import NotaVentaModal from './NotaVentaModal';
import { parseSRIXml } from '../utils/sriXmlParser';
import ImportComprasCSV from './ImportComprasCSV';

interface Expense {
  id: string;
  expense_number: string;
  category: string;
  description: string;
  amount: number;
  subtotal?: number;
  iva_amount?: number;
  date: string;
  payment_method: string;
  invoice_number?: string;
  supplier?: string;
  supplier_ruc?: string;
  notes?: string;
  created_at: string;
  // Retención
  retention_calculated?: boolean;
  retention_numero?: string;
  retention_fecha_emision?: string;
  retention_base_gravada?: number;
  retention_base_iva?: number;
  retention_renta_codigo?: string;
  retention_renta_porcentaje?: number;
  retention_renta_valor?: number;
  retention_iva_porcentaje?: number;
  retention_iva_valor?: number;
  retention_sri_status?: string;
  retention_xml?: string;
  retention_clave_acceso?: string;
  retention_numero_autorizacion?: string;
  supplier_type?: string;
  activity_type?: string;
}

interface Summary {
  totalIncome: number;
  totalExpenses: number;
  netProfit: number;
  salesProfit: number;
}

interface SupplierInvoice {
  id: string;
  product_id: string | null;
  product_name: string;
  supplier: string;
  supplier_id: string | null;
  invoice_number: string;
  invoice_value: number;
  invoice_photo_url: string | null;
  invoice_xml_url: string | null;
  invoice_pdf_url: string | null;
  entry_date: string;
  created_at: string;
  payment_status: string | null;
  amount_paid: number | null;
  total_units: number;
  boxes_or_packs: number;
  units_per_box: number;
  price_pv: number;
  price_pv_sta: number;
  price_wholesale: number;
  price_special: number;
  price_box: number;
  iva_percentage: number;
  invoice_total_oficial: number | null;
  category: string | null;
  store_id: string | null;
  entry_type: string | null;
}

interface InvoiceGroup {
  key: string;
  supplier: string;
  supplier_id: string | null;
  invoice_number: string;
  entry_date: string;
  entries: SupplierInvoice[];
  total_value: number;
  is_paid: boolean;
}

interface Sale {
  id: string;
  sale_number: string;
  total: number;
  profit: number;
  payment_method: string;
  created_at: string;
  sale_items: {
    product_id: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
    products: {
      name: string;
    };
  }[];
}

type TimePeriod = 'day' | 'week' | 'month' | 'year' | 'custom';
type ViewMode = 'summary' | 'invoices' | 'sales';

// ── Combined-product detection ──────────────────────────────────────────────
// Pattern: each segment looks like  <qty>s<CODE><PRICE>  e.g. 4sFT1.35
// They are joined with "+" and all share the same unit price.
// Known abbreviation → full name dictionary (user can extend via UI).
const ABBREV_DICT: Record<string, string> = {
  // Colas / refrescos
  FT: 'FANTA',
  FFR: 'FIORAVANTI',
  SPRI: 'SPRITE',
  SPRY: 'SPRITE',
  SPR: 'SPRITE',
  CC: 'COCA-COLA',
  CCO: 'COCA-COLA',
  PWDMZN: 'POWERADE MANZANA',
  PWDFT: 'POWERADE FRUTAS TROPICALES',
  PWDMA: 'POWERADE MARACUYA',
  PWD: 'POWERADE',
  PWDUVA: 'POWERADE UVA',
  PWDNRN: 'POWERADE NARANJA',
  IMB: 'INCA KOLA',
  GRP: 'GRAPETTE',
  MNT: 'MINUTEMAID',
  STK: 'STEAK',
  // Formato sin "s": 1MZ+2MOR+1MUZ+1MML+1MUP
  MZ:  'POWERADE MANZANA 1L',
  MOR: 'POWERADE MORA 1L',
  MUZ: 'POWERADE UVA 1L',
  MML: 'POWERADE MARACUYA 1L',
  MUP: 'POWERADE UVAS 1L',
  // Otros formatos comunes
  FTA: 'FANTA',
  SPT: 'SPRITE',
};

interface CombinedSegment {
  qty: number;
  abbrev: string;
  price: number;
  resolvedName: string;
}

function parseCombinedProductName(name: string): CombinedSegment[] | null {
  // Must contain "+" and every segment must match the pattern
  if (!name.includes('+')) return null;
  const segments = name.split('+').map(s => s.trim()).filter(Boolean);
  if (segments.length < 2) return null;

  // Regex: digits, optional "s", then letters (code), then optional decimal price
  // Examples: 4sFT1.35  6sPWDMZN  1MZ  2MOR  1MUZ
  const segRe = /^(\d+)s?([A-Za-z]+)([\d.]+)?$/i;
  const results: CombinedSegment[] = [];
  for (const seg of segments) {
    const m = seg.match(segRe);
    if (!m) return null; // not a valid combined pattern
    const qty = parseInt(m[1], 10);
    const abbrev = m[2].toUpperCase();
    const price = m[3] ? parseFloat(m[3]) : 0;
    const resolvedName = ABBREV_DICT[abbrev] || abbrev;
    results.push({ qty, abbrev, price, resolvedName });
  }
  return results;
}
// ─────────────────────────────────────────────────────────────────────────────

function NewProductFromPromoForm({ defaultName, onConfirm }: { defaultName: string; onConfirm: (name: string) => void }) {
  const [name, setName] = React.useState(defaultName);
  return (
    <div className="space-y-3">
      <div>
        <label className="text-xs font-medium text-gray-600 mb-1 block">Nombre del producto</label>
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-400"
          autoFocus
        />
      </div>
      <p className="text-xs text-gray-400">El producto se creara en el inventario. Podras completar sus datos despues.</p>
      <button
        onClick={() => { if (name.trim()) onConfirm(name.trim()); }}
        disabled={!name.trim()}
        className="w-full py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors text-sm"
      >
        Crear y vincular producto
      </button>
    </div>
  );
}

export default function IncomeExpenses() {
  const { activeStore, isConsolidatedView } = useStore();
  const [viewMode, setViewMode] = useState<ViewMode>('summary');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<Summary>({
    totalIncome: 0,
    totalExpenses: 0,
    netProfit: 0,
    salesProfit: 0,
  });
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [retentionExpense, setRetentionExpense] = useState<Expense | null>(null);
  const [expenseXmlLoaded, setExpenseXmlLoaded] = useState(false);
  const [expenseXmlFilename, setExpenseXmlFilename] = useState('');
  const [expenseXmlError, setExpenseXmlError] = useState('');
  const expenseXmlInputRef = useRef<HTMLInputElement>(null);
  const [timePeriod, setTimePeriod] = useState<TimePeriod>('day');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [filteredInvoices, setFilteredInvoices] = useState<SupplierInvoice[]>([]);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<SupplierInvoice | null>(null);
  const [xmlFile, setXmlFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [invoiceSearchQuery, setInvoiceSearchQuery] = useState('');
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<SupplierInvoice | null>(null);
  const [editForm, setEditForm] = useState({
    invoice_value: '',
    supplier: '',
    invoice_number: '',
    product_name: '',
  });

  const [invoiceGroups, setInvoiceGroups] = useState<InvoiceGroup[]>([]);
  const [filteredGroups, setFilteredGroups] = useState<InvoiceGroup[]>([]);
  const [invoiceDateFrom, setInvoiceDateFrom] = useState('');
  const [invoiceDateTo, setInvoiceDateTo] = useState('');

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payingGroup, setPayingGroup] = useState<InvoiceGroup | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    payment_method: 'cash',
    payment_date: new Date().toISOString().split('T')[0],
    check_number: '',
    bank_name: '',
    notes: '',
    credit_days: '',
  });
  const [paying, setPaying] = useState(false);

  const [groupEditOpen, setGroupEditOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<InvoiceGroup | null>(null);
  const [expandedEntry, setExpandedEntry] = useState<string | null>(null);
  const [entryEditForms, setEntryEditForms] = useState<Record<string, any>>({});
  const [savingEntry, setSavingEntry] = useState<string | null>(null);
  const [savedEntries, setSavedEntries] = useState<Set<string>>(new Set());
  const entryRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const savedEntriesKey = useRef<string>('');
  // Per-entry cost history: entryId -> { prevCost, prevSupplier, prevDate, supplierComps }
  const [entryCostHistory, setEntryCostHistory] = useState<Record<string, {
    prevCost: number; prevSupplier: string; prevDate: string;
    supplierComps: { supplier: string; unit_cost: number; entry_date: string; invoice_number: string }[];
  }>>({});
  // Tracks in-progress percentage typing: key = `${entryId}:${fieldKey}`, value = string being typed
  const [pctDraft, setPctDraft] = useState<Record<string, string>>({});

  const [promoModal, setPromoModal] = useState<{ entry: SupplierInvoice; form: any } | null>(null);
  const [promoUnits, setPromoUnits] = useState('');
  const [promoInvoiceUnits, setPromoInvoiceUnits] = useState('');
  const [promoNewPrice, setPromoNewPrice] = useState('');
  const [promoWholesalePrice, setPromoWholesalePrice] = useState('');
  const [promoSpecialPrice, setPromoSpecialPrice] = useState('');
  const [promoBoxPrice, setPromoBoxPrice] = useState('');
  const [promoBarcode, setPromoBarcode] = useState('');
  const [promoNotes, setPromoNotes] = useState('');
  const [savingPromo, setSavingPromo] = useState(false);
  const [barcodeLookupLoading, setBarcodeLookupLoading] = useState<string | null>(null); // entryId being looked up
  const [barcodeLookupCandidates, setBarcodeLookupCandidates] = useState<{ entryId: string; candidates: { barcode: string; name: string; brand: string }[] } | null>(null);
  const [promoCandidates, setPromoCandidates] = useState<any[]>([]);
  const [promoEntryPending, setPromoEntryPending] = useState<{ entry: SupplierInvoice; form: any } | null>(null);
  const [promoCandidateSearch, setPromoCandidateSearch] = useState('');
  const [promoCandidateSearchResults, setPromoCandidateSearchResults] = useState<any[]>([]);
  const [promoCandidateSearching, setPromoCandidateSearching] = useState(false);
  const [promoNewProductMode, setPromoNewProductMode] = useState(false);

  // Per-entry inventory product search
  const [entryProductSearch, setEntryProductSearch] = useState<Record<string, { query: string; results: any[]; open: boolean; loading: boolean }>>({});

  const searchProductsForEntry = async (entryId: string, query: string) => {
    setEntryProductSearch(prev => ({ ...prev, [entryId]: { query, results: prev[entryId]?.results || [], open: true, loading: true } }));
    if (query.trim().length < 2) {
      setEntryProductSearch(prev => ({ ...prev, [entryId]: { query, results: [], open: false, loading: false } }));
      return;
    }
    const q = query.trim();
    const FIELDS = 'id, name, price_pv, price_pv_sta, price_wholesale, price_special, price_box, barcode, sku, unit_cost, stock_warehouse, stock_exhibition, units_per_box';

    // If query looks like a barcode/code (digits or short alphanumeric), search by barcode/sku first
    const looksLikeCode = /^[0-9A-Za-z\-]{4,}$/.test(q) && !/\s/.test(q);
    if (looksLikeCode) {
      const [{ data: byBarcode }, { data: bySku }] = await Promise.all([
        supabase.from('products').select(FIELDS).ilike('barcode', `%${q}%`).eq('active', true).order('name').limit(10),
        supabase.from('products').select(FIELDS).ilike('sku', `%${q}%`).eq('active', true).order('name').limit(10),
      ]);
      const seen = new Set<string>();
      const codeResults: any[] = [];
      [...(byBarcode || []), ...(bySku || [])].forEach(p => { if (!seen.has(p.id)) { seen.add(p.id); codeResults.push(p); } });
      if (codeResults.length > 0) {
        setEntryProductSearch(prev => ({ ...prev, [entryId]: { query, results: codeResults.slice(0, 12), open: true, loading: false } }));
        return;
      }
    }

    // Try direct name search
    const { data: directResults } = await supabase
      .from('products')
      .select(FIELDS)
      .ilike('name', `%${q}%`)
      .eq('active', true)
      .order('name')
      .limit(12);

    let results = directResults || [];

    // If no direct results, try splitting into words and searching each keyword
    if (results.length === 0) {
      const noiseWords = new Set(['DE', 'LA', 'LAS', 'LOS', 'EL', 'UN', 'UNA', 'Y', 'CON', 'LB', 'KG', 'GR', 'ML', 'LT', 'X', 'POR']);
      const keywords = q.toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !noiseWords.has(w) && !/^\d{2,}$/.test(w));
      const seen = new Set<string>();
      for (const kw of keywords.slice(0, 4)) {
        const { data: kwResults } = await supabase
          .from('products')
          .select(FIELDS)
          .ilike('name', `%${kw}%`)
          .eq('active', true)
          .order('name')
          .limit(8);
        (kwResults || []).forEach(p => { if (!seen.has(p.id)) { seen.add(p.id); results.push(p); } });
        if (results.length >= 12) break;
      }
      results = results.sort((a, b) => {
        const scoreA = keywords.filter(k => a.name.toUpperCase().includes(k)).length;
        const scoreB = keywords.filter(k => b.name.toUpperCase().includes(k)).length;
        return scoreB - scoreA;
      }).slice(0, 12);
    }

    setEntryProductSearch(prev => ({ ...prev, [entryId]: { query, results, open: true, loading: false } }));
  };

  const linkProductToEntry = (entryId: string, prod: any) => {
    const pv = Number(prod.price_pv || 0);
    const pvSta = Number(prod.price_pv_sta || 0);
    setEntryEditForms(prev => ({
      ...prev,
      [entryId]: {
        ...prev[entryId],
        _linked_product_id: prod.id,
        product_name: prod.name,
        barcode: prod.barcode || prev[entryId]?.barcode || '',
        sku: prod.sku || prev[entryId]?.sku || '',
        price_pv: pv > 0 ? pv.toFixed(2) : (prev[entryId]?.price_pv || ''),
        price_pv_sta: pvSta > 0 ? pvSta.toFixed(2) : (pv > 0 ? pv.toFixed(2) : (prev[entryId]?.price_pv_sta || '')),
        price_wholesale: Number(prod.price_wholesale || 0) > 0 ? Number(prod.price_wholesale).toFixed(2) : (prev[entryId]?.price_wholesale || ''),
        price_special: Number(prod.price_special || 0) > 0 ? Number(prod.price_special).toFixed(2) : (prev[entryId]?.price_special || ''),
        price_box: Number(prod.price_box || 0) > 0 ? Number(prod.price_box).toFixed(2) : (prev[entryId]?.price_box || ''),
      },
    }));
    setEntryProductSearch(prev => ({ ...prev, [entryId]: { query: prod.name, results: [], open: false, loading: false } }));
  };

  const [batchCostOpen, setBatchCostOpen] = useState(false);
  const [batchItems, setBatchItems] = useState<{ entryId: string; productName: string; units: number; value: number; selected: boolean; promoTotal: number; promoUsed: string }[]>([]);
  const [batchProfitPct, setBatchProfitPct] = useState('20');
  const [batchCustomPv, setBatchCustomPv] = useState('');
  const [batchWholesale, setBatchWholesale] = useState('');
  const [batchSpecial, setBatchSpecial] = useState('');
  const [batchBox, setBatchBox] = useState('');
  const [savingBatch, setSavingBatch] = useState(false);
  const [pendingBatchOpen, setPendingBatchOpen] = useState(false);

  interface PromoMatch {
    freeEntry: SupplierInvoice;
    paidEntry: SupplierInvoice;
    freeUnits: number;
    paidUnits: number;
    paidValue: number;
    costSinPromo: number;
    costConPromo: number;
    currentPricePv: number;
    autoApplied?: boolean; // true when auto-applied without user interaction
  }
  // Free entries with no matching paid entry — need to be distributed to other products
  interface UnmatchedFreeEntry {
    freeEntry: SupplierInvoice;
    freeUnits: number;
    // distribution: list of {product_id, product_name, units} the user assigns
    distribution: { entryId: string; productName: string; productId: string | null; units: string }[];
    applied: boolean;
  }
  const [detectedPromos, setDetectedPromos] = useState<PromoMatch[]>([]);
  const [unmatchedFreeEntries, setUnmatchedFreeEntries] = useState<UnmatchedFreeEntry[]>([]);
  const [autoApplyingPromos, setAutoApplyingPromos] = useState(false);

  const [sales, setSales] = useState<Sale[]>([]);
  const [filteredSales, setFilteredSales] = useState<Sale[]>([]);
  const [salesSearchQuery, setSalesSearchQuery] = useState('');

  const [showSRIImportModal, setShowSRIImportModal] = useState(false);
  const [showImportComprasCSV, setShowImportComprasCSV] = useState(false);
  const [retentionCalcGroup, setRetentionCalcGroup] = useState<InvoiceGroup | null>(null);
  const [showNotaVentaModal, setShowNotaVentaModal] = useState(false);
  const [markRetExtGroup, setMarkRetExtGroup] = useState<InvoiceGroup | null>(null);
  const [markRetExtNumero, setMarkRetExtNumero] = useState('');
  const [markRetExtFecha, setMarkRetExtFecha] = useState(new Date().toISOString().split('T')[0]);
  const [markRetExtSaving, setMarkRetExtSaving] = useState(false);

  // Combined-product split modal
  interface SplitModalState {
    entry: SupplierInvoice;
    segments: CombinedSegment[];
    names: string[];
    values: string[]; // editable invoice value per segment (as string for input)
    qtys: string[];   // editable boxes/packs per segment
  }
  const [splitModal, setSplitModal] = useState<SplitModalState | null>(null);
  const [splittingEntry, setSplittingEntry] = useState(false);

  // Supplier intelligence panel
  const [showSupplierPanel, setShowSupplierPanel] = useState(false);
  const [supplierPanelTab, setSupplierPanelTab] = useState<'lowstock' | 'prices'>('lowstock');
  const [panelLowStock, setPanelLowStock] = useState<any[]>([]);
  const [panelPrices, setPanelPrices] = useState<Record<string, any[]>>({});
  const [loadingPanelLowStock, setLoadingPanelLowStock] = useState(false);
  const [loadingPanelPrices, setLoadingPanelPrices] = useState(false);
  const [expandedPanelSupplier, setExpandedPanelSupplier] = useState<string | null>(null);
  const [lowStockSearch, setLowStockSearch] = useState('');

  const loadPanelLowStock = async () => {
    setLoadingPanelLowStock(true);
    try {
      const { data } = await supabase
        .from('products')
        .select('id, name, sku, stock_warehouse, stock_exhibition, unit_cost, supplier_id, suppliers(name), product_store_stock(store_id, stock_warehouse, stock_exhibition)')
        .eq('active', true)
        .order('name');
      const low = (data || [])
        .map((p: any) => {
          let stockWarehouse = Number(p.stock_warehouse) || 0;
          let stockExhibition = Number(p.stock_exhibition) || 0;
          if (activeStore?.id && !isConsolidatedView) {
            const storeStock = (p.product_store_stock || []).find((s: any) => s.store_id === activeStore.id);
            if (storeStock) {
              stockWarehouse = Number(storeStock.stock_warehouse) || 0;
              stockExhibition = Number(storeStock.stock_exhibition) || 0;
            }
          } else if (isConsolidatedView) {
            const allStoreStocks = p.product_store_stock || [];
            if (allStoreStocks.length > 0) {
              stockWarehouse = allStoreStocks.reduce((s: number, ss: any) => s + (Number(ss.stock_warehouse) || 0), 0);
              stockExhibition = allStoreStocks.reduce((s: number, ss: any) => s + (Number(ss.stock_exhibition) || 0), 0);
            }
          }
          return {
            id: p.id, name: p.name, sku: p.sku,
            stock_warehouse: stockWarehouse,
            stock_exhibition: stockExhibition,
            unit_cost: Number(p.unit_cost) || 0,
            supplier_id: p.supplier_id,
            supplier_name: p.suppliers?.name || null,
          };
        })
        .filter((p: any) => p.stock_warehouse + p.stock_exhibition <= 5);
      setPanelLowStock(low);
    } finally {
      setLoadingPanelLowStock(false);
    }
  };

  const loadPanelPrices = async () => {
    setLoadingPanelPrices(true);
    try {
      // Get all product names from current invoices
      const productNames = [...new Set(invoices.map(i => i.product_name).filter(Boolean))];
      if (productNames.length === 0) { setLoadingPanelPrices(false); return; }
      const { data } = await supabase
        .from('product_entries')
        .select('product_name, supplier, invoice_value, total_units, entry_date')
        .in('product_name', productNames)
        .not('supplier', 'is', null)
        .neq('supplier', '')
        .gt('total_units', 0)
        .order('entry_date', { ascending: false });
      const map: Record<string, any[]> = {};
      for (const row of (data || []) as any[]) {
        const name = row.product_name;
        if (!map[name]) map[name] = [];
        if (!map[name].find((e: any) => e.supplier_name === row.supplier)) {
          map[name].push({
            supplier_name: row.supplier,
            unit_cost: Math.round((Number(row.invoice_value) / Number(row.total_units)) * 10000) / 10000,
            entry_date: row.entry_date,
          });
        }
      }
      // Only keep products that have more than 1 supplier (comparison is meaningful)
      const filtered: Record<string, any[]> = {};
      for (const [name, entries] of Object.entries(map)) {
        if (entries.length > 1) filtered[name] = entries.sort((a, b) => a.unit_cost - b.unit_cost);
      }
      setPanelPrices(filtered);
    } finally {
      setLoadingPanelPrices(false);
    }
  };

  const openSupplierPanel = (tab: 'lowstock' | 'prices') => {
    setSupplierPanelTab(tab);
    setShowSupplierPanel(true);
    if (tab === 'lowstock') loadPanelLowStock();
    else loadPanelPrices();
  };

  const [newExpense, setNewExpense] = useState({
    category: 'otros',
    description: '',
    subtotal: '',
    iva: '',
    iva5: '',
    subtotal_iva5: '',
    subtotal_iva15: '',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    payment_method: 'cash',
    credit_days: '',
    invoice_number: '',
    invoice_number_raw: '',
    auth_number: '',
    supplier: '',
    supplier_ruc: '',
    supplier_address: '',
    supplier_phone: '',
    supplier_email: '',
    notes: '',
    doc_type: 'factura' as 'factura' | 'nota_venta' | 'otro',
  });
  const [supplierSuggestions, setSupplierSuggestions] = useState<Array<{ name: string; ruc: string; phone: string; email: string; address: string }>>([]);
  const [showSupplierDropdown, setShowSupplierDropdown] = useState(false);

  useEffect(() => {
    loadData();
  }, [timePeriod, customStartDate, customEndDate, activeStore?.id, isConsolidatedView]);

  useEffect(() => {
    if (viewMode === 'invoices') {
      loadInvoices();
    } else if (viewMode === 'sales') {
      loadSales();
    }
  }, [viewMode, activeStore?.id, isConsolidatedView]);

  useEffect(() => {
    filterInvoices();
  }, [invoices, invoiceSearchQuery, invoiceDateFrom, invoiceDateTo]);

  useEffect(() => {
    filterSales();
  }, [sales, salesSearchQuery]);

  useEffect(() => {
    if (pendingBatchOpen && editingGroup && Object.keys(entryEditForms).length > 0) {
      const items = buildBatchItems(editingGroup, entryEditForms, true);
      setBatchItems(items);
      setBatchProfitPct('20');
      setBatchCustomPv('');
      setBatchWholesale('');
      setBatchSpecial('');
      setBatchBox('');
      setBatchCostOpen(true);
      setPendingBatchOpen(false);
    }
  }, [pendingBatchOpen, editingGroup, entryEditForms]);

  const getDateRange = () => {
    const today = new Date();
    let startDate = new Date();
    let endDate = new Date();

    switch (timePeriod) {
      case 'day':
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);
        break;
      case 'week':
        startDate.setDate(today.getDate() - today.getDay());
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);
        break;
      case 'month':
        startDate = new Date(today.getFullYear(), today.getMonth(), 1);
        endDate = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999);
        break;
      case 'year':
        startDate = new Date(today.getFullYear(), 0, 1);
        endDate = new Date(today.getFullYear(), 11, 31, 23, 59, 59, 999);
        break;
      case 'custom':
        if (customStartDate && customEndDate) {
          startDate = new Date(customStartDate);
          startDate.setHours(0, 0, 0, 0);
          endDate = new Date(customEndDate);
          endDate.setHours(23, 59, 59, 999);
        }
        break;
    }

    return { startDate, endDate };
  };

  const loadData = async () => {
    setLoading(true);
    const { startDate, endDate } = getDateRange();

    let expQ = supabase
      .from('expenses')
      .select('*')
      .gte('date', startDate.toISOString().split('T')[0])
      .lte('date', endDate.toISOString().split('T')[0])
      .order('date', { ascending: false });
    if (!isConsolidatedView && activeStore?.id) expQ = expQ.eq('store_id', activeStore.id);

    let salesQ2 = supabase
      .from('sales')
      .select('*, sale_items(*)')
      .eq('status', 'completed')
      .gte('created_at', startDate.toISOString())
      .lte('created_at', endDate.toISOString());
    if (!isConsolidatedView && activeStore?.id) salesQ2 = salesQ2.eq('store_id', activeStore.id);

    const [expensesResult, salesResult, productsResult, supplierPaymentsResult] = await Promise.all([
      expQ,
      salesQ2,
      supabase.from('products').select('*'),
      supabase
        .from('supplier_payments')
        .select('amount, payment_date')
        .gte('payment_date', startDate.toISOString().split('T')[0])
        .lte('payment_date', endDate.toISOString().split('T')[0]),
    ]);

    if (expensesResult.data) {
      setExpenses(expensesResult.data);
    }

    let totalIncome = 0;
    let salesProfit = 0;

    if (salesResult.data && productsResult.data) {
      for (const sale of salesResult.data) {
        totalIncome += parseFloat(sale.total?.toString() || '0');

        if (sale.sale_items && Array.isArray(sale.sale_items)) {
          for (const item of sale.sale_items) {
            const product = productsResult.data.find(p => p.id === item.product_id);
            if (product) {
              const cost = parseFloat(product.unit_cost?.toString() || '0');
              const unitPrice = parseFloat(item.unit_price?.toString() || '0');
              const quantity = parseFloat(item.quantity?.toString() || '0');
              const profit = (unitPrice - cost) * quantity;
              salesProfit += profit;
            }
          }
        }
      }
    }

    const manualExpenses = expensesResult.data?.reduce(
      (sum, e) => sum + parseFloat(e.amount?.toString() || '0'),
      0
    ) || 0;

    const supplierPaymentsExpenses = supplierPaymentsResult.data?.reduce(
      (sum, payment) => sum + parseFloat(payment.amount?.toString() || '0'),
      0
    ) || 0;

    const totalExpenses = manualExpenses + supplierPaymentsExpenses;

    setSummary({
      totalIncome,
      totalExpenses,
      netProfit: salesProfit - totalExpenses,
      salesProfit,
    });

    setLoading(false);
  };

  const handleExpenseXmlFile = async (file: File) => {
    setExpenseXmlError('');
    if (!file.name.endsWith('.xml')) { setExpenseXmlError('Solo se aceptan archivos XML del SRI'); return; }
    try {
      const text = await file.text();
      const invoice = parseSRIXml(text);
      if (!invoice) { setExpenseXmlError('No se pudo leer el XML. Verifica que sea una factura del SRI.'); return; }
      // Fill in form fields from XML
      const supplierName = invoice.nombre_comercial_emisor || invoice.razon_social_emisor || '';
      const subtotal = invoice.subtotal_sin_impuestos ?? 0;
      const iva = invoice.iva_valor_total ?? 0;
      const total = invoice.valor_total ?? (subtotal + iva);
      const iva5 = invoice.iva5_valor ?? 0;
      const iva15 = invoice.iva15_valor ?? 0;
      const sub5 = invoice.subtotal_iva5 ?? 0;
      const sub15 = invoice.subtotal_iva15 ?? 0;
      const dateStr = invoice.fecha_emision
        ? (() => { const [d, m, y] = invoice.fecha_emision.split('/'); return y && m && d ? `${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}` : new Date().toISOString().split('T')[0]; })()
        : new Date().toISOString().split('T')[0];
      const invoiceNum = invoice.numero_factura || '';
      const authNum = invoice.clave_acceso || invoice.numero_autorizacion || '';
      // Build description from products
      const prodDesc = invoice.productos.map(p => `${p.descripcion} x${p.cantidad}`).join(', ');
      setNewExpense(prev => ({
        ...prev,
        supplier: supplierName,
        supplier_ruc: invoice.ruc_emisor || '',
        subtotal: subtotal.toFixed(2),
        iva: iva.toFixed(2),
        iva5: iva5 > 0 ? iva5.toFixed(2) : '',
        subtotal_iva5: sub5 > 0 ? sub5.toFixed(2) : '',
        subtotal_iva15: sub15 > 0 ? sub15.toFixed(2) : '',
        amount: total.toFixed(2),
        date: dateStr,
        invoice_number: invoiceNum,
        invoice_number_raw: invoiceNum.split('-').pop() || '',
        auth_number: authNum,
        description: prodDesc || `Compra a ${supplierName}`,
        category: 'compras',
        doc_type: 'factura',
      }));
      setExpenseXmlFilename(file.name);
      setExpenseXmlLoaded(true);
    } catch (e: any) {
      setExpenseXmlError('Error al procesar el XML: ' + (e.message || 'formato no reconocido'));
    }
  };

  const searchSuppliers = async (query: string) => {
    if (!query.trim()) { setSupplierSuggestions([]); setShowSupplierDropdown(false); return; }
    const { data } = await supabase
      .from('suppliers')
      .select('name, ruc, phone, email, address')
      .ilike('name', `%${query}%`)
      .limit(8);
    if (data && data.length > 0) {
      setSupplierSuggestions(data.map(s => ({ name: s.name || '', ruc: s.ruc || '', phone: s.phone || '', email: s.email || '', address: s.address || '' })));
      setShowSupplierDropdown(true);
    } else {
      setSupplierSuggestions([]);
      setShowSupplierDropdown(false);
    }
  };

  const handleAddExpense = async () => {
    if (!newExpense.description || !newExpense.subtotal) {
      alert('Por favor complete los campos requeridos');
      return;
    }

    try {
      const { error } = await supabase.from('expenses').insert([
        {
          category: newExpense.category,
          description: newExpense.description,
          amount: parseFloat(newExpense.amount),
          date: newExpense.date,
          payment_method: newExpense.payment_method,
          invoice_number: newExpense.invoice_number || null,
          auth_number: newExpense.auth_number || null,
          subtotal: parseFloat(newExpense.subtotal) || 0,
          iva_amount: parseFloat(newExpense.iva) || 0,
          iva5_amount: parseFloat(newExpense.iva5) || 0,
          subtotal_iva5: parseFloat(newExpense.subtotal_iva5) || 0,
          subtotal_iva15: parseFloat(newExpense.subtotal_iva15) || 0,
          supplier: newExpense.supplier || null,
          supplier_ruc: newExpense.supplier_ruc || null,
          supplier_address: newExpense.supplier_address || null,
          supplier_phone: newExpense.supplier_phone || null,
          supplier_email: newExpense.supplier_email || null,
          notes: newExpense.notes || null,
          store_id: activeStore?.id || null,
        },
      ]);

      if (error) throw error;

      setNewExpense({
        category: 'otros',
        description: '',
        subtotal: '',
        iva: '',
        iva5: '',
        subtotal_iva5: '',
        subtotal_iva15: '',
        amount: '',
        date: new Date().toISOString().split('T')[0],
        payment_method: 'cash',
        credit_days: '',
        invoice_number: '',
        invoice_number_raw: '',
        auth_number: '',
        supplier: '',
        supplier_ruc: '',
        supplier_address: '',
        supplier_phone: '',
        supplier_email: '',
        notes: '',
        doc_type: 'factura',
      });

      setShowAddModal(false);
      loadData();
      alert('Egreso registrado exitosamente');
    } catch (error: any) {
      console.error('Error adding expense:', error);
      alert('Error al registrar el egreso: ' + error.message);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (!confirm('¿Está seguro de eliminar este egreso?')) return;

    try {
      const { error } = await supabase.from('expenses').delete().eq('id', id);

      if (error) throw error;

      loadData();
      alert('Egreso eliminado exitosamente');
    } catch (error: any) {
      console.error('Error deleting expense:', error);
      alert('Error al eliminar el egreso: ' + error.message);
    }
  };

  const getCategoryName = (category: string) => {
    const categories: Record<string, string> = {
      compras: 'Compras',
      servicios: 'Servicios',
      sueldos: 'Sueldos',
      impuestos: 'Impuestos',
      gastos: 'Gastos',
      otros: 'Otros',
    };
    return categories[category] || category;
  };

  const getPaymentMethodName = (method: string) => {
    const methods: Record<string, string> = {
      cash: 'Efectivo',
      card: 'Tarjeta',
      transfer: 'Transferencia',
      credit: 'Crédito',
      check: 'Cheque',
    };
    return methods[method] || method;
  };

  const getPeriodLabel = () => {
    switch (timePeriod) {
      case 'day':
        return 'Hoy';
      case 'week':
        return 'Esta Semana';
      case 'month':
        return 'Este Mes';
      case 'year':
        return 'Este Año';
      case 'custom':
        return 'Personalizado';
      default:
        return '';
    }
  };

  const loadInvoices = async () => {
    let invQ = supabase
      .from('product_entries')
      .select('id, product_id, product_name, supplier, supplier_id, invoice_number, invoice_value, invoice_total_oficial, invoice_photo_url, invoice_xml_url, invoice_pdf_url, entry_date, created_at, payment_status, amount_paid, total_units, boxes_or_packs, units_per_box, price_pv, price_pv_sta, price_wholesale, price_special, price_box, iva_percentage, category, store_id, entry_type, retention_calculated, retention_numero, retention_renta_codigo, retention_renta_porcentaje, retention_renta_valor, retention_iva_porcentaje, retention_iva_valor, retention_fecha_emision, retention_base_gravada, retention_sri_status')
      .not('entry_type', 'in', '("promo","promo_free")')
      .order('created_at', { ascending: false });
    if (!isConsolidatedView && activeStore?.id) invQ = invQ.or(`store_id.eq.${activeStore.id},store_id.is.null`);
    const { data, error } = await invQ;

    if (!error && data) {
      setInvoices(data as SupplierInvoice[]);
      return buildGroups(data as SupplierInvoice[]);
    }
    return [];
  };

  const buildGroups = (entries: SupplierInvoice[]) => {
    const groupMap = new Map<string, InvoiceGroup>();
    for (const e of entries) {
      const dateKey = (e.entry_date || e.created_at.split('T')[0]);
      const key = `${e.supplier}__${e.invoice_number}__${dateKey}`;
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          key,
          supplier: e.supplier,
          supplier_id: e.supplier_id,
          invoice_number: e.invoice_number,
          entry_date: dateKey,
          entries: [],
          total_value: 0,
          is_paid: false,
        });
      }
      const g = groupMap.get(key)!;
      g.entries.push(e);
      g.total_value += parseFloat(e.invoice_value?.toString() || '0');
    }
    const groups = Array.from(groupMap.values());
    groups.forEach(g => {
      // Use official total from SRI XML if available (avoids rounding drift from summing items)
      const oficialTotal = g.entries.find(e => e.invoice_total_oficial)?.invoice_total_oficial;
      if (oficialTotal) g.total_value = parseFloat(oficialTotal.toString());
      g.is_paid = g.entries.every(e => e.payment_status === 'paid');
    });
    setInvoiceGroups(groups);
    setFilteredGroups(groups);
    return groups;
  };

  const filterInvoices = () => {
    const query = invoiceSearchQuery.trim().toLowerCase();

    let filteredG = [...invoiceGroups];

    if (query) {
      filteredG = filteredG.filter(g =>
        g.supplier.toLowerCase().includes(query) ||
        g.invoice_number.toLowerCase().includes(query) ||
        g.entries.some(e => e.product_name.toLowerCase().includes(query))
      );
    }

    if (invoiceDateFrom) {
      const from = new Date(invoiceDateFrom + 'T00:00:00');
      filteredG = filteredG.filter(g => new Date(g.entry_date) >= from);
    }

    if (invoiceDateTo) {
      const to = new Date(invoiceDateTo + 'T23:59:59');
      filteredG = filteredG.filter(g => new Date(g.entry_date) <= to);
    }

    setFilteredGroups(filteredG);
    setFilteredInvoices(filteredG.flatMap(g => g.entries));
  };

  const loadSales = async () => {
    const { data, error } = await supabase
      .from('sales')
      .select('id, sale_number, total, profit, payment_method, created_at, sale_items(product_id, quantity, unit_price, subtotal, products(name))')
      .eq('status', 'completed')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setSales(data as Sale[]);
    }
  };

  const filterSales = () => {
    let filtered = [...sales];

    if (salesSearchQuery.trim()) {
      const query = salesSearchQuery.toLowerCase();
      filtered = filtered.filter((sale) =>
        sale.sale_number.toLowerCase().includes(query) ||
        sale.payment_method.toLowerCase().includes(query) ||
        sale.sale_items.some(item =>
          item.products?.name?.toLowerCase().includes(query)
        )
      );
    }

    setFilteredSales(filtered);
  };

  const openUploadModal = (invoice: SupplierInvoice) => {
    setSelectedInvoice(invoice);
    setUploadModalOpen(true);
    setXmlFile(null);
    setPdfFile(null);
  };

  const closeUploadModal = () => {
    setUploadModalOpen(false);
    setSelectedInvoice(null);
    setXmlFile(null);
    setPdfFile(null);
  };

  const uploadFile = async (file: File): Promise<string | null> => {
    const fileExt = file.name.split('.').pop();
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
    const filePath = `${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('supplier-invoices')
      .upload(filePath, file);

    if (uploadError) {
      console.error('Error uploading file:', uploadError);
      return null;
    }

    const { data } = supabase.storage
      .from('supplier-invoices')
      .getPublicUrl(filePath);

    return data.publicUrl;
  };

  const handleUploadFiles = async () => {
    if (!selectedInvoice || (!xmlFile && !pdfFile)) {
      alert('Por favor selecciona al menos un archivo');
      return;
    }

    setUploading(true);
    try {
      const updates: any = {};

      if (xmlFile) {
        const xmlUrl = await uploadFile(xmlFile);
        if (xmlUrl) updates.invoice_xml_url = xmlUrl;
      }

      if (pdfFile) {
        const pdfUrl = await uploadFile(pdfFile);
        if (pdfUrl) updates.invoice_pdf_url = pdfUrl;
      }

      if (Object.keys(updates).length > 0) {
        const { error } = await supabase
          .from('product_entries')
          .update(updates)
          .eq('id', selectedInvoice.id);

        if (!error) {
          await loadInvoices();
          closeUploadModal();
          alert('Archivos subidos exitosamente');
        } else {
          alert('Error al actualizar la factura');
        }
      }
    } catch (error) {
      console.error('Error uploading files:', error);
      alert('Error al subir archivos');
    } finally {
      setUploading(false);
    }
  };

  const hasFiles = (invoice: SupplierInvoice) => {
    return invoice.invoice_photo_url || invoice.invoice_xml_url || invoice.invoice_pdf_url;
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('es-EC', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const openEditModal = (invoice: SupplierInvoice) => {
    setEditingInvoice(invoice);
    setEditForm({
      invoice_value: invoice.invoice_value.toString(),
      supplier: invoice.supplier,
      invoice_number: invoice.invoice_number,
      product_name: invoice.product_name,
    });
    setEditModalOpen(true);
  };

  const closeEditModal = () => {
    setEditModalOpen(false);
    setEditingInvoice(null);
    setEditForm({
      invoice_value: '',
      supplier: '',
      invoice_number: '',
      product_name: '',
    });
  };

  const handleUpdateInvoice = async () => {
    if (!editingInvoice || !editForm.invoice_value || !editForm.supplier || !editForm.invoice_number || !editForm.product_name) {
      alert('Por favor complete todos los campos');
      return;
    }

    try {
      const { error } = await supabase
        .from('product_entries')
        .update({
          invoice_value: parseFloat(editForm.invoice_value),
          supplier: editForm.supplier,
          invoice_number: editForm.invoice_number,
          product_name: editForm.product_name,
        })
        .eq('id', editingInvoice.id);

      if (error) throw error;

      await loadInvoices();
      closeEditModal();
      alert('Factura actualizada exitosamente');
    } catch (error: any) {
      console.error('Error updating invoice:', error);
      alert('Error al actualizar la factura: ' + error.message);
    }
  };

  const handleConfirmMarkRetExternal = async () => {
    if (!markRetExtGroup) return;
    setMarkRetExtSaving(true);
    try {
      const ids = markRetExtGroup.entries.map(e => e.id);
      const { error } = await supabase
        .from('product_entries')
        .update({
          tax_retention_done: true,
          tax_retention_date: new Date().toISOString(),
          retention_calculated: true,
          retention_numero: markRetExtNumero.trim() || null,
          retention_fecha_emision: markRetExtFecha || null,
        })
        .in('id', ids);

      if (error) throw error;

      setMarkRetExtGroup(null);
      setMarkRetExtNumero('');
      loadInvoices();
    } catch (err: any) {
      alert('Error: ' + err.message);
    } finally {
      setMarkRetExtSaving(false);
    }
  };

  const openPayModal = (group: InvoiceGroup) => {
    setPayingGroup(group);
    const remaining = group.total_value - (group.entries.reduce((s, e) => s + parseFloat(e.amount_paid?.toString() || '0'), 0));
    setPayForm({
      amount: remaining > 0 ? remaining.toFixed(2) : group.total_value.toFixed(2),
      payment_method: 'cash',
      payment_date: new Date().toISOString().split('T')[0],
      check_number: '',
      bank_name: '',
      notes: '',
      credit_days: '',
    });
    setPayModalOpen(true);
  };

  const handlePay = async () => {
    if (!payingGroup || !payForm.amount) {
      alert('Ingrese el monto');
      return;
    }
    setPaying(true);
    try {
      const amount = parseFloat(payForm.amount);
      const entryIds = payingGroup.entries.map(e => e.id);

      for (const entryId of entryIds) {
        await supabase.from('supplier_payments').insert([{
          product_entry_id: entryId,
          payment_date: payForm.payment_date,
          amount: amount / entryIds.length,
          payment_method: payForm.payment_method,
          check_number: payForm.check_number || null,
          bank_name: payForm.bank_name || null,
          notes: payForm.notes || null,
        }]);

        await supabase.from('product_entries').update({
          payment_status: 'paid',
          payment_method: payForm.payment_method,
          amount_paid: amount / entryIds.length,
        }).eq('id', entryId);
      }

      await supabase.from('expenses').insert([{
        category: 'compras',
        description: `Pago factura ${payingGroup.invoice_number} - ${payingGroup.supplier}`,
        amount: amount,
        date: payForm.payment_date,
        payment_method: payForm.payment_method,
        invoice_number: payingGroup.invoice_number,
        supplier: payingGroup.supplier,
        notes: payForm.notes || null,
      }]);

      await loadInvoices();
      loadData();
      setPayModalOpen(false);
      setPayingGroup(null);
    } catch (err: any) {
      console.error(err);
      alert('Error al registrar el pago: ' + err.message);
    } finally {
      setPaying(false);
    }
  };

  // Shared helpers used in openGroupEdit background phase and savePromoUnits
  const stripPackagingSuffixes = (name: string): string =>
    name.toUpperCase()
      .replace(/\s*(?:PET|BOT|CAN|BLS|BID|PACK|PCK|FRD|TETX?|VIDX?)?\s*[Xx]\s*\d+/g, '')
      .replace(/\s+(?:PET|BOT|BOTT?LE?|CAN|BLS|VIDRIO|LATA|TETRA|TETRAPAK)\s*$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

  const noiseWords = new Set(['DE', 'LA', 'LAS', 'LOS', 'EL', 'UN', 'UNA', 'Y', 'CON', 'LB', 'KG', 'GR', 'ML', 'LT', 'X', 'POR', 'AVIGAL', 'ITALIMENTOS', 'PRONACA', 'GRUPO', 'CIA', 'LTDA', 'SA', 'PROVEEDOR']);

  const extractKeywords = (name: string): string[] =>
    stripPackagingSuffixes(name).replace(/[^A-Z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !noiseWords.has(w) && !/^\d{2,}$/.test(w));

  const buildEntryForm = (
    e: SupplierInvoice,
    productData: Record<string, any>,
    nameMatchData: Record<string, any>,
    internetData: Record<string, any>
  ) => {
    const invoiceValue = parseFloat(e.invoice_value?.toString() || '0');
    const totalUnitsRaw = parseFloat(e.total_units?.toString() || '1') || 1;
    let unitCost = invoiceValue > 0 && totalUnitsRaw > 0 ? invoiceValue / totalUnitsRaw : 0;
    let pvSta = parseFloat(e.price_pv_sta?.toString() || '0');
    let pv = parseFloat(e.price_pv?.toString() || '0');
    let wholesale = parseFloat(e.price_wholesale?.toString() || '0');
    let special = parseFloat(e.price_special?.toString() || '0');
    let priceBox = parseFloat((e as any).price_box?.toString() || '0');
    let barcode = '';
    let sku = '';
    let _autoResolved: 'inventory' | 'internet' | 'needsManual' | null = null;

    if (e.product_id && productData[e.product_id]) {
      const pd = productData[e.product_id];
      if (pd.unit_cost > 0) unitCost = pd.unit_cost;
      if (pd.price_pv_sta > 0) pvSta = pd.price_pv_sta;
      pv = pvSta > 0 ? pvSta : (pd.price_pv > 0 ? pd.price_pv : pv);
      if (wholesale === 0 && pd.price_wholesale > 0) wholesale = pd.price_wholesale;
      if (special === 0 && pd.price_special > 0) special = pd.price_special;
      if (priceBox === 0 && pd.price_box > 0) priceBox = pd.price_box;
      barcode = pd.barcode;
      sku = pd.sku;
      _autoResolved = 'inventory';
    } else if (!e.product_id) {
      const nameKey = e.product_name?.trim().toLowerCase();
      if (nameKey && nameMatchData[nameKey]) {
        const nm = nameMatchData[nameKey];
        if (unitCost === 0 && nm.unit_cost > 0) unitCost = nm.unit_cost;
        if (nm.price_pv_sta > 0) pvSta = nm.price_pv_sta;
        pv = pvSta > 0 ? pvSta : (nm.price_pv > 0 ? nm.price_pv : pv);
        if (wholesale === 0 && nm.price_wholesale > 0) wholesale = nm.price_wholesale;
        if (special === 0 && nm.price_special > 0) special = nm.price_special;
        if (priceBox === 0 && nm.price_box > 0) priceBox = nm.price_box;
        barcode = nm.barcode;
        sku = nm.sku;
        _autoResolved = 'inventory';
      } else if (internetData[e.id]) {
        const internet = internetData[e.id];
        barcode = internet.barcode || '';
        if (unitCost > 0) {
          pv = parseFloat((unitCost * 1.15).toFixed(2));
          pvSta = pv;
          wholesale = parseFloat((unitCost * 1.10).toFixed(2));
        }
        _autoResolved = internet.autoResolved ? 'internet' : 'needsManual';
      }
    }

    // Detect X-pack patterns in product name (e.g. "LAVA AVENA 450 GR X 18")
    let unitsPerBoxStored = parseFloat(e.units_per_box?.toString() || '1') || 1;
    let realTotalUnits = totalUnitsRaw;
    let boxesFromSRI = parseFloat(e.boxes_or_packs?.toString() || '0') || realTotalUnits;
    let _detectedMultiplier: number | null = null;

    if (e.product_name) {
      const packMatch = e.product_name.match(/(?:^|\s|PET|BOT|CAN|BLS|BID|PACK)\s*[Xx]\s*(\d+)(?:\s|$)/);
      if (packMatch) {
        const detectedUnits = parseInt(packMatch[1], 10);
        if (detectedUnits > 1) {
          _detectedMultiplier = detectedUnits;
          // Only multiply if entry already has units_per_box confirmed (> 1 in DB)
          if (unitsPerBoxStored > 1) {
            boxesFromSRI = totalUnitsRaw / unitsPerBoxStored;
            realTotalUnits = totalUnitsRaw;
          }
          // Do NOT auto-multiply when units_per_box === 1 — user must decide via toggle
        }
      }
    }

    const invoiceValForCost = parseFloat(e.invoice_value?.toString() || '0');
    if (invoiceValForCost > 0 && realTotalUnits > 0) {
      unitCost = invoiceValForCost / realTotalUnits;
    }

    return {
      product_name: e.product_name,
      unit_cost: unitCost > 0 ? unitCost.toFixed(5) : '',
      price_pv: pv > 0 ? pv.toFixed(2) : '',
      price_pv_sta: pvSta > 0 ? pvSta.toFixed(2) : '',
      price_wholesale: wholesale > 0 ? wholesale.toFixed(2) : '',
      price_special: special > 0 ? special.toFixed(2) : '',
      price_box: priceBox > 0 ? priceBox.toFixed(2) : '',
      iva_percentage: e.iva_percentage?.toString() || '0',
      invoice_value: e.invoice_value?.toString() || '',
      invoice_number: e.invoice_number || '',
      total_units: realTotalUnits.toString(),
      boxes_or_packs: boxesFromSRI.toString(),
      units_per_box: unitsPerBoxStored.toString(),
      barcode,
      sku,
      expiration_date: (e as any).expiration_date || '',
      _autoResolved,
      _detectedMultiplier,
    };
  };

  const openGroupEdit = async (group: InvoiceGroup) => {
    setEditingGroup(group);
    setDetectedPromos([]);
    setUnmatchedFreeEntries([]);
    setEntryCostHistory({});
    setExpandedEntry(null);
    const lsKey = `invoice_edit_saved_${group.invoice_number}_${group.supplier}`;
    savedEntriesKey.current = lsKey;
    try {
      const stored = localStorage.getItem(lsKey);
      setSavedEntries(stored ? new Set(JSON.parse(stored)) : new Set());
    } catch {
      setSavedEntries(new Set());
    }

    // ── Phase 1: instant open ──────────────────────────────────────────────
    // Fetch only products already linked (by product_id) — single batch query.
    const productIds = group.entries.map(e => e.product_id).filter(Boolean) as string[];
    let productData: Record<string, any> = {};

    if (productIds.length > 0) {
      const { data: products } = await supabase
        .from('products')
        .select('id, unit_cost, price_pv_sta, price_pv, price_wholesale, price_special, price_box, barcode, sku')
        .in('id', productIds);
      if (products) {
        products.forEach((p: any) => {
          productData[p.id] = {
            unit_cost: parseFloat(p.unit_cost?.toString() || '0'),
            price_pv_sta: parseFloat(p.price_pv_sta?.toString() || '0'),
            price_pv: parseFloat(p.price_pv?.toString() || '0'),
            price_wholesale: parseFloat(p.price_wholesale?.toString() || '0'),
            price_special: parseFloat(p.price_special?.toString() || '0'),
            price_box: parseFloat(p.price_box?.toString() || '0'),
            barcode: p.barcode || '',
            sku: p.sku || '',
          };
        });
      }
    }

    // Build initial forms using only what we have so far (no name matching yet)
    const initialForms: Record<string, any> = {};
    group.entries.forEach(e => {
      initialForms[e.id] = buildEntryForm(e, productData, {}, {});
    });
    setEntryEditForms(initialForms);
    setGroupEditOpen(true);

    // ── Phase 2: background enrichment ────────────────────────────────────
    // Run all slow operations after the modal is visible, then update state.
    (async () => {
      const supplierBrandKeywords: Record<string, string[]> = { 'ITALIMENTOS': ['ITALIANA'] };
      const supplierUpper = (group.supplier || '').toUpperCase();
      const brandBoostWords: string[] = Object.entries(supplierBrandKeywords)
        .filter(([key]) => supplierUpper.includes(key))
        .flatMap(([, words]) => words);

      const isMatchViable = (candidate: any, entryCost: number): boolean => {
        if (entryCost <= 0) return true;
        const pv = parseFloat(candidate.price_pv_sta?.toString() || candidate.price_pv?.toString() || '0');
        if (pv <= 0) return true;
        const margin = (pv - entryCost) / entryCost;
        return margin >= -0.03 && margin <= 0.70;
      };

      // 2-pre. Saved supplier_product_mappings — highest priority, exact description match
      // Records: supplier_description → { product_id, product_name, conversion_factor, conversion_note }
      type SavedMapping = { product_id: string; product_name: string; conversion_factor: number; conversion_note: string };
      let savedMappingsByDesc: Record<string, SavedMapping> = {};
      if (group.supplier_id) {
        const descriptions = group.entries.filter(e => !e.product_id && e.product_name).map(e => e.product_name);
        if (descriptions.length > 0) {
          const { data: mappings } = await supabase
            .from('supplier_product_mappings')
            .select('supplier_description, product_id, product_name, conversion_factor, conversion_note')
            .eq('supplier_id', group.supplier_id)
            .in('supplier_description', descriptions);
          if (mappings) {
            for (const m of mappings) {
              savedMappingsByDesc[m.supplier_description] = {
                product_id: m.product_id,
                product_name: m.product_name,
                conversion_factor: parseFloat(m.conversion_factor?.toString() || '1') || 1,
                conversion_note: m.conversion_note || '',
              };
            }
          }
        }
      }

      // 2a. Name-based inventory matching — run all keyword queries in parallel
      // Skip entries already resolved by saved mappings
      const unmatchedByName = group.entries.filter(e => !e.product_id && e.product_name && !savedMappingsByDesc[e.product_name]);
      let nameMatchData: Record<string, any> = {};

      if (unmatchedByName.length > 0) {
        await Promise.all(unmatchedByName.map(async (e) => {
          const name = e.product_name.trim();
          const nameKey = name.toLowerCase();
          const entryCost = (() => {
            const val = parseFloat(e.invoice_value?.toString() || '0');
            const units = parseFloat(e.total_units?.toString() || '1') || 1;
            return val > 0 && units > 0 ? val / units : 0;
          })();

          // Try exact match first — exact name match always wins regardless of cost margin
          const { data: exactMatch } = await supabase
            .from('products')
            .select('id, name, unit_cost, price_pv_sta, price_pv, price_wholesale, price_special, price_box, barcode, sku')
            .ilike('name', name)
            .maybeSingle();
          if (exactMatch) {
            nameMatchData[nameKey] = {
              product_id: exactMatch.id,
              price_pv_sta: parseFloat(exactMatch.price_pv_sta?.toString() || '0'),
              price_pv: parseFloat(exactMatch.price_pv?.toString() || '0'),
              unit_cost: parseFloat(exactMatch.unit_cost?.toString() || '0'),
              price_wholesale: parseFloat(exactMatch.price_wholesale?.toString() || '0'),
              price_special: parseFloat(exactMatch.price_special?.toString() || '0'),
              price_box: parseFloat((exactMatch as any).price_box?.toString() || '0'),
              barcode: (exactMatch as any).barcode || '',
              sku: (exactMatch as any).sku || '',
            };
            return;
          }

          // Keyword search — first keyword set only (fastest path)
          const keywords = extractKeywords(name);
          const scoreKeywords = [...keywords, ...brandBoostWords];
          const minScore = Math.max(1, Math.ceil(scoreKeywords.length * 0.5));

          const searchSets: string[][] = [];
          if (brandBoostWords.length > 0) {
            for (const kw of keywords) searchSets.push([kw, ...brandBoostWords]);
          }
          for (const kw of keywords) searchSets.push([kw]);

          for (const kwSet of searchSets) {
            let q = supabase
              .from('products')
              .select('id, name, unit_cost, price_pv_sta, price_pv, price_wholesale, price_special, price_box, barcode, sku')
              .eq('active', true)
              .limit(20);
            for (const kw of kwSet) q = q.ilike('name', `%${kw}%`);
            const { data: candidates } = await q;
            if (candidates && candidates.length > 0) {
              const viable = candidates.filter((c: any) => isMatchViable(c, entryCost));
              const scored = viable.map((c: any) => ({
                c,
                score: scoreKeywords.filter(k => c.name.toUpperCase().includes(k)).length,
              })).sort((a: any, b: any) => b.score - a.score);
              const best = scored[0];
              const second = scored[1];
              if (best && best.score >= minScore && (!second || best.score > second.score)) {
                nameMatchData[nameKey] = {
                  product_id: best.c.id,
                  price_pv_sta: parseFloat(best.c.price_pv_sta?.toString() || '0'),
                  price_pv: parseFloat(best.c.price_pv?.toString() || '0'),
                  unit_cost: parseFloat(best.c.unit_cost?.toString() || '0'),
                  price_wholesale: parseFloat(best.c.price_wholesale?.toString() || '0'),
                  price_special: parseFloat(best.c.price_special?.toString() || '0'),
                  price_box: parseFloat((best.c as any).price_box?.toString() || '0'),
                  barcode: (best.c as any).barcode || '',
                  sku: (best.c as any).sku || '',
                };
                break;
              }
            }
          }
        }));
      }

      // Auto-link product_id for entries with exact name match that don't have one yet
      const exactNameMatches = group.entries.filter(e => {
        if (e.product_id) return false;
        const nameKey = e.product_name?.trim().toLowerCase();
        return nameKey && nameMatchData[nameKey]?.product_id;
      });
      if (exactNameMatches.length > 0) {
        await Promise.all(exactNameMatches.map(async (e) => {
          const nameKey = e.product_name!.trim().toLowerCase();
          const pid = nameMatchData[nameKey].product_id;
          await supabase.from('product_entries').update({ product_id: pid }).eq('id', e.id);
        }));
      }

      // 2b. Internet lookup for entries still not matched — run in parallel
      const stillUnmatched = group.entries.filter(e => {
        if (e.product_id) return false;
        const nameKey = e.product_name?.trim().toLowerCase();
        return !nameKey || !nameMatchData[nameKey];
      });
      const internetData: Record<string, any> = {};
      if (stillUnmatched.length > 0) {
        await Promise.all(stillUnmatched.map(async (e) => {
          try {
            const existingBarcode = (e as any).barcode || '';
            const { data: lookupResult, error } = await supabase.functions.invoke('lookup-barcode', {
              body: { productName: e.product_name?.trim(), barcode: existingBarcode },
            });
            if (!error && lookupResult) {
              internetData[e.id] = {
                barcode: lookupResult.barcode || existingBarcode || '',
                productName: lookupResult.productName || null,
                autoResolved: !!(lookupResult.barcode || lookupResult.productName),
              };
            } else {
              internetData[e.id] = { barcode: existingBarcode, productName: null, autoResolved: false };
            }
          } catch {
            internetData[e.id] = { barcode: '', productName: null, autoResolved: false };
          }
        }));
      }

      // Fetch product details for entries resolved via saved mappings
      const mappedProductIds = Object.values(savedMappingsByDesc).map(m => m.product_id).filter(Boolean);
      const mappedProductData: Record<string, any> = {};
      if (mappedProductIds.length > 0) {
        const { data: mappedProds } = await supabase
          .from('products')
          .select('id, unit_cost, price_pv_sta, price_pv, price_wholesale, price_special, price_box, barcode, sku')
          .in('id', mappedProductIds);
        if (mappedProds) {
          for (const p of mappedProds) mappedProductData[p.id] = p;
        }
      }

      // Update forms with enriched data
      const enrichedForms: Record<string, any> = {};
      group.entries.forEach(e => {
        const savedMap = e.product_name ? savedMappingsByDesc[e.product_name] : null;
        if (savedMap && !e.product_id) {
          // Use saved mapping — override form with linked product + conversion
          const mp = mappedProductData[savedMap.product_id] || {};
          const convFactor = savedMap.conversion_factor || 1;
          const rawUnits = parseFloat(e.total_units?.toString() || '1') || 1;
          // Re-compute total_units applying conversion factor
          const sriQty = parseFloat(e.boxes_or_packs?.toString() || rawUnits.toString());
          const convertedUnits = convFactor !== 1 ? parseFloat((sriQty * convFactor).toFixed(4)) : rawUnits;
          const invoiceVal = parseFloat(e.invoice_value?.toString() || '0');
          const unitCostComputed = invoiceVal > 0 && convertedUnits > 0 ? invoiceVal / convertedUnits : parseFloat(mp.unit_cost?.toString() || '0');
          const pvSta = parseFloat(mp.price_pv_sta?.toString() || '0');
          const pv = pvSta > 0 ? pvSta : parseFloat(mp.price_pv?.toString() || '0');
          enrichedForms[e.id] = {
            ...buildEntryForm(e, productData, nameMatchData, internetData),
            _linked_product_id: savedMap.product_id,
            product_name: savedMap.product_name,
            barcode: mp.barcode || '',
            sku: mp.sku || '',
            price_pv: pv > 0 ? pv.toFixed(2) : '',
            price_pv_sta: pvSta > 0 ? pvSta.toFixed(2) : (pv > 0 ? pv.toFixed(2) : ''),
            price_wholesale: parseFloat(mp.price_wholesale?.toString() || '0') > 0 ? parseFloat(mp.price_wholesale).toFixed(2) : '',
            price_special: parseFloat(mp.price_special?.toString() || '0') > 0 ? parseFloat(mp.price_special).toFixed(2) : '',
            price_box: parseFloat(mp.price_box?.toString() || '0') > 0 ? parseFloat(mp.price_box).toFixed(2) : '',
            unit_cost: unitCostComputed > 0 ? unitCostComputed.toFixed(5) : '',
            total_units: convertedUnits.toString(),
            boxes_or_packs: sriQty.toString(),
            units_per_box: convFactor !== 1 ? convFactor.toString() : (parseFloat(e.units_per_box?.toString() || '1') || 1).toString(),
            _conversion_factor: convFactor,
            _conversion_note: savedMap.conversion_note,
            _autoResolved: 'inventory',
          };
        } else {
          enrichedForms[e.id] = buildEntryForm(e, productData, nameMatchData, internetData);
        }
      });
      setEntryEditForms(enrichedForms);

      // Sync PV into group entry badges
      const syncedEntries = (entries: any[]) => entries.map(e => {
        const f = enrichedForms[e.id];
        if (!f) return e;
        return {
          ...e,
          price_pv: parseFloat(f.price_pv) || e.price_pv || 0,
          price_pv_sta: parseFloat(f.price_pv_sta) || e.price_pv_sta || 0,
          price_wholesale: parseFloat(f.price_wholesale) || e.price_wholesale || 0,
          price_special: parseFloat(f.price_special) || e.price_special || 0,
          price_box: parseFloat(f.price_box) || (e as any).price_box || 0,
        };
      });
      const updateGroup = (g: InvoiceGroup) => g.key === group.key ? { ...g, entries: syncedEntries(g.entries) } : g;
      setInvoiceGroups(prev => prev.map(updateGroup));
      setFilteredGroups(prev => prev.map(updateGroup));

      // 2c. Cost history — run all in parallel
      const costHistoryMap: Record<string, any> = {};
      await Promise.all(group.entries.map(async (e) => {
        const currentInvoiceVal = parseFloat(e.invoice_value?.toString() || '0');
        const currentTotalUnits = parseFloat(e.total_units?.toString() || '1') || 1;
        const currentCost = currentInvoiceVal > 0 && currentTotalUnits > 0 ? currentInvoiceVal / currentTotalUnits : 0;
        const productName = e.product_name?.trim();
        if (!productName) return;

        const { data: prevEntries } = await supabase
          .from('product_entries')
          .select('invoice_value, total_units, supplier, entry_date, invoice_number')
          .ilike('product_name', productName)
          .neq('invoice_number', e.invoice_number)
          .gt('invoice_value', 0)
          .gt('total_units', 0)
          .order('entry_date', { ascending: false })
          .limit(10);

        if (!prevEntries || prevEntries.length === 0) return;

        const prev = prevEntries[0];
        const prevCost = parseFloat(prev.invoice_value) / parseFloat(prev.total_units);
        const supplierMap: Record<string, any> = {};
        for (const pe of prevEntries) {
          const uc = parseFloat(pe.invoice_value) / parseFloat(pe.total_units);
          if (!supplierMap[pe.supplier] || uc < supplierMap[pe.supplier].unit_cost) {
            supplierMap[pe.supplier] = { supplier: pe.supplier, unit_cost: uc, entry_date: pe.entry_date, invoice_number: pe.invoice_number };
          }
        }
        if (e.supplier && currentCost > 0) {
          if (!supplierMap[e.supplier] || currentCost < supplierMap[e.supplier].unit_cost) {
            supplierMap[e.supplier] = { supplier: e.supplier, unit_cost: currentCost, entry_date: e.entry_date || '', invoice_number: e.invoice_number || '' };
          }
        }
        costHistoryMap[e.id] = { prevCost, prevSupplier: prev.supplier, prevDate: prev.entry_date, supplierComps: Object.values(supplierMap).sort((a: any, b: any) => a.unit_cost - b.unit_cost) };
      }));
      setEntryCostHistory(costHistoryMap);

      // 2d. Promos
      const freeEntries = group.entries.filter(e => parseFloat(e.invoice_value?.toString() || '0') === 0);
      const paidEntries = group.entries.filter(e => parseFloat(e.invoice_value?.toString() || '0') > 0);

      const { data: savedPromos } = await supabase
        .from('product_entries')
        .select('product_name, price_pv, price_pv_sta, price_wholesale, price_special, price_box, product_id')
        .eq('entry_type', 'promo')
        .ilike('invoice_number', `PROMO-${group.invoice_number}%`);
      const alreadySavedPromoNames = new Set<string>(
        (savedPromos || []).map((r: any) => r.product_name.trim().toLowerCase())
      );

      // Auto-mark already-saved free entries
      await Promise.all(freeEntries.map(async (free) => {
        const normName = free.product_name.trim().toLowerCase();
        if (!alreadySavedPromoNames.has(normName)) return;
        const savedPromo = savedPromos?.find((r: any) => r.product_name.trim().toLowerCase() === normName);
        await supabase.from('product_entries').update({
          entry_type: 'promo_free',
          price_pv: savedPromo?.price_pv || 0,
          price_pv_sta: savedPromo?.price_pv_sta || 0,
          price_wholesale: savedPromo?.price_wholesale || 0,
          price_special: savedPromo?.price_special || 0,
          price_box: savedPromo?.price_box || 0,
          ...(savedPromo?.product_id ? { product_id: savedPromo.product_id } : {}),
        }).eq('id', free.id);
      }));

      const matches: PromoMatch[] = [];
      const unmatched: UnmatchedFreeEntry[] = [];

      for (const free of freeEntries) {
        const normalizedFree = free.product_name.trim().toLowerCase();
        if (alreadySavedPromoNames.has(normalizedFree)) continue;
        const paired = paidEntries.find(p => p.product_name.trim().toLowerCase() === normalizedFree);
        const freeUnits = parseFloat(free.total_units?.toString() || '0');

        if (paired) {
          const paidUnits = parseFloat(paired.total_units?.toString() || '0');
          const paidValue = parseFloat(paired.invoice_value?.toString() || '0');
          const totalUnits = paidUnits + freeUnits;
          const costSinPromo = paidUnits > 0 ? paidValue / paidUnits : 0;
          const costConPromo = totalUnits > 0 ? paidValue / totalUnits : 0;
          const paidForm = enrichedForms[paired.id];
          const currentPricePv = parseFloat(paidForm?.price_pv_sta || paidForm?.price_pv || '0');
          matches.push({ freeEntry: free, paidEntry: paired, freeUnits, paidUnits, paidValue, costSinPromo, costConPromo, currentPricePv, autoApplied: false });
        } else {
          const distributionOptions = paidEntries.map(p => ({
            entryId: p.id, productName: p.product_name, productId: p.product_id || null, units: '',
          }));
          unmatched.push({ freeEntry: free, freeUnits, distribution: distributionOptions, applied: false });
        }
      }

      // Auto-apply same-product promos in parallel.
      // Use product_id from the entry, OR fall back to the id resolved via name matching.
      const autoApplied: PromoMatch[] = [];
      const needsModal: PromoMatch[] = [];
      await Promise.all(matches.map(async (match) => {
        const resolvedProductId = match.paidEntry.product_id
          || nameMatchData[match.paidEntry.product_name?.trim().toLowerCase()]?.product_id
          || null;
        if (resolvedProductId) {
          const enrichedMatch = {
            ...match,
            paidEntry: { ...match.paidEntry, product_id: resolvedProductId },
          };
          const ok = await autoApplyPromo(enrichedMatch);
          autoApplied.push({ ...enrichedMatch, autoApplied: ok });
        } else {
          needsModal.push(match);
        }
      }));

      setDetectedPromos([...autoApplied, ...needsModal]);
      setUnmatchedFreeEntries(unmatched);
    })();
  };

  const saveEntryEdit = async (entryId: string) => {
    const form = entryEditForms[entryId];
    if (!form) return;
    setSavingEntry(entryId);
    try {
      const boxes = parseFloat(form.boxes_or_packs || '1') || 1;
      const unitsPerBox = parseFloat(form.units_per_box || '1') || 1;
      const promoUnitsVal = parseFloat(form.promo_units || '0') || 0;
      const computedTotalUnits = boxes * unitsPerBox + promoUnitsVal;
      const invoiceVal = parseFloat(form.invoice_value) || 0;
      const computedUnitCost = computedTotalUnits > 0 && invoiceVal > 0 ? invoiceVal / computedTotalUnits : (parseFloat(form.unit_cost) || 0);

      const entryUpdates: any = {
        product_name: form.product_name,
        price_pv: parseFloat(form.price_pv) || 0,
        price_pv_sta: parseFloat(form.price_pv_sta) || 0,
        price_wholesale: parseFloat(form.price_wholesale) || 0,
        price_special: parseFloat(form.price_special) || 0,
        price_box: parseFloat(form.price_box) || 0,
        iva_percentage: parseFloat(form.iva_percentage) || 0,
        invoice_value: invoiceVal,
        invoice_number: form.invoice_number,
        boxes_or_packs: boxes,
        units_per_box: unitsPerBox,
        total_units: computedTotalUnits,
        expiration_date: form.expiration_date || null,
      };

      const { error } = await supabase.from('product_entries').update(entryUpdates).eq('id', entryId);
      if (error) throw error;

      if (editingGroup) {
        const entry = editingGroup.entries.find(e => e.id === entryId);
        // Prioridad: vinculación manual > product_id guardado en la entrada
        let productId = form._linked_product_id || entry?.product_id || null;

        // Si no hay product_id, intentar encontrar el producto por barcode o nombre
        if (!productId) {
          const barcode = form.barcode?.trim();
          const productName = form.product_name?.trim();

          // Buscar por barcode primero
          if (barcode) {
            const { data: byBarcode } = await supabase
              .from('products')
              .select('id, stock_warehouse')
              .eq('barcode', barcode)
              .maybeSingle();
            if (byBarcode) productId = byBarcode.id;
          }

          // Si no encontró por barcode, buscar por nombre exacto
          if (!productId && productName) {
            const { data: byName } = await supabase
              .from('products')
              .select('id, stock_warehouse')
              .ilike('name', productName)
              .maybeSingle();
            if (byName) productId = byName.id;
          }

          // Si no existe el producto, crearlo automáticamente
          if (!productId && productName) {
            const { data: newProduct, error: createErr } = await supabase
              .from('products')
              .insert([{
                name: productName,
                description: productName,
                category_id: null,
                price: entryUpdates.price_pv,
                cost: computedUnitCost,
                stock_exhibition: 0,
                stock_warehouse: 0,
                min_stock: 5,
                sku: form.sku || null,
                barcode: form.barcode || null,
                active: true,
                iva_percentage: entryUpdates.iva_percentage,
                supplier: entry?.supplier || null,
                supplier_id: entry?.supplier_id || null,
                price_pv: entryUpdates.price_pv,
                price_pv_sta: entryUpdates.price_pv_sta,
                price_wholesale: entryUpdates.price_wholesale,
                price_special: entryUpdates.price_special,
                price_box: entryUpdates.price_box,
                units_per_box: unitsPerBox,
                unit_cost: computedUnitCost,
                profit_per_unit: entryUpdates.price_pv - computedUnitCost,
                total_potential_profit: 0,
                sold_by_weight: false,
              }])
              .select('id')
              .single();
            if (!createErr && newProduct) {
              productId = newProduct.id;
            }
          }

          // Vincular la entrada al producto encontrado/creado
          if (productId) {
            await supabase.from('product_entries').update({ product_id: productId }).eq('id', entryId);
          }

          // Save supplier_product_mapping so this description is auto-recognized next time
          const supplierId = editingGroup?.entries.find(e => e.id === entryId)?.supplier_id || null;
          const originalDesc = editingGroup?.entries.find(e => e.id === entryId)?.product_name || form.product_name;
          if (supplierId && productId && originalDesc && form._linked_product_id) {
            const convFactor = parseFloat(form._conversion_factor?.toString() || '1') || 1;
            const convNote = form._conversion_note || '';
            await supabase.from('supplier_product_mappings').upsert({
              supplier_id: supplierId,
              supplier_description: originalDesc,
              product_id: productId,
              product_name: form.product_name,
              conversion_factor: convFactor,
              conversion_note: convNote,
              updated_at: new Date().toISOString(),
            }, { onConflict: 'supplier_id,supplier_description' });
          }
        }

        if (productId) {
          // Obtener stock actual antes de actualizar
          const { data: currentProduct } = await supabase
            .from('products')
            .select('stock_warehouse, stock_exhibition, unit_cost')
            .eq('id', productId)
            .maybeSingle();

          const warehouseBefore = currentProduct?.stock_warehouse || 0;
          const exhibitionBefore = currentProduct?.stock_exhibition || 0;

          // Calcular si ya se habían contado estas unidades (entrada ya tenía product_id antes)
          const alreadyLinked = !!entry?.product_id;
          const prevTotalUnits = alreadyLinked ? parseFloat((entry as any).total_units?.toString() || '0') : 0;
          const stockDelta = computedTotalUnits - prevTotalUnits;
          const newWarehouse = Math.max(0, warehouseBefore + stockDelta);

          const productUpdates: any = {
            name: form.product_name,
            price_pv: entryUpdates.price_pv,
            price_pv_sta: entryUpdates.price_pv_sta,
            price_wholesale: entryUpdates.price_wholesale,
            price_special: entryUpdates.price_special,
            price_box: parseFloat(form.price_box) || 0,
            iva_percentage: entryUpdates.iva_percentage,
            unit_cost: computedUnitCost,
            profit_per_unit: entryUpdates.price_pv - computedUnitCost,
            stock_warehouse: newWarehouse,
            total_potential_profit: (entryUpdates.price_pv - computedUnitCost) * (newWarehouse + exhibitionBefore),
          };
          if (form.barcode !== undefined) productUpdates.barcode = form.barcode || null;
          if (form.sku !== undefined) productUpdates.sku = form.sku || null;
          if (form.expiration_date) productUpdates.expiration_date = form.expiration_date;
          await supabase.from('products').update(productUpdates).eq('id', productId);

          // Registrar movimiento de stock en product_entries si es nueva vinculación
          if (!alreadyLinked && computedTotalUnits > 0) {
            await supabase.from('product_entries').update({
              warehouse_stock_before: warehouseBefore,
              exhibition_stock_before: exhibitionBefore,
              warehouse_stock_after: newWarehouse,
              exhibition_stock_after: exhibitionBefore,
            } as any).eq('id', entryId);
          }
        }
      }

      // Sincronizar barcode a otras entradas con el mismo nombre de producto que no tengan barcode
      if (entryUpdates.barcode && form.product_name?.trim()) {
        await supabase
          .from('product_entries')
          .update({ barcode: entryUpdates.barcode })
          .ilike('product_name', form.product_name.trim())
          .or('barcode.is.null,barcode.eq.')
          .neq('id', entryId);
      }
      // Sincronizar barcode por código de barras coincidente (diferentes nombres, mismo producto)
      if (entryUpdates.barcode) {
        await supabase
          .from('product_entries')
          .update({ barcode: entryUpdates.barcode })
          .eq('barcode', entryUpdates.barcode)
          .neq('id', entryId);
        // También actualizar product_id en entradas con mismo barcode que no tienen product_id
        const resolvedPid = form._linked_product_id || editingGroup?.entries.find(e => e.id === entryId)?.product_id || null;
        if (resolvedPid) {
          await supabase
            .from('product_entries')
            .update({ product_id: resolvedPid, barcode: entryUpdates.barcode })
            .eq('barcode', entryUpdates.barcode)
            .is('product_id', null)
            .neq('id', entryId);
        }
      }

      // Si se vinculó un producto específico para precio de caja, actualizar su price_box
      if (form._linked_box_product_id) {
        await supabase.from('products').update({
          price_box: entryUpdates.price_box,
        }).eq('id', form._linked_box_product_id);
      }

      const recalcTotal = (g: InvoiceGroup, id: string, updates: any) => {
        const oficialTotal = g.entries.find(e => e.invoice_total_oficial)?.invoice_total_oficial;
        if (oficialTotal) return parseFloat(oficialTotal.toString());
        return g.entries.reduce((sum, e) => sum + parseFloat(e.id === id ? (updates.invoice_value ?? e.invoice_value) : e.invoice_value?.toString() || '0'), 0);
      };
      const syncBarcode = entryUpdates.barcode;
      const syncName = form.product_name?.trim().toLowerCase();
      // productId resolved for this entry (could be newly created or pre-existing)
      const resolvedProductId = form._linked_product_id || editingGroup?.entries.find(e => e.id === entryId)?.product_id || null;
      const applyEntryUpdates = (e: SupplierInvoice) => {
        if (e.id === entryId) return { ...e, ...entryUpdates };
        // Sync barcode to sibling entries with same product name that have no barcode
        if (syncBarcode && syncName && e.product_name?.trim().toLowerCase() === syncName && !(e as any).barcode) {
          return { ...e, barcode: syncBarcode };
        }
        // Sync barcode (and update entryEditForms) for entries linked to the same product
        if (syncBarcode && resolvedProductId && e.product_id === resolvedProductId && !(e as any).barcode) {
          return { ...e, barcode: syncBarcode };
        }
        return e;
      };
      // Also update entryEditForms for entries linked to the same productId so their badge turns green
      if (resolvedProductId) {
        setEntryEditForms(prev => {
          const updates: Record<string, any> = {};
          Object.entries(prev).forEach(([id, f]) => {
            if (id === entryId) return;
            const linkedEntry = invoices.find(inv => inv.id === id);
            if (linkedEntry?.product_id === resolvedProductId) {
              updates[id] = {
                ...f,
                barcode: f.barcode || syncBarcode || f.barcode,
                price_pv: f.price_pv || form.price_pv,
                price_pv_sta: f.price_pv_sta || form.price_pv_sta,
                price_wholesale: f.price_wholesale || form.price_wholesale,
                price_special: f.price_special || form.price_special,
                price_box: f.price_box || form.price_box,
              };
            }
          });
          return Object.keys(updates).length > 0 ? { ...prev, ...updates } : prev;
        });
      }
      // Clear _autoResolved for the saved entry so "Revisar" badge disappears immediately
      setEntryEditForms(prev => prev[entryId] ? { ...prev, [entryId]: { ...prev[entryId], _autoResolved: null } } : prev);
      setInvoices(prev => prev.map(inv => applyEntryUpdates(inv)));
      setInvoiceGroups(prev => prev.map(g => ({
        ...g,
        entries: g.entries.map(applyEntryUpdates),
        total_value: recalcTotal(g, entryId, entryUpdates),
      })));
      setFilteredGroups(prev => prev.map(g => ({
        ...g,
        entries: g.entries.map(applyEntryUpdates),
        total_value: recalcTotal(g, entryId, entryUpdates),
      })));
      // Update the editingGroup in-place so the panel stays open and counters refresh
      setEditingGroup(prev => prev ? {
        ...prev,
        entries: prev.entries.map(applyEntryUpdates),
        total_value: recalcTotal(prev, entryId, entryUpdates),
      } : prev);
      // Mark entry as saved (persist to localStorage so it survives modal close/reopen)
      setSavedEntries(prev => {
        const next = new Set(prev).add(entryId);
        try {
          localStorage.setItem(savedEntriesKey.current, JSON.stringify([...next]));
        } catch {}
        return next;
      });
      setExpandedEntry(null);

      // Scroll to next entry that hasn't been saved yet
      if (editingGroup) {
        const allEntries = editingGroup.entries;
        const currentIdx = allEntries.findIndex(e => e.id === entryId);
        // Find next unsaved entry after current
        const nextEntry = allEntries.slice(currentIdx + 1).find(e => {
          const f = entryEditForms[e.id] || {};
          const pv = parseFloat(f.price_pv || e.price_pv?.toString() || '0');
          return !savedEntries.has(e.id) && pv === 0;
        }) || allEntries.slice(currentIdx + 1).find(e => !savedEntries.has(e.id));
        if (nextEntry) {
          setTimeout(() => {
            entryRowRefs.current[nextEntry.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            // Auto-expand the next entry
            setExpandedEntry(nextEntry.id);
          }, 150);
        }
      }
    } catch (err: any) {
      alert('Error al guardar: ' + err.message);
    } finally {
      setSavingEntry(null);
    }
  };

  const openPromoModal = async (entry: SupplierInvoice, form: any) => {
    setPromoUnits('');
    const initInvUnits = parseFloat(form.total_units?.toString() || entry.total_units?.toString() || '0') || 0;
    setPromoInvoiceUnits(initInvUnits > 0 ? initInvUnits.toString() : '');
    setPromoNotes('Unidades de promoción recibidas');

    let resolvedForm = { ...form };
    let prod: any = null;

    if (entry.product_id) {
      const { data } = await supabase
        .from('products')
        .select('id, price_pv, price_pv_sta, price_wholesale, price_special, unit_cost, stock_warehouse, stock_exhibition, barcode')
        .eq('id', entry.product_id)
        .maybeSingle();
      prod = data;
    }

    if (!prod && entry.product_name) {
      const rawName = entry.product_name.trim().toUpperCase();
      // Generic words that appear in many product names and should not be used as primary search keys
      const stopWords = new Set([
        'DE', 'EL', 'LA', 'LOS', 'LAS', 'EN', 'CON', 'DEL', 'X', 'GR', 'KG', 'ML', 'LT',
        'UN', 'UNI', 'UND', 'FID', 'BOL', 'PQ', 'DV', 'DET', 'POLV', 'POLVOS', 'POLVO',
        'LQUIDO', 'LIQUIDO', 'FLORAL', 'LIMON', 'LIMA', 'FRESCO', 'SUAVE', 'PLUS',
        'FDA', 'BOT', 'PKT', 'PCT', 'BLS', 'TAR', 'LBR', 'ACE', 'ACT',
        'GRAN', 'GRANDE', 'CHICO', 'MINI', 'MAXI', 'EXTRA', 'SUPER',
        'NUEVO', 'NUEVA', 'ORIGINAL', 'NATURAL', 'LIGHT',
      ]);
      const allWords = rawName
        .replace(/[^A-Z0-9 ]/g, ' ')
        .split(/\s+/)
        .filter(w => w.length >= 3 && !/^\d+$/.test(w));
      // Prefer meaningful (non-stop) words but fall back to all words if needed
      const meaningfulWords = allWords.filter(w => !stopWords.has(w));
      const words = (meaningfulWords.length >= 1 ? meaningfulWords : allWords).slice(0, 5);

      const cols = 'id, name, price_pv, price_pv_sta, price_wholesale, price_special, unit_cost, stock_warehouse, stock_exhibition, barcode';

      // Score function: count how many words from the invoice product name appear in the DB product name
      const scoreMatch = (dbName: string) => {
        const upper = dbName.toUpperCase();
        return allWords.filter(w => upper.includes(w)).length;
      };

      if (words.length >= 2) {
        // Try progressively: 3 words, then 2 words
        for (let take = Math.min(3, words.length); take >= 2; take--) {
          let query = supabase.from('products').select(cols);
          for (const w of words.slice(0, take)) query = query.ilike('name', `%${w}%`);
          const { data: multi } = await query.limit(20);
          if (!multi || multi.length === 0) continue;

          // Sort by match score descending
          const scored = multi
            .map((p: any) => ({ p, score: scoreMatch(p.name) }))
            .sort((a: any, b: any) => b.score - a.score);

          if (scored[0].score > 0 && (scored.length === 1 || scored[0].score > scored[1].score)) {
            // Clear winner
            prod = scored[0].p;
            break;
          } else if (scored.length <= 8) {
            // Show sorted candidates
            setPromoCandidates(scored.map((s: any) => s.p));
            setPromoEntryPending({ entry, form: resolvedForm });
            return;
          }
          // Too many results with same score — try with more words
        }
      }

      if (!prod && words.length >= 1) {
        const { data: byOne } = await supabase
          .from('products').select(cols).ilike('name', `%${words[0]}%`).limit(20);
        if (byOne && byOne.length >= 1) {
          const scored = byOne
            .map((p: any) => ({ p, score: scoreMatch(p.name) }))
            .sort((a: any, b: any) => b.score - a.score);
          if (scored.length === 1 || (scored[0].score > 0 && scored[0].score > scored[1]?.score)) {
            prod = scored[0].p;
          } else {
            setPromoCandidates(scored.slice(0, 12).map((s: any) => s.p));
            setPromoEntryPending({ entry, form: resolvedForm });
            return;
          }
        }
      }
    }

    if (prod) {
      const pv = prod.price_pv != null ? Number(prod.price_pv) : null;
      const pvSta = prod.price_pv_sta != null ? Number(prod.price_pv_sta) : null;
      const uc = prod.unit_cost != null ? Number(prod.unit_cost) : null;
      resolvedForm = {
        ...resolvedForm,
        _resolved_product_id: prod.id,
        price_pv: (pv != null && pv > 0) ? pv.toString() : (resolvedForm.price_pv || ''),
        price_pv_sta: (pvSta != null && pvSta > 0) ? pvSta.toString() : ((pv != null && pv > 0) ? pv.toString() : (resolvedForm.price_pv_sta || '')),
        price_wholesale: prod.price_wholesale != null ? Number(prod.price_wholesale).toString() : (resolvedForm.price_wholesale || ''),
        price_special: prod.price_special != null ? Number(prod.price_special).toString() : (resolvedForm.price_special || ''),
        unit_cost: (uc != null && uc > 0) ? uc.toString() : (resolvedForm.unit_cost || ''),
        stock_warehouse: prod.stock_warehouse != null ? Number(prod.stock_warehouse) : 0,
        stock_exhibition: prod.stock_exhibition != null ? Number(prod.stock_exhibition) : 0,
        barcode: prod.barcode || resolvedForm.barcode || '',
      };
    }

    setPromoNewPrice('');
    setPromoWholesalePrice('');
    setPromoSpecialPrice('');
    setPromoBoxPrice('');
    setPromoBarcode(resolvedForm.barcode || '');
    setPromoModal({ entry: { ...entry, product_id: prod?.id || entry.product_id }, form: resolvedForm });
  };

  const selectPromoCandidate = (prod: any) => {
    if (!promoEntryPending) return;
    const { entry, form } = promoEntryPending;
    const pv = prod.price_pv != null ? Number(prod.price_pv) : null;
    const pvSta = prod.price_pv_sta != null ? Number(prod.price_pv_sta) : null;
    const uc = prod.unit_cost != null ? Number(prod.unit_cost) : null;
    const resolvedForm = {
      ...form,
      _resolved_product_id: prod.id,
      price_pv: (pv != null && pv > 0) ? pv.toString() : (form.price_pv || ''),
      price_pv_sta: (pvSta != null && pvSta > 0) ? pvSta.toString() : ((pv != null && pv > 0) ? pv.toString() : (form.price_pv_sta || '')),
      price_wholesale: prod.price_wholesale != null ? Number(prod.price_wholesale).toString() : (form.price_wholesale || ''),
      price_special: prod.price_special != null ? Number(prod.price_special).toString() : (form.price_special || ''),
      unit_cost: (uc != null && uc > 0) ? uc.toString() : (form.unit_cost || ''),
      stock_warehouse: prod.stock_warehouse != null ? Number(prod.stock_warehouse) : 0,
      stock_exhibition: prod.stock_exhibition != null ? Number(prod.stock_exhibition) : 0,
      barcode: prod.barcode || form.barcode || '',
    };
    setPromoCandidates([]);
    setPromoEntryPending(null);
    setPromoNewPrice('');
    setPromoNewProductMode(false);
    setPromoCandidateSearch('');
    setPromoCandidateSearchResults([]);
    setPromoBarcode(resolvedForm.barcode || '');
    setPromoModal({ entry: { ...entry, product_id: prod.id }, form: resolvedForm });
  };

  const searchPromoCandidateManual = async (query: string) => {
    setPromoCandidateSearch(query);
    if (query.trim().length < 2) { setPromoCandidateSearchResults([]); return; }
    setPromoCandidateSearching(true);
    const cols = 'id, name, price_pv, price_pv_sta, price_wholesale, price_special, unit_cost, stock_warehouse, stock_exhibition, barcode';
    const words = query.trim().toUpperCase().split(/\s+/).filter(w => w.length >= 2).slice(0, 3);
    let q = supabase.from('products').select(cols);
    for (const w of words) q = q.ilike('name', `%${w}%`);
    const { data } = await q.limit(15);
    setPromoCandidateSearchResults(data || []);
    setPromoCandidateSearching(false);
  };

  const createPromoNewProduct = async (entryProductName: string) => {
    if (!promoEntryPending) return;
    const { entry, form } = promoEntryPending;
    try {
      const { data: newProd, error } = await supabase.from('products').insert({
        name: entryProductName.trim(),
        price_pv: parseFloat(form.price_pv) || 0,
        price_pv_sta: parseFloat(form.price_pv_sta) || 0,
        unit_cost: parseFloat(form.unit_cost) || 0,
        stock_warehouse: 0,
        stock_exhibition: 0,
        has_iva: true,
      }).select('id, name, price_pv, price_pv_sta, price_wholesale, price_special, unit_cost, stock_warehouse, stock_exhibition').single();
      if (error) throw error;
      selectPromoCandidate(newProd);
    } catch (err: any) {
      alert('Error al crear producto: ' + err.message);
    }
  };

  const buildBatchItems = (group: InvoiceGroup, forms: Record<string, any>, onlyPending = false) => {
    return group.entries
      .map(e => {
        const f = forms[e.id] || {};
        // Use total_units from form (already calculated respecting multiply decision)
        const units = parseFloat(f.total_units || String(e.total_units) || '1') || 1;
        const value = parseFloat(f.invoice_value || String(e.invoice_value) || '0') || 0;
        const hasPv = (parseFloat(f.price_pv_sta || String(e.price_pv_sta) || '0') > 0) || (parseFloat(f.price_pv || String(e.price_pv) || '0') > 0);
        return { entryId: e.id, productName: e.product_name, units, value, selected: !hasPv, hasPv, promoTotal: 0, promoUsed: '' };
      })
      .filter(i => !onlyPending || !i.hasPv);
  };

  const openBatchCostModal = () => {
    if (!editingGroup) return;
    const items = buildBatchItems(editingGroup, entryEditForms);
    setBatchItems(items);
    setBatchProfitPct('20');
    setBatchCustomPv('');
    setBatchWholesale('');
    setBatchSpecial('');
    setBatchBox('');
    setBatchCostOpen(true);
  };

  const openBatchForPending = async (group: InvoiceGroup) => {
    await openGroupEdit(group);
    // openGroupEdit sets editingGroup and entryEditForms; we open batch after it finishes
    // We use a ref-style approach: set a flag so a useEffect opens the modal after state settles
    setPendingBatchOpen(true);
  };

  const openSplitModal = (entry: SupplierInvoice) => {
    const segments = parseCombinedProductName(entry.product_name);
    if (!segments) return;
    const effectiveQtys = segments.map(s => s.qty > 0 ? s.qty : 1);
    const effectiveTotalQty = effectiveQtys.reduce((a, b) => a + b, 0);
    const invoiceVal = parseFloat(entry.invoice_value?.toString() || '0') || 0;
    const initValues = effectiveQtys.map(q =>
      effectiveTotalQty > 0 ? parseFloat(((invoiceVal * q) / effectiveTotalQty).toFixed(2)).toString() : '0'
    );
    // Adjust last value so sum equals invoiceVal exactly
    const sumFirst = initValues.slice(0, -1).reduce((s, v) => s + parseFloat(v), 0);
    initValues[initValues.length - 1] = parseFloat((invoiceVal - sumFirst).toFixed(2)).toString();
    setSplitModal({
      entry,
      segments,
      names: segments.map(s => s.resolvedName),
      values: initValues,
      qtys: effectiveQtys.map(q => String(q)),
    });
  };

  const handleSplitEntry = async () => {
    if (!splitModal || !editingGroup) return;
    setSplittingEntry(true);
    try {
      const { entry, segments, names, values, qtys } = splitModal;

      // Delete the original combined entry
      await supabase.from('product_entries').delete().eq('id', entry.id);

      const effectiveQtys = qtys.map(q => Math.max(1, parseInt(q) || 1));
      const effectiveTotalQty = effectiveQtys.reduce((a, b) => a + b, 0);
      const originalUnitsPerBox = parseFloat(entry.units_per_box?.toString() || '1') || 1;
      const originalTotalUnits = parseFloat((entry as any).total_units?.toString() || String(effectiveTotalQty * originalUnitsPerBox)) || effectiveTotalQty;

      // Create one entry per segment
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const eQty = effectiveQtys[i];
        const segValue = parseFloat(values[i]) || 0;
        const segTotalUnits = effectiveTotalQty > 0 ? Math.round((originalTotalUnits * eQty) / effectiveTotalQty) || 1 : 1;
        const segBoxes = Math.max(1, eQty);
        const segUnitsPerBox = segBoxes > 0 ? Math.max(1, Math.round(segTotalUnits / segBoxes)) : 1;
        const { error: insertErr } = await supabase.from('product_entries').insert({
          product_id: null,
          product_name: names[i] || seg.resolvedName,
          supplier: entry.supplier,
          supplier_id: entry.supplier_id,
          invoice_number: entry.invoice_number,
          invoice_value: parseFloat(segValue.toFixed(4)),
          invoice_total_oficial: entry.invoice_total_oficial || null,
          entry_date: entry.entry_date,
          boxes_or_packs: segBoxes,
          units_per_box: segUnitsPerBox,
          total_units: segTotalUnits,
          category: entry.category || 'importado-sri',
          iva_percentage: entry.iva_percentage,
          price_pv: seg.price || entry.price_pv || 0,
          price_pv_sta: entry.price_pv_sta || 0,
          price_wholesale: entry.price_wholesale || 0,
          price_special: entry.price_special || 0,
          price_box: entry.price_box || 0,
          entry_type: entry.entry_type || 'sri_imported',
          payment_status: entry.payment_status || 'pending',
          amount_paid: 0,
          store_id: entry.store_id || null,
        });
        if (insertErr) throw new Error(`Error insertando "${names[i] || seg.resolvedName}": ${insertErr.message}`);
      }

      setSplitModal(null);
      // Reload the group
      const freshGroups = await loadInvoices();
      if (freshGroups) {
        const refreshedGroup = (freshGroups as InvoiceGroup[]).find(
          (g: InvoiceGroup) => g.invoice_number === editingGroup.invoice_number && g.supplier === editingGroup.supplier
        );
        if (refreshedGroup) await openGroupEdit(refreshedGroup);
      }
    } catch (err) {
      console.error('Error splitting entry:', err);
      alert('Error al dividir el producto: ' + (err as any).message);
    } finally {
      setSplittingEntry(false);
    }
  };

  const saveBatchPv = async () => {
    if (!editingGroup) return;
    const selectedItems = batchItems.filter(i => i.selected);
    if (selectedItems.length === 0) return;

    const totalValue = selectedItems.reduce((sum, i) => sum + i.value, 0);
    const totalUnits = selectedItems.reduce((sum, i) => sum + i.units + (parseFloat(i.promoUsed) || 0), 0);
    const costPerUnit = totalUnits > 0 ? totalValue / totalUnits : 0;
    const profitPct = parseFloat(batchProfitPct) || 0;
    const suggestedPv = costPerUnit > 0 ? costPerUnit * (1 + profitPct / 100) : 0;
    const finalPv = parseFloat(batchCustomPv) > 0 ? parseFloat(batchCustomPv) : suggestedPv;
    if (finalPv === 0) return;

    setSavingBatch(true);
    try {
      for (const item of selectedItems) {
        const entry = editingGroup.entries.find(e => e.id === item.entryId);
        if (!entry) continue;
        const f = entryEditForms[item.entryId] || {};
        const productId = entry.product_id || f._resolved_product_id;

        const wholesaleVal = parseFloat(batchWholesale) > 0 ? parseFloat(batchWholesale) : undefined;
        const specialVal = parseFloat(batchSpecial) > 0 ? parseFloat(batchSpecial) : undefined;
        const boxVal = parseFloat(batchBox) > 0 ? parseFloat(batchBox) : undefined;

        const entryUpdate: any = { price_pv: finalPv, price_pv_sta: finalPv };
        if (wholesaleVal !== undefined) entryUpdate.price_wholesale = wholesaleVal;
        if (specialVal !== undefined) entryUpdate.price_special = specialVal;
        if (boxVal !== undefined) entryUpdate.price_box = boxVal;

        await supabase.from('product_entries').update(entryUpdate).eq('id', item.entryId);

        if (productId) {
          const productUpdate: any = {
            price_pv: finalPv,
            price_pv_sta: finalPv,
            unit_cost: costPerUnit,
            profit_per_unit: finalPv - costPerUnit,
          };
          if (wholesaleVal !== undefined) productUpdate.price_wholesale = wholesaleVal;
          if (specialVal !== undefined) productUpdate.price_special = specialVal;
          if (boxVal !== undefined) productUpdate.price_box = boxVal;
          await supabase.from('products').update(productUpdate).eq('id', productId);
        }

        setEntryEditForms(prev => ({
          ...prev,
          [item.entryId]: { ...prev[item.entryId], price_pv: finalPv.toFixed(4), price_pv_sta: finalPv.toFixed(4) },
        }));
      }
      // Remove saved items from the list; reset price inputs for the next round
      const savedIds = new Set(selectedItems.map(i => i.entryId));
      const remaining = batchItems.filter(i => !savedIds.has(i.entryId));
      setBatchItems(remaining);
      setBatchCustomPv('');
      setBatchWholesale('');
      setBatchSpecial('');
      setBatchBox('');
      if (remaining.length === 0) {
        setBatchCostOpen(false);
      }
    } finally {
      setSavingBatch(false);
    }
  };

  // Auto-applies a same-product promo without opening the modal.
  // Adds freeUnits to stock and creates the promo entry, keeping current prices.
  const autoApplyPromo = async (promo: PromoMatch): Promise<boolean> => {
    if (!promo.paidEntry.product_id) return false;
    try {
      const { data: product } = await supabase
        .from('products')
        .select('stock_warehouse, stock_exhibition, price_pv, price_pv_sta, price_wholesale, price_special, price_box, unit_cost')
        .eq('id', promo.paidEntry.product_id)
        .maybeSingle();
      if (!product) return false;

      const warehouseBefore = product.stock_warehouse || 0;
      const exhibitionBefore = product.stock_exhibition || 0;
      const newWarehouse = warehouseBefore + promo.freeUnits;

      await supabase.from('products').update({ stock_warehouse: newWarehouse }).eq('id', promo.paidEntry.product_id);

      await supabase.from('product_entries').insert([{
        product_id: promo.paidEntry.product_id,
        product_name: promo.freeEntry.product_name,
        category: '',
        boxes_or_packs: 1,
        units_per_box: promo.freeUnits,
        total_units: promo.freeUnits,
        iva_percentage: promo.freeEntry.iva_percentage || 0,
        supplier: promo.freeEntry.supplier || '',
        supplier_id: promo.freeEntry.supplier_id || null,
        invoice_number: `PROMO-${promo.paidEntry.invoice_number || Date.now()}`,
        invoice_value: 0,
        price_pv: product.price_pv || 0,
        price_pv_sta: product.price_pv_sta || 0,
        price_wholesale: product.price_wholesale || 0,
        price_special: product.price_special || 0,
        price_box: product.price_box || 0,
        warehouse_stock_before: warehouseBefore,
        exhibition_stock_before: exhibitionBefore,
        warehouse_stock_after: newWarehouse,
        exhibition_stock_after: exhibitionBefore,
        entry_type: 'promo',
        entry_date: new Date().toISOString().split('T')[0],
      }]);

      // Mark the original free entry as promo_free
      await supabase
        .from('product_entries')
        .update({
          entry_type: 'promo_free',
          price_pv: product.price_pv || 0,
          price_pv_sta: product.price_pv_sta || 0,
          price_wholesale: product.price_wholesale || 0,
          price_special: product.price_special || 0,
          price_box: product.price_box || 0,
          product_id: promo.paidEntry.product_id,
        })
        .eq('id', promo.freeEntry.id);

      return true;
    } catch {
      return false;
    }
  };

  // Applies unmatched free units to a specific product (cross-product distribution)
  const applyUnmatchedFreeToProduct = async (
    freeEntry: SupplierInvoice,
    targetProductId: string,
    targetProductName: string,
    units: number
  ): Promise<boolean> => {
    try {
      const { data: product } = await supabase
        .from('products')
        .select('stock_warehouse, stock_exhibition, price_pv, price_pv_sta, price_wholesale, price_special, price_box')
        .eq('id', targetProductId)
        .maybeSingle();
      if (!product) return false;

      const warehouseBefore = product.stock_warehouse || 0;
      const exhibitionBefore = product.stock_exhibition || 0;
      const newWarehouse = warehouseBefore + units;

      await supabase.from('products').update({ stock_warehouse: newWarehouse }).eq('id', targetProductId);

      await supabase.from('product_entries').insert([{
        product_id: targetProductId,
        product_name: targetProductName,
        category: '',
        boxes_or_packs: 1,
        units_per_box: units,
        total_units: units,
        iva_percentage: freeEntry.iva_percentage || 0,
        supplier: freeEntry.supplier || '',
        supplier_id: freeEntry.supplier_id || null,
        invoice_number: `PROMO-${freeEntry.invoice_number || Date.now()}`,
        invoice_value: 0,
        price_pv: product.price_pv || 0,
        price_pv_sta: product.price_pv_sta || 0,
        price_wholesale: product.price_wholesale || 0,
        price_special: product.price_special || 0,
        price_box: product.price_box || 0,
        warehouse_stock_before: warehouseBefore,
        exhibition_stock_before: exhibitionBefore,
        warehouse_stock_after: newWarehouse,
        exhibition_stock_after: exhibitionBefore,
        entry_type: 'promo',
        entry_date: new Date().toISOString().split('T')[0],
      }]);

      await supabase
        .from('product_entries')
        .update({ entry_type: 'promo_free', product_id: targetProductId })
        .eq('id', freeEntry.id);

      return true;
    } catch {
      return false;
    }
  };

  const savePromoUnits = async () => {
    if (!promoModal || savingPromo) return;
    const units = parseFloat(promoUnits);
    if (!units || units <= 0) {
      alert('Ingrese la cantidad de unidades de promoción');
      return;
    }
    const { entry } = promoModal;
    if (!entry.product_id) {
      alert('Este producto no está vinculado al inventario. Guarde los cambios primero.');
      return;
    }
    setSavingPromo(true);
    try {
      const { data: product, error: fetchErr } = await supabase
        .from('products')
        .select('stock_warehouse, stock_exhibition, price_pv, price_pv_sta, unit_cost')
        .eq('id', entry.product_id)
        .maybeSingle();
      if (fetchErr || !product) throw new Error('No se pudo obtener el producto');

      const warehouseBefore = product.stock_warehouse || 0;
      const exhibitionBefore = product.stock_exhibition || 0;
      const newWarehouse = warehouseBefore + units;

      const productUpdates: any = {
        stock_warehouse: newWarehouse,
      };
      if (promoNewPrice && parseFloat(promoNewPrice) > 0) {
        productUpdates.price_pv = parseFloat(promoNewPrice);
        productUpdates.price_pv_sta = parseFloat(promoNewPrice);
      }
      if (promoWholesalePrice && parseFloat(promoWholesalePrice) > 0) {
        productUpdates.price_wholesale = parseFloat(promoWholesalePrice);
      }
      if (promoSpecialPrice && parseFloat(promoSpecialPrice) > 0) {
        productUpdates.price_special = parseFloat(promoSpecialPrice);
      }
      if (promoBoxPrice && parseFloat(promoBoxPrice) > 0) {
        productUpdates.price_box = parseFloat(promoBoxPrice);
      }
      if (promoBarcode.trim()) {
        productUpdates.barcode = promoBarcode.trim();
      }
      await supabase.from('products').update(productUpdates).eq('id', entry.product_id);

      const { data: product2 } = await supabase.from('products').select('price_wholesale, price_special, price_box').eq('id', entry.product_id).maybeSingle();
      const finalPv = parseFloat(promoNewPrice) || product.price_pv || 0;
      const finalPvSta = parseFloat(promoNewPrice) || product.price_pv_sta || 0;
      const finalWholesale = parseFloat(promoWholesalePrice) || product2?.price_wholesale || 0;
      const finalSpecial = parseFloat(promoSpecialPrice) || product2?.price_special || 0;
      const finalBox = parseFloat(promoBoxPrice) || product2?.price_box || 0;

      await supabase.from('product_entries').insert([{
        product_id: entry.product_id,
        product_name: entry.product_name,
        category: '',
        boxes_or_packs: 1,
        units_per_box: units,
        total_units: units,
        iva_percentage: entry.iva_percentage || 0,
        supplier: entry.supplier || '',
        supplier_id: entry.supplier_id || null,
        invoice_number: `PROMO-${entry.invoice_number || Date.now()}`,
        invoice_value: 0,
        price_pv: finalPv,
        price_pv_sta: finalPvSta,
        price_wholesale: finalWholesale,
        price_special: finalSpecial,
        price_box: finalBox,
        warehouse_stock_before: warehouseBefore,
        exhibition_stock_before: exhibitionBefore,
        warehouse_stock_after: newWarehouse,
        exhibition_stock_after: exhibitionBefore,
        entry_type: 'promo',
        entry_date: new Date().toISOString().split('T')[0],
      }]);

      // Auto-process the free (invoice_value=0) entry in the original invoice:
      // update it with the product prices and mark it as promo_free so it hides from the pending list
      if (entry.invoice_number) {
        await supabase
          .from('product_entries')
          .update({
            entry_type: 'promo_free',
            price_pv: finalPv,
            price_pv_sta: finalPvSta,
            price_wholesale: finalWholesale,
            price_special: finalSpecial,
            price_box: finalBox,
            product_id: entry.product_id,
          })
          .eq('invoice_number', entry.invoice_number)
          .ilike('product_name', entry.product_name)
          .eq('invoice_value', 0);
      }

      setPromoModal(null);
      const freshGroups = await loadInvoices();
      // Reopen the group edit panel with fresh data so the user can continue editing
      if (editingGroup && freshGroups) {
        const refreshedGroup = freshGroups.find(
          (g: InvoiceGroup) => g.invoice_number === editingGroup.invoice_number && g.supplier === editingGroup.supplier
        );
        if (refreshedGroup) await openGroupEdit(refreshedGroup);
      }
    } catch (err: any) {
      alert('Error al registrar promocion: ' + err.message);
    } finally {
      setSavingPromo(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold text-gray-900">Ingresos y Egresos</h1>
        {viewMode === 'summary' && (
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-5 h-5" />
            Registrar Egreso
          </button>
        )}
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 mb-6">
        <div className="flex border-b border-gray-200">
          <button
            onClick={() => setViewMode('summary')}
            className={`flex items-center px-6 py-4 font-medium transition-colors ${
              viewMode === 'summary'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <TrendingUp className="w-5 h-5 mr-2" />
            Resumen Financiero
          </button>
          <button
            onClick={() => setViewMode('sales')}
            className={`flex items-center px-6 py-4 font-medium transition-colors ${
              viewMode === 'sales'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <ShoppingCart className="w-5 h-5 mr-2" />
            Facturas de Ventas
          </button>
          <button
            onClick={() => setViewMode('invoices')}
            className={`flex items-center px-6 py-4 font-medium transition-colors ${
              viewMode === 'invoices'
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Receipt className="w-5 h-5 mr-2" />
            Facturas de Proveedores
          </button>
        </div>
      </div>

      {viewMode === 'summary' && (
        <>
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-gray-500" />
                <span className="text-sm font-medium text-gray-700">Período:</span>
              </div>

          <div className="flex gap-2">
            <button
              onClick={() => setTimePeriod('day')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                timePeriod === 'day'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Hoy
            </button>
            <button
              onClick={() => setTimePeriod('week')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                timePeriod === 'week'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Semana
            </button>
            <button
              onClick={() => setTimePeriod('month')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                timePeriod === 'month'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Mes
            </button>
            <button
              onClick={() => setTimePeriod('year')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                timePeriod === 'year'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Año
            </button>
            <button
              onClick={() => setTimePeriod('custom')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                timePeriod === 'custom'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Personalizado
            </button>
          </div>

          {timePeriod === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
              <span className="text-gray-500">-</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6">
        <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg shadow-sm border border-blue-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-blue-700">Ingresos</div>
            <TrendingUp className="w-5 h-5 text-blue-600" />
          </div>
          <div className="text-3xl font-bold text-blue-900">${summary.totalIncome.toFixed(2)}</div>
          <div className="text-sm text-blue-600 mt-1">{getPeriodLabel()}</div>
        </div>

        <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg shadow-sm border border-green-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-green-700">Ganancia en Ventas</div>
            <DollarSign className="w-5 h-5 text-green-600" />
          </div>
          <div className="text-3xl font-bold text-green-900">${summary.salesProfit.toFixed(2)}</div>
          <div className="text-sm text-green-600 mt-1">{getPeriodLabel()}</div>
        </div>

        <div className="bg-gradient-to-br from-red-50 to-red-100 rounded-lg shadow-sm border border-red-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-red-700">Egresos</div>
            <TrendingDown className="w-5 h-5 text-red-600" />
          </div>
          <div className="text-3xl font-bold text-red-900">${summary.totalExpenses.toFixed(2)}</div>
          <div className="text-sm text-red-600 mt-1">{getPeriodLabel()}</div>
        </div>

        <div className={`bg-gradient-to-br rounded-lg shadow-sm border p-6 ${
          summary.netProfit >= 0
            ? 'from-emerald-50 to-emerald-100 border-emerald-200'
            : 'from-orange-50 to-orange-100 border-orange-200'
        }`}>
          <div className="flex items-center justify-between mb-2">
            <div className={`text-sm font-medium ${summary.netProfit >= 0 ? 'text-emerald-700' : 'text-orange-700'}`}>
              Ganancia Neta
            </div>
            {summary.netProfit >= 0 ? (
              <TrendingUp className="w-5 h-5 text-emerald-600" />
            ) : (
              <TrendingDown className="w-5 h-5 text-orange-600" />
            )}
          </div>
          <div className={`text-3xl font-bold ${summary.netProfit >= 0 ? 'text-emerald-900' : 'text-orange-900'}`}>
            ${summary.netProfit.toFixed(2)}
          </div>
          <div className={`text-sm mt-1 ${summary.netProfit >= 0 ? 'text-emerald-600' : 'text-orange-600'}`}>
            {getPeriodLabel()}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-xl font-bold text-gray-900">Registro de Egresos</h2>
        </div>

        {loading ? (
          <div className="p-12 text-center">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            <p className="mt-2 text-gray-500">Cargando...</p>
          </div>
        ) : expenses.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500 mb-2">No hay egresos registrados</p>
            <p className="text-sm text-gray-400">Los egresos registrados aparecerán aquí</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Número
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Fecha
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Categoría
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Descripción
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Proveedor
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Monto
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Pago
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Retención
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {expenses.map((expense) => (
                  <tr key={expense.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {expense.expense_number}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {new Date(expense.date).toLocaleDateString('es-ES')}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {getCategoryName(expense.category)}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-900">
                      {expense.description}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {expense.supplier || '-'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-red-600">
                      ${parseFloat(expense.amount?.toString() || '0').toFixed(2)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {getPaymentMethodName(expense.payment_method)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      {expense.retention_calculated ? (
                        <button
                          onClick={() => setRetentionExpense(expense)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-green-100 text-green-800 border border-green-300 hover:bg-green-200 transition-colors"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          Ret. Hecha
                          {expense.retention_sri_status === 'aprobado' && (
                            <span className="ml-1 w-2 h-2 rounded-full bg-green-500" title="SRI Aprobado" />
                          )}
                        </button>
                      ) : (
                        <button
                          onClick={() => setRetentionExpense(expense)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-100 text-blue-700 border border-blue-300 hover:bg-blue-200 transition-colors"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          Retención
                        </button>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <button
                        onClick={() => handleDeleteExpense(expense.id)}
                        className="text-red-600 hover:text-red-900"
                        title="Eliminar"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Retención para Egresos */}
      {retentionExpense && (
        <RetentionCalculator
          invoice={{
            invoice_number: retentionExpense.invoice_number || retentionExpense.expense_number,
            supplier: retentionExpense.supplier || '',
            supplier_id: null,
            supplier_ruc: (retentionExpense as any).supplier_ruc || '',
            date: retentionExpense.date,
            subtotal: retentionExpense.subtotal || retentionExpense.amount,
            iva_total: retentionExpense.iva_amount || 0,
            grand_total: retentionExpense.amount,
            retention_calculated: retentionExpense.retention_calculated,
            retention_renta_codigo: retentionExpense.retention_renta_codigo,
            retention_renta_porcentaje: retentionExpense.retention_renta_porcentaje,
            retention_renta_valor: retentionExpense.retention_renta_valor,
            retention_iva_porcentaje: retentionExpense.retention_iva_porcentaje,
            retention_iva_valor: retentionExpense.retention_iva_valor,
            retention_numero: retentionExpense.retention_numero,
            retention_fecha_emision: retentionExpense.retention_fecha_emision,
            retention_sri_status: retentionExpense.retention_sri_status,
            supplier_type: retentionExpense.supplier_type,
            activity_type: retentionExpense.activity_type,
          }}
          expenseId={retentionExpense.id}
          onSaved={() => { loadData(); setRetentionExpense(null); }}
          onClose={() => setRetentionExpense(null)}
        />
      )}

      {showAddModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-gray-900">Registrar Egreso</h3>
                <button onClick={() => { setShowAddModal(false); setExpenseXmlLoaded(false); setExpenseXmlFilename(''); setExpenseXmlError(''); }} className="text-gray-400 hover:text-gray-700"><X className="w-5 h-5" /></button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              {/* XML SRI upload zone */}
              <div
                className={`relative border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${expenseXmlLoaded ? 'border-green-400 bg-green-50' : expenseXmlError ? 'border-red-400 bg-red-50' : 'border-blue-300 bg-blue-50 hover:border-blue-500 hover:bg-blue-100'}`}
                onClick={() => expenseXmlInputRef.current?.click()}
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleExpenseXmlFile(f); }}
              >
                <input ref={expenseXmlInputRef} type="file" accept=".xml" className="hidden" onChange={e => { if (e.target.files?.[0]) handleExpenseXmlFile(e.target.files[0]); e.target.value = ''; }} />
                {expenseXmlLoaded ? (
                  <div className="flex items-center justify-center gap-2 text-green-700">
                    <CheckCircle className="w-5 h-5" />
                    <span className="font-semibold text-sm">XML cargado: {expenseXmlFilename}</span>
                    <span className="text-xs text-green-600 ml-1">— Campos rellenados automáticamente</span>
                    <button className="ml-2 text-green-500 hover:text-red-500" onClick={e => { e.stopPropagation(); setExpenseXmlLoaded(false); setExpenseXmlFilename(''); setExpenseXmlError(''); }}><X className="w-4 h-4" /></button>
                  </div>
                ) : expenseXmlError ? (
                  <div className="flex items-center justify-center gap-2 text-red-700">
                    <FileX className="w-5 h-5" />
                    <span className="text-sm">{expenseXmlError}</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2 text-blue-600">
                    <Upload className="w-5 h-5" />
                    <span className="font-semibold text-sm">Cargar XML del SRI</span>
                    <span className="text-xs text-blue-500 ml-1">— Se rellenan los campos automáticamente</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Categoría *
                  </label>
                  <select
                    value={newExpense.category}
                    onChange={(e) => setNewExpense({ ...newExpense, category: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="compras">Compras</option>
                    <option value="servicios">Servicios</option>
                    <option value="sueldos">Sueldos</option>
                    <option value="impuestos">Impuestos</option>
                    <option value="gastos">Gastos</option>
                    <option value="otros">Otros</option>
                  </select>
                </div>

                {/* Total con IVA incluido — se ingresan aquí y se calcula hacia atrás */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Total (con IVA) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-semibold">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={newExpense.amount}
                      onChange={(e) => {
                        const total = parseFloat(e.target.value) || 0;
                        const subtotal = parseFloat((total / 1.15).toFixed(2));
                        const iva = parseFloat((total - subtotal).toFixed(2));
                        setNewExpense({ ...newExpense, amount: e.target.value, subtotal: subtotal > 0 ? subtotal.toFixed(2) : '', iva: iva > 0 ? iva.toFixed(2) : '' });
                      }}
                      className="w-full pl-7 pr-3 py-2 border-2 border-blue-400 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold text-gray-900"
                      placeholder="0.00"
                      autoFocus
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Subtotal (sin IVA)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={newExpense.subtotal}
                      onChange={(e) => {
                        const subtotal = parseFloat(e.target.value) || 0;
                        const iva = parseFloat(newExpense.iva) || 0;
                        const iva5v = parseFloat(newExpense.iva5) || 0;
                        setNewExpense({ ...newExpense, subtotal: e.target.value, amount: (subtotal + iva + iva5v).toFixed(2) });
                      }}
                      className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-gray-50"
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    IVA 15%
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={newExpense.iva}
                      onChange={(e) => {
                        const subtotal = parseFloat(newExpense.subtotal) || 0;
                        const iva = parseFloat(e.target.value) || 0;
                        const iva5v = parseFloat(newExpense.iva5) || 0;
                        setNewExpense({ ...newExpense, iva: e.target.value, amount: (subtotal + iva + iva5v).toFixed(2) });
                      }}
                      className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-gray-50"
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    IVA 5% <span className="text-xs font-normal text-gray-400">(si aplica)</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={newExpense.iva5}
                      onChange={(e) => {
                        const subtotal = parseFloat(newExpense.subtotal) || 0;
                        const iva = parseFloat(newExpense.iva) || 0;
                        const iva5v = parseFloat(e.target.value) || 0;
                        setNewExpense({ ...newExpense, iva5: e.target.value, amount: (subtotal + iva + iva5v).toFixed(2) });
                      }}
                      className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-gray-50"
                      placeholder="0.00"
                    />
                  </div>
                  {(parseFloat(newExpense.iva5) > 0 || parseFloat(newExpense.iva) > 0) && parseFloat(newExpense.iva5) > 0 && parseFloat(newExpense.iva) > 0 && (
                    <p className="text-xs text-blue-600 mt-1 font-medium">
                      IVA total: ${(parseFloat(newExpense.iva || '0') + parseFloat(newExpense.iva5 || '0')).toFixed(2)} (15%: ${parseFloat(newExpense.iva || '0').toFixed(2)} + 5%: ${parseFloat(newExpense.iva5 || '0').toFixed(2)})
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Descripción *
                </label>
                <input
                  type="text"
                  value={newExpense.description}
                  onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Descripción del gasto"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Fecha *
                  </label>
                  <input
                    type="date"
                    value={newExpense.date}
                    onChange={(e) => setNewExpense({ ...newExpense, date: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Método de Pago *
                  </label>
                  <select
                    value={newExpense.payment_method}
                    onChange={(e) => setNewExpense({ ...newExpense, payment_method: e.target.value, credit_days: e.target.value === 'credit' ? newExpense.credit_days : '' })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="cash">Efectivo</option>
                    <option value="card">Tarjeta</option>
                    <option value="transfer">Transferencia</option>
                    <option value="check">Cheque</option>
                    <option value="credit">Crédito</option>
                  </select>
                </div>

                {newExpense.payment_method === 'credit' && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Plazo (días) *
                    </label>
                    <input
                      type="number"
                      value={newExpense.credit_days}
                      onChange={(e) => setNewExpense({ ...newExpense, credit_days: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="Ej: 30"
                      min="1"
                    />
                  </div>
                )}
              </div>

              {/* Tipo de comprobante — solo visible cuando no se cargó XML */}
              {!expenseXmlLoaded && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Tipo de comprobante</label>
                  <div className="flex gap-2">
                    {(['factura', 'nota_venta', 'otro'] as const).map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setNewExpense({ ...newExpense, doc_type: t, invoice_number: '', invoice_number_raw: '', auth_number: '' })}
                        className={`flex-1 py-2 px-3 rounded-lg border-2 text-sm font-semibold transition-all ${newExpense.doc_type === t ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'}`}
                      >
                        {t === 'factura' ? 'Factura' : t === 'nota_venta' ? 'Nota de Venta' : 'Otro'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {expenseXmlLoaded && (
                <div className="flex items-center gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg">
                  <span className="text-xs font-bold text-blue-700 uppercase tracking-wide">Factura electronica SRI</span>
                  <span className="text-xs text-blue-500">— datos cargados desde el XML</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {expenseXmlLoaded
                      ? 'N.° Factura'
                      : newExpense.doc_type === 'factura'
                        ? 'N.° Factura'
                        : newExpense.doc_type === 'nota_venta'
                          ? 'N.° Nota de Venta'
                          : 'N.° Documento'}
                    {!expenseXmlLoaded && newExpense.doc_type === 'nota_venta' && (
                      <span className="ml-1 text-xs text-gray-400 font-normal">— ingresa solo el número</span>
                    )}
                  </label>
                  {expenseXmlLoaded ? (
                    <input
                      type="text"
                      value={newExpense.invoice_number}
                      readOnly
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg font-mono bg-gray-50 text-gray-700"
                    />
                  ) : newExpense.doc_type === 'nota_venta' ? (
                    <>
                      <input
                        type="text"
                        value={newExpense.invoice_number_raw}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '');
                          const formatted = raw ? `001-001-${raw.padStart(7, '0')}` : '';
                          setNewExpense({ ...newExpense, invoice_number_raw: e.target.value, invoice_number: formatted });
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
                        placeholder="Ej: 313"
                      />
                      {newExpense.invoice_number && (
                        <p className="mt-1 text-xs font-mono text-blue-700 font-semibold">{newExpense.invoice_number}</p>
                      )}
                    </>
                  ) : (
                    <input
                      type="text"
                      value={newExpense.invoice_number}
                      onChange={(e) => setNewExpense({ ...newExpense, invoice_number: e.target.value, invoice_number_raw: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
                      placeholder={newExpense.doc_type === 'factura' ? 'Ej: 001-001-000000313' : 'Ej: REF-001'}
                    />
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    N.° Autorización SRI
                  </label>
                  <input
                    type="text"
                    value={newExpense.auth_number}
                    readOnly={expenseXmlLoaded}
                    onChange={(e) => setNewExpense({ ...newExpense, auth_number: e.target.value })}
                    className={`w-full px-3 py-2 border border-gray-300 rounded-lg font-mono ${expenseXmlLoaded ? 'bg-gray-50 text-gray-700' : 'focus:ring-2 focus:ring-blue-500 focus:border-transparent'}`}
                    placeholder="Ej: 1133248748"
                  />
                </div>
              </div>

              {/* Proveedor con autocompletado */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Proveedor</label>
                <div className="relative">
                  <input
                    type="text"
                    value={newExpense.supplier}
                    onChange={(e) => {
                      setNewExpense({ ...newExpense, supplier: e.target.value });
                      searchSuppliers(e.target.value);
                    }}
                    onBlur={() => setTimeout(() => setShowSupplierDropdown(false), 150)}
                    onFocus={() => { if (newExpense.supplier) searchSuppliers(newExpense.supplier); }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Nombre del proveedor"
                    autoComplete="off"
                  />
                  {showSupplierDropdown && supplierSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-30 max-h-48 overflow-y-auto">
                      {supplierSuggestions.map((s, i) => (
                        <button
                          key={i}
                          type="button"
                          onMouseDown={() => {
                            setNewExpense(prev => ({ ...prev, supplier: s.name, supplier_ruc: s.ruc, supplier_phone: s.phone, supplier_email: s.email, supplier_address: s.address }));
                            setShowSupplierDropdown(false);
                          }}
                          className="w-full text-left px-3 py-2.5 hover:bg-blue-50 border-t border-gray-50 transition-colors"
                        >
                          <p className="text-sm font-semibold text-gray-800">{s.name}</p>
                          <p className="text-xs text-gray-400 mt-0.5">{[s.ruc, s.phone, s.email].filter(Boolean).join(' · ')}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* RUC del proveedor */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  RUC / Cédula del proveedor
                  <span className="ml-2 text-xs text-amber-600 font-normal">(requerido para el ATS)</span>
                </label>
                <input
                  type="text"
                  value={newExpense.supplier_ruc}
                  onChange={(e) => setNewExpense({ ...newExpense, supplier_ruc: e.target.value.replace(/\D/g, '').slice(0, 13) })}
                  className={`w-full px-3 py-2 border rounded-lg font-mono text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent ${!newExpense.supplier_ruc && newExpense.supplier ? 'border-amber-400 bg-amber-50' : 'border-gray-300'}`}
                  placeholder="Ej: 0102030405001"
                />
                {!newExpense.supplier_ruc && newExpense.supplier && (
                  <p className="mt-1 text-xs text-amber-600 flex items-center gap-1">
                    <span>⚠</span> Sin RUC esta compra no aparecera correctamente en el ATS
                  </p>
                )}
              </div>

              {/* Datos de contacto del proveedor */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Celular / Teléfono</label>
                  <input
                    type="text"
                    value={newExpense.supplier_phone}
                    onChange={(e) => setNewExpense({ ...newExpense, supplier_phone: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="0999999999"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Correo (Email)</label>
                  <input
                    type="email"
                    value={newExpense.supplier_email}
                    onChange={(e) => setNewExpense({ ...newExpense, supplier_email: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="proveedor@email.com"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Dirección</label>
                  <input
                    type="text"
                    value={newExpense.supplier_address}
                    onChange={(e) => setNewExpense({ ...newExpense, supplier_address: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Dirección del proveedor"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Notas
                </label>
                <textarea
                  value={newExpense.notes}
                  onChange={(e) => setNewExpense({ ...newExpense, notes: e.target.value })}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Notas adicionales (opcional)"
                />
              </div>
            </div>

            <div className="p-6 border-t border-gray-200 flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setExpenseXmlLoaded(false); setExpenseXmlFilename(''); setExpenseXmlError('');
                  setNewExpense({
                    category: 'otros',
                    description: '',
                    subtotal: '',
                    iva: '',
                    iva5: '',
                    subtotal_iva5: '',
                    subtotal_iva15: '',
                    amount: '',
                    date: new Date().toISOString().split('T')[0],
                    payment_method: 'cash',
                    credit_days: '',
                    invoice_number: '',
                    invoice_number_raw: '',
                    auth_number: '',
                    supplier: '',
                    supplier_ruc: '',
                    supplier_address: '',
                    supplier_phone: '',
                    supplier_email: '',
                    notes: '',
                    doc_type: 'factura',
                  });
                }}
                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleAddExpense}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                Registrar Egreso
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {viewMode === 'sales' && (
        <div className="space-y-6">
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
            <input
              type="text"
              placeholder="Buscar por número de venta, producto o método de pago..."
              value={salesSearchQuery}
              onChange={(e) => setSalesSearchQuery(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Fecha</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">No. Venta</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Productos</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Método de Pago</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Total</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Ganancia</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                        No se encontraron ventas
                      </td>
                    </tr>
                  ) : (
                    filteredSales.map((sale) => (
                      <tr key={sale.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 text-sm text-gray-900">
                          {new Date(sale.created_at).toLocaleDateString('es-EC', {
                            year: 'numeric',
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </td>
                        <td className="px-4 py-3 text-sm font-medium text-gray-900">{sale.sale_number}</td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          <div className="max-w-xs">
                            {sale.sale_items.length === 1 ? (
                              <span>{sale.sale_items[0].products.name} (x{sale.sale_items[0].quantity})</span>
                            ) : (
                              <div className="space-y-1">
                                <span className="font-medium">{sale.sale_items.length} productos:</span>
                                <ul className="text-xs space-y-0.5">
                                  {sale.sale_items.slice(0, 3).map((item, idx) => (
                                    <li key={idx}>• {item.products?.name ?? 'Producto eliminado'} (x{item.quantity})</li>
                                  ))}
                                  {sale.sale_items.length > 3 && (
                                    <li className="text-gray-500">... y {sale.sale_items.length - 3} más</li>
                                  )}
                                </ul>
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                            {sale.payment_method === 'cash' ? 'Efectivo' :
                             sale.payment_method === 'card' ? 'Tarjeta' :
                             sale.payment_method === 'transfer' ? 'Transferencia' :
                             sale.payment_method}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-right font-semibold text-gray-900">
                          ${sale.total.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-sm text-right font-semibold text-green-600">
                          ${sale.profit.toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg shadow-sm border border-blue-200 p-6">
            <h3 className="text-lg font-bold text-blue-900 mb-4">Resumen de Ventas</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white rounded-lg p-4">
                <p className="text-sm text-gray-600 mb-1">Total Ventas</p>
                <p className="text-2xl font-bold text-blue-600">{filteredSales.length}</p>
              </div>
              <div className="bg-white rounded-lg p-4">
                <p className="text-sm text-gray-600 mb-1">Ingresos Totales</p>
                <p className="text-2xl font-bold text-green-600">
                  ${filteredSales.reduce((sum, sale) => sum + sale.total, 0).toFixed(2)}
                </p>
              </div>
              <div className="bg-white rounded-lg p-4">
                <p className="text-sm text-gray-600 mb-1">Ganancia Total</p>
                <p className="text-2xl font-bold text-emerald-600">
                  ${filteredSales.reduce((sum, sale) => sum + sale.profit, 0).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {viewMode === 'invoices' && (
        <div className="space-y-4">
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                placeholder="Buscar por producto, proveedor o número de factura..."
                value={invoiceSearchQuery}
                onChange={(e) => setInvoiceSearchQuery(e.target.value)}
                className="flex-1 min-w-[200px] px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <button
                onClick={() => setShowSRIImportModal(true)}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                Importar XML del SRI
              </button>
              <button
                onClick={() => setShowImportComprasCSV(true)}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                Importar Compras CSV
              </button>
              <button
                onClick={() => setShowNotaVentaModal(true)}
                className="flex items-center gap-2 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <FileText className="w-4 h-4" />
                Nota de Venta
              </button>
              <button
                onClick={() => openSupplierPanel('lowstock')}
                className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <AlertTriangle className="w-4 h-4" />
                Stock Bajo
              </button>
              <button
                onClick={() => openSupplierPanel('prices')}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <BarChart2 className="w-4 h-4" />
                Comparar Precios
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const today = new Date().toISOString().split('T')[0];
                const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
                const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
                const isToday = invoiceDateFrom === today && invoiceDateTo === today;
                const isYesterday = invoiceDateFrom === yesterday && invoiceDateTo === yesterday;
                const isWeek = invoiceDateFrom === weekAgo && invoiceDateTo === today;
                const hasDateFilter = invoiceDateFrom || invoiceDateTo;
                return (
                  <>
                    <span className="text-xs font-semibold text-gray-500 mr-1">Filtrar:</span>
                    <button onClick={() => { setInvoiceDateFrom(today); setInvoiceDateTo(today); }} className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${isToday ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>Hoy</button>
                    <button onClick={() => { setInvoiceDateFrom(yesterday); setInvoiceDateTo(yesterday); }} className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${isYesterday ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>Ayer</button>
                    <button onClick={() => { setInvoiceDateFrom(weekAgo); setInvoiceDateTo(today); }} className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${isWeek ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>Esta semana</button>
                    <input type="date" value={invoiceDateFrom} onChange={(e) => setInvoiceDateFrom(e.target.value)} className="px-2 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" title="Desde" />
                    <span className="text-gray-400 text-xs">—</span>
                    <input type="date" value={invoiceDateTo} onChange={(e) => setInvoiceDateTo(e.target.value)} className="px-2 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" title="Hasta" />
                    {hasDateFilter && (
                      <button onClick={() => { setInvoiceDateFrom(''); setInvoiceDateTo(''); }} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors flex items-center gap-1">
                        <X className="w-3 h-3" />
                        Limpiar
                      </button>
                    )}
                    <span className="ml-auto text-xs text-gray-500 font-medium">{filteredGroups.length} factura{filteredGroups.length !== 1 ? 's' : ''}</span>
                  </>
                );
              })()}
            </div>
          </div>

          {filteredGroups.length === 0 && (
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
              <Receipt className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">No se encontraron facturas</p>
            </div>
          )}

          {filteredGroups.length > 0 && filteredGroups.map((group) => {
              const firstEntry = group.entries[0];
              const hasPhoto = group.entries.some(e => e.invoice_photo_url);
              const hasXml = group.entries.some(e => e.invoice_xml_url);
              const hasPdf = group.entries.some(e => e.invoice_pdf_url);
              // Only count paid entries (invoice_value > 0) for PV tracking; free promo lines don't need a price
              const paidOnlyEntries = group.entries.filter(e => parseFloat(e.invoice_value?.toString() || '0') > 0);
              const conPV = paidOnlyEntries.filter(e => (e.price_pv_sta || 0) > 0 || (e.price_pv || 0) > 0).length;
              const sinPV = paidOnlyEntries.length - conPV;
              const conPVCaja = group.entries.filter(e => (e as any).price_box > 0).length;
              // Factura completamente procesada: vino del SRI y ya tiene todos los precios editados
              const esSriImportada = group.entries.some(e => e.entry_type === 'sri_imported' || !!e.invoice_xml_url);
              const todosConPV = paidOnlyEntries.length > 0 && sinPV === 0;
              const yaCompletada = esSriImportada && todosConPV;
              return (
                <div key={group.key} className={`bg-white rounded-lg shadow-sm border-l-4 ${yaCompletada ? 'border-red-500 border border-red-200' : group.is_paid ? 'border-green-500 border border-green-200' : 'border-amber-500 border border-gray-200'}`}>
                  <div className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-gray-900">{group.supplier}</span>
                          <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded font-mono">{group.invoice_number}</span>
                          <span className="text-xs text-gray-400">{formatDate(group.entry_date)}</span>
                          {group.is_paid ? (
                            <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded font-medium">Pagado</span>
                          ) : (
                            <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded font-medium">Pendiente</span>
                          )}
                          {yaCompletada && (
                            <span className="inline-flex items-center gap-1 text-xs font-black px-2.5 py-1 rounded-full bg-red-600 text-white shadow-sm">
                              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414L8.414 15l-4.121-4.121a1 1 0 111.414-1.414L8.414 12.172l6.879-6.879a1 1 0 011.414 0z" clipRule="evenodd"/></svg>
                              Ya procesada — no reimportar
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-sm">
                          <span className="text-gray-500">{group.entries.length} producto{group.entries.length !== 1 ? 's' : ''}</span>
                          <span className="text-gray-400">|</span>
                          <span className="font-semibold text-gray-800">Total: ${group.total_value.toFixed(2)}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${conPV === group.entries.length ? 'bg-green-100 text-green-700' : 'bg-green-50 text-green-700'}`}>
                            <span className="w-2 h-2 rounded-full bg-green-500 inline-block" />
                            {conPV} con PV unitario
                          </span>
                          {sinPV > 0 && (
                            <button
                              type="button"
                              onClick={() => openBatchForPending(group)}
                              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-700 hover:bg-red-100 hover:text-red-800 transition-colors cursor-pointer border border-red-200 hover:border-red-300"
                            >
                              <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                              {sinPV} sin PV — pendiente
                            </button>
                          )}
                          {conPVCaja > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
                              <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
                              {conPVCaja} con PV caja/paquete
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="flex items-center gap-1">
                          {hasPhoto && (
                            <button onClick={() => setSelectedImage(group.entries.find(e => e.invoice_photo_url)?.invoice_photo_url || null)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded" title="Ver foto">
                              <ImageIcon className="w-4 h-4" />
                            </button>
                          )}
                          {hasXml && (
                            <a href={group.entries.find(e => e.invoice_xml_url)?.invoice_xml_url || '#'} download className="p-1.5 text-green-600 hover:bg-green-50 rounded" title="Descargar XML">
                              <FileText className="w-4 h-4" />
                            </a>
                          )}
                          {hasPdf && (
                            <a href={group.entries.find(e => e.invoice_pdf_url)?.invoice_pdf_url || '#'} download className="p-1.5 text-red-600 hover:bg-red-50 rounded" title="Descargar PDF">
                              <Download className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            onClick={() => openUploadModal(firstEntry)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            Subir
                          </button>
                        </div>
                        {(firstEntry as any)?.retention_calculated ? (
                          <div className="flex flex-col gap-0.5">
                            <button
                              onClick={() => setRetentionCalcGroup(group)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-medium"
                              title="Ver retención ya realizada"
                            >
                              <CheckSquare className="w-3.5 h-3.5" />
                              Ret. Hecha
                            </button>
                            {(firstEntry as any)?.retention_numero && (
                              <span className="text-xs text-emerald-700 font-mono text-center">
                                {(firstEntry as any).retention_numero}
                              </span>
                            )}
                            {/* Estado SRI badge */}
                            {(() => {
                              const st = (firstEntry as any)?.retention_sri_status;
                              if (!st || st === 'sin_procesar') return <span className="text-xs text-amber-600 font-semibold text-center">Sin procesar SRI</span>;
                              if (st === 'aprobado') return <span className="text-xs text-green-700 font-bold text-center">SRI Aprobado</span>;
                              if (st === 'rechazado') return <span className="text-xs text-red-700 font-bold text-center">SRI Rechazado</span>;
                              return null;
                            })()}
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1">
                            <button
                              onClick={() => setRetentionCalcGroup(group)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors text-sm font-medium"
                              title="Calcular retención en el sistema"
                            >
                              <Calculator className="w-3.5 h-3.5" />
                              Retención
                            </button>
                            <button
                              onClick={() => { setMarkRetExtGroup(group); setMarkRetExtNumero(''); setMarkRetExtFecha(new Date().toISOString().split('T')[0]); }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors text-xs font-medium"
                              title="El contador ya hizo la retención externamente"
                            >
                              <CheckSquare className="w-3 h-3" />
                              Ya la hizo el contador
                            </button>
                          </div>
                        )}
                        <button
                          onClick={() => openGroupEdit(group)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-500 text-white rounded-lg hover:bg-amber-600 transition-colors text-sm font-medium"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Editar
                        </button>
                        {!group.is_paid && (
                          <button
                            onClick={() => openPayModal(group)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-medium"
                          >
                            <DollarSign className="w-3.5 h-3.5" />
                            Pagar
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}


        </div>
      )}

      {showSRIImportModal && (
        <SRIInvoiceImportModal
          onClose={() => setShowSRIImportModal(false)}
          onImported={() => { setViewMode('invoices'); loadInvoices(); }}
        />
      )}

      {showImportComprasCSV && (
        <ImportComprasCSV
          onClose={() => setShowImportComprasCSV(false)}
          onImported={() => { loadData(); }}
        />
      )}

      {retentionCalcGroup && (() => {
        const entries = retentionCalcGroup.entries.filter(e => parseFloat(e.invoice_value?.toString() || '0') > 0);
        const subtotal = entries.reduce((s, e) => {
          const val = parseFloat(e.invoice_value?.toString() || '0');
          const iva = parseFloat(e.iva_percentage?.toString() || '0');
          return s + (iva > 0 ? val / (1 + iva / 100) : val);
        }, 0);
        const ivaTotal = entries.reduce((s, e) => {
          const val = parseFloat(e.invoice_value?.toString() || '0');
          const iva = parseFloat(e.iva_percentage?.toString() || '0');
          return s + (iva > 0 ? val - val / (1 + iva / 100) : 0);
        }, 0);
        const grandTotal = retentionCalcGroup.total_value;
        const firstEntry = entries[0];
        return (
          <RetentionCalculator
            invoice={{
              invoice_number: retentionCalcGroup.invoice_number,
              supplier: retentionCalcGroup.supplier,
              supplier_id: retentionCalcGroup.supplier_id,
              supplier_ruc: (firstEntry as any)?.supplier_ruc || '',
              date: retentionCalcGroup.entry_date,
              subtotal: parseFloat(subtotal.toFixed(2)),
              iva_total: parseFloat(ivaTotal.toFixed(2)),
              grand_total: parseFloat(grandTotal.toFixed(2)),
              retention_calculated: (firstEntry as any)?.retention_calculated,
              retention_renta_codigo: (firstEntry as any)?.retention_renta_codigo,
              retention_renta_porcentaje: (firstEntry as any)?.retention_renta_porcentaje,
              retention_renta_valor: (firstEntry as any)?.retention_renta_valor,
              retention_iva_porcentaje: (firstEntry as any)?.retention_iva_porcentaje,
              retention_iva_valor: (firstEntry as any)?.retention_iva_valor,
              retention_numero: (firstEntry as any)?.retention_numero,
              retention_fecha_emision: (firstEntry as any)?.retention_fecha_emision,
              retention_sri_status: (firstEntry as any)?.retention_sri_status,
            }}
            onSaved={() => loadInvoices()}
            onClose={() => setRetentionCalcGroup(null)}
          />
        );
      })()}

      {showNotaVentaModal && (
        <NotaVentaModal
          onClose={() => setShowNotaVentaModal(false)}
          onSaved={() => { setShowNotaVentaModal(false); setViewMode('invoices'); loadInvoices(); }}
        />
      )}

      {/* Split combined product modal */}
      {splitModal && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Separar Productos Combinados</h3>
                <p className="text-xs text-gray-500 mt-0.5">Ajusta nombre, cajas y valor de cada producto</p>
              </div>
              <button onClick={() => setSplitModal(null)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>

            {(() => {
              const totalInvoice = parseFloat(splitModal.entry.invoice_value?.toString() || '0') || 0;
              const sumValues = splitModal.values.reduce((s, v) => s + (parseFloat(v) || 0), 0);
              const diff = parseFloat((sumValues - totalInvoice).toFixed(2));
              const isValid = diff === 0;

              const addRow = () => {
                setSplitModal({
                  ...splitModal,
                  segments: [...splitModal.segments, { qty: 1, abbrev: '', resolvedName: '', price: 0 }],
                  names: [...splitModal.names, ''],
                  values: [...splitModal.values, '0'],
                  qtys: [...splitModal.qtys, '1'],
                });
              };

              const removeRow = (idx: number) => {
                if (splitModal.segments.length <= 2) return;
                setSplitModal({
                  ...splitModal,
                  segments: splitModal.segments.filter((_, i) => i !== idx),
                  names: splitModal.names.filter((_, i) => i !== idx),
                  values: splitModal.values.filter((_, i) => i !== idx),
                  qtys: splitModal.qtys.filter((_, i) => i !== idx),
                });
              };

              return (
                <>
                  <div className="px-6 py-4 space-y-3 max-h-[58vh] overflow-y-auto">
                    {/* Original name */}
                    <div className="bg-orange-50 border border-orange-200 rounded-lg px-4 py-2 text-xs text-orange-700 font-mono break-all">
                      {splitModal.entry.product_name}
                    </div>

                    {/* Total reference */}
                    <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-4 py-2">
                      <span className="text-xs font-semibold text-blue-700">Total factura a distribuir</span>
                      <span className="text-sm font-bold text-blue-800">${totalInvoice.toFixed(2)}</span>
                    </div>

                    {/* Segment rows */}
                    {splitModal.segments.map((seg, i) => (
                      <div key={i} className="border border-gray-200 rounded-xl p-3 bg-white relative">
                        {/* Row number + delete */}
                        <div className="flex items-center justify-between mb-2">
                          <span className="bg-blue-600 text-white text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center">{i + 1}</span>
                          {splitModal.segments.length > 2 && (
                            <button
                              onClick={() => removeRow(i)}
                              className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Eliminar esta fila"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {/* Name */}
                        <input
                          type="text"
                          value={splitModal.names[i]}
                          onChange={(e) => {
                            const names = [...splitModal.names];
                            names[i] = e.target.value;
                            setSplitModal({ ...splitModal, names });
                          }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-blue-500 focus:border-transparent mb-2"
                          placeholder="Nombre del producto"
                        />

                        {/* Qty + Value on same row */}
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <span className="text-xs text-gray-500 whitespace-nowrap">Cajas:</span>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={splitModal.qtys[i]}
                              onChange={(e) => {
                                const qtys = [...splitModal.qtys];
                                qtys[i] = e.target.value;
                                setSplitModal({ ...splitModal, qtys });
                              }}
                              className="w-16 px-2 py-1.5 border border-gray-300 rounded-lg text-sm font-mono text-center focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            />
                          </div>
                          <div className="flex items-center gap-1.5 flex-1">
                            <span className="text-xs text-gray-500 whitespace-nowrap">Valor ($):</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={splitModal.values[i]}
                              onChange={(e) => {
                                const values = [...splitModal.values];
                                values[i] = e.target.value;
                                setSplitModal({ ...splitModal, values });
                              }}
                              className="flex-1 px-3 py-1.5 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              placeholder="0.00"
                            />
                          </div>
                        </div>
                      </div>
                    ))}

                    {/* Add row button */}
                    <button
                      onClick={addRow}
                      className="w-full py-2 border-2 border-dashed border-gray-300 hover:border-blue-400 hover:bg-blue-50 text-gray-400 hover:text-blue-600 text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      Agregar producto
                    </button>

                    {/* Sum validation */}
                    <div className={`rounded-lg px-4 py-3 border text-xs ${isValid ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                      <div className="flex justify-between items-center mb-1.5">
                        <span className={`font-semibold ${isValid ? 'text-green-700' : 'text-red-700'}`}>
                          {isValid ? 'Los valores suman correctamente' : diff > 0 ? `Excede por $${diff.toFixed(2)}` : `Falta $${Math.abs(diff).toFixed(2)} por distribuir`}
                        </span>
                        <span className={`font-bold font-mono text-sm ${isValid ? 'text-green-800' : 'text-red-800'}`}>
                          ${sumValues.toFixed(2)} / ${totalInvoice.toFixed(2)}
                        </span>
                      </div>
                      <ul className="space-y-0.5 text-gray-600">
                        {splitModal.segments.map((seg, i) => (
                          <li key={i} className="flex justify-between">
                            <span className="truncate pr-2">
                              {splitModal.names[i] || seg.resolvedName || `Producto ${i + 1}`}
                              {' '}({Math.max(1, parseInt(splitModal.qtys[i]) || 1)} cajas)
                            </span>
                            <span className="font-mono text-gray-800">${(parseFloat(splitModal.values[i]) || 0).toFixed(2)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="px-6 py-4 border-t border-gray-100 flex gap-3 justify-end">
                    <button onClick={() => setSplitModal(null)} className="px-4 py-2 text-sm font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">
                      Cancelar
                    </button>
                    <button
                      onClick={handleSplitEntry}
                      disabled={splittingEntry || !isValid || splitModal.names.some(n => !n.trim())}
                      className="px-5 py-2 text-sm font-bold text-white bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                    >
                      {splittingEntry ? 'Separando...' : `Separar en ${splitModal.segments.length} productos`}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Supplier Intelligence Panel */}
      {showSupplierPanel && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col">
            {/* Header */}
            <div className="px-6 py-5 border-b border-gray-200 flex items-center justify-between flex-shrink-0">
              <h2 className="text-xl font-bold text-gray-900">Inteligencia de Proveedores</h2>
              <button onClick={() => setShowSupplierPanel(false)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* Tabs */}
            <div className="px-6 pt-4 flex gap-1 border-b border-gray-100 flex-shrink-0">
              <button
                onClick={() => { setSupplierPanelTab('lowstock'); loadPanelLowStock(); }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-t-lg font-medium text-sm transition-colors ${supplierPanelTab === 'lowstock' ? 'bg-amber-500 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                <AlertTriangle className="w-4 h-4" /> Alertas de Stock Bajo
              </button>
              <button
                onClick={() => { setSupplierPanelTab('prices'); loadPanelPrices(); }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-t-lg font-medium text-sm transition-colors ${supplierPanelTab === 'prices' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                <BarChart2 className="w-4 h-4" /> Comparar Precios de Proveedores
              </button>
            </div>
            {/* Search bar for low stock tab */}
            {supplierPanelTab === 'lowstock' && (
              <div className="px-6 py-3 border-b border-gray-100 flex-shrink-0">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    value={lowStockSearch}
                    onChange={e => setLowStockSearch(e.target.value)}
                    placeholder="Buscar proveedor por nombre o RUC..."
                    className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:ring-2 focus:ring-amber-400 focus:border-transparent"
                  />
                  {lowStockSearch && (
                    <button onClick={() => setLowStockSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {supplierPanelTab === 'lowstock' ? (
                loadingPanelLowStock ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-500"></div>
                    <span className="ml-3 text-gray-500">Cargando...</span>
                  </div>
                ) : panelLowStock.length === 0 ? (
                  <div className="text-center py-16">
                    <CheckSquare className="w-14 h-14 text-green-400 mx-auto mb-4" />
                    <p className="text-gray-500 font-medium">Todos los productos tienen stock suficiente</p>
                    <p className="text-gray-400 text-sm mt-1">No hay productos con 5 unidades o menos</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-5">
                      <strong>{panelLowStock.length} producto(s)</strong> con stock igual o menor a 5 unidades. Haz el pedido a cada proveedor.
                    </p>
                    {/* Group by supplier */}
                    {(() => {
                      const grouped: Record<string, { supplier_name: string; products: any[] }> = {};
                      for (const p of panelLowStock) {
                        const key = p.supplier_id || '__none__';
                        const name = p.supplier_name || 'Sin proveedor asignado';
                        if (!grouped[key]) grouped[key] = { supplier_name: name, products: [] };
                        grouped[key].products.push(p);
                      }
                      const searchQ = lowStockSearch.trim().toLowerCase();
                      return Object.entries(grouped)
                        .filter(([, g]) => !searchQ || g.supplier_name.toLowerCase().includes(searchQ))
                        .sort((a, b) => a[1].supplier_name.localeCompare(b[1].supplier_name))
                        .map(([key, group]) => (
                          <div key={key} className="border border-amber-200 rounded-xl mb-3 overflow-hidden">
                            <button
                              onClick={() => setExpandedPanelSupplier(expandedPanelSupplier === key ? null : key)}
                              className="w-full px-4 py-3 bg-amber-50 flex items-center justify-between hover:bg-amber-100 transition-colors text-left"
                            >
                              <div className="flex items-center gap-3">
                                <ShoppingCart className="w-4 h-4 text-amber-600" />
                                <span className="font-semibold text-gray-800">{group.supplier_name}</span>
                                <span className="bg-red-100 text-red-700 text-xs font-bold px-2 py-0.5 rounded-full">{group.products.length} producto{group.products.length !== 1 ? 's' : ''}</span>
                              </div>
                              {expandedPanelSupplier === key ? <ChevronDown className="w-4 h-4 text-amber-600" /> : <ChevronRight className="w-4 h-4 text-amber-600" />}
                            </button>
                            {expandedPanelSupplier === key && (
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="text-xs text-gray-500 uppercase bg-gray-50 border-t border-amber-100">
                                    <th className="text-left px-4 py-2 font-medium">Producto</th>
                                    <th className="text-right px-4 py-2 font-medium">Bodega</th>
                                    <th className="text-right px-4 py-2 font-medium">Exhibición</th>
                                    <th className="text-right px-4 py-2 font-medium">Total</th>
                                    <th className="text-right px-4 py-2 font-medium">Costo Unit.</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  {group.products.map((p: any) => {
                                    const total = p.stock_warehouse + p.stock_exhibition;
                                    return (
                                      <tr key={p.id} className={total === 0 ? 'bg-red-50' : ''}>
                                        <td className="px-4 py-2.5 font-medium text-gray-900">{p.name}</td>
                                        <td className="px-4 py-2.5 text-right text-gray-600">{p.stock_warehouse}</td>
                                        <td className="px-4 py-2.5 text-right text-gray-600">{p.stock_exhibition}</td>
                                        <td className={`px-4 py-2.5 text-right font-bold ${total === 0 ? 'text-red-600' : 'text-amber-700'}`}>{total}</td>
                                        <td className="px-4 py-2.5 text-right text-gray-600">{p.unit_cost > 0 ? `$${p.unit_cost.toFixed(2)}` : '—'}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            )}
                          </div>
                        ));
                    })()}
                  </div>
                )
              ) : (
                /* Price comparison tab */
                loadingPanelPrices ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                    <span className="ml-3 text-gray-500">Calculando precios...</span>
                  </div>
                ) : Object.keys(panelPrices).length === 0 ? (
                  <div className="text-center py-16">
                    <BarChart2 className="w-14 h-14 text-gray-300 mx-auto mb-4" />
                    <p className="text-gray-500 font-medium">Sin comparaciones disponibles</p>
                    <p className="text-gray-400 text-sm mt-1">Solo aparecen productos que han sido vendidos por 2 o mas proveedores distintos</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-5">
                      <strong>{Object.keys(panelPrices).length} producto(s)</strong> con precios de distintos proveedores. El precio mas barato aparece en verde.
                    </p>
                    <div className="space-y-3">
                      {Object.entries(panelPrices).map(([productName, entries]) => {
                        const minCost = Math.min(...entries.map((e: any) => e.unit_cost));
                        return (
                          <div key={productName} className="border border-gray-200 rounded-xl overflow-hidden">
                            <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-200">
                              <span className="font-semibold text-gray-900 text-sm">{productName}</span>
                            </div>
                            <div className="divide-y divide-gray-100">
                              {entries.map((entry: any, idx: number) => {
                                const isCheapest = entry.unit_cost === minCost;
                                return (
                                  <div key={idx} className={`px-4 py-3 flex items-center justify-between ${isCheapest ? 'bg-green-50' : ''}`}>
                                    <div className="flex items-center gap-2">
                                      {isCheapest && <span className="text-xs bg-green-600 text-white px-2 py-0.5 rounded-full font-bold">Mas barato</span>}
                                      <span className="text-sm font-medium text-gray-700">{entry.supplier_name}</span>
                                      {entry.entry_date && <span className="text-xs text-gray-400">{new Date(entry.entry_date).toLocaleDateString('es-EC')}</span>}
                                    </div>
                                    <div className="flex items-center gap-3">
                                      <span className={`text-base font-black ${isCheapest ? 'text-green-700' : 'text-gray-800'}`}>${entry.unit_cost.toFixed(4)}</span>
                                      {idx > 0 && (
                                        <span className="text-xs text-red-500">+${(entry.unit_cost - minCost).toFixed(4)} mas caro</span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {uploadModalOpen && selectedInvoice && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-gray-900">Subir Archivos de Factura</h3>
              <button onClick={closeUploadModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="mb-4 p-3 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-700"><strong>Factura:</strong> {selectedInvoice.invoice_number}</p>
              <p className="text-sm text-gray-700"><strong>Producto:</strong> {selectedInvoice.product_name}</p>
              <p className="text-sm text-gray-700"><strong>Proveedor:</strong> {selectedInvoice.supplier}</p>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Archivo XML de Factura Electrónica</label>
                <div className="flex items-center space-x-4">
                  <label className="flex items-center space-x-2 px-4 py-2 bg-green-50 border border-green-300 rounded-lg cursor-pointer hover:bg-green-100 transition-colors">
                    <Upload className="w-5 h-5 text-green-600" />
                    <span className="text-sm text-green-700">
                      {xmlFile ? xmlFile.name : selectedInvoice.invoice_xml_url ? 'Reemplazar XML' : 'Subir XML'}
                    </span>
                    <input type="file" accept=".xml,application/xml,text/xml" onChange={(e) => setXmlFile(e.target.files?.[0] || null)} className="hidden" />
                  </label>
                  {xmlFile && (
                    <button onClick={() => setXmlFile(null)} className="text-sm text-red-600 hover:text-red-800">Eliminar</button>
                  )}
                </div>
                {selectedInvoice.invoice_xml_url && !xmlFile && <p className="text-xs text-green-600 mt-1">Ya tiene archivo XML</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Archivo PDF de Factura (RIDE)</label>
                <div className="flex items-center space-x-4">
                  <label className="flex items-center space-x-2 px-4 py-2 bg-red-50 border border-red-300 rounded-lg cursor-pointer hover:bg-red-100 transition-colors">
                    <Upload className="w-5 h-5 text-red-600" />
                    <span className="text-sm text-red-700">
                      {pdfFile ? pdfFile.name : selectedInvoice.invoice_pdf_url ? 'Reemplazar PDF' : 'Subir PDF'}
                    </span>
                    <input type="file" accept=".pdf,application/pdf" onChange={(e) => setPdfFile(e.target.files?.[0] || null)} className="hidden" />
                  </label>
                  {pdfFile && (
                    <button onClick={() => setPdfFile(null)} className="text-sm text-red-600 hover:text-red-800">Eliminar</button>
                  )}
                </div>
                {selectedInvoice.invoice_pdf_url && !pdfFile && <p className="text-xs text-red-600 mt-1">Ya tiene archivo PDF</p>}
              </div>
            </div>

            <div className="flex justify-end space-x-3">
              <button onClick={closeUploadModal} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50">
                Cancelar
              </button>
              <button
                onClick={handleUploadFiles}
                disabled={uploading || (!xmlFile && !pdfFile)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {uploading ? 'Subiendo...' : 'Guardar Archivos'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editModalOpen && editingInvoice && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-gray-900">Editar Factura de Proveedor</h3>
              <button onClick={closeEditModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Nombre del Producto *</label>
                <input
                  type="text"
                  value={editForm.product_name}
                  onChange={(e) => setEditForm({ ...editForm, product_name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Nombre del producto"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Proveedor *</label>
                <input
                  type="text"
                  value={editForm.supplier}
                  onChange={(e) => setEditForm({ ...editForm, supplier: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Nombre del proveedor"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Número de Factura *</label>
                <input
                  type="text"
                  value={editForm.invoice_number}
                  onChange={(e) => setEditForm({ ...editForm, invoice_number: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="001-001-000123"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Valor de Factura * (Total)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editForm.invoice_value}
                  onChange={(e) => setEditForm({ ...editForm, invoice_value: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-3">
              <button onClick={closeEditModal} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50">
                Cancelar
              </button>
              <button
                onClick={handleUpdateInvoice}
                className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700"
              >
                Guardar Cambios
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedImage && (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4" onClick={() => setSelectedImage(null)}>
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={selectedImage} alt="Factura" className="max-w-full max-h-[90vh] object-contain rounded-lg" />
            <button onClick={() => setSelectedImage(null)} className="absolute top-4 right-4 bg-white rounded-full p-2 shadow-lg hover:bg-gray-100">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {payModalOpen && payingGroup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center p-6 border-b border-gray-200">
              <div>
                <h3 className="text-xl font-bold text-gray-900">Registrar Pago</h3>
                <p className="text-sm text-gray-500 mt-0.5">{payingGroup.supplier} &bull; {payingGroup.invoice_number}</p>
              </div>
              <button onClick={() => { setPayModalOpen(false); setPayingGroup(null); }} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-gray-50 rounded-lg p-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-gray-500">Total factura</span>
                  <p className="font-bold text-gray-900 text-lg">${payingGroup.total_value.toFixed(2)}</p>
                </div>
                <div>
                  <span className="text-gray-500">Productos</span>
                  <p className="font-medium text-gray-700">{payingGroup.entries.length}</p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Método de Pago *</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: 'cash', label: 'Efectivo', icon: Banknote },
                    { value: 'transfer', label: 'Transferencia', icon: ArrowLeftRight },
                    { value: 'check', label: 'Cheque', icon: CheckSquare },
                    { value: 'credit', label: 'Crédito', icon: CreditCard },
                    { value: 'card', label: 'Tarjeta', icon: CreditCard },
                  ].map(({ value, label, icon: Icon }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setPayForm(p => ({ ...p, payment_method: value }))}
                      className={`flex flex-col items-center gap-1 p-3 rounded-lg border-2 transition-all text-sm font-medium ${payForm.payment_method === value ? 'border-green-500 bg-green-50 text-green-700' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}
                    >
                      <Icon className="w-5 h-5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {(payForm.payment_method === 'check' || payForm.payment_method === 'transfer') && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Banco</label>
                    <input
                      type="text"
                      value={payForm.bank_name}
                      onChange={(e) => setPayForm(p => ({ ...p, bank_name: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 text-sm"
                      placeholder="Nombre del banco"
                    />
                  </div>
                  {payForm.payment_method === 'check' && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">No. Cheque</label>
                      <input
                        type="text"
                        value={payForm.check_number}
                        onChange={(e) => setPayForm(p => ({ ...p, check_number: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 text-sm"
                        placeholder="Número de cheque"
                      />
                    </div>
                  )}
                </div>
              )}

              {payForm.payment_method === 'credit' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Plazo (días)</label>
                  <input
                    type="number"
                    value={payForm.credit_days}
                    onChange={(e) => setPayForm(p => ({ ...p, credit_days: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 text-sm"
                    placeholder="Ej: 30"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Monto a Pagar *</label>
                  <input
                    type="number"
                    step="0.01"
                    value={payForm.amount}
                    onChange={(e) => setPayForm(p => ({ ...p, amount: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 text-sm font-semibold"
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Fecha de Pago *</label>
                  <input
                    type="date"
                    value={payForm.payment_date}
                    onChange={(e) => setPayForm(p => ({ ...p, payment_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notas</label>
                <textarea
                  value={payForm.notes}
                  onChange={(e) => setPayForm(p => ({ ...p, notes: e.target.value }))}
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 text-sm"
                  placeholder="Notas opcionales..."
                />
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                Este pago se registrará en Egresos bajo la categoría Compras.
              </div>
            </div>

            <div className="p-6 border-t border-gray-200 flex justify-end gap-3">
              <button onClick={() => { setPayModalOpen(false); setPayingGroup(null); }} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">
                Cancelar
              </button>
              <button
                onClick={handlePay}
                disabled={paying}
                className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 font-semibold text-sm flex items-center gap-2"
              >
                {paying ? (
                  <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div> Procesando...</>
                ) : (
                  <><DollarSign className="w-4 h-4" /> Confirmar Pago</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {groupEditOpen && editingGroup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-gray-200">
              <div>
                <h3 className="text-xl font-bold text-gray-900">Editar Factura</h3>
                <p className="text-sm text-gray-500 mt-0.5">{editingGroup.supplier} &bull; {editingGroup.invoice_number} &bull; {formatDate(editingGroup.entry_date)}</p>
                {(() => {
                  const conPvCount = editingGroup.entries.filter(e => parseFloat(entryEditForms[e.id]?.price_pv || e.price_pv?.toString() || '0') > 0).length;
                  const sinPvCount = editingGroup.entries.length - conPvCount;
                  return (
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
                        {conPvCount} con PV
                      </span>
                      {sinPvCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                          {sinPvCount} sin PV
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div className="flex items-center gap-2">
                {editingGroup.entries.length > 1 && (
                  <button
                    onClick={openBatchCostModal}
                    className="inline-flex items-center gap-2 px-3 py-1.5 bg-teal-600 text-white rounded-lg hover:bg-teal-700 text-sm font-semibold"
                    title="Calcular costo promedio y PV para todos los productos de esta factura"
                  >
                    <Calculator className="w-4 h-4" /> Calcular PV por Lote
                  </button>
                )}
                <button onClick={() => { setGroupEditOpen(false); setEditingGroup(null); }} className="text-gray-400 hover:text-gray-600">
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              <p className="text-sm text-gray-600 mb-4">Haz clic en un producto para ver y editar sus precios, IVA y márgenes de ganancia.</p>

              {/* Invoice profitability summary */}
              {(() => {
                const paidRows = editingGroup.entries.filter(e => parseFloat(e.invoice_value?.toString() || '0') > 0.01);
                if (paidRows.length === 0) return null;
                let totalCost = 0;
                let totalRevPv = 0;
                let totalRevPvSta = 0;
                let totalUnitsAll = 0;
                let rowsWithPv = 0;
                for (const e of paidRows) {
                  const f = entryEditForms[e.id] || {};
                  const boxes = parseFloat(f.boxes_or_packs || e.boxes_or_packs?.toString() || '1') || 1;
                  const upb = parseFloat(f.units_per_box || e.units_per_box?.toString() || '1') || 1;
                  const units = boxes * upb;
                  const invVal = parseFloat(f.invoice_value || e.invoice_value?.toString() || '0');
                  const pv = parseFloat(f.price_pv || e.price_pv?.toString() || '0');
                  const pvSta = parseFloat(f.price_pv_sta || e.price_pv_sta?.toString() || '0') || pv;
                  totalCost += invVal;
                  totalRevPv += pv * units;
                  totalRevPvSta += pvSta * units;
                  totalUnitsAll += units;
                  if (pv > 0) rowsWithPv++;
                }
                const marginPv = totalCost > 0 ? ((totalRevPv - totalCost) / totalCost) * 100 : 0;
                const marginPvSta = totalCost > 0 ? ((totalRevPvSta - totalCost) / totalCost) * 100 : 0;
                const utilidadNeta = totalRevPvSta - totalCost;
                const savedCount = savedEntries.size;
                const totalEditable = editingGroup.entries.filter(e => parseFloat(e.invoice_value?.toString() || '0') > 0.01).length;
                return (
                  <div className="bg-white border border-gray-200 rounded-xl p-4 mb-2">
                    <div className="flex items-center gap-2 mb-3">
                      <TrendingUp className="w-4 h-4 text-blue-600" />
                      <span className="text-sm font-bold text-gray-800">Rentabilidad de esta Factura</span>
                      <span className="ml-auto text-xs text-gray-500">
                        {savedCount}/{totalEditable} guardados
                        {savedCount === totalEditable && totalEditable > 0 && (
                          <span className="ml-2 inline-flex items-center gap-1 text-emerald-600 font-semibold">
                            <CheckCircle className="w-3 h-3" /> Completa
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                      <div className="bg-gray-50 rounded-lg p-2.5">
                        <p className="text-xs text-gray-500 mb-0.5">Costo total</p>
                        <p className="font-bold text-gray-900">${totalCost.toFixed(2)}</p>
                        <p className="text-xs text-gray-400">{totalUnitsAll} uds</p>
                      </div>
                      <div className={`rounded-lg p-2.5 ${rowsWithPv > 0 ? 'bg-blue-50' : 'bg-gray-50'}`}>
                        <p className="text-xs text-gray-500 mb-0.5">Ingreso potencial (PV)</p>
                        <p className={`font-bold ${rowsWithPv > 0 ? 'text-blue-700' : 'text-gray-400'}`}>
                          {rowsWithPv > 0 ? `$${totalRevPv.toFixed(2)}` : 'Sin precios'}
                        </p>
                        {rowsWithPv > 0 && totalCost > 0 && (
                          <p className={`text-xs font-semibold ${marginPv >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {marginPv >= 0 ? '+' : ''}{marginPv.toFixed(1)}% margen
                          </p>
                        )}
                      </div>
                      <div className={`rounded-lg p-2.5 ${rowsWithPv > 0 ? 'bg-green-50' : 'bg-gray-50'}`}>
                        <p className="text-xs text-gray-500 mb-0.5">Ingreso potencial (PV.STA)</p>
                        <p className={`font-bold ${rowsWithPv > 0 ? 'text-green-700' : 'text-gray-400'}`}>
                          {rowsWithPv > 0 ? `$${totalRevPvSta.toFixed(2)}` : 'Sin precios'}
                        </p>
                        {rowsWithPv > 0 && totalCost > 0 && (
                          <p className={`text-xs font-semibold ${marginPvSta >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {marginPvSta >= 0 ? '+' : ''}{marginPvSta.toFixed(1)}% margen
                          </p>
                        )}
                      </div>
                      <div className={`rounded-lg p-2.5 ${utilidadNeta > 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
                        <p className="text-xs text-gray-500 mb-0.5">Utilidad neta (PV.STA)</p>
                        <p className={`font-bold text-lg ${utilidadNeta > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {rowsWithPv > 0 ? `$${utilidadNeta.toFixed(2)}` : '—'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {(detectedPromos.length > 0 || unmatchedFreeEntries.length > 0) && (
                <div className="bg-amber-50 border-2 border-amber-400 rounded-xl overflow-hidden mb-4">
                  <div className="bg-amber-400 px-4 py-2 flex items-center gap-2">
                    <Gift className="w-4 h-4 text-white" />
                    <span className="text-white font-bold text-sm">
                      {detectedPromos.length + unmatchedFreeEntries.length === 1
                        ? '1 Promocion Detectada'
                        : `${detectedPromos.length + unmatchedFreeEntries.length} Promociones Detectadas`}
                    </span>
                    {autoApplyingPromos && (
                      <span className="ml-auto text-white text-xs animate-pulse">Aplicando automaticamente...</span>
                    )}
                  </div>
                  <div className="p-4 space-y-4">
                    {detectedPromos.map((promo, idx) => {
                      const ahorroPorUnidad = promo.costSinPromo - promo.costConPromo;
                      const gananciaActualSinPromo = promo.currentPricePv - promo.costSinPromo;
                      const gananciaActualConPromo = promo.currentPricePv - promo.costConPromo;
                      const gananciaPct = promo.costConPromo > 0 ? ((gananciaActualConPromo / promo.costConPromo) * 100) : 0;
                      return (
                        <div key={idx} className={`${idx > 0 ? 'border-t border-amber-200 pt-4' : ''}`}>
                          <div className="flex items-center gap-2 mb-3">
                            <p className="font-bold text-gray-900 text-sm flex-1">{promo.paidEntry.product_name}</p>
                            {promo.autoApplied && (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full bg-green-100 text-green-700 border border-green-300">
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7"/></svg>
                                Aplicado automaticamente
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-3 gap-2 mb-3">
                            <div className="bg-white border border-gray-200 rounded-lg p-2 text-center">
                              <p className="text-xs text-gray-500 font-medium">Unidades Facturadas</p>
                              <p className="text-lg font-bold text-gray-800">{promo.paidUnits}</p>
                              <p className="text-xs text-gray-400">${promo.paidValue.toFixed(2)} pagados</p>
                            </div>
                            <div className="bg-amber-100 border border-amber-300 rounded-lg p-2 text-center">
                              <p className="text-xs text-amber-700 font-medium">Unidades Promo</p>
                              <p className="text-lg font-bold text-amber-700">+{promo.freeUnits}</p>
                              <p className="text-xs text-amber-500">$0.00 gratis</p>
                            </div>
                            <div className="bg-green-50 border border-green-200 rounded-lg p-2 text-center">
                              <p className="text-xs text-green-600 font-medium">Total en Stock</p>
                              <p className="text-lg font-bold text-green-700">{promo.paidUnits + promo.freeUnits}</p>
                              <p className="text-xs text-green-500">unidades</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 mb-3">
                            <div className="bg-red-50 border border-red-200 rounded-lg p-2 text-center">
                              <p className="text-xs text-red-600 font-medium">Costo SIN Promo</p>
                              <p className="text-xl font-bold text-red-700">${promo.costSinPromo.toFixed(4)}</p>
                              <p className="text-xs text-red-400">por unidad</p>
                            </div>
                            <div className="bg-green-50 border border-green-200 rounded-lg p-2 text-center">
                              <p className="text-xs text-green-600 font-medium">Costo CON Promo</p>
                              <p className="text-xl font-bold text-green-700">${promo.costConPromo.toFixed(4)}</p>
                              <p className="text-xs text-green-400">por unidad</p>
                            </div>
                          </div>

                          {promo.currentPricePv > 0 && (
                            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                              <p className="text-xs text-blue-700 font-bold mb-2">PV actual: ${promo.currentPricePv.toFixed(2)}</p>
                              <div className="grid grid-cols-2 gap-2">
                                <div className="text-center">
                                  <p className="text-xs text-gray-500">Ganancia sin promo</p>
                                  <p className={`font-bold text-sm ${gananciaActualSinPromo >= 0 ? 'text-gray-700' : 'text-red-600'}`}>
                                    ${gananciaActualSinPromo.toFixed(4)}/ud
                                  </p>
                                </div>
                                <div className="text-center">
                                  <p className="text-xs text-blue-500 font-medium">Ganancia con promo</p>
                                  <p className={`font-bold text-sm ${gananciaActualConPromo >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                                    ${gananciaActualConPromo.toFixed(4)}/ud ({gananciaPct.toFixed(1)}%)
                                  </p>
                                </div>
                              </div>
                              {ahorroPorUnidad > 0 && (
                                <div className="mt-2 pt-2 border-t border-blue-200 text-center">
                                  <p className="text-xs text-green-700 font-bold">
                                    Ahorro ${ahorroPorUnidad.toFixed(4)}/ud · Total: ${(ahorroPorUnidad * (promo.paidUnits + promo.freeUnits)).toFixed(2)}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}

                          {!promo.autoApplied && (
                            <div className="mt-3 flex justify-end">
                              <button
                                onClick={async () => {
                                  await openPromoModal(promo.paidEntry, entryEditForms[promo.paidEntry.id] || {});
                                  setPromoUnits(promo.freeUnits.toString());
                                  setPromoInvoiceUnits(promo.paidUnits.toString());
                                }}
                                className="inline-flex items-center gap-2 px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600 font-semibold text-sm"
                              >
                                <Gift className="w-4 h-4" /> Aplicar al Stock
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Unmatched free entries — distribute to other products */}
                    {unmatchedFreeEntries.map((ufe, uidx) => (
                      <div key={`ufe-${uidx}`} className={`${(uidx > 0 || detectedPromos.length > 0) ? 'border-t border-amber-200 pt-4' : ''}`}>
                        <div className="flex items-center gap-2 mb-2">
                          <div className="w-2 h-2 rounded-full bg-orange-400 flex-shrink-0" />
                          <p className="font-bold text-gray-900 text-sm flex-1">
                            {ufe.freeEntry.product_name}
                            <span className="ml-2 text-xs font-normal text-orange-600">({ufe.freeUnits} uds gratis — producto diferente)</span>
                          </p>
                          {ufe.applied && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full bg-green-100 text-green-700 border border-green-300">
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7"/></svg>
                              Aplicado
                            </span>
                          )}
                        </div>

                        {!ufe.applied && (
                          <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 space-y-2">
                            <p className="text-xs text-orange-700 font-semibold">Distribuir {ufe.freeUnits} unidades a los productos de esta factura:</p>
                            {ufe.distribution.map((dist, di) => (
                              <div key={di} className="flex items-center gap-2">
                                <span className="text-xs text-gray-700 flex-1 truncate">{dist.productName}</span>
                                <input
                                  type="number"
                                  min="0"
                                  placeholder="0 uds"
                                  value={dist.units}
                                  onChange={e => {
                                    setUnmatchedFreeEntries(prev => prev.map((u, ui) => {
                                      if (ui !== uidx) return u;
                                      const newDist = u.distribution.map((d, ddi) =>
                                        ddi === di ? { ...d, units: e.target.value } : d
                                      );
                                      return { ...u, distribution: newDist };
                                    }));
                                  }}
                                  className="w-20 text-xs border border-gray-300 rounded px-2 py-1 text-center"
                                />
                              </div>
                            ))}
                            <div className="flex justify-between items-center pt-1">
                              <span className="text-xs text-gray-500">
                                Asignadas: {ufe.distribution.reduce((s, d) => s + (parseFloat(d.units) || 0), 0)} / {ufe.freeUnits}
                              </span>
                              <button
                                disabled={ufe.distribution.reduce((s, d) => s + (parseFloat(d.units) || 0), 0) === 0}
                                onClick={async () => {
                                  let allOk = true;
                                  for (const dist of ufe.distribution) {
                                    const units = parseFloat(dist.units) || 0;
                                    if (units <= 0 || !dist.productId) continue;
                                    const ok = await applyUnmatchedFreeToProduct(ufe.freeEntry, dist.productId, dist.productName, units);
                                    if (!ok) allOk = false;
                                  }
                                  if (allOk) {
                                    setUnmatchedFreeEntries(prev => prev.map((u, ui) =>
                                      ui === uidx ? { ...u, applied: true } : u
                                    ));
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-white text-xs font-bold rounded-lg transition-colors"
                              >
                                <Gift className="w-3.5 h-3.5" /> Aplicar Distribucion
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {editingGroup.entries.map((entry) => {
                const form = entryEditForms[entry.id] || {};
                const isExpanded = expandedEntry === entry.id;
                const boxes = parseFloat(form.boxes_or_packs || '1') || 1;
                const unitsPerBox = parseFloat(form.units_per_box || '1') || 1;
                const promoUnits = parseFloat(form.promo_units || '0') || 0;
                const totalUnits = boxes * unitsPerBox + promoUnits;
                const invoiceVal = parseFloat(form.invoice_value || '0') || 0;
                const cost = totalUnits > 0 && invoiceVal > 0 ? invoiceVal / totalUnits : (parseFloat(form.unit_cost) || 0);
                const costPerBox = unitsPerBox > 0 ? cost * unitsPerBox : 0;
                const pv = parseFloat(form.price_pv) || 0;
                const pvWholesale = parseFloat(form.price_wholesale) || 0;
                const pvSpecial = parseFloat(form.price_special) || 0;
                const pvBox = parseFloat(form.price_box) || 0;
                const ivaRate = parseFloat(form.iva_percentage) || 0;
                const profitPerUnit = pv - cost;
                const profitPct = cost > 0 ? ((profitPerUnit / cost) * 100) : 0;
                const wholesaleProfitPerUnit = pvWholesale - cost;
                const wholesaleProfitPct = cost > 0 ? ((wholesaleProfitPerUnit / cost) * 100) : 0;
                const specialProfitPerUnit = pvSpecial - cost;
                const specialProfitPct = cost > 0 ? ((specialProfitPerUnit / cost) * 100) : 0;
                const pvWholesalePerBox = pvWholesale * unitsPerBox;
                const pvSpecialPerBox = pvSpecial * unitsPerBox;
                const boxProfit = pvBox - costPerBox;
                const boxProfitPct = costPerBox > 0 ? ((boxProfit / costPerBox) * 100) : 0;
                const totalProfit = profitPerUnit * totalUnits;
                const pvWithIva = pv * (1 + ivaRate / 100);

                const isSaved = savedEntries.has(entry.id);
                return (
                  <div
                    key={entry.id}
                    ref={el => { entryRowRefs.current[entry.id] = el; }}
                    className={`border-2 rounded-lg overflow-hidden ${isSaved ? 'border-emerald-400 bg-emerald-50/30' : pv > 0 ? 'border-green-300' : 'border-red-300'}`}
                  >
                    {(() => {
                      const combinedSegments = parseCombinedProductName(entry.product_name);
                      return combinedSegments ? (
                        <div className="w-full p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 flex-1 min-w-0">
                              <Package className="w-5 h-5 text-orange-400 flex-shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-gray-900 truncate">{entry.product_name}</span>
                                  <span className="inline-flex items-center gap-1 bg-orange-100 text-orange-700 text-xs font-bold px-2 py-0.5 rounded-full">
                                    {combinedSegments.length} productos combinados
                                  </span>
                                  {pv > 0 ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700 border border-green-300">
                                      <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
                                      PV ${pv.toFixed(2)}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-300">
                                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                                      Sin PV
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-gray-500 mt-0.5">
                                  Costo: ${cost.toFixed(2)} &bull; {boxes} cajas &times; {unitsPerBox} uds = <strong>{totalUnits} uds</strong> &bull; Total: ${invoiceVal.toFixed(2)}
                                </div>
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {combinedSegments.map((seg, si) => (
                                    <span key={si} className="bg-blue-50 border border-blue-200 text-blue-700 text-xs px-2 py-0.5 rounded-full font-medium">
                                      {seg.qty}x {seg.resolvedName}{seg.price > 0 ? ` $${seg.price.toFixed(2)}` : ''}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openSplitModal(entry)}
                              className="flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold rounded-lg transition-colors"
                            >
                              <BarChart2 className="w-3.5 h-3.5" />
                              Separar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const newExpanded = isExpanded ? null : entry.id;
                            setExpandedEntry(newExpanded);
                            // Auto-search when expanding a product without PV so suggestions show immediately
                            if (newExpanded && pv === 0) {
                              const searchName = entry.product_name || '';
                              if (searchName.length >= 2) {
                                searchProductsForEntry(entry.id, searchName);
                              }
                            }
                          }}
                          className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors text-left"
                        >
                          <div className="flex items-center gap-3">
                            {isSaved ? (
                              <CheckCircle className="w-5 h-5 text-emerald-500 flex-shrink-0" />
                            ) : (
                              <Package className="w-5 h-5 text-gray-400 flex-shrink-0" />
                            )}
                            <div>
                              <div className="font-medium text-gray-900">{entry.product_name}</div>
                              <div className="text-xs text-gray-500">
                                Costo: ${cost.toFixed(2)} &bull; PV: ${pv.toFixed(2)} &bull; {boxes} cajas &times; {unitsPerBox} uds = <strong>{totalUnits} uds</strong> &bull; Total: ${invoiceVal.toFixed(2)}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {isSaved && (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-300">
                                <CheckCircle className="w-3 h-3" />
                                Guardado
                              </span>
                            )}
                            {pv > 0 ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full bg-green-100 text-green-700 border border-green-300">
                                <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
                                PV ${pv.toFixed(2)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full bg-red-100 text-red-700 border border-red-300 animate-pulse">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                                Sin PV
                              </span>
                            )}
                            {pv > 0 && profitPct > 0 && (
                              <span className={`text-xs font-semibold px-2 py-1 rounded-full ${profitPct >= 20 ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                +{profitPct.toFixed(1)}%
                              </span>
                            )}
                            {form._autoResolved === 'internet' && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-full bg-sky-100 text-sky-700 border border-sky-300" title="Producto nuevo encontrado en internet — PV calculado con 15% ganancia">
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9"/></svg>
                                Nuevo+Internet
                              </span>
                            )}
                            {form._autoResolved === 'needsManual' && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-full bg-orange-100 text-orange-700 border border-orange-300 animate-pulse" title="Producto nuevo no encontrado en internet — revisar manualmente">
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                                Revisar
                              </span>
                            )}
                            {isExpanded ? <ChevronDown className="w-5 h-5 text-gray-400" /> : <ChevronRight className="w-5 h-5 text-gray-400" />}
                          </div>
                        </button>
                      );
                    })()}

                    {isExpanded && (
                      <div className="border-t border-gray-100 p-4 bg-gray-50 space-y-4">

                        {/* ── Auto-resolve notice ── */}
                        {form._autoResolved === 'internet' && (
                          <div className="flex items-start gap-2 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 text-xs text-sky-800">
                            <svg className="w-4 h-4 flex-shrink-0 mt-0.5 text-sky-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9"/></svg>
                            <span><strong>Producto nuevo encontrado en internet.</strong> Codigo de barras asignado. PV calculado automaticamente con +15% sobre costo (al por mayor +10%). Puedes ajustar los precios antes de guardar.</span>
                          </div>
                        )}
                        {form._autoResolved === 'needsManual' && (
                          <div className="flex items-start gap-2 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 text-xs text-orange-800">
                            <svg className="w-4 h-4 flex-shrink-0 mt-0.5 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                            <span><strong>Producto nuevo no encontrado en internet.</strong> PV calculado con +15% sobre costo. Asigna el codigo de barras manualmente con la lupa o escaneando.</span>
                          </div>
                        )}

                        {/* ── Vincular con producto del inventario ── */}
                        {(() => {
                          const ps = entryProductSearch[entry.id] || { query: '', results: [], open: false, loading: false };
                          const isLinked = !!form._linked_product_id;
                          return (
                            <div className={`rounded-xl border-2 p-3 ${isLinked ? 'bg-green-50 border-green-300' : 'bg-blue-50 border-blue-300'}`}>
                              <div className="flex items-center gap-2 mb-2">
                                <Search className="w-4 h-4 text-blue-600 flex-shrink-0" />
                                <span className="text-xs font-bold text-blue-700">Vincular con producto existente del inventario</span>
                                {isLinked && (
                                  <span className="ml-auto inline-flex items-center gap-1 text-xs bg-green-600 text-white font-semibold px-2 py-0.5 rounded-full">
                                    Vinculado — no crea producto nuevo
                                  </span>
                                )}
                              </div>
                              <div className="relative">
                                <input
                                  type="text"
                                  value={ps.query}
                                  onChange={(e) => searchProductsForEntry(entry.id, e.target.value)}
                                  onFocus={() => {
                                    if ((ps.query || '').length >= 2)
                                      setEntryProductSearch(prev => ({ ...prev, [entry.id]: { ...prev[entry.id], open: true } }));
                                  }}
                                  onBlur={() => setTimeout(() => setEntryProductSearch(prev => ({ ...prev, [entry.id]: { ...prev[entry.id], open: false } })), 150)}
                                  placeholder="Buscar por nombre o código de barras..."
                                  className="w-full px-3 py-2 border-2 border-blue-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                                />
                                {ps.loading && (
                                  <div className="absolute right-3 top-2.5">
                                    <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                                  </div>
                                )}
                                {ps.open && ps.results.length > 0 && (
                                  <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border-2 border-blue-200 rounded-xl shadow-2xl max-h-52 overflow-y-auto">
                                    {ps.results.map((prod: any) => (
                                      <button
                                        key={prod.id}
                                        type="button"
                                        onMouseDown={() => linkProductToEntry(entry.id, prod)}
                                        className="w-full text-left px-3 py-2.5 hover:bg-blue-50 transition-colors border-b border-gray-100 last:border-0"
                                      >
                                        <div className="font-semibold text-gray-900 text-sm">{prod.name}</div>
                                        <div className="flex flex-wrap gap-3 mt-0.5 text-xs text-gray-500">
                                          <span>PV: <strong className="text-blue-700">${Number(prod.price_pv || 0).toFixed(2)}</strong></span>
                                          {Number(prod.price_box || 0) > 0 && <span>Caja: <strong className="text-teal-700">${Number(prod.price_box).toFixed(2)}</strong></span>}
                                          {prod.barcode && <span className="font-mono text-gray-400">{prod.barcode}</span>}
                                          <span>Stock: <strong>{Number(prod.stock_warehouse || 0) + Number(prod.stock_exhibition || 0)}</strong> uds</span>
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                )}
                                {ps.open && !ps.loading && ps.results.length === 0 && (ps.query || '').length >= 2 && (
                                  <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border-2 border-gray-200 rounded-xl shadow-xl px-3 py-3 text-sm text-gray-500 text-center">
                                    Sin resultados — al guardar se creará un nuevo producto
                                  </div>
                                )}
                              </div>
                              {isLinked && (
                                <>
                                  {/* Conversion factor for unit mismatches (e.g. supplier kg → inventory lbs) */}
                                  <div className="mt-2 p-2 bg-white border border-green-200 rounded-lg space-y-1.5">
                                    <p className="text-xs font-semibold text-gray-700">Conversión de unidades</p>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-xs text-gray-500">1 unidad proveedor =</span>
                                      <input
                                        type="number"
                                        min="0.0001"
                                        step="0.01"
                                        value={form._conversion_factor && form._conversion_factor !== 1 ? form._conversion_factor : ''}
                                        placeholder="1"
                                        onChange={(e) => {
                                          const val = parseFloat(e.target.value) || 1;
                                          const sriQty = parseFloat(form.boxes_or_packs || '1') || 1;
                                          const converted = parseFloat((sriQty * val).toFixed(4));
                                          setEntryEditForms(prev => ({ ...prev, [entry.id]: { ...prev[entry.id], _conversion_factor: val, total_units: converted.toString() } }));
                                        }}
                                        className="w-20 text-xs text-center border border-gray-300 rounded px-2 py-1 focus:ring-2 focus:ring-green-400"
                                      />
                                      <span className="text-xs text-gray-500">uds. inventario</span>
                                      {form._conversion_factor && form._conversion_factor !== 1 && (
                                        <span className="text-xs font-bold text-blue-600">
                                          {form.boxes_or_packs} × {form._conversion_factor} = {parseFloat((parseFloat(form.boxes_or_packs || '1') * form._conversion_factor).toFixed(4))} uds.
                                        </span>
                                      )}
                                    </div>
                                    <input
                                      type="text"
                                      value={form._conversion_note || ''}
                                      placeholder="Nota opcional: ej. 2.27 kg = 5 lbs"
                                      onChange={(e) => setEntryEditForms(prev => ({ ...prev, [entry.id]: { ...prev[entry.id], _conversion_note: e.target.value } }))}
                                      className="w-full text-xs border border-gray-200 rounded px-2 py-1 text-gray-600 focus:ring-1 focus:ring-green-400"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEntryEditForms(prev => {
                                        const f = { ...prev[entry.id] };
                                        delete f._linked_product_id;
                                        delete f._conversion_factor;
                                        delete f._conversion_note;
                                        return { ...prev, [entry.id]: f };
                                      });
                                      setEntryProductSearch(prev => ({ ...prev, [entry.id]: { query: '', results: [], open: false, loading: false } }));
                                    }}
                                    className="mt-1 text-xs text-red-500 hover:text-red-700 underline"
                                  >
                                    Desvincular (se creará producto nuevo al guardar)
                                  </button>
                                </>
                              )}
                            </div>
                          );
                        })()}

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">Nombre del Producto</label>
                            <input type="text" value={form.product_name || ''} onChange={(e) => setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], product_name: e.target.value } }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">No. Factura</label>
                            <input type="text" value={form.invoice_number || ''} onChange={(e) => setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], invoice_number: e.target.value } }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1 flex items-center gap-1">
                              Código de Barras
                              {form.barcode && <span className="ml-1 text-xs text-gray-400">(actual)</span>}
                            </label>
                            <div className="flex gap-1">
                              <input
                                type="text"
                                value={form.barcode || ''}
                                onChange={(e) => setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], barcode: e.target.value } }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 font-mono"
                                placeholder="Sin código de barras"
                              />
                              <button
                                type="button"
                                title="Buscar código de barras en internet"
                                disabled={barcodeLookupLoading === entry.id}
                                onClick={async () => {
                                  setBarcodeLookupLoading(entry.id);
                                  setBarcodeLookupCandidates(null);
                                  try {
                                    const { data, error } = await supabase.functions.invoke('lookup-barcode', {
                                      body: { productName: form.product_name || entry.product_name },
                                    });
                                    if (!error && data?.candidates?.length > 0) {
                                      if (data.candidates.length === 1) {
                                        setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], barcode: data.candidates[0].barcode } }));
                                      } else {
                                        setBarcodeLookupCandidates({ entryId: entry.id, candidates: data.candidates });
                                      }
                                    } else {
                                      alert('No se encontró código de barras para este producto en internet.');
                                    }
                                  } catch {
                                    alert('Error al buscar el código de barras.');
                                  } finally {
                                    setBarcodeLookupLoading(null);
                                  }
                                }}
                                className="flex-shrink-0 px-2 py-2 bg-sky-100 hover:bg-sky-200 border border-sky-300 rounded-lg text-sky-700 transition-colors disabled:opacity-50"
                              >
                                {barcodeLookupLoading === entry.id ? (
                                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                                ) : (
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 0 5 11a6 6 0 0 0 12 0z"/></svg>
                                )}
                              </button>
                            </div>
                            {barcodeLookupCandidates?.entryId === entry.id && (
                              <div className="mt-1 border border-sky-200 rounded-lg bg-sky-50 overflow-hidden">
                                <p className="text-xs text-sky-700 font-semibold px-2 pt-1.5 pb-1">Selecciona el codigo correcto:</p>
                                {barcodeLookupCandidates.candidates.map(c => (
                                  <button
                                    key={c.barcode}
                                    type="button"
                                    onClick={() => {
                                      setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], barcode: c.barcode } }));
                                      setBarcodeLookupCandidates(null);
                                    }}
                                    className="w-full text-left px-2 py-1.5 hover:bg-sky-100 border-t border-sky-100 text-xs"
                                  >
                                    <span className="font-mono font-bold text-sky-800">{c.barcode}</span>
                                    {c.name && <span className="ml-2 text-gray-600">{c.name}</span>}
                                    {c.brand && <span className="ml-1 text-gray-400">· {c.brand}</span>}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => setBarcodeLookupCandidates(null)}
                                  className="w-full text-center text-xs text-gray-400 py-1.5 hover:bg-gray-50 border-t border-sky-100"
                                >Cancelar</button>
                              </div>
                            )}
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">
                              SKU
                              {form.sku && <span className="ml-1 text-xs text-gray-400">(actual)</span>}
                            </label>
                            <input
                              type="text"
                              value={form.sku || ''}
                              onChange={(e) => setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], sku: e.target.value } }))}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 font-mono"
                              placeholder="Sin SKU"
                            />
                          </div>
                        </div>

                        {/* Expiration date */}
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Fecha de Caducidad</label>
                          <input
                            type="date"
                            value={form.expiration_date || ''}
                            onChange={(e) => setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], expiration_date: e.target.value } }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                          />
                        </div>

                        {/* Pack multiplier toggle — shown when name has X-pattern */}
                        {form._detectedMultiplier && (
                          <div className="flex items-start gap-3 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2.5">
                            <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-amber-800">
                                Se detecto "X {form._detectedMultiplier}" en el nombre del producto
                              </p>
                              <p className="text-xs text-amber-700 mt-0.5">
                                La factura dice <strong>{form.boxes_or_packs || form.total_units}</strong> unidad(es). ¿Desea multiplicar por <strong>{form._detectedMultiplier}</strong>?
                              </p>
                              <div className="flex gap-2 mt-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const multiplier = form._detectedMultiplier as number;
                                    const boxes = parseFloat(form.boxes_or_packs || '1') || 1;
                                    const newTotal = boxes * multiplier;
                                    const iv = parseFloat(form.invoice_value || '0') || 0;
                                    const newCost = newTotal > 0 && iv > 0 ? (iv / newTotal).toFixed(5) : form.unit_cost;
                                    setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], units_per_box: String(multiplier), total_units: String(newTotal), unit_cost: newCost, _detectedMultiplier: null } }));
                                  }}
                                  className="px-3 py-1 bg-amber-500 text-white text-xs font-semibold rounded-lg hover:bg-amber-600 transition-colors"
                                >
                                  Si, × {form._detectedMultiplier} = {(parseFloat(form.boxes_or_packs || form.total_units || '1') || 1) * (form._detectedMultiplier as number)} uds
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], _detectedMultiplier: null } }));
                                  }}
                                  className="px-3 py-1 bg-white border border-amber-300 text-amber-700 text-xs font-semibold rounded-lg hover:bg-amber-50 transition-colors"
                                >
                                  No, quedar con {form.total_units} uds
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                          <p className="text-xs font-semibold text-blue-700 mb-2">Desglose de Unidades</p>
                          <div className="grid grid-cols-3 gap-3 items-end">
                            <div>
                              <label className="block text-xs font-medium text-gray-700 mb-1">Cajas/Packs (del SRI)</label>
                              <input
                                type="number"
                                step="1"
                                min="1"
                                value={form.boxes_or_packs || ''}
                                onChange={(e) => {
                                  const newBoxes = e.target.value;
                                  const upb = parseFloat(form.units_per_box || '1') || 1;
                                  const promo = parseFloat(form.promo_units || '0') || 0;
                                  const newTotal = (parseFloat(newBoxes) || 1) * upb + promo;
                                  const iv = parseFloat(form.invoice_value || '0') || 0;
                                  const newCost = newTotal > 0 && iv > 0 ? (iv / newTotal).toFixed(5) : form.unit_cost;
                                  setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], boxes_or_packs: newBoxes, total_units: newTotal.toString(), unit_cost: newCost } }));
                                }}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 bg-white"
                                placeholder="20"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-700 mb-1">Unidades por Caja</label>
                              <input
                                type="number"
                                step="1"
                                min="1"
                                value={form.units_per_box || ''}
                                onChange={(e) => {
                                  const newUpb = e.target.value;
                                  const b = parseFloat(form.boxes_or_packs || '1') || 1;
                                  const promo = parseFloat(form.promo_units || '0') || 0;
                                  const newTotal = b * (parseFloat(newUpb) || 1) + promo;
                                  const iv = parseFloat(form.invoice_value || '0') || 0;
                                  const newCost = newTotal > 0 && iv > 0 ? (iv / newTotal).toFixed(5) : form.unit_cost;
                                  setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], units_per_box: newUpb, total_units: newTotal.toString(), unit_cost: newCost } }));
                                }}
                                className="w-full px-3 py-2 border border-blue-400 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 bg-white font-semibold"
                                placeholder="1"
                              />
                            </div>
                            <div className="text-center bg-white border-2 border-blue-400 rounded-lg px-3 py-2">
                              <p className="text-xs text-gray-500">Total Unidades</p>
                              <p className="text-lg font-bold text-blue-700">{totalUnits}</p>
                            </div>
                          </div>

                          {/* Promo units */}
                          <div className="mt-2 pt-2 border-t border-blue-200">
                            <div className="grid grid-cols-3 gap-3 items-end">
                              <div className="col-span-2">
                                <label className="block text-xs font-medium text-green-700 mb-1 flex items-center gap-1">
                                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v13m0-13V6a4 4 0 00-4-4H5.45a2 2 0 00-1.897 1.37L2 8m10 0H2m10 0h10M2 8v12a2 2 0 002 2h16a2 2 0 002-2V8" /></svg>
                                  Unidades de Promoción (gratis)
                                </label>
                                <input
                                  type="number"
                                  step="1"
                                  min="0"
                                  value={form.promo_units || ''}
                                  onChange={(e) => {
                                    const newPromo = e.target.value;
                                    const b = parseFloat(form.boxes_or_packs || '1') || 1;
                                    const upb = parseFloat(form.units_per_box || '1') || 1;
                                    const newTotal = b * upb + (parseFloat(newPromo) || 0);
                                    const iv = parseFloat(form.invoice_value || '0') || 0;
                                    const newCost = newTotal > 0 && iv > 0 ? (iv / newTotal).toFixed(5) : form.unit_cost;
                                    setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], promo_units: newPromo, total_units: newTotal.toString(), unit_cost: newCost } }));
                                  }}
                                  className="w-full px-3 py-2 border border-green-400 rounded-lg text-sm focus:ring-2 focus:ring-green-500 bg-white font-semibold text-green-700"
                                  placeholder="0"
                                />
                              </div>
                              {promoUnits > 0 && (
                                <div className="text-center bg-green-50 border-2 border-green-400 rounded-lg px-3 py-2">
                                  <p className="text-xs text-green-600">+{promoUnits} gratis</p>
                                  <p className="text-sm font-bold text-green-700">{totalUnits} total</p>
                                </div>
                              )}
                            </div>
                            {promoUnits > 0 && (
                              <p className="text-xs text-green-600 mt-1.5">
                                Costo real: <strong>${invoiceVal.toFixed(2)}</strong> ÷ <strong>{totalUnits} uds</strong> (incluye {promoUnits} promo) = <strong>${cost.toFixed(5)}/ud</strong>
                              </p>
                            )}
                          </div>
                        </div>

                        {cost > 0 && unitsPerBox > 1 && (
                          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 grid grid-cols-2 gap-3 text-sm">
                            <div>
                              <p className="text-xs text-amber-600 font-medium">Costo por Unidad</p>
                              <p className="text-base font-bold text-amber-800">${cost.toFixed(5)}</p>
                            </div>
                            <div>
                              <p className="text-xs text-amber-600 font-medium">Costo por Caja ({unitsPerBox} uds)</p>
                              <p className="text-base font-bold text-amber-800">${costPerBox.toFixed(2)}</p>
                            </div>
                          </div>
                        )}

                        {/* Costo unitario */}
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Costo Unitario (calculado)</label>
                          <input type="number" step="0.00001" value={cost > 0 ? cost.toFixed(5) : ''} readOnly className="w-full px-3 py-2 border border-gray-200 bg-gray-100 rounded-lg text-sm text-gray-600 cursor-not-allowed" placeholder="0.00000" />
                        </div>

                        {/* Cost history & supplier comparison */}
                        {(() => {
                          const hist = entryCostHistory[entry.id];
                          if (!hist || !cost) return null;
                          const diff = cost - hist.prevCost;
                          const diffPct = hist.prevCost > 0 ? (diff / hist.prevCost) * 100 : 0;
                          const went = diff > 0.0001 ? 'up' : diff < -0.0001 ? 'down' : 'same';
                          return (
                            <div className="space-y-2">
                              {/* Previous cost row */}
                              <div className={`flex items-center justify-between rounded-lg px-4 py-2.5 border ${went === 'up' ? 'bg-red-50 border-red-200' : went === 'down' ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
                                <div>
                                  <p className="text-xs font-semibold text-gray-600">Costo anterior</p>
                                  <p className="text-xs text-gray-400">{hist.prevSupplier} · {hist.prevDate ? new Date(hist.prevDate).toLocaleDateString('es-EC') : ''}</p>
                                </div>
                                <div className="text-right">
                                  <p className="text-sm font-bold text-gray-700">${hist.prevCost.toFixed(5)}</p>
                                  <p className={`text-xs font-bold ${went === 'up' ? 'text-red-600' : went === 'down' ? 'text-green-600' : 'text-gray-500'}`}>
                                    {went === 'same' ? 'Sin cambio' : `${went === 'up' ? '+' : ''}${diff.toFixed(5)} (${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}%)`}
                                    {went === 'up' ? ' ▲ mas caro' : went === 'down' ? ' ▼ mas barato' : ''}
                                  </p>
                                </div>
                              </div>

                              {/* Supplier comparison */}
                              {hist.supplierComps.length > 1 && (
                                <div className="border border-gray-200 rounded-lg overflow-hidden">
                                  <div className="bg-gray-50 px-3 py-1.5 border-b border-gray-200">
                                    <p className="text-xs font-semibold text-gray-600">Comparacion de proveedores — {form.product_name}</p>
                                  </div>
                                  <div className="divide-y divide-gray-100">
                                    {hist.supplierComps.map((sc, si) => {
                                      const isCurrent = sc.supplier === entry.supplier;
                                      const isCheapest = si === 0;
                                      return (
                                        <div key={si} className={`flex items-center justify-between px-3 py-2 ${isCurrent ? 'bg-blue-50' : ''}`}>
                                          <div className="flex items-center gap-2 min-w-0">
                                            {isCheapest && <span className="shrink-0 text-xs font-bold bg-green-100 text-green-700 px-1.5 py-0.5 rounded">Mejor</span>}
                                            {isCurrent && <span className="shrink-0 text-xs font-bold bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">Actual</span>}
                                            <span className="text-xs text-gray-700 truncate">{sc.supplier}</span>
                                          </div>
                                          <div className="text-right shrink-0 ml-2">
                                            <p className="text-xs font-bold text-gray-800">${sc.unit_cost.toFixed(5)}</p>
                                            <p className="text-xs text-gray-400">{sc.entry_date ? new Date(sc.entry_date).toLocaleDateString('es-EC') : ''}</p>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* Price fields with profit indicators */}
                        {([
                          { key: 'price_pv',        label: 'PV (Precio Venta)',    val: pv,          color: 'blue',   minGoodPct: 15 },
                          { key: 'price_pv_sta',     label: 'PV.STA',               val: parseFloat(form.price_pv_sta) || 0, color: 'blue', minGoodPct: 15 },
                          { key: 'price_wholesale',  label: 'Precio Mayor',         val: pvWholesale, color: 'teal',   minGoodPct: 10 },
                          { key: 'price_special',    label: 'Precio Especial',      val: pvSpecial,   color: 'violet', minGoodPct: 5  },
                        ] as { key: string; label: string; val: number; color: string; minGoodPct: number }[]).map(({ key, label, val, minGoodPct }) => {
                          const pct = cost > 0 && val > 0 ? ((val - cost) / cost) * 100 : null;
                          const profit = val - cost;
                          const isGood = pct !== null && pct >= minGoodPct;
                          const isWarn = pct !== null && pct >= 0 && pct < minGoodPct;
                          const isLoss = pct !== null && pct < 0;
                          const borderCls = pct === null ? 'border-gray-300' : isLoss ? 'border-red-400' : isWarn ? 'border-amber-400' : 'border-green-400';
                          const badgeCls = pct === null ? '' : isLoss ? 'bg-red-100 text-red-700' : isWarn ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700';
                          return (
                            <div key={key}>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-medium text-gray-700">{label}</label>
                                {pct !== null && (
                                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${badgeCls}`}>
                                    {pct >= 0 ? '+' : ''}{pct.toFixed(1)}% · {profit >= 0 ? '+' : ''}${profit.toFixed(4)}/ud
                                  </span>
                                )}
                              </div>
                              <div className="flex gap-2 items-center">
                                <input
                                  type="number" step="0.01"
                                  value={form[key] || ''}
                                  onChange={(e) => setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], [key]: e.target.value } }))}
                                  className={`flex-1 px-3 py-2 border-2 ${borderCls} rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 font-semibold`}
                                  placeholder="0.00"
                                />
                                {cost > 0 && (() => {
                                  const draftKey = `${entry.id}:${key}`;
                                  const isDrafting = draftKey in pctDraft;
                                  const displayVal = isDrafting ? pctDraft[draftKey] : (pct !== null ? pct.toFixed(1) : '');
                                  const applyPct = (raw: string) => {
                                    const newPct = parseFloat(raw);
                                    if (!isNaN(newPct) && cost > 0) {
                                      const newPrice = (cost * (1 + newPct / 100)).toFixed(2);
                                      setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], [key]: newPrice } }));
                                    }
                                    setPctDraft(d => { const n = { ...d }; delete n[draftKey]; return n; });
                                  };
                                  return (
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                      <span className="text-xs text-gray-400">%</span>
                                      <input
                                        type="number" step="0.1"
                                        value={displayVal}
                                        onFocus={(e) => {
                                          setPctDraft(d => ({ ...d, [draftKey]: pct !== null ? pct.toFixed(1) : '' }));
                                          e.target.select();
                                        }}
                                        onChange={(e) => setPctDraft(d => ({ ...d, [draftKey]: e.target.value }))}
                                        onBlur={(e) => applyPct(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            applyPct((e.target as HTMLInputElement).value);
                                            // Move focus to next price input
                                            const allInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="number"]'));
                                            const idx = allInputs.indexOf(e.target as HTMLInputElement);
                                            if (idx >= 0 && idx + 1 < allInputs.length) allInputs[idx + 1].focus();
                                          }
                                          if (e.key === 'Escape') {
                                            setPctDraft(d => { const n = { ...d }; delete n[draftKey]; return n; });
                                          }
                                        }}
                                        className="w-20 px-2 py-2 border-2 border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 text-center font-mono"
                                        placeholder="0.0"
                                      />
                                    </div>
                                  );
                                })()}
                              </div>
                              {val > 0 && cost > 0 && unitsPerBox > 1 && (
                                <p className="text-xs text-gray-400 mt-0.5">Por caja ({unitsPerBox} uds): <strong>${(val * unitsPerBox).toFixed(2)}</strong></p>
                              )}
                            </div>
                          );
                        })}

                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">IVA %</label>
                          <input type="number" step="1" value={form.iva_percentage || ''} onChange={(e) => setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], iva_percentage: e.target.value } }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" placeholder="0" />
                        </div>

                        {/* Price box with profit */}
                        <div className="bg-orange-50 border-2 border-orange-300 rounded-lg p-3">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-bold text-orange-800">Precio por Caja/Paca (POS)</span>
                          </div>
                          {/* Buscador de producto para precio de caja */}
                          {(() => {
                            const psBox = entryProductSearch[`box_${entry.id}`] || { query: '', results: [], open: false, loading: false };
                            const isBoxLinked = !!form._linked_box_product_id;
                            return (
                              <div className="mb-3">
                                <p className="text-xs text-orange-700 font-medium mb-1">Vincular producto del inventario para precio de caja:</p>
                                <div className="relative">
                                  <input
                                    type="text"
                                    value={psBox.query}
                                    onChange={async (e) => {
                                      const q = e.target.value;
                                      setEntryProductSearch(prev => ({ ...prev, [`box_${entry.id}`]: { query: q, results: prev[`box_${entry.id}`]?.results || [], open: true, loading: true } }));
                                      if (q.trim().length < 2) { setEntryProductSearch(prev => ({ ...prev, [`box_${entry.id}`]: { query: q, results: [], open: false, loading: false } })); return; }
                                      const { data } = await supabase.from('products').select('id, name, price_box, barcode, sku, stock_warehouse, stock_exhibition').ilike('name', `%${q.trim()}%`).eq('active', true).order('name').limit(12);
                                      setEntryProductSearch(prev => ({ ...prev, [`box_${entry.id}`]: { query: q, results: data || [], open: true, loading: false } }));
                                    }}
                                    onBlur={() => setTimeout(() => setEntryProductSearch(prev => ({ ...prev, [`box_${entry.id}`]: { ...prev[`box_${entry.id}`], open: false } })), 150)}
                                    placeholder="Buscar producto para precio de caja..."
                                    className="w-full px-3 py-2 border-2 border-orange-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white"
                                  />
                                  {psBox.open && psBox.results.length > 0 && (
                                    <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border-2 border-orange-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                                      {psBox.results.map((prod: any) => (
                                        <button key={prod.id} type="button"
                                          onMouseDown={() => {
                                            setEntryEditForms(prev => ({ ...prev, [entry.id]: { ...prev[entry.id], _linked_box_product_id: prod.id, _linked_box_barcode: prod.barcode || '', price_box: Number(prod.price_box || 0) > 0 ? Number(prod.price_box).toFixed(2) : prev[entry.id]?.price_box || '' } }));
                                            setEntryProductSearch(prev => ({ ...prev, [`box_${entry.id}`]: { query: prod.name, results: [], open: false, loading: false } }));
                                          }}
                                          className="w-full text-left px-3 py-2.5 hover:bg-orange-50 border-b border-gray-100 last:border-0">
                                          <div className="font-semibold text-gray-900 text-sm">{prod.name}</div>
                                          <div className="flex gap-3 mt-0.5 text-xs text-gray-500">
                                            {Number(prod.price_box || 0) > 0 && <span>Precio caja: <strong className="text-orange-700">${Number(prod.price_box).toFixed(2)}</strong></span>}
                                            {prod.barcode && <span className="font-mono text-gray-400">{prod.barcode}</span>}
                                          </div>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                {isBoxLinked && (
                                  <div className="mt-1 flex items-center gap-2">
                                    <span className="text-xs text-green-600 font-semibold">Producto de caja vinculado</span>
                                    {form._linked_box_barcode && <span className="text-xs font-mono text-gray-500">Barcode: {form._linked_box_barcode}</span>}
                                    <button type="button" onClick={() => setEntryEditForms(prev => { const f = { ...prev[entry.id] }; delete f._linked_box_product_id; delete f._linked_box_barcode; return { ...prev, [entry.id]: f }; })} className="text-xs text-red-500 underline ml-auto">Quitar</button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                          <div className="flex items-center justify-between mb-2">
                            <span />
                            {pvBox > 0 && costPerBox > 0 && (
                              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${boxProfitPct >= 10 ? 'bg-green-100 text-green-700' : boxProfitPct >= 0 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                                {boxProfitPct >= 0 ? '+' : ''}{boxProfitPct.toFixed(1)}% · +${boxProfit.toFixed(2)}/caja
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="number" step="0.01" min="0"
                              value={form.price_box || ''}
                              onChange={(e) => setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], price_box: e.target.value } }))}
                              className="flex-1 px-3 py-2 border-2 border-orange-400 rounded-lg text-sm focus:ring-2 focus:ring-orange-500 font-bold"
                              placeholder="0.00"
                            />
                            {costPerBox > 0 && (() => {
                                const draftKey = `${entry.id}:price_box_pct`;
                                const isDrafting = draftKey in pctDraft;
                                const boxPctDisplay = boxProfitPct !== 0 || pvBox > 0 ? boxProfitPct.toFixed(1) : '';
                                const displayVal = isDrafting ? pctDraft[draftKey] : boxPctDisplay;
                                const applyPct = (raw: string) => {
                                  const newPct = parseFloat(raw);
                                  if (!isNaN(newPct) && costPerBox > 0) {
                                    const newPrice = (costPerBox * (1 + newPct / 100)).toFixed(2);
                                    setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], price_box: newPrice } }));
                                  }
                                  setPctDraft(d => { const n = { ...d }; delete n[draftKey]; return n; });
                                };
                                return (
                                  <div className="flex items-center gap-1 flex-shrink-0">
                                    <span className="text-xs text-gray-400">%</span>
                                    <input
                                      type="number" step="0.1"
                                      value={displayVal}
                                      onFocus={(e) => {
                                        setPctDraft(d => ({ ...d, [draftKey]: boxPctDisplay }));
                                        e.target.select();
                                      }}
                                      onChange={(e) => setPctDraft(d => ({ ...d, [draftKey]: e.target.value }))}
                                      onBlur={(e) => applyPct(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          applyPct((e.target as HTMLInputElement).value);
                                          const allInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="number"]'));
                                          const idx = allInputs.indexOf(e.target as HTMLInputElement);
                                          if (idx >= 0 && idx + 1 < allInputs.length) allInputs[idx + 1].focus();
                                        }
                                        if (e.key === 'Escape') {
                                          setPctDraft(d => { const n = { ...d }; delete n[draftKey]; return n; });
                                        }
                                      }}
                                      className="w-20 px-2 py-2 border-2 border-orange-200 rounded-lg text-sm focus:ring-2 focus:ring-orange-400 text-center font-mono"
                                      placeholder="0.0"
                                    />
                                  </div>
                                );
                              })()}
                          </div>
                          {costPerBox > 0 && (
                            <p className="text-xs text-orange-600 mt-1">Costo caja: <strong>${costPerBox.toFixed(2)}</strong> ({unitsPerBox} uds × ${cost.toFixed(4)})</p>
                          )}
                          <p className="text-xs text-orange-600 mt-0.5">Este precio se usa en el Punto de Venta cuando se vende una caja completa</p>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Valor Total del Producto en Factura</label>
                          <input
                            type="number"
                            step="0.01"
                            value={form.invoice_value || ''}
                            onChange={(e) => {
                              const newVal = e.target.value;
                              const b = parseFloat(form.boxes_or_packs || '1') || 1;
                              const upb = parseFloat(form.units_per_box || '1') || 1;
                              const units = b * upb;
                              const newCost = parseFloat(newVal) > 0 && units > 0 ? (parseFloat(newVal) / units).toFixed(5) : '';
                              setEntryEditForms(p => ({ ...p, [entry.id]: { ...p[entry.id], invoice_value: newVal, unit_cost: newCost } }));
                            }}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                            placeholder="0.00"
                          />
                        </div>

                        <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className="text-center">
                              <p className="text-xs text-gray-500 mb-1">Ganancia x unidad</p>
                              <p className={`text-lg font-bold ${profitPerUnit >= 0 ? 'text-green-600' : 'text-red-600'}`}>${profitPerUnit.toFixed(2)}</p>
                            </div>
                            <div className="text-center">
                              <p className="text-xs text-gray-500 mb-1">% Ganancia PV</p>
                              <p className={`text-lg font-bold ${profitPct >= 20 ? 'text-green-600' : profitPct >= 0 ? 'text-amber-600' : 'text-red-600'}`}>{profitPct.toFixed(1)}%</p>
                            </div>
                            <div className="text-center">
                              <p className="text-xs text-gray-500 mb-1">Ganancia Total</p>
                              <p className={`text-lg font-bold ${totalProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>${totalProfit.toFixed(2)}</p>
                            </div>
                            <div className="text-center">
                              <p className="text-xs text-gray-500 mb-1">PV con IVA</p>
                              <p className="text-lg font-bold text-blue-600">${pvWithIva.toFixed(2)}</p>
                            </div>
                          </div>
                          {(pvWholesale > 0 || pvSpecial > 0) && cost > 0 && (
                            <div className="border-t border-gray-100 pt-3 grid grid-cols-2 gap-3">
                              {pvWholesale > 0 && (
                                <div className="bg-blue-50 rounded-lg p-2 text-center">
                                  <p className="text-xs text-blue-500 font-medium">Por Mayor</p>
                                  <p className={`text-sm font-bold ${wholesaleProfitPct >= 0 ? 'text-blue-700' : 'text-red-600'}`}>
                                    {wholesaleProfitPct >= 0 ? '+' : ''}{wholesaleProfitPct.toFixed(1)}% (+${wholesaleProfitPerUnit.toFixed(2)}/ud)
                                  </p>
                                  {unitsPerBox > 1 && (
                                    <p className="text-xs text-blue-400">Caja: ${pvWholesalePerBox.toFixed(2)} vs costo ${costPerBox.toFixed(2)}</p>
                                  )}
                                </div>
                              )}
                              {pvSpecial > 0 && (
                                <div className="bg-green-50 rounded-lg p-2 text-center">
                                  <p className="text-xs text-green-500 font-medium">Especial</p>
                                  <p className={`text-sm font-bold ${specialProfitPct >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                                    {specialProfitPct >= 0 ? '+' : ''}{specialProfitPct.toFixed(1)}% (+${specialProfitPerUnit.toFixed(2)}/ud)
                                  </p>
                                  {unitsPerBox > 1 && (
                                    <p className="text-xs text-green-400">Caja: ${pvSpecialPerBox.toFixed(2)} vs costo ${costPerBox.toFixed(2)}</p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex justify-between items-center">
                          <button
                            onClick={() => openPromoModal(entry, form)}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600 font-medium text-sm"
                            title="Registrar unidades de promoción recibidas gratis del proveedor"
                          >
                            <Gift className="w-4 h-4" /> Registrar Promoción
                          </button>
                          <button
                            onClick={() => saveEntryEdit(entry.id)}
                            disabled={savingEntry === entry.id}
                            className="inline-flex items-center gap-2 px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 font-medium text-sm"
                          >
                            {savingEntry === entry.id ? (
                              <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div> Guardando...</>
                            ) : (
                              <><Save className="w-4 h-4" /> Guardar y continuar</>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {batchCostOpen && editingGroup && (() => {
        const selectedItems = batchItems.filter(i => i.selected);
        const totalValue = selectedItems.reduce((s, i) => s + i.value, 0);
        const totalUnits = selectedItems.reduce((s, i) => s + i.units + (parseFloat(i.promoUsed) || 0), 0);
        const costPerUnit = totalUnits > 0 ? totalValue / totalUnits : 0;
        const profitPct = parseFloat(batchProfitPct) || 0;
        const suggestedPv = costPerUnit > 0 ? costPerUnit * (1 + profitPct / 100) : 0;
        const profitAmount = costPerUnit > 0 ? suggestedPv - costPerUnit : 0;
        const customPvNum = parseFloat(batchCustomPv);
        const finalPv = customPvNum > 0 ? customPvNum : suggestedPv;
        const finalProfit = costPerUnit > 0 ? finalPv - costPerUnit : 0;
        const finalProfitPct = costPerUnit > 0 ? (finalProfit / costPerUnit) * 100 : 0;

        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[92vh] flex flex-col">
              <div className="bg-teal-600 px-6 py-4 flex items-center justify-between flex-shrink-0">
                <div className="flex items-center gap-3">
                  <Calculator className="w-6 h-6 text-white" />
                  <div>
                    <h2 className="text-lg font-bold text-white">Calcular PV por Lote</h2>
                    <p className="text-teal-100 text-xs">{editingGroup.supplier} &bull; {editingGroup.invoice_number}</p>
                  </div>
                </div>
                <button onClick={() => setBatchCostOpen(false)} className="text-white/80 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                <div>
                  <p className="text-sm font-semibold text-gray-700 mb-2">Selecciona los productos a incluir en el calculo:</p>
                  <div className="space-y-2">
                    {batchItems.map((item, idx) => {
                      const nameMatch = item.productName.match(/[xX](\d+)/);
                      const autoMultiplier = nameMatch ? parseInt(nameMatch[1]) : null;
                      const promoUnits = parseFloat(item.promoUsed) || 0;
                      const totalUnitsWithPromo = item.units + promoUnits;
                      const costPerUd = totalUnitsWithPromo > 0 && item.value > 0 ? item.value / totalUnitsWithPromo : 0;
                      const promoRemaining = item.promoTotal > 0 ? item.promoTotal - promoUnits : null;
                      return (
                        <div key={item.entryId} className={`rounded-xl border-2 transition-colors overflow-hidden ${item.selected ? 'border-teal-400 bg-teal-50' : 'border-gray-200 bg-gray-50'}`}>
                          <div className="flex items-start gap-3 p-3">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={e => setBatchItems(prev => prev.map((it, i) => i === idx ? { ...it, selected: e.target.checked } : it))}
                              className="w-4 h-4 accent-teal-600 mt-1"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-gray-800 truncate">{item.productName}</p>
                              <p className="text-xs text-gray-500">${item.value.toFixed(2)} facturado</p>
                              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                <label className="text-xs text-gray-500 font-medium whitespace-nowrap">Uds compradas:</label>
                                <input
                                  type="number"
                                  min="0.001"
                                  step="1"
                                  value={item.units}
                                  onClick={e => (e.target as HTMLInputElement).select()}
                                  onChange={e => setBatchItems(prev => prev.map((it, i) => i === idx ? { ...it, units: parseFloat(e.target.value) || 0 } : it))}
                                  className="w-20 px-2 py-1 border border-teal-400 rounded-lg text-sm font-bold text-teal-900 bg-white focus:ring-2 focus:ring-teal-500 text-center"
                                />
                                {autoMultiplier && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const entry = editingGroup!.entries.find(e => e.id === item.entryId);
                                      const f = entryEditForms[item.entryId] || {};
                                      const boxes = parseFloat(f.boxes_or_packs || String(entry?.boxes_or_packs) || '1') || 1;
                                      setBatchItems(prev => prev.map((it, i) => i === idx ? { ...it, units: boxes * autoMultiplier! } : it));
                                    }}
                                    className="px-2 py-1 bg-orange-100 border border-orange-300 text-orange-700 rounded-lg text-xs font-semibold hover:bg-orange-200 whitespace-nowrap"
                                  >
                                    Auto x{autoMultiplier}
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <p className="text-xs text-gray-500">costo/ud</p>
                              <p className={`text-sm font-bold ${promoUnits > 0 ? 'text-green-700' : 'text-gray-700'}`}>
                                {costPerUd > 0 ? `$${costPerUd.toFixed(4)}` : '—'}
                              </p>
                              {promoUnits > 0 && (
                                <p className="text-xs text-green-600 font-semibold">{totalUnitsWithPromo} uds total</p>
                              )}
                            </div>
                          </div>

                          {/* Promo section */}
                          <div className="border-t border-dashed border-gray-300 px-3 pb-3 pt-2 bg-white/50">
                            <div className="flex items-center gap-3 flex-wrap">
                              <div className="flex items-center gap-1.5">
                                <Gift className="w-3.5 h-3.5 text-purple-500" />
                                <label className="text-xs text-gray-500 font-medium whitespace-nowrap">Uds de promo:</label>
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={item.promoUsed}
                                  placeholder="0"
                                  onClick={e => (e.target as HTMLInputElement).select()}
                                  onChange={e => setBatchItems(prev => prev.map((it, i) => i === idx ? { ...it, promoUsed: e.target.value } : it))}
                                  className="w-16 px-2 py-1 border border-purple-300 rounded text-xs font-semibold text-purple-900 bg-purple-50 text-center"
                                />
                              </div>
                              {promoUnits > 0 && (
                                <span className="text-xs font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                                  {item.units} + {promoUnits} promo = {totalUnitsWithPromo} uds totales
                                </span>
                              )}
                              {item.promoTotal > 0 && (
                                <div className="flex items-center gap-1.5">
                                  <label className="text-xs text-gray-400 whitespace-nowrap">Total promo disponible:</label>
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    value={item.promoTotal || ''}
                                    placeholder="0"
                                    onClick={e => (e.target as HTMLInputElement).select()}
                                    onChange={e => setBatchItems(prev => prev.map((it, i) => i === idx ? { ...it, promoTotal: parseFloat(e.target.value) || 0 } : it))}
                                    className="w-16 px-2 py-1 border border-blue-300 rounded text-xs font-semibold text-blue-900 bg-blue-50 text-center"
                                  />
                                  {promoRemaining !== null && promoRemaining >= 0 && (
                                    <span className="text-xs font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">
                                      {promoRemaining} restantes
                                    </span>
                                  )}
                                  {promoRemaining !== null && promoRemaining < 0 && (
                                    <span className="text-xs font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                                      {Math.abs(promoRemaining)} excedido
                                    </span>
                                  )}
                                </div>
                              )}
                              {promoUnits === 0 && item.promoTotal === 0 && (
                                <button
                                  type="button"
                                  onClick={() => setBatchItems(prev => prev.map((it, i) => i === idx ? { ...it, promoTotal: 1 } : it))}
                                  className="text-xs text-blue-500 hover:text-blue-700 underline"
                                >
                                  + agregar total promo disponible
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {selectedItems.length > 0 && costPerUnit > 0 && (
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Total facturado:</span>
                      <span className="font-bold text-gray-800">${totalValue.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Total unidades:</span>
                      <span className="font-bold text-gray-800">{totalUnits} uds</span>
                    </div>
                    <div className="flex justify-between text-sm border-t border-gray-200 pt-2 mt-1">
                      <span className="text-gray-700 font-semibold">Costo promedio por unidad:</span>
                      <span className="font-bold text-blue-700 text-base">${costPerUnit.toFixed(4)}</span>
                    </div>
                  </div>
                )}

                {selectedItems.length > 0 && costPerUnit > 0 && (
                  <>
                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-2">% de Ganancia sobre costo</label>
                      <div className="flex gap-2 flex-wrap mb-2">
                        {['10', '15', '20', '25', '30', '35', '40'].map(p => (
                          <button
                            key={p}
                            onClick={() => { setBatchProfitPct(p); setBatchCustomPv(''); }}
                            className={`px-3 py-1.5 rounded-lg text-sm font-semibold border-2 transition-colors ${batchProfitPct === p && !batchCustomPv ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-gray-700 border-gray-300 hover:border-teal-400'}`}
                          >
                            {p}%
                          </button>
                        ))}
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={batchProfitPct}
                          onChange={e => { setBatchProfitPct(e.target.value); setBatchCustomPv(''); }}
                          className="w-20 px-2 py-1.5 border-2 border-gray-300 rounded-lg text-sm text-center focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                          placeholder="%"
                        />
                      </div>
                    </div>

                    <div className="bg-teal-50 border-2 border-teal-300 rounded-xl p-4">
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <p className="text-xs text-teal-600 font-semibold uppercase tracking-wide">PV Sugerido ({profitPct}% ganancia)</p>
                          <p className="text-3xl font-bold text-teal-800">${suggestedPv.toFixed(2)}</p>
                          <p className="text-xs text-teal-600">Ganancia: ${profitAmount.toFixed(4)}/ud</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-teal-500">sobre costo</p>
                          <p className="text-2xl font-bold text-teal-700">+{profitPct.toFixed(1)}%</p>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-1">
                        Precio de Venta personalizado
                        <span className="ml-1 text-xs text-gray-400 font-normal">— deja vacio para usar el sugerido (${suggestedPv.toFixed(2)})</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-gray-500 font-bold text-lg">$</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={batchCustomPv}
                          onChange={e => setBatchCustomPv(e.target.value)}
                          className="flex-1 px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 text-lg font-semibold"
                          placeholder={suggestedPv.toFixed(2)}
                        />
                      </div>
                    </div>

                    <div className={`rounded-xl p-4 flex items-center justify-between ${finalProfit >= 0 ? 'bg-green-50 border-2 border-green-300' : 'bg-red-50 border-2 border-red-300'}`}>
                      <div>
                        <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">PV Final a aplicar</p>
                        <p className={`text-3xl font-bold ${finalProfit >= 0 ? 'text-green-800' : 'text-red-700'}`}>${finalPv.toFixed(2)}</p>
                        <p className={`text-xs font-semibold ${finalProfit >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                          Ganancia: ${finalProfit.toFixed(4)}/ud
                        </p>
                      </div>
                      <div className="text-right">
                        <p className={`text-2xl font-bold ${finalProfit >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                          {finalProfit >= 0 ? '+' : ''}{finalProfitPct.toFixed(1)}%
                        </p>
                        <p className="text-xs text-gray-500">sobre costo</p>
                      </div>
                    </div>

                    {/* Optional extra prices */}
                    <div className="border border-gray-200 rounded-xl overflow-hidden">
                      <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
                        <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Precios adicionales (opcional)</p>
                      </div>
                      <div className="p-4 grid grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-orange-700 mb-1">Precio Mayor</label>
                          <div className="flex items-center gap-1">
                            <span className="text-gray-400 text-sm font-bold">$</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={batchWholesale}
                              onChange={e => setBatchWholesale(e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2 py-1.5 border border-orange-300 rounded-lg focus:ring-2 focus:ring-orange-400 text-sm font-semibold text-orange-900 bg-orange-50"
                            />
                          </div>
                          {batchWholesale && parseFloat(batchWholesale) > 0 && costPerUnit > 0 && (
                            <p className="text-xs text-orange-600 mt-0.5">
                              {(((parseFloat(batchWholesale) - costPerUnit) / costPerUnit) * 100).toFixed(1)}% ganancia
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-rose-700 mb-1">Precio Especial</label>
                          <div className="flex items-center gap-1">
                            <span className="text-gray-400 text-sm font-bold">$</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={batchSpecial}
                              onChange={e => setBatchSpecial(e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2 py-1.5 border border-rose-300 rounded-lg focus:ring-2 focus:ring-rose-400 text-sm font-semibold text-rose-900 bg-rose-50"
                            />
                          </div>
                          {batchSpecial && parseFloat(batchSpecial) > 0 && costPerUnit > 0 && (
                            <p className="text-xs text-rose-600 mt-0.5">
                              {(((parseFloat(batchSpecial) - costPerUnit) / costPerUnit) * 100).toFixed(1)}% ganancia
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-violet-700 mb-1">Precio Caja/Paq.</label>
                          <div className="flex items-center gap-1">
                            <span className="text-gray-400 text-sm font-bold">$</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={batchBox}
                              onChange={e => setBatchBox(e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2 py-1.5 border border-violet-300 rounded-lg focus:ring-2 focus:ring-violet-400 text-sm font-semibold text-violet-900 bg-violet-50"
                            />
                          </div>
                          {batchBox && parseFloat(batchBox) > 0 && costPerUnit > 0 && (
                            <p className="text-xs text-violet-600 mt-0.5">
                              {(((parseFloat(batchBox) - costPerUnit) / costPerUnit) * 100).toFixed(1)}% ganancia
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                      Se actualizara el PV de los {selectedItems.length} producto(s) seleccionado(s) y su costo unitario a ${costPerUnit.toFixed(4)}/ud en el inventario.
                    </div>
                  </>
                )}
              </div>

              <div className="p-5 border-t border-gray-200 flex-shrink-0">
                {batchItems.filter(i => !i.selected).length > 0 && (
                  <p className="text-xs text-gray-500 mb-2 text-center">
                    Quedan <span className="font-bold text-gray-700">{batchItems.filter(i => !i.selected).length}</span> producto(s) sin procesar
                  </p>
                )}
                <div className="flex justify-end gap-3">
                  <button onClick={() => setBatchCostOpen(false)} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm font-medium">
                    Cerrar
                  </button>
                  <button
                    onClick={saveBatchPv}
                    disabled={savingBatch || selectedItems.length === 0 || (costPerUnit === 0 && finalPv === 0)}
                    className="inline-flex items-center gap-2 px-6 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50 font-semibold text-sm"
                  >
                    {savingBatch ? (
                      <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div> Guardando...</>
                    ) : batchItems.filter(i => !i.selected).length > 0 ? (
                      <><Save className="w-4 h-4" /> Guardar PV ${finalPv.toFixed(2)} y continuar ({selectedItems.length})</>
                    ) : (
                      <><Calculator className="w-4 h-4" /> Guardar PV ${finalPv.toFixed(2)} y cerrar</>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {promoCandidates.length > 0 && promoEntryPending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm flex flex-col overflow-hidden max-h-[90vh]">
            <div className="bg-amber-500 px-5 py-4 flex items-center justify-between flex-shrink-0">
              <div>
                <h2 className="text-white font-bold text-lg">Seleccionar Producto</h2>
                <p className="text-amber-100 text-xs mt-0.5 truncate max-w-xs">{promoEntryPending.entry.product_name}</p>
              </div>
              <button onClick={() => { setPromoCandidates([]); setPromoEntryPending(null); setPromoCandidateSearch(''); setPromoCandidateSearchResults([]); setPromoNewProductMode(false); }} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Suggested candidates */}
              {!promoNewProductMode && (
                <>
                  <p className="text-sm text-gray-600">No se pudo identificar el producto automaticamente. Selecciona el correcto:</p>
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {promoCandidates.map(c => (
                      <button
                        key={c.id}
                        onClick={() => selectPromoCandidate(c)}
                        className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-amber-50 border border-gray-200 hover:border-amber-300 rounded-xl text-left transition-colors"
                      >
                        <div>
                          <p className="font-semibold text-gray-800 text-sm">{c.name}</p>
                          <p className="text-xs text-gray-500">Stock: {(Number(c.stock_warehouse) || 0) + (Number(c.stock_exhibition) || 0)} uds{c.barcode ? ` · CB: ${c.barcode}` : ''}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-green-700 text-base">${Number(c.price_pv || 0).toFixed(2)}</p>
                          <p className="text-xs text-gray-400">costo: ${Number(c.unit_cost || 0).toFixed(4)}</p>
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Manual search */}
                  <div className="border-t pt-3">
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Buscar manualmente</p>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        type="text"
                        value={promoCandidateSearch}
                        onChange={e => searchPromoCandidateManual(e.target.value)}
                        placeholder="Escribe el nombre del producto..."
                        className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
                        autoFocus
                      />
                      {promoCandidateSearching && (
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                      )}
                    </div>
                    {promoCandidateSearchResults.length > 0 && (
                      <div className="mt-2 space-y-1.5 max-h-40 overflow-y-auto">
                        {promoCandidateSearchResults.map(c => (
                          <button
                            key={c.id}
                            onClick={() => selectPromoCandidate(c)}
                            className="w-full flex items-center justify-between px-3 py-2.5 bg-blue-50 hover:bg-blue-100 border border-blue-200 hover:border-blue-400 rounded-lg text-left transition-colors"
                          >
                            <div>
                              <p className="font-semibold text-gray-800 text-sm">{c.name}</p>
                              <p className="text-xs text-gray-500">Stock: {(Number(c.stock_warehouse) || 0) + (Number(c.stock_exhibition) || 0)} uds</p>
                            </div>
                            <div className="text-right">
                              <p className="font-bold text-green-700">${Number(c.price_pv || 0).toFixed(2)}</p>
                              <p className="text-xs text-gray-400">costo: ${Number(c.unit_cost || 0).toFixed(4)}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                    {promoCandidateSearch.trim().length >= 2 && !promoCandidateSearching && promoCandidateSearchResults.length === 0 && (
                      <p className="text-xs text-gray-400 mt-2 text-center">Sin resultados para "{promoCandidateSearch}"</p>
                    )}
                  </div>

                  {/* Create new product button */}
                  <div className="border-t pt-3">
                    <button
                      onClick={() => setPromoNewProductMode(true)}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-green-50 hover:bg-green-100 border border-green-300 hover:border-green-500 text-green-700 font-semibold rounded-xl transition-colors text-sm"
                    >
                      <Plus className="w-4 h-4" />
                      Crear nuevo producto
                    </button>
                  </div>
                </>
              )}

              {/* New product form */}
              {promoNewProductMode && (() => {
                const defaultName = promoEntryPending.entry.product_name.trim();
                return (
                  <div className="space-y-3">
                    <button onClick={() => setPromoNewProductMode(false)} className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700">
                      <ChevronRight className="w-4 h-4 rotate-180" /> Volver a la lista
                    </button>
                    <p className="text-sm font-semibold text-gray-700">Crear nuevo producto en el inventario</p>
                    <NewProductFromPromoForm
                      defaultName={defaultName}
                      onConfirm={(name) => createPromoNewProduct(name)}
                    />
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {promoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden">
            <div className="bg-amber-500 px-6 py-4 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-3">
                <Gift className="w-6 h-6 text-white" />
                <div>
                  <h2 className="text-lg font-bold text-white">Registrar Promoción</h2>
                  <p className="text-amber-100 text-xs">Unidades gratis recibidas del proveedor</p>
                </div>
              </div>
              <button onClick={() => setPromoModal(null)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-amber-700 font-medium mb-1">Producto vinculado al inventario</p>
                    <p className="font-bold text-gray-900 text-sm">{promoModal.entry.product_name}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      Factura: <span className="font-medium">{promoModal.entry.invoice_number}</span> · Proveedor: <span className="font-medium">{promoModal.entry.supplier}</span>
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      const { entry, form } = promoModal;
                      const rawName = entry.product_name.trim().toUpperCase();
                      const sw = new Set(['DE','EL','LA','LOS','LAS','EN','CON','DEL','X','GR','KG','ML','LT','UN','UNI','FID','BOL','PQ','DV','DET','POLV','POLVO','POLVOS','FLORAL','FDA','BOT','PCT','BLS','ACE','ACT']);
                      const allW = rawName.replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter((w: string) => w.length >= 3 && !/^\d+$/.test(w));
                      const meaningfulW = allW.filter((w: string) => !sw.has(w));
                      const words = (meaningfulW.length >= 1 ? meaningfulW : allW).slice(0, 4);
                      const scoreMatch = (dbName: string) => {
                        const upper = dbName.toUpperCase();
                        return allW.filter((w: string) => upper.includes(w)).length;
                      };
                      const cols = 'id, name, price_pv, price_pv_sta, price_wholesale, price_special, unit_cost, stock_warehouse, stock_exhibition, barcode';
                      let candidates: any[] = [];
                      for (let take = Math.min(3, words.length); take >= 1; take--) {
                        let q = supabase.from('products').select(cols);
                        for (const w of words.slice(0, take)) q = q.ilike('name', `%${w}%`);
                        const { data } = await q.limit(20);
                        if (data && data.length > 0) { candidates = data; break; }
                      }
                      if (candidates.length === 0) {
                        const { data } = await supabase.from('products').select(cols).order('name').limit(50);
                        candidates = data || [];
                      }
                      const scored = candidates
                        .map((p: any) => ({ p, score: scoreMatch(p.name) }))
                        .sort((a: any, b: any) => b.score - a.score)
                        .map((s: any) => s.p);
                      setPromoModal(null);
                      setPromoEntryPending({ entry, form });
                      setPromoCandidates(scored);
                    }}
                    className="flex-shrink-0 text-xs text-amber-700 underline hover:text-amber-900 font-semibold mt-0.5 whitespace-nowrap"
                  >
                    Cambiar
                  </button>
                </div>
              </div>

              {/* Barcode field — auto-filled when product is linked, editable */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Código de Barras
                  {promoModal.form.barcode && !promoBarcode && (
                    <span className="ml-1 text-gray-400 font-normal">— actual: {promoModal.form.barcode}</span>
                  )}
                </label>
                <input
                  type="text"
                  value={promoBarcode}
                  onChange={e => setPromoBarcode(e.target.value)}
                  placeholder={promoModal.form.barcode || 'Sin código de barras'}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-amber-400 focus:border-amber-400 bg-white"
                />
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-800">
                <p className="font-semibold mb-1">Como funciona:</p>
                <ul className="space-y-1 list-disc list-inside">
                  <li>Se agrega el stock al producto en bodega (valor $0.00)</li>
                  <li>Las facturas existentes NO se modifican</li>
                  <li>Puedes ajustar el precio de venta para trasladar el beneficio a tus clientes</li>
                </ul>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Uds. pagadas en factura
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={promoInvoiceUnits}
                    onChange={(e) => setPromoInvoiceUnits(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    className="w-full px-3 py-3 border-2 border-gray-300 rounded-lg text-lg font-bold focus:ring-2 focus:ring-gray-400 focus:border-gray-400"
                    placeholder="Ej: 3"
                  />
                  <p className="mt-1 text-xs text-gray-500">Corrige si el SRI importo mal</p>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Uds. de promocion (gratis) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={promoUnits}
                    onChange={(e) => setPromoUnits(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    className="w-full px-3 py-3 border-2 border-amber-400 rounded-lg text-lg font-bold focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                    placeholder="Ej: 1"
                    autoFocus
                  />
                  <p className="mt-1 text-xs text-amber-600">Unidades fisicas de regalo</p>
                </div>
              </div>

              {(() => {
                const invoiceUnitsAuto = parseFloat(promoModal.form.total_units?.toString() || promoModal.entry.total_units?.toString() || '0') || 0;
                const invoiceUnits = promoInvoiceUnits !== '' ? (parseFloat(promoInvoiceUnits) || 0) : invoiceUnitsAuto;
                const invoiceValue = parseFloat(promoModal.form.invoice_value?.toString() || promoModal.entry.invoice_value?.toString() || '0') || 0;
                const promoQty = parseFloat(promoUnits || '0');
                const totalUnitsWithPromo = invoiceUnits + promoQty;
                const costSinPromo = invoiceUnits > 0 ? invoiceValue / invoiceUnits : 0;
                const costConPromo = promoQty > 0 && totalUnitsWithPromo > 0 ? invoiceValue / totalUnitsWithPromo : costSinPromo;
                const costRef = promoQty > 0 ? costConPromo : costSinPromo;
                const unitCostActual = parseFloat(promoModal.form.unit_cost || '0');
                const pvActual = parseFloat(promoModal.form.price_pv_sta || promoModal.form.price_pv || '0');
                const pvNuevo = parseFloat(promoNewPrice || '0');
                const pvDistintoAlActual = pvNuevo > 0 && Math.abs(pvNuevo - pvActual) > 0.001;
                const costParaGananciaActual = unitCostActual > 0 ? unitCostActual : costSinPromo;
                const gananciaActual = pvActual > 0 && costParaGananciaActual > 0 ? pvActual - costParaGananciaActual : null;
                const gananciaPctActual = gananciaActual !== null && costParaGananciaActual > 0 ? (gananciaActual / costParaGananciaActual) * 100 : null;
                const costParaNuevoPrecio = promoQty > 0 ? costConPromo : (unitCostActual > 0 ? unitCostActual : costSinPromo);
                const gananciaNuevoPrecio = pvNuevo > 0 && costParaNuevoPrecio > 0 ? pvNuevo - costParaNuevoPrecio : null;
                const gananciaPctNuevo = gananciaNuevoPrecio !== null && costParaNuevoPrecio > 0 ? (gananciaNuevoPrecio / costParaNuevoPrecio) * 100 : null;
                return (
                  <>
                    {pvActual > 0 && (
                      <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center justify-between">
                        <div>
                          <p className="text-xs text-blue-600 font-semibold uppercase tracking-wide">Precio de venta actual</p>
                          <p className="text-2xl font-bold text-blue-800">${pvActual.toFixed(2)}</p>
                          {costParaGananciaActual > 0 && (
                            <p className="text-xs text-blue-500">Costo: ${costParaGananciaActual.toFixed(4)}/ud</p>
                          )}
                        </div>
                        {gananciaActual !== null && (
                          <div className="text-right">
                            <p className="text-xs text-blue-500 font-medium">Ganancia actual</p>
                            <p className={`font-bold text-xl ${gananciaActual >= 0 ? 'text-blue-700' : 'text-red-600'}`}>
                              {gananciaActual >= 0 ? '+' : ''}{gananciaPctActual?.toFixed(1)}%
                            </p>
                            <p className={`text-xs font-semibold ${gananciaActual >= 0 ? 'text-blue-500' : 'text-red-500'}`}>
                              ${gananciaActual.toFixed(4)}/ud
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-1">
                        Nuevo Precio de Venta (PV)
                        <span className="ml-1 text-xs text-gray-400 font-normal">— dejar vacio para mantener ${pvActual > 0 ? pvActual.toFixed(2) : '—'}</span>
                      </label>
                      {costParaNuevoPrecio > 0 && (
                        <div className="mb-2 flex items-center gap-2">
                          <span className="text-xs text-gray-500 font-medium">% ganancia:</span>
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            placeholder="ej: 20"
                            className="w-20 px-2 py-1 border border-amber-300 rounded text-sm focus:ring-1 focus:ring-amber-500 focus:border-amber-500"
                            onChange={(e) => {
                              const pct = parseFloat(e.target.value);
                              if (!isNaN(pct) && pct >= 0) {
                                setPromoNewPrice((+(costParaNuevoPrecio * (1 + pct / 100)).toFixed(2)).toString());
                              }
                            }}
                          />
                          <span className="text-xs text-gray-400">%</span>
                          {promoNewPrice && parseFloat(promoNewPrice) > 0 && costParaNuevoPrecio > 0 && (
                            <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                              = ${parseFloat(promoNewPrice).toFixed(2)} &nbsp;·&nbsp; +{(((parseFloat(promoNewPrice) - costParaNuevoPrecio) / costParaNuevoPrecio) * 100).toFixed(1)}%
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <span className="text-gray-500 font-bold">$</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={promoNewPrice}
                          onChange={(e) => setPromoNewPrice(e.target.value)}
                          className="flex-1 px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                          placeholder={pvActual > 0 ? pvActual.toFixed(2) : '0.00'}
                        />
                      </div>
                      {pvDistintoAlActual && gananciaNuevoPrecio !== null && (
                        <div className={`mt-2 rounded-lg px-3 py-2 flex items-center justify-between ${gananciaNuevoPrecio >= 0 ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                          <div>
                            <p className="text-xs text-gray-500">Costo referencia</p>
                            <p className="text-sm font-bold text-gray-700">${costParaNuevoPrecio.toFixed(4)}/ud</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-gray-500">Ganancia con nuevo precio</p>
                            <p className={`font-bold text-xl ${gananciaNuevoPrecio >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                              {gananciaNuevoPrecio >= 0 ? '+' : ''}{gananciaPctNuevo?.toFixed(1)}%
                            </p>
                            <p className={`text-xs font-semibold ${gananciaNuevoPrecio >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                              ${gananciaNuevoPrecio.toFixed(4)}/ud
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Precios opcionales: mayor, especial, caja */}
                    <div className="border border-gray-200 rounded-lg overflow-hidden">
                      <div className="bg-gray-100 px-3 py-1.5">
                        <p className="text-xs font-bold text-gray-600 uppercase tracking-wide">Precios opcionales</p>
                      </div>
                      <div className="p-3 space-y-3">
                        {([
                          { label: 'P. Mayor', actVal: promoModal.form.price_wholesale, val: promoWholesalePrice, setter: setPromoWholesalePrice, costBase: costRef },
                          { label: 'P. Especial', actVal: promoModal.form.price_special, val: promoSpecialPrice, setter: setPromoSpecialPrice, costBase: costRef },
                          { label: 'P. Caja', actVal: promoModal.form.price_box, val: promoBoxPrice, setter: setPromoBoxPrice, costBase: costRef * (parseFloat(promoModal.form.units_per_box || '1') || 1) },
                        ] as { label: string; actVal: any; val: string; setter: (v: string) => void; costBase: number }[]).map(({ label, actVal, val, setter, costBase }) => {
                          const numVal = parseFloat(val || '0');
                          const pct = costBase > 0 && numVal > 0 ? ((numVal - costBase) / costBase) * 100 : null;
                          const isLoss = pct !== null && pct < 0;
                          const isWarn = pct !== null && pct >= 0 && pct < 10;
                          const isGood = pct !== null && pct >= 10;
                          const badgeCls = isLoss ? 'bg-red-100 text-red-700' : isWarn ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700';
                          const borderCls = val === '' ? 'border-gray-300' : isLoss ? 'border-red-400' : isWarn ? 'border-amber-400' : 'border-green-400';
                          return (
                            <div key={label}>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-semibold text-gray-600">
                                  {label}
                                  {parseFloat(actVal) > 0 && (
                                    <span className="ml-1 text-gray-400 font-normal">(act: ${parseFloat(actVal).toFixed(2)})</span>
                                  )}
                                </label>
                                {pct !== null && (
                                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${badgeCls}`}>
                                    {pct >= 0 ? '+' : ''}{pct.toFixed(1)}% · {(numVal - costBase) >= 0 ? '+' : ''}${(numVal - costBase).toFixed(4)}/ud
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-gray-400 text-sm flex-shrink-0">$</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={val}
                                  onChange={(e) => setter(e.target.value)}
                                  className={`flex-1 px-2 py-1.5 border-2 ${borderCls} rounded-lg text-sm focus:ring-2 focus:ring-amber-400 font-semibold`}
                                  placeholder="0.00"
                                />
                                {costBase > 0 && (
                                  <>
                                    <span className="text-xs text-gray-400 flex-shrink-0">%</span>
                                    <input
                                      type="number"
                                      step="0.1"
                                      value={pct !== null ? pct.toFixed(1) : ''}
                                      onChange={(e) => {
                                        const newPct = parseFloat(e.target.value);
                                        if (!isNaN(newPct)) setter((costBase * (1 + newPct / 100)).toFixed(2));
                                      }}
                                      className="w-16 px-2 py-1.5 border-2 border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 text-center font-mono"
                                      placeholder="0.0"
                                    />
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {promoQty > 0 && (
                      <div className="space-y-2">
                        <div className="bg-gray-50 border border-gray-200 rounded-lg overflow-hidden">
                          <div className="bg-gray-200 px-3 py-1.5">
                            <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Analisis de Costo</p>
                          </div>
                          <div className="p-3 grid grid-cols-2 gap-3">
                            <div className="bg-red-50 border border-red-200 rounded-lg p-2 text-center">
                              <p className="text-xs text-red-600 font-medium mb-0.5">Sin Promocion</p>
                              <p className="text-xs text-red-500">{invoiceUnits} uds · ${invoiceValue.toFixed(2)}</p>
                              <p className="text-xl font-bold text-red-700">${costSinPromo.toFixed(4)}</p>
                              <p className="text-xs text-red-500">costo/unidad</p>
                            </div>
                            <div className="bg-green-50 border border-green-200 rounded-lg p-2 text-center">
                              <p className="text-xs text-green-600 font-medium mb-0.5">Con Promocion</p>
                              <p className="text-xs text-green-500">{totalUnitsWithPromo} uds · ${invoiceValue.toFixed(2)}</p>
                              <p className="text-xl font-bold text-green-700">${costConPromo.toFixed(4)}</p>
                              <p className="text-xs text-green-500">costo/unidad</p>
                            </div>
                          </div>
                          {costSinPromo - costConPromo > 0 && (
                            <div className="border-t border-gray-200 px-3 py-2 bg-green-50 text-center">
                              <p className="text-xs text-green-700 font-bold">
                                Ahorro ${(costSinPromo - costConPromo).toFixed(4)}/ud · Total: ${((costSinPromo - costConPromo) * totalUnitsWithPromo).toFixed(2)}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                          <p className="text-xs text-green-700 font-semibold mb-1">Se va a registrar:</p>
                          <div className="space-y-0.5 text-sm text-green-800">
                            {promoModal.form.stock_warehouse !== undefined && (
                              <p className="text-xs text-blue-700 font-bold">
                                Stock actual en bodega: {promoModal.form.stock_warehouse} uds
                                &nbsp;&rarr;&nbsp;
                                <span className="text-green-700">{promoModal.form.stock_warehouse + promoQty} uds</span>
                              </p>
                            )}
                            <p>+ <strong>{promoUnits}</strong> unidades al stock en bodega (valor $0.00)</p>
                            {pvNuevo > 0 && <p>Precio PV actualizado a <strong>${pvNuevo.toFixed(2)}</strong></p>}
                            {promoWholesalePrice && parseFloat(promoWholesalePrice) > 0 && <p>P. Mayor → <strong>${parseFloat(promoWholesalePrice).toFixed(2)}</strong></p>}
                            {promoSpecialPrice && parseFloat(promoSpecialPrice) > 0 && <p>P. Especial → <strong>${parseFloat(promoSpecialPrice).toFixed(2)}</strong></p>}
                            {promoBoxPrice && parseFloat(promoBoxPrice) > 0 && <p>P. Caja → <strong>${parseFloat(promoBoxPrice).toFixed(2)}</strong></p>}
                            <p className="text-xs text-green-600">Ref: PROMO-{promoModal.entry.invoice_number}</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

            </div>

            <div className="flex-shrink-0 border-t border-gray-200 p-5 flex gap-3">
              <button
                onClick={() => setPromoModal(null)}
                className="flex-1 py-3 border-2 border-gray-300 text-gray-700 rounded-lg font-semibold hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                onClick={savePromoUnits}
                disabled={savingPromo || !promoUnits || parseFloat(promoUnits) <= 0}
                className="flex-1 py-3 bg-amber-500 text-white rounded-lg font-bold hover:bg-amber-600 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {savingPromo ? (
                  <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div> Guardando...</>
                ) : (
                  <><Gift className="w-4 h-4" /> Registrar Promoción</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Retención hecha externamente por el contador */}
      {markRetExtGroup && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="bg-gradient-to-r from-teal-700 to-teal-600 rounded-t-2xl px-6 py-4 flex items-center gap-3">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0">
                <CheckSquare className="w-5 h-5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-white font-bold text-lg leading-tight">Retencion hecha por el contador</h2>
                <p className="text-teal-200 text-xs truncate">Factura: {markRetExtGroup.invoice_number} · {markRetExtGroup.supplier}</p>
              </div>
              <button onClick={() => setMarkRetExtGroup(null)} className="text-white/70 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-sm text-amber-800">
                El contador ya realizo la retencion en su propio sistema. Registra el numero del comprobante para mantener el control en el sistema.
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Numero del comprobante de retencion
                </label>
                <input
                  type="text"
                  value={markRetExtNumero}
                  onChange={e => setMarkRetExtNumero(e.target.value)}
                  placeholder="Ej: 001-001-000000123"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Fecha de emision de la retencion
                </label>
                <input
                  type="date"
                  value={markRetExtFecha}
                  onChange={e => setMarkRetExtFecha(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setMarkRetExtGroup(null)}
                  className="flex-1 px-4 py-2.5 border border-gray-300 rounded-xl text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleConfirmMarkRetExternal}
                  disabled={markRetExtSaving}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-600 text-white rounded-xl text-sm font-bold hover:bg-teal-700 disabled:opacity-50"
                >
                  {markRetExtSaving ? (
                    <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                  ) : (
                    <><CheckSquare className="w-4 h-4" /> Marcar como hecha</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
