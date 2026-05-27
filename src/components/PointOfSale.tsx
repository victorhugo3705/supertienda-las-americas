import { useState, useEffect, useRef } from 'react';
import { ShoppingCart, Trash2, CreditCard, Banknote, Search, Scan, LogOut, LogIn, User, FileText, Save, PlusCircle, Smartphone, Printer, DollarSign, AlertTriangle, PackagePlus, ScanLine, Zap, CheckCircle, Tag, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useStore } from '../contexts/StoreContext';
import LoginModal from './LoginModal';
import InvoiceCreationModal from './InvoiceCreationModal';
import BarcodeScanner from './BarcodeScanner';
import SessionClosureModal from './SessionClosureModal';
import CashRegisterModal from './CashRegisterModal';
import OfflineSyncBanner from './OfflineSyncBanner';
import type { Product, Sale, SaleItem } from '../types/database';
import { printThermalReceipt } from '../utils/thermalPrinter';
import { addToOfflineQueue } from '../utils/offlineQueue';
import CardRechargeModal from './CardRechargeModal';
import CashboxWithdrawalModal from './CashboxWithdrawalModal';

interface CartItem {
  cartItemId: string;
  product: Product;
  quantity: number;
  priceType: 'pv_sta' | 'pv_may' | 'pv_esp' | 'pv_box';
}

interface SavedCartCustomer {
  type: 'ticket' | 'consumidor_final' | 'con_factura';
  name: string;
  identification: string;
  email: string;
  phone: string;
  address: string;
}

interface SavedCart {
  id: string;
  name: string;
  customerName?: string;
  customer?: SavedCartCustomer;
  items: CartItem[];
  paymentMethod: 'cash' | 'card' | 'transfer';
  timestamp: number;
}

export default function PointOfSale({ onViewChange }: { onViewChange?: (view: string) => void }) {
  const { getModuleSession, logoutEmployee } = useAuth();
  const { activeStore } = useStore();
  const moduleSession = getModuleSession('pos');
  const currentEmployee = moduleSession?.employee || null;
  const currentSession = moduleSession?.session || null;
  const [showLoginModal, setShowLoginModal] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'transfer'>('cash');
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [barcodeBuffer, setBarcodeBuffer] = useState('');
  const [lastScanTime, setLastScanTime] = useState(0);
  const scanBufferRef = useRef('');
  const scanTimeRef = useRef(0);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [showResults, setShowResults] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const lastCartItemRef = useRef<HTMLTableRowElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [completedSaleId, setCompletedSaleId] = useState<string | null>(null);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [savedCarts, setSavedCarts] = useState<SavedCart[]>([]);
  const [currentCartId, setCurrentCartId] = useState<string | null>(null);
  const [showCartSelector, setShowCartSelector] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [amountReceived, setAmountReceived] = useState('');
  const [changeAmount, setChangeAmount] = useState(0);
  const [transferType, setTransferType] = useState<'bank' | 'qr' | null>(null);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [paymentProofFile, setPaymentProofFile] = useState<File | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [wholesaleProfit, setWholesaleProfit] = useState(15);
  const [specialProfit, setSpecialProfit] = useState(7);
  const [showReprintModal, setShowReprintModal] = useState(false);
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [reprintSearchTerm, setReprintSearchTerm] = useState('');
  const [printing, setPrinting] = useState<string | null>(null);
  const [systemSettings, setSystemSettings] = useState<any>(null);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [mobileTab, setMobileTab] = useState<'scanner' | 'pay'>('scanner');
  const [showSessionClosureModal, setShowSessionClosureModal] = useState(false);
  const [showCardRechargeModal, setShowCardRechargeModal] = useState(false);
  const [showCashboxWithdrawalModal, setShowCashboxWithdrawalModal] = useState(false);
  const [showCashRegisterOpen, setShowCashRegisterOpen] = useState(false);
  const [showCashRegisterClose, setShowCashRegisterClose] = useState(false);
  const [openingCashAmount, setOpeningCashAmount] = useState<number | null>(null);
  const [activeRegisterNumber, setActiveRegisterNumber] = useState<number>(() => {
    const stored = localStorage.getItem('pos_register_number');
    return stored ? parseInt(stored, 10) : 0;
  });
  const [registerReady, setRegisterReady] = useState(false);
  const [showRegisterSelector, setShowRegisterSelector] = useState(false);
  const [lastScannedProduct, setLastScannedProduct] = useState<{ name: string; timestamp: number } | null>(null);
  const [scanNotFound, setScanNotFound] = useState<{ barcode: string; timestamp: number } | null>(null);
  const [quickRegisterBarcode, setQuickRegisterBarcode] = useState<string | null>(null);
  const [quickRegisterForm, setQuickRegisterForm] = useState({ name: '', price: '', stock: '1' });
  const [quickRegisterLoading, setQuickRegisterLoading] = useState(false);
  const [quickRegisterSuccess, setQuickRegisterSuccess] = useState(false);
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);
  const [stockWarning, setStockWarning] = useState<{ product: Product; available: number; requested: number; cartItemId: string } | null>(null);
  // /product mode: force a new line per selection (weight products)
  const [forceNewLineMode, setForceNewLineMode] = useState(false);
  // *product mode: prompt for direct price to charge
  const [directPriceProduct, setDirectPriceProduct] = useState<Product | null>(null);
  const [directPriceValue, setDirectPriceValue] = useState('');
  const [restockAmount, setRestockAmount] = useState('10');
  const [restockLoading, setRestockLoading] = useState(false);
  const [showLargeBillModal, setShowLargeBillModal] = useState(false);
  const [largeBillAmount, setLargeBillAmount] = useState<50 | 100 | null>(null);
  const [billCustomerName, setBillCustomerName] = useState('');
  const [billCustomerId, setBillCustomerId] = useState('');
  const [billCustomerPhone, setBillCustomerPhone] = useState('');
  const [billPhotoFile, setBillPhotoFile] = useState<File | null>(null);
  const [billPhotoPreview, setBillPhotoPreview] = useState<string | null>(null);
  const billPhotoInputRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [selectedResultIndex, setSelectedResultIndex] = useState(-1);
  const searchResultsRef = useRef<HTMLDivElement>(null);
  const [fundaProducts, setFundaProducts] = useState<Product[]>([]);
  const [showFundaPicker, setShowFundaPicker] = useState(false);
  const [saleCustomerType, setSaleCustomerType] = useState<'ticket' | 'consumidor_final' | 'con_factura'>('ticket');
  const [saleCustomerName, setSaleCustomerName] = useState('');
  const [saleCustomerIdentification, setSaleCustomerIdentification] = useState('');
  const [saleCustomerEmail, setSaleCustomerEmail] = useState('');
  const [saleCustomerPhone, setSaleCustomerPhone] = useState('');
  const [saleCustomerAddress, setSaleCustomerAddress] = useState('');
  const [customerLookupLoading, setCustomerLookupLoading] = useState(false);
  const [customerSriError, setCustomerSriError] = useState('');
  const [customerSriFound, setCustomerSriFound] = useState(false);
  const [customerNameSearch, setCustomerNameSearch] = useState('');
  const [customerNameResults, setCustomerNameResults] = useState<any[]>([]);
  const [customerNameSearchOpen, setCustomerNameSearchOpen] = useState(false);
  const customerNameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pendingInvoiceCustomerType, setPendingInvoiceCustomerType] = useState<'none' | 'final' | 'custom'>('none');
  const [pendingInvoiceCustomerData, setPendingInvoiceCustomerData] = useState<{
    tipo_identificacion: string;
    identificacion: string;
    razon_social: string;
    email: string;
    telefono: string;
    direccion: string;
  } | undefined>(undefined);
  const [showTicketPrintConfirm, setShowTicketPrintConfirm] = useState(false);
  const pendingTicketPrintRef = useRef<{ receiptData: any; printerSettings: any } | null>(null);

  useEffect(() => {
    const cached = (() => {
      try {
        const raw = localStorage.getItem('pos_products_cache');
        return raw ? JSON.parse(raw) as Product[] : [];
      } catch { return []; }
    })();
    if (cached.length > 0) {
      setProducts(cached);
      setFundaProducts(cached.filter((p: Product) => p.name.toUpperCase().startsWith('FUNDA FRUTAS Y VERDURAS')));
      setLoading(false);
    }
    loadProducts();
    loadProfitPercentages();
    loadSystemSettings();

    // Refresh products every 60 seconds to pick up price/stock changes made elsewhere
    const refreshInterval = setInterval(refreshProducts, 60_000);

    // Realtime: refresh immediately on any product change
    const channel = supabase
      .channel('pos_products_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        refreshProducts();
      })
      .subscribe();

    return () => {
      clearInterval(refreshInterval);
      supabase.removeChannel(channel);
    };
  }, []);

  // Load per-register data when register number is confirmed
  useEffect(() => {
    if (activeRegisterNumber > 0 && activeStore?.id) {
      const storeKey = `${activeStore.id}_${activeRegisterNumber}`;
      try { localStorage.setItem('pos_register_number', String(activeRegisterNumber)); } catch (_) {}
      try {
        const rawCart = localStorage.getItem(`pos_current_cart_${storeKey}`);
        const parsedCart = rawCart ? JSON.parse(rawCart) as CartItem[] : [];
        setCart(parsedCart.map(item => ({ ...item, cartItemId: item.cartItemId || crypto.randomUUID() })));
      } catch { setCart([]); }
      try {
        const rawCarts = localStorage.getItem(`pos_saved_carts_${storeKey}`);
        const parsedCarts = rawCarts ? JSON.parse(rawCarts) as SavedCart[] : [];
        setSavedCarts(parsedCarts.map(sc => ({
          ...sc,
          items: sc.items.map(item => ({ ...item, cartItemId: item.cartItemId || crypto.randomUUID() })),
        })));
      } catch { setSavedCarts([]); }
      try {
        const rawPm = localStorage.getItem(`pos_payment_method_${storeKey}`);
        setPaymentMethod((rawPm as 'cash' | 'card' | 'transfer') || 'cash');
      } catch { setPaymentMethod('cash'); }
      setRegisterReady(true);
    }
  }, [activeRegisterNumber, activeStore?.id]);

  useEffect(() => {
    if (activeRegisterNumber > 0 && registerReady && activeStore?.id) {
      const storeKey = `${activeStore.id}_${activeRegisterNumber}`;
      try { localStorage.setItem(`pos_current_cart_${storeKey}`, JSON.stringify(cart)); } catch (_) {}
    }
  }, [cart, activeRegisterNumber, registerReady, activeStore?.id]);

  useEffect(() => {
    if (activeRegisterNumber > 0 && registerReady && activeStore?.id) {
      const storeKey = `${activeStore.id}_${activeRegisterNumber}`;
      try { localStorage.setItem(`pos_saved_carts_${storeKey}`, JSON.stringify(savedCarts)); } catch (_) {}
    }
  }, [savedCarts, activeRegisterNumber, registerReady, activeStore?.id]);

  useEffect(() => {
    if (activeRegisterNumber > 0 && registerReady && activeStore?.id) {
      const storeKey = `${activeStore.id}_${activeRegisterNumber}`;
      try { localStorage.setItem(`pos_payment_method_${storeKey}`, paymentMethod); } catch (_) {}
    }
  }, [paymentMethod, activeRegisterNumber, registerReady, activeStore?.id]);

  useEffect(() => {
    let onlineTimer: ReturnType<typeof setTimeout> | null = null;
    const handleOnline = () => {
      if (onlineTimer) clearTimeout(onlineTimer);
      onlineTimer = setTimeout(() => {
        loadProducts();
        loadProfitPercentages();
        loadSystemSettings();
      }, 1000);
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      if (onlineTimer) clearTimeout(onlineTimer);
    };
  }, []);

  useEffect(() => {
    setTransferType(null);
    setPaymentConfirmed(false);
    setPaymentProofFile(null);
  }, [paymentMethod]);


  useEffect(() => {
    if (!lastScannedProduct) return;
    const timer = setTimeout(() => setLastScannedProduct(null), 3000);
    return () => clearTimeout(timer);
  }, [lastScannedProduct]);

  useEffect(() => {
    if (!scanNotFound) return;
    // Don't auto-dismiss while the user is filling the quick-register form
    if (quickRegisterBarcode !== null) return;
    const timer = setTimeout(() => setScanNotFound(null), 5000);
    return () => clearTimeout(timer);
  }, [scanNotFound, quickRegisterBarcode]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowResults(false);
        setShowFundaPicker(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Shift+TR → Tarjetas y Recargas | Shift+RC → Retiros de Caja
  useEffect(() => {
    const shiftBuffer: string[] = [];
    let shiftBufferTimer: ReturnType<typeof setTimeout> | null = null;

    const handleShiftShortcuts = (event: KeyboardEvent) => {
      if (!event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (!['t', 'r', 'c', 'p'].includes(key)) return;

      // Shift+P → consulta de precio (bloquear todo si ya está abierto)
      if (key === 'p') {
        event.preventDefault();
        onViewChange?.('price-checker');
        return;
      }

      shiftBuffer.push(key);
      if (shiftBufferTimer) clearTimeout(shiftBufferTimer);
      shiftBufferTimer = setTimeout(() => { shiftBuffer.length = 0; }, 600);

      const combo = shiftBuffer.join('');
      if (combo === 'tr') {
        event.preventDefault();
        shiftBuffer.length = 0;
        setShowCardRechargeModal(true);
      } else if (combo === 'rc') {
        event.preventDefault();
        shiftBuffer.length = 0;
        setShowCashboxWithdrawalModal(true);
      }
    };

    document.addEventListener('keydown', handleShiftShortcuts);
    return () => {
      document.removeEventListener('keydown', handleShiftShortcuts);
      if (shiftBufferTimer) clearTimeout(shiftBufferTimer);
    };
  }, []);

  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (cart.length === 0) return;

      const key = event.key.toLowerCase();

      if (key === 'm') {
        if (selectedProductIds.size > 0) {
          setCart(prevCart =>
            prevCart.map(item =>
              selectedProductIds.has(item.cartItemId)
                ? { ...item, priceType: 'pv_may' as const }
                : item
            )
          );
          setSelectedProductIds(new Set());
        } else {
          setCart(prevCart =>
            prevCart.map(item => ({ ...item, priceType: 'pv_may' as const }))
          );
        }
      } else if (key === 'e') {
        if (selectedProductIds.size > 0) {
          setCart(prevCart =>
            prevCart.map(item =>
              selectedProductIds.has(item.cartItemId)
                ? { ...item, priceType: 'pv_esp' as const }
                : item
            )
          );
          setSelectedProductIds(new Set());
        } else {
          setCart(prevCart =>
            prevCart.map(item => ({ ...item, priceType: 'pv_esp' as const }))
          );
        }
      } else if (key === 'n') {
        if (selectedProductIds.size > 0) {
          setCart(prevCart =>
            prevCart.map(item =>
              selectedProductIds.has(item.cartItemId)
                ? { ...item, priceType: 'pv_sta' as const }
                : item
            )
          );
          setSelectedProductIds(new Set());
        } else {
          setCart(prevCart =>
            prevCart.map(item => ({ ...item, priceType: 'pv_sta' as const }))
          );
        }
      } else if (key === 'c') {
        if (selectedProductIds.size > 0) {
          setCart(prevCart =>
            prevCart.map(item =>
              selectedProductIds.has(item.cartItemId)
                ? { ...item, priceType: 'pv_box' as const }
                : item
            )
          );
          setSelectedProductIds(new Set());
        } else {
          setCart(prevCart =>
            prevCart.map(item => ({ ...item, priceType: 'pv_box' as const }))
          );
        }
      }
    };

    document.addEventListener('keydown', handleKeyPress);
    return () => document.removeEventListener('keydown', handleKeyPress);
  }, [selectedProductIds, cart]);


  const loadProfitPercentages = async () => {
    const { data } = await supabase
      .from('system_settings')
      .select('wholesale_profit_percentage, special_profit_percentage')
      .maybeSingle();
    if (data) {
      setWholesaleProfit(Number(data.wholesale_profit_percentage) || 15);
      setSpecialProfit(Number(data.special_profit_percentage) || 7);
    }
  };

  const loadSystemSettings = async () => {
    const { data } = await supabase
      .from('system_settings')
      .select('*')
      .maybeSingle();

    if (data) setSystemSettings(data);
  };

  const openReprintModal = async () => {
    const { data } = await supabase
      .from('sales')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    if (data) setRecentSales(data);
    setShowReprintModal(true);
  };

  const handlePrintReceipt = async (sale: Sale) => {
    if (!systemSettings) {
      alert('No se pueden cargar los datos del sistema');
      return;
    }

    setPrinting(sale.id);

    try {
      const { data: items } = await supabase
        .from('sale_items')
        .select('*')
        .eq('sale_id', sale.id);

      if (!items) {
        throw new Error('No se pudieron cargar los productos de la venta');
      }

      const productIds = items.map((i: any) => i.product_id).filter(Boolean);
      const { data: itemProducts } = await supabase
        .from('products')
        .select('id, has_iva')
        .in('id', productIds);

      const receiptData = {
        sale_number: sale.sale_number,
        created_at: sale.created_at,
        subtotal: parseFloat(sale.subtotal.toString()),
        tax: parseFloat(sale.tax.toString()),
        total: parseFloat(sale.total.toString()),
        payment_method: sale.payment_method,
        amount_received: sale.amount_received ? parseFloat(sale.amount_received.toString()) : undefined,
        change_given: sale.change_given ? parseFloat(sale.change_given.toString()) : undefined,
        items: items.map(item => {
          const prod = itemProducts?.find((p: any) => p.id === item.product_id);
          return {
            product_name: item.product_name,
            quantity: parseFloat(item.quantity.toString()),
            unit_price: parseFloat(item.unit_price.toString()),
            subtotal: parseFloat(item.subtotal.toString()),
            has_iva: prod?.has_iva || false,
          };
        }),
      };

      const { data: employeeData } = await supabase
        .from('users')
        .select('first_name, last_name')
        .eq('id', sale.created_by || '')
        .maybeSingle();

      const cashierName = employeeData
        ? `${employeeData.first_name} ${employeeData.last_name}`.trim()
        : 'N/A';

      const printerSettings = {
        storeName: systemSettings.store_name || 'SUPERTIENDA LAS AMERICAS',
        storeAddress: systemSettings.store_address || 'Dirección de la tienda',
        storePhone: systemSettings.store_phone || 'Tel: 0989973732',
        storeRUC: systemSettings.store_ruc || '0190452190001',
        paperWidth: systemSettings.paper_width || 80,
        cashierName: cashierName,
      };

      await printThermalReceipt(receiptData, printerSettings);
    } catch (error: any) {
      console.error('Error al imprimir:', error);
    } finally {
      setPrinting(null);
    }
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    // Uses a ref-based buffer to work reliably with keydown (GT-9800 and similar scanners)
    const handleKeyDown = (e: KeyboardEvent) => {
      const now = Date.now();
      const diff = now - scanTimeRef.current;

      // Ignore modifier-only keys and Escape (not needed here)
      if (e.key.length > 1 && e.key !== 'Enter') return;

      if (e.key === 'Enter') {
        const code = scanBufferRef.current.trim();
        // Only treat as scanner if arrived fast (< 50ms per char on average = scanner)
        if (code.length > 2) {
          // Clear any search input that might have partial text
          if (searchInputRef.current) searchInputRef.current.value = '';
          searchProductByBarcode(code);
          setBarcodeBuffer('');
        }
        scanBufferRef.current = '';
        scanTimeRef.current = now;
        return;
      }

      // Reset buffer if gap is too large (human typing)
      if (diff > 80) {
        scanBufferRef.current = e.key;
      } else {
        scanBufferRef.current += e.key;
      }
      scanTimeRef.current = now;
      setBarcodeBuffer(scanBufferRef.current);
      setLastScanTime(now);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [products]);

  const playErrorBeep = () => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(200, ctx.currentTime);
      gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.4);
    } catch (_) {}
  };

  const searchProductByBarcode = async (barcode: string) => {
    const trimmedBarcode = barcode.trim();
    if (!trimmedBarcode) return;

    const product = products.find((p) => {
      if (p.sku === trimmedBarcode) return true;
      if (!p.barcode) return false;
      const barcodes = p.barcode.split(',').map(b => b.trim());
      return barcodes.includes(trimmedBarcode);
    });

    if (product) {
      addToCart(product);
      setLastScannedProduct({ name: product.name, timestamp: Date.now() });
      setScanNotFound(null);
      if (searchInputRef.current) {
        searchInputRef.current.value = '';
        setSearchTerm('');
      }
      setShowResults(false);
    } else {
      // Buscar directamente por barcode o SKU en BD (evita límite de 1000 filas)
      const { data: byBarcode } = await supabase
        .from('products')
        .select('*')
        .eq('active', true)
        .ilike('barcode', `%${trimmedBarcode}%`);

      const foundByBarcode = byBarcode?.find((p) => {
        if (!p.barcode) return false;
        const barcodes = p.barcode.split(',').map((b: string) => b.trim());
        return barcodes.includes(trimmedBarcode);
      }) ?? null;

      const { data: bySkuData } = await supabase
        .from('products')
        .select('*')
        .eq('active', true)
        .eq('sku', trimmedBarcode)
        .maybeSingle();

      const foundProduct = foundByBarcode ?? bySkuData ?? null;

      if (foundProduct) {
        addToCart(foundProduct);
        setLastScannedProduct({ name: foundProduct.name, timestamp: Date.now() });
        setScanNotFound(null);
        setProducts(prev =>
          prev.find(p => p.id === foundProduct.id)
            ? prev.map(p => p.id === foundProduct.id ? foundProduct : p)
            : [...prev, foundProduct]
        );
        if (searchInputRef.current) {
          searchInputRef.current.value = '';
          setSearchTerm('');
        }
        setShowResults(false);
      } else {
        playErrorBeep();
        setScanNotFound({ barcode: trimmedBarcode, timestamp: Date.now() });
        setLastScannedProduct(null);
      }
    }
  };

  const PRODUCTS_CACHE_KEY = 'pos_products_cache';

  const saveProductsToCache = (data: Product[]) => {
    try {
      localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(data));
    } catch (_) {}
  };

  const loadProductsFromCache = (): Product[] => {
    try {
      const raw = localStorage.getItem(PRODUCTS_CACHE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  };

  const loadProducts = async () => {
    setLoading(true);

    try {
      let query = supabase
        .from('products')
        .select('*, product_store_stock!left(stock_exhibition, stock_warehouse, store_id)')
        .eq('active', true)
        .order('name');

      if (activeStore?.id) {
        query = query.eq('product_store_stock.store_id', activeStore.id);
      }

      const { data, error } = await query;

      if (data && !error) {
        // Flatten store-specific stock into product fields
        const products = data.map((p: any) => {
          const storeStock = Array.isArray(p.product_store_stock)
            ? p.product_store_stock.find((s: any) => s.store_id === activeStore?.id) || p.product_store_stock[0]
            : null;
          return {
            ...p,
            stock_exhibition: storeStock ? storeStock.stock_exhibition : p.stock_exhibition,
            stock_warehouse: storeStock ? storeStock.stock_warehouse : p.stock_warehouse,
            product_store_stock: undefined,
          };
        }).filter((p: Product) => (p.stock_exhibition || 0) + (p.stock_warehouse || 0) > 0 || p.sold_by_weight);

        setProducts(products);
        const fundas = products.filter((p: Product) =>
          p.name.toUpperCase().startsWith('FUNDA FRUTAS Y VERDURAS')
        );
        setFundaProducts(fundas);
        saveProductsToCache(products);
      } else {
        const cached = loadProductsFromCache();
        if (cached.length > 0) {
          setProducts(cached);
          setFundaProducts(cached.filter((p: Product) => p.name.toUpperCase().startsWith('FUNDA FRUTAS Y VERDURAS')));
        }
      }
    } catch {
      const cached = loadProductsFromCache();
      if (cached.length > 0) {
        setProducts(cached);
        setFundaProducts(cached.filter((p: Product) => p.name.toUpperCase().startsWith('FUNDA FRUTAS Y VERDURAS')));
      }
    }

    setLoading(false);
  };

  const refreshProducts = async () => {
    try {
      let query = supabase
        .from('products')
        .select('*, product_store_stock!left(stock_exhibition, stock_warehouse, store_id)')
        .eq('active', true)
        .order('name');
      if (activeStore?.id) {
        query = query.eq('product_store_stock.store_id', activeStore.id);
      }
      const { data, error } = await query;
      if (data && !error) {
        const products = data.map((p: any) => {
          const storeStock = Array.isArray(p.product_store_stock)
            ? p.product_store_stock.find((s: any) => s.store_id === activeStore?.id) || p.product_store_stock[0]
            : null;
          return {
            ...p,
            stock_exhibition: storeStock ? storeStock.stock_exhibition : p.stock_exhibition,
            stock_warehouse: storeStock ? storeStock.stock_warehouse : p.stock_warehouse,
            product_store_stock: undefined,
          };
        }).filter((p: Product) => (p.stock_exhibition || 0) + (p.stock_warehouse || 0) > 0 || p.sold_by_weight);
        setProducts(products);
        setFundaProducts(products.filter((p: Product) => p.name.toUpperCase().startsWith('FUNDA FRUTAS Y VERDURAS')));
        saveProductsToCache(products);
      }
    } catch { /* silently ignore */ }
  };

  const searchCustomersByName = (query: string) => {
    setCustomerNameSearch(query);
    setCustomerNameSearchOpen(true);
    if (customerNameTimer.current) clearTimeout(customerNameTimer.current);
    if (query.trim().length < 2) { setCustomerNameResults([]); setCustomerNameSearchOpen(false); return; }
    customerNameTimer.current = setTimeout(async () => {
      const { data } = await supabase
        .from('customers')
        .select('identificacion, razon_social, email, telefono, direccion')
        .ilike('razon_social', `%${query.trim()}%`)
        .order('razon_social')
        .limit(8);
      setCustomerNameResults(data || []);
      setCustomerNameSearchOpen(true);
    }, 280);
  };

  const selectCustomerFromSearch = (c: any) => {
    setSaleCustomerIdentification(c.identificacion || '');
    setSaleCustomerName(c.razon_social || '');
    setSaleCustomerEmail((c.email || '').toLowerCase());
    setSaleCustomerPhone(c.telefono || '');
    setSaleCustomerAddress(c.direccion || '');
    setCustomerSriFound(true);
    setCustomerSriError('');
    setCustomerNameSearch('');
    setCustomerNameResults([]);
    setCustomerNameSearchOpen(false);
  };

  const addToCart = (product: Product) => {
    const price = product.price_pv_sta || 0;
    if (price <= 0) {
      playErrorBeep();
      setScanNotFound(null);
      setLastScannedProduct(null);
      alert(`⚠️ PRECIO EN $0\n\n"${product.name}" tiene precio $0.00 y no se puede cobrar.\n\nActualice el precio en Inventario antes de vender.`);
      return;
    }

    // Products sold by weight always get a new line (each weighing is independent)
    if (product.sold_by_weight) {
      setCart(prev => [{ cartItemId: crypto.randomUUID(), product, quantity: 1, priceType: 'pv_sta' }, ...prev]);
      return;
    }

    const totalStock = (product.stock_exhibition || 0) + (product.stock_warehouse || 0);

    // Show restock modal if product has zero stock
    if (totalStock <= 0 && !product.sold_by_weight) {
      setRestockProduct(product);
      setRestockAmount('10');
      return;
    }

    setCart(prev => {
      const existingItem = prev.find((item) => item.product.id === product.id);
      if (existingItem) {
        if (existingItem.quantity < totalStock) {
          const updatedItem = { ...existingItem, quantity: existingItem.quantity + 1 };
          return [updatedItem, ...prev.filter(item => item.product.id !== product.id)];
        } else {
          playErrorBeep();
          setStockWarning({ product, available: totalStock, requested: existingItem.quantity + 1, cartItemId: existingItem.cartItemId });
          return prev;
        }
      } else {
        return [{ cartItemId: crypto.randomUUID(), product, quantity: 1, priceType: 'pv_sta' }, ...prev];
      }
    });
  };

  const updateQuantity = (cartItemId: string, newQuantity: number) => {
    setCart(prev =>
      prev
        .map((item) => {
          if (item.cartItemId === cartItemId) {
            if (newQuantity <= 0) return null;
            const availableStock = (item.product.stock_exhibition || 0) + (item.product.stock_warehouse || 0);
            if (!item.product.sold_by_weight && newQuantity > availableStock) {
              setStockWarning({ product: item.product, available: availableStock, requested: newQuantity, cartItemId });
              return item;
            }
            return { ...item, quantity: newQuantity };
          }
          return item;
        })
        .filter((item): item is CartItem => item !== null)
    );
  };

  const removeFromCart = (cartItemId: string) => {
    setCart(prev => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const updateItemPriceType = (cartItemId: string, newPriceType: 'pv_sta' | 'pv_may' | 'pv_esp' | 'pv_box') => {
    setCart(
      cart.map((item) =>
        item.cartItemId === cartItemId
          ? { ...item, priceType: newPriceType }
          : item
      )
    );
  };

  const captureCurrentCustomer = (): SavedCartCustomer => ({
    type: saleCustomerType,
    name: saleCustomerName,
    identification: saleCustomerIdentification,
    email: saleCustomerEmail,
    phone: saleCustomerPhone,
    address: saleCustomerAddress,
  });

  const applyCartCustomer = (customer?: SavedCartCustomer) => {
    setSaleCustomerType(customer?.type ?? 'ticket');
    setSaleCustomerName(customer?.name ?? '');
    setSaleCustomerIdentification(customer?.identification ?? '');
    setSaleCustomerEmail(customer?.email ?? '');
    setSaleCustomerPhone(customer?.phone ?? '');
    setSaleCustomerAddress(customer?.address ?? '');
  };

  const buildSavedCart = (id: string, items: CartItem[], pMethod: 'cash' | 'card' | 'transfer', number: number): SavedCart => {
    const customer = captureCurrentCustomer();
    const cartName = customer.name.trim() ? customer.name.trim() : `Carrito ${number}`;
    return {
      id,
      name: cartName,
      customerName: customer.name.trim() || undefined,
      customer,
      items: [...items],
      paymentMethod: pMethod,
      timestamp: Date.now(),
    };
  };

  const saveCurrentCart = () => {
    if (cart.length === 0) {
      alert('El carrito está vacío');
      return;
    }

    const nextNumber = savedCarts.length + 1;
    let updatedCarts = savedCarts;

    if (currentCartId) {
      updatedCarts = savedCarts.map(c =>
        c.id === currentCartId ? { ...c, ...buildSavedCart(c.id, cart, paymentMethod, nextNumber), timestamp: c.timestamp } : c
      );
    } else {
      const newCart = buildSavedCart(Date.now().toString(), cart, paymentMethod, nextNumber);
      updatedCarts = [...savedCarts, newCart];
    }

    setSavedCarts(updatedCarts);
    setCart([]);
    setPaymentMethod('cash');
    setCurrentCartId(null);
    applyCartCustomer(undefined);
  };

  const loadCart = (cartId: string) => {
    const savedCart = savedCarts.find(c => c.id === cartId);
    if (!savedCart) return;

    let updatedCarts = savedCarts;

    if (cart.length > 0) {
      if (currentCartId) {
        updatedCarts = savedCarts.map(c =>
          c.id === currentCartId
            ? { ...c, ...buildSavedCart(c.id, cart, paymentMethod, 0), timestamp: c.timestamp }
            : c
        );
      } else {
        const nextNumber = savedCarts.length + 1;
        const newCart = buildSavedCart(Date.now().toString(), cart, paymentMethod, nextNumber);
        updatedCarts = [...savedCarts, newCart];
      }
    }

    setSavedCarts(updatedCarts);
    setCart(savedCart.items);
    setPaymentMethod(savedCart.paymentMethod);
    applyCartCustomer(savedCart.customer);
    setCurrentCartId(cartId);
    setShowCartSelector(false);
  };

  const deleteCart = (cartId: string) => {
    if (!confirm('¿Está seguro de eliminar este carrito?')) return;

    setSavedCarts(savedCarts.filter(c => c.id !== cartId));
    if (currentCartId === cartId) {
      setCart([]);
      setCurrentCartId(null);
      applyCartCustomer(undefined);
    }
  };

  const startNewCart = () => {
    let updatedCarts = savedCarts;

    if (cart.length > 0) {
      if (currentCartId) {
        updatedCarts = savedCarts.map(c =>
          c.id === currentCartId
            ? { ...c, ...buildSavedCart(c.id, cart, paymentMethod, 0), timestamp: c.timestamp }
            : c
        );
      } else {
        const nextNumber = savedCarts.length + 1;
        const newCart = buildSavedCart(Date.now().toString(), cart, paymentMethod, nextNumber);
        updatedCarts = [...savedCarts, newCart];
      }
    }

    setSavedCarts(updatedCarts);
    setCart([]);
    setPaymentMethod('cash');
    setCurrentCartId(null);
    applyCartCustomer(undefined);
    setShowCartSelector(false);
  };

  const toggleProductSelection = (cartItemId: string) => {
    setSelectedProductIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(cartItemId)) {
        newSet.delete(cartItemId);
      } else {
        newSet.add(cartItemId);
      }
      return newSet;
    });
  };

  const selectAllProducts = () => {
    const allIds = new Set(cart.map(item => item.product.id));
    setSelectedProductIds(allIds);
  };

  const deselectAllProducts = () => {
    setSelectedProductIds(new Set());
  };

  const getProductPrice = (product: Product, itemPriceType: 'pv_sta' | 'pv_may' | 'pv_esp' | 'pv_box' = 'pv_sta') => {
    const normalPrice = product.price_pv_sta || 0;

    switch (itemPriceType) {
      case 'pv_may':
        return product.price_wholesale && product.price_wholesale > 0
          ? product.price_wholesale
          : Math.max(0, normalPrice - 0.03);
      case 'pv_esp':
        return product.price_special && product.price_special > 0
          ? product.price_special
          : Math.max(0, normalPrice - 0.04);
      case 'pv_box':
        return (product as any).price_box && (product as any).price_box > 0
          ? (product as any).price_box
          : normalPrice * ((product as any).units_per_box || 1);
      default:
        return normalPrice;
    }
  };

  const calculateTotal = () => {
    return cart.reduce((sum, item) => sum + getProductPrice(item.product, item.priceType) * item.quantity, 0);
  };

  const calculateTotalsWithTax = () => {
    let subtotalWithoutTax = 0;
    let totalTax = 0;
    let totalSavings = 0;

    cart.forEach(item => {
      const itemPrice = getProductPrice(item.product, item.priceType);
      const normalPrice = item.product.price_pv_sta || 0;
      const itemTotal = itemPrice * item.quantity;
      const hasIva = item.product.has_iva || false;
      const ivaPercentage = hasIva ? 15 : 0;

      // Calcular ahorro solo si el precio seleccionado es menor que el precio normal
      if (item.priceType !== 'pv_sta' && itemPrice < normalPrice) {
        const savings = (normalPrice - itemPrice) * item.quantity;
        totalSavings += savings;
      }

      if (ivaPercentage > 0) {
        // Si el producto tiene IVA, el precio ya incluye el IVA
        // Calculamos el precio base sin IVA
        const priceWithoutTax = itemTotal / (1 + ivaPercentage / 100);
        const taxAmount = itemTotal - priceWithoutTax;

        subtotalWithoutTax += priceWithoutTax;
        totalTax += taxAmount;
      } else {
        // Si no tiene IVA, el precio es el subtotal
        subtotalWithoutTax += itemTotal;
      }
    });

    return {
      subtotal: subtotalWithoutTax,
      tax: totalTax,
      total: subtotalWithoutTax + totalTax,
      savings: totalSavings
    };
  };

  const handleProcessPayment = () => {
    if (cart.length === 0) return;
    setTransferType(null);
    setPaymentConfirmed(false);
    setPaymentProofFile(null);
    setAmountReceived('');
    setChangeAmount(0);
    const total = calculateTotalsWithTax().total;
    if (total >= 50) {
      setSaleCustomerType('con_factura');
    } else if (saleCustomerType !== 'con_factura') {
      setSaleCustomerType('ticket');
      setSaleCustomerName('');
      setSaleCustomerIdentification('');
      setSaleCustomerEmail('');
      setSaleCustomerPhone('');
      setSaleCustomerAddress('');
    }
    setShowPaymentModal(true);
  };

  const processSaleOffline = (totals: ReturnType<typeof calculateTotalsWithTax>, received: number, change: number) => {
    const offlineSale = {
      id: `offline_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      timestamp: Date.now(),
      subtotal: totals.subtotal,
      tax: totals.tax,
      total: totals.total,
      payment_method: paymentMethod,
      amount_received: received,
      change_given: change,
      customer_type: saleCustomerType,
      customer_name: saleCustomerType === 'con_factura' ? saleCustomerName : '',
      customer_identification: saleCustomerType === 'con_factura' ? saleCustomerIdentification : '',
      created_by: currentEmployee?.id || null,
      register_number: activeRegisterNumber,
      store_id: activeStore?.id || null,
      items: cart.map(item => {
        const itemPrice = getProductPrice(item.product, item.priceType);
        return {
          product_id: item.product.id,
          product_name: item.product.name,
          quantity: item.quantity,
          unit_price: itemPrice,
          unit_cost: item.product.unit_cost ?? 0,
          subtotal: itemPrice * item.quantity,
        };
      }),
      stock_updates: cart.map(item => {
        const curEx = item.product.stock_exhibition || 0;
        const curWh = item.product.stock_warehouse || 0;
        const deductEx = Math.min(item.quantity, curEx);
        const deductWh = item.quantity - deductEx;
        return {
          product_id: item.product.id,
          new_stock_exhibition: curEx - deductEx,
          new_stock_warehouse: curWh - deductWh,
          total_potential_profit: (item.product.price_pv - item.product.unit_cost) * (curEx + curWh - item.quantity),
          store_id: activeStore?.id || null,
        };
      }),
      synced: false,
    };

    addToOfflineQueue(offlineSale);

    if (systemSettings) {
      const offlineCashier = currentEmployee
        ? `${currentEmployee.first_name} ${currentEmployee.last_name}`.trim()
        : 'N/A';
      const receiptData = {
        sale_number: `OFFLINE-${offlineSale.id.slice(-6).toUpperCase()}`,
        created_at: new Date().toISOString(),
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.total,
        payment_method: paymentMethod,
        amount_received: received,
        change_given: change,
        items: cart.map(item => ({
          product_name: item.product.name,
          quantity: item.quantity,
          unit_price: getProductPrice(item.product, item.priceType),
          subtotal: getProductPrice(item.product, item.priceType) * item.quantity,
          has_iva: item.product.has_iva || false,
        })),
      };
      const printerSettings = {
        storeName: systemSettings.store_name || 'SUPERTIENDA LAS AMERICAS',
        storeAddress: systemSettings.store_address || '',
        storePhone: systemSettings.store_phone || '',
        storeRUC: systemSettings.store_ruc || '',
        paperWidth: systemSettings.paper_width || 80,
        cashierName: offlineCashier,
      };
      pendingTicketPrintRef.current = { receiptData, printerSettings };
      setShowTicketPrintConfirm(true);
    }

    setCart([]);
    setAmountReceived('');
    setChangeAmount(0);
    setPaymentConfirmed(false);
    setPaymentProofFile(null);
    setTransferType(null);
    setLargeBillAmount(null);
    setSaleCustomerType('ticket');
    setSaleCustomerName('');
    setSaleCustomerIdentification('');
    setSaleCustomerEmail('');
    setSaleCustomerPhone('');
    setSaleCustomerAddress('');
    setShowPaymentModal(false);

    if (currentCartId) {
      setSavedCarts(savedCarts.filter(c => c.id !== currentCartId));
      setCurrentCartId(null);
    }

    alert(`Venta guardada localmente (sin internet).\nSe sincronizara automaticamente cuando vuelva la conexion.\nTotal: $${totals.total.toFixed(2)}`);
  };

  const processSale = async () => {
    if (cart.length === 0) return;

    setProcessing(true);

    try {
      const totals = calculateTotalsWithTax();
      const received = parseFloat(amountReceived) || totals.total;
      const change = received - totals.total;

      let paymentProofUrl = null;

      if (paymentMethod === 'transfer' && paymentProofFile) {
        setUploadingProof(true);
        const fileExt = paymentProofFile.name.split('.').pop();
        const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
        const filePath = `${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('payment-proofs')
          .upload(filePath, paymentProofFile);

        if (uploadError) throw uploadError;

        const { data: { publicUrl } } = supabase.storage
          .from('payment-proofs')
          .getPublicUrl(filePath);

        paymentProofUrl = filePath;
        setUploadingProof(false);
      }

      const { data: saleData, error: saleError } = await supabase
        .from('sales')
        .insert([
          {
            subtotal: totals.subtotal,
            tax: totals.tax,
            total: totals.total,
            discount: 0,
            payment_method: paymentMethod,
            status: 'completed',
            amount_received: received,
            change_given: change,
            payment_proof_url: paymentProofUrl,
            created_by: currentEmployee?.id,
            register_number: activeRegisterNumber,
            store_id: activeStore?.id || null,
            customer_type: saleCustomerType,
            customer_name: saleCustomerType === 'con_factura' ? saleCustomerName : '',
            customer_identification: saleCustomerType === 'con_factura' ? saleCustomerIdentification : '',
          },
        ])
        .select()
        .maybeSingle();

      if (saleError) {
        const isNetworkError = saleError.message?.includes('fetch') ||
          saleError.message?.includes('network') ||
          saleError.message?.includes('Failed to fetch') ||
          saleError.message?.includes('NetworkError') ||
          !navigator.onLine;
        if (isNetworkError) {
          processSaleOffline(totals, received, change);
          setProcessing(false);
          return;
        }
        console.error('Sale Error Details:', {
          message: saleError.message,
          details: saleError.details,
          hint: saleError.hint,
          code: saleError.code
        });
        throw saleError;
      }

      if (!saleData) {
        throw new Error('No se pudo crear la venta');
      }

      const saleItems = cart.map((item) => {
        const itemPrice = getProductPrice(item.product, item.priceType);
        const itemTotal = itemPrice * item.quantity;

        return {
          sale_id: saleData.id,
          product_id: item.product.id,
          product_name: item.product.name,
          quantity: item.quantity,
          unit_price: itemPrice,
          unit_cost: item.product.unit_cost ?? 0,
          subtotal: itemTotal,
          has_iva: item.product.has_iva ?? false,
          sold_by_weight: item.product.sold_by_weight ?? false,
        };
      });

      const { error: itemsError } = await supabase.from('sale_items').insert(saleItems);

      if (itemsError) throw itemsError;

      for (const item of cart) {
        const curExhibition = item.product.stock_exhibition || 0;
        const curWarehouse = item.product.stock_warehouse || 0;
        let deductFromExhibition = Math.min(item.quantity, curExhibition);
        let deductFromWarehouse = item.quantity - deductFromExhibition;
        const newStockExhibition = curExhibition - deductFromExhibition;
        const newStockWarehouse = curWarehouse - deductFromWarehouse;
        const newTotalStock = newStockExhibition + newStockWarehouse;
        const totalPotentialProfit = (item.product.price_pv - item.product.unit_cost) * newTotalStock;

        if (activeStore?.id) {
          // Update stock in product_store_stock for the active store
          await supabase
            .from('product_store_stock')
            .update({
              stock_exhibition: newStockExhibition,
              stock_warehouse: newStockWarehouse,
              updated_at: new Date().toISOString(),
            })
            .eq('product_id', item.product.id)
            .eq('store_id', activeStore.id);
        }

        // Also update legacy columns on products for principal store compatibility
        if (!activeStore?.id || activeStore.code === 'principal') {
          await supabase
            .from('products')
            .update({
              stock_exhibition: newStockExhibition,
              stock_warehouse: newStockWarehouse,
              total_potential_profit: totalPotentialProfit,
            })
            .eq('id', item.product.id);
        }
      }

      if (largeBillAmount && billPhotoFile && billCustomerName && billCustomerId) {
        const fileExt = billPhotoFile.name.split('.').pop();
        const fileName = `bill_${saleData.id}_${Date.now()}.${fileExt}`;
        const filePath = `${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('bill-photos')
          .upload(filePath, billPhotoFile);

        if (!uploadError) {
          const { data: { publicUrl } } = supabase.storage
            .from('bill-photos')
            .getPublicUrl(filePath);

          await supabase
            .from('large_bill_transactions')
            .insert([
              {
                sale_id: saleData.id,
                bill_amount: largeBillAmount,
                customer_name: billCustomerName,
                customer_id: billCustomerId,
                customer_phone: billCustomerPhone || null,
                bill_photo_url: filePath,
                created_by: currentEmployee?.id,
              },
            ]);
        }
      }

      // Auto-save new customer when paying with invoice
      if (saleCustomerType === 'con_factura' && saleCustomerIdentification.trim().length >= 10 && saleCustomerName.trim()) {
        const { data: existingCustomer } = await supabase
          .from('customers')
          .select('id')
          .eq('identificacion', saleCustomerIdentification.trim())
          .maybeSingle();
        if (!existingCustomer) {
          await supabase.from('customers').insert({
            identificacion: saleCustomerIdentification.trim(),
            razon_social: saleCustomerName.trim(),
            email: saleCustomerEmail.trim() || null,
            telefono: saleCustomerPhone.trim() || null,
            direccion: saleCustomerAddress.trim() || null,
            tipo_identificacion: saleCustomerIdentification.trim().length === 13 ? 'RUC' : 'CEDULA',
          });
        }
      }

      setCompletedSaleId(saleData.id);
      setShowPaymentModal(false);
      setBillCustomerName('');
      setBillCustomerId('');
      setBillCustomerPhone('');
      setBillPhotoFile(null);
      setBillPhotoPreview(null);

      if (saleCustomerType === 'ticket') {
        if (systemSettings) {
          const currentCashier = currentEmployee
            ? `${currentEmployee.first_name} ${currentEmployee.last_name}`.trim()
            : 'N/A';
          const receiptData = {
            sale_number: saleData.sale_number || saleData.id,
            created_at: saleData.created_at,
            subtotal: totals.subtotal,
            tax: totals.tax,
            total: totals.total,
            payment_method: paymentMethod,
            amount_received: parseFloat(amountReceived) || totals.total,
            change_given: change,
            items: cart.map(item => {
              const itemPrice = getProductPrice(item.product, item.priceType);
              return {
                product_name: item.product.name,
                quantity: item.quantity,
                unit_price: itemPrice,
                subtotal: itemPrice * item.quantity,
                has_iva: item.product.has_iva || false,
              };
            }),
          };
          const printerSettings = {
            storeName: systemSettings.store_name || 'SUPERTIENDA LAS AMERICAS',
            storeAddress: systemSettings.store_address || '',
            storePhone: systemSettings.store_phone || '',
            storeRUC: systemSettings.store_ruc || '',
            paperWidth: systemSettings.paper_width || 80,
            cashierName: currentCashier,
          };
          pendingTicketPrintRef.current = { receiptData, printerSettings };
          setShowTicketPrintConfirm(true);
        }
        setCart([]);
        setAmountReceived('');
        setChangeAmount(0);
        setPaymentConfirmed(false);
        setPaymentProofFile(null);
        setTransferType(null);
        setLargeBillAmount(null);
        setSaleCustomerType('ticket');
        setSaleCustomerName('');
        setSaleCustomerIdentification('');
        setSaleCustomerEmail('');
        setSaleCustomerPhone('');
        setSaleCustomerAddress('');
      } else if (saleCustomerType === 'consumidor_final') {
        setPendingInvoiceCustomerType('final');
        setPendingInvoiceCustomerData(undefined);
        setShowInvoiceModal(true);
      } else {
        setPendingInvoiceCustomerType('custom');
        setPendingInvoiceCustomerData({
          tipo_identificacion: saleCustomerIdentification.length > 10 ? 'ruc' : 'cedula',
          identificacion: saleCustomerIdentification,
          razon_social: saleCustomerName,
          email: saleCustomerEmail,
          telefono: saleCustomerPhone,
          direccion: saleCustomerAddress,
        });
        setShowInvoiceModal(true);
      }

      if (currentCartId) {
        setSavedCarts(savedCarts.filter(c => c.id !== currentCartId));
        setCurrentCartId(null);
      }

      loadProducts();
    } catch (error) {
      console.error('Error completo:', error);
      alert(`Error al procesar la venta: ${error instanceof Error ? error.message : JSON.stringify(error)}`);
    } finally {
      setProcessing(false);
    }
  };

  const handleSearchChange = (value: string) => {
    // Detect special prefixes: / = force separate line (weight), * = direct price entry
    const isWeightPrefix = value.startsWith('/');
    const isDirectPricePrefix = value.startsWith('*');
    setForceNewLineMode(isWeightPrefix);
    const effectiveValue = (isWeightPrefix || isDirectPricePrefix) ? value.slice(1) : value;

    setSearchTerm(value);
    setSelectedResultIndex(-1);

    const isFundaSearch = effectiveValue.trim().toLowerCase().includes('funda frutas') ||
      effectiveValue.trim().toLowerCase() === 'funda f' ||
      effectiveValue.trim().toLowerCase() === 'funda fr' ||
      effectiveValue.trim().toLowerCase() === 'funda fru';

    if (isFundaSearch && fundaProducts.length > 0) {
      setShowFundaPicker(true);
      setShowResults(false);
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
      return;
    } else {
      setShowFundaPicker(false);
    }

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (effectiveValue.trim().length > 0) {
      const trimmed = effectiveValue.trim();
      const isNumericCode = /^\d{4,}$/.test(trimmed);

      if (isNumericCode && !isWeightPrefix && !isDirectPricePrefix) {
        const exactMatch = products.find(p => {
          if (p.sku === trimmed) return true;
          if (!p.barcode) return false;
          return p.barcode.split(',').map(b => b.trim()).includes(trimmed);
        });
        if (exactMatch) {
          addToCart(exactMatch);
          setLastScannedProduct({ name: exactMatch.name, timestamp: Date.now() });
          setScanNotFound(null);
          setSearchTerm('');
          setSearchResults([]);
          setShowResults(false);
          setForceNewLineMode(false);
          if (searchInputRef.current) searchInputRef.current.value = '';
          return;
        }
      }

      searchTimeoutRef.current = setTimeout(async () => {
        const fallbackSearch = () => {
          const cached = loadProductsFromCache();
          const term = effectiveValue.trim().toLowerCase();
          const filtered = cached.filter(p =>
            p.active &&
            (p.stock_exhibition > 0 || p.stock_warehouse > 0 || p.sold_by_weight) &&
            (
              p.name.toLowerCase().includes(term) ||
              (p.sku && p.sku.toLowerCase().includes(term)) ||
              (p.barcode && p.barcode.toLowerCase().includes(term))
            )
          ).slice(0, 50);
          setSearchResults(filtered);
          setShowResults(filtered.length > 0);
        };

        try {
          const term = effectiveValue.trim();

          // Primero: productos cuyo nombre empieza con el término
          const { data: startsWith, error: err1 } = await supabase
            .from('products')
            .select('*')
            .eq('active', true)
            .or('stock_exhibition.gt.0,stock_warehouse.gt.0,sold_by_weight.eq.true')
            .ilike('name', `${term}%`)
            .order('name')
            .limit(50);

          if (err1) { fallbackSearch(); return; }

          // Segundo: productos que contienen el término pero NO empiezan con él
          const { data: contains, error: err2 } = await supabase
            .from('products')
            .select('*')
            .eq('active', true)
            .or('stock_exhibition.gt.0,stock_warehouse.gt.0,sold_by_weight.eq.true')
            .or(`name.ilike.%${term}%,sku.ilike.%${term}%,barcode.ilike.%${term}%`)
            .not('name', 'ilike', `${term}%`)
            .order('name')
            .limit(50);

          if (err2) { fallbackSearch(); return; }

          const startIds = new Set((startsWith || []).map((p: any) => p.id));
          const combined = [
            ...(startsWith || []),
            ...(contains || []).filter((p: any) => !startIds.has(p.id)),
          ].slice(0, 50);

          setSearchResults(combined);
          setShowResults(combined.length > 0);
        } catch {
          fallbackSearch();
        }
      }, 300);
    } else {
      setSearchResults([]);
      setShowResults(false);
      setShowFundaPicker(false);
      setForceNewLineMode(false);
    }
  };

  const handleSelectFunda = (product: Product) => {
    addToCart(product);
    setSearchTerm('');
    setSearchResults([]);
    setShowResults(false);
    setShowFundaPicker(false);
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  };

  const handleSelectProduct = (product: Product) => {
    const currentSearch = searchTerm;
    const isDirectPricePrefix = currentSearch.startsWith('*');

    if (isDirectPricePrefix) {
      // * mode: open direct-price modal instead of adding to cart
      setDirectPriceProduct(product);
      setDirectPriceValue('');
      setSearchTerm('');
      setSearchResults([]);
      setShowResults(false);
      setForceNewLineMode(false);
      return;
    }

    if (forceNewLineMode) {
      // / mode: always add as a new separate line regardless of sold_by_weight
      setCart(prev => [{ cartItemId: crypto.randomUUID(), product, quantity: 1, priceType: 'pv_sta' }, ...prev]);
    } else {
      addToCart(product);
    }
    setSearchTerm('');
    setSearchResults([]);
    setShowResults(false);
    setForceNewLineMode(false);
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  };

  if (!currentEmployee || !currentSession || currentSession.module !== 'pos') {
    return (
      <div className="min-h-[70vh] bg-gradient-to-br from-blue-900 via-blue-800 to-blue-700 flex items-center justify-center rounded-2xl relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 rounded-2xl" style={{backgroundImage: 'radial-gradient(circle at 25% 25%, white 1px, transparent 1px), radial-gradient(circle at 75% 75%, white 1px, transparent 1px)', backgroundSize: '40px 40px'}} />
        <div className="relative flex flex-col items-center gap-8">
          <div className="bg-white rounded-2xl shadow-2xl px-10 py-8 flex flex-col items-center gap-2">
            <img src="/WhatsApp_Image_2026-03-10_at_3.08.06_PM.jpeg" alt="Supertienda Las Americas" className="h-20 object-contain" />
            <p className="text-gray-500 text-sm font-medium tracking-wide">Sistema de Punto de Venta</p>
          </div>
          <button
            onClick={() => setShowLoginModal(true)}
            className="flex items-center gap-3 px-8 py-4 bg-white text-blue-700 font-bold text-lg rounded-2xl shadow-xl hover:bg-blue-50 transition-all hover:scale-105 active:scale-95"
          >
            <LogIn className="w-6 h-6" />
            Iniciar Sesión
          </button>
        </div>

        {showLoginModal && (
          <LoginModal
            onClose={() => setShowLoginModal(false)}
            onSuccess={(regNum) => {
              if (regNum !== undefined) setActiveRegisterNumber(regNum);
              setShowLoginModal(false);
              loadProducts();
            }}
            type="employee"
            module="pos"
            title="Iniciar Sesión - Punto de Venta"
          />
        )}
      </div>
    );
  }

  if (loading) {
    return <div className="text-center py-12">Cargando productos...</div>;
  }

  if (activeRegisterNumber === 0 || showRegisterSelector) {
    return (
      <div className="min-h-[70vh] bg-gradient-to-br from-blue-900 via-blue-800 to-blue-700 flex items-center justify-center rounded-2xl relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 rounded-2xl" style={{backgroundImage: 'radial-gradient(circle at 25% 25%, white 1px, transparent 1px), radial-gradient(circle at 75% 75%, white 1px, transparent 1px)', backgroundSize: '40px 40px'}} />
        <div className="relative bg-white rounded-2xl shadow-2xl p-8 flex flex-col items-center gap-6 w-full max-w-sm mx-4">
          <div className="flex flex-col items-center gap-2">
            <div className="bg-blue-100 rounded-full p-4">
              <ShoppingCart className="w-8 h-8 text-blue-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Seleccionar Caja</h2>
            <p className="text-sm text-gray-500 text-center">Elige el punto de cobro que vas a operar</p>
          </div>
          <div className="grid grid-cols-3 gap-3 w-full">
            {[1, 2, 3].map(n => (
              <button
                key={n}
                onClick={() => {
                  setActiveRegisterNumber(n);
                  setShowRegisterSelector(false);
                }}
                className="flex flex-col items-center gap-2 py-4 px-2 rounded-xl border-2 border-blue-200 bg-blue-50 text-blue-700 font-bold hover:border-blue-600 hover:bg-blue-100 hover:shadow-md transition-all active:scale-95"
              >
                <ShoppingCart className="w-7 h-7 text-blue-600" />
                <span className="text-sm">Caja {n}</span>
              </button>
            ))}
          </div>
          {currentEmployee && (
            <p className="text-xs text-gray-400">{currentEmployee.first_name} {currentEmployee.last_name}</p>
          )}
        </div>
      </div>
    );
  }



  return (
    <div className="h-[100dvh] flex flex-col bg-gray-50">
      <OfflineSyncBanner onSyncComplete={loadProducts} />

      {/* ── HEADER ── */}
      <div className="bg-white shadow-sm border-b border-gray-200 flex-shrink-0">
        {/* Desktop header */}
        <div className="hidden lg:block px-4 py-3">
          <div className="flex items-center justify-between max-w-7xl mx-auto">
            <div className="flex items-center space-x-3">
              {currentEmployee.photo_url ? (
                <img src={currentEmployee.photo_url} alt={`${currentEmployee.first_name} ${currentEmployee.last_name}`} className="w-10 h-10 rounded-full object-cover border-2 border-blue-300" />
              ) : (
                <User className="w-10 h-10 text-gray-400 border border-gray-300 rounded-full p-2" />
              )}
              <div>
                <p className="text-sm font-semibold text-gray-900">{currentEmployee.first_name} {currentEmployee.last_name}</p>
                <div className="flex items-center gap-2">
                  <p className="text-xs text-gray-500">Punto de Venta</p>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
                    <ShoppingCart className="w-3 h-3" /> Caja {activeRegisterNumber}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-xs text-gray-500">Apertura</p>
                <p className="text-xs font-medium text-gray-700">{new Date(currentSession.login_time).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</p>
              </div>
              {openingCashAmount !== null && (
                <div className="text-right bg-green-50 border border-green-200 rounded px-2 py-1">
                  <p className="text-xs text-green-600">Caja apertura</p>
                  <p className="text-xs font-bold text-green-700">${openingCashAmount.toFixed(2)}</p>
                </div>
              )}
              <div className="text-right">
                <p className="text-xs text-gray-500">Hora actual</p>
                <p className="text-xs font-medium text-gray-700">{currentTime.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setShowCashRegisterOpen(true)} className="flex items-center px-3 py-1.5 text-sm text-white bg-green-600 hover:bg-green-700 rounded-md transition-colors"><DollarSign className="w-4 h-4 mr-1" />Apertura</button>
                <button onClick={() => setShowCashRegisterClose(true)} className="flex items-center px-3 py-1.5 text-sm text-white bg-orange-600 hover:bg-orange-700 rounded-md transition-colors"><DollarSign className="w-4 h-4 mr-1" />Cierre Caja</button>
                <button onClick={() => setShowCartSelector(!showCartSelector)} className="flex items-center px-3 py-1.5 text-sm text-white bg-blue-500 hover:bg-blue-600 rounded-md transition-colors relative">
                  <ShoppingCart className="w-4 h-4 mr-1.5" />Carritos
                  {savedCarts.length > 0 && <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">{savedCarts.length}</span>}
                </button>
                <button onClick={openReprintModal} className="flex items-center px-3 py-1.5 text-sm text-white bg-gray-600 hover:bg-gray-700 rounded-md transition-colors"><Printer className="w-4 h-4 mr-1.5" />Reimprimir</button>
                {onViewChange && <button onClick={() => onViewChange('price-checker')} className="flex items-center px-3 py-1.5 text-sm text-gray-700 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md transition-colors font-semibold"><Tag className="w-4 h-4 mr-1.5 text-amber-600" />Consultar Precio</button>}
                <button onClick={() => setShowSessionClosureModal(true)} className="flex items-center px-3 py-1.5 text-sm text-white bg-red-500 hover:bg-red-600 rounded-md transition-colors"><LogOut className="w-4 h-4 mr-1.5" />Cerrar Sesión</button>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile header */}
        <div className="lg:hidden px-3 py-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {currentEmployee.photo_url ? (
                <img src={currentEmployee.photo_url} alt="" className="w-8 h-8 rounded-full object-cover border-2 border-blue-300" />
              ) : (
                <User className="w-8 h-8 text-gray-400 border border-gray-300 rounded-full p-1.5" />
              )}
              <div>
                <p className="text-xs font-bold text-gray-900">{currentEmployee.first_name} {currentEmployee.last_name}</p>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
                  <ShoppingCart className="w-3 h-3" /> Caja {activeRegisterNumber}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button onClick={() => setShowCashRegisterOpen(true)} className="p-2 text-white bg-green-600 hover:bg-green-700 rounded-lg" title="Apertura de caja"><DollarSign className="w-4 h-4" /></button>
              <button onClick={() => setShowCashRegisterClose(true)} className="p-2 text-white bg-orange-600 hover:bg-orange-700 rounded-lg" title="Cierre de caja"><X className="w-4 h-4" /></button>
              <button onClick={() => setShowCartSelector(!showCartSelector)} className="relative p-2 text-white bg-blue-500 hover:bg-blue-600 rounded-lg" title="Carritos guardados">
                <Save className="w-4 h-4" />
                {savedCarts.length > 0 && <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center leading-none">{savedCarts.length}</span>}
              </button>
              <button onClick={openReprintModal} className="p-2 text-white bg-gray-600 hover:bg-gray-700 rounded-lg" title="Reimprimir"><Printer className="w-4 h-4" /></button>
              <button onClick={() => setShowSessionClosureModal(true)} className="p-2 text-white bg-red-500 hover:bg-red-600 rounded-lg" title="Cerrar sesión"><LogOut className="w-4 h-4" /></button>
            </div>
          </div>
        </div>
      </div>

      {/* ── MOBILE LAYOUT ── */}
      <div className="lg:hidden flex flex-col flex-1 overflow-hidden">
        {/* Tab bar */}
        <div className="flex-shrink-0 flex border-b border-gray-200 bg-white">
          <button
            onClick={() => setMobileTab('scanner')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 text-sm font-bold border-b-2 transition-colors ${mobileTab === 'scanner' ? 'border-blue-600 text-blue-700 bg-blue-50' : 'border-transparent text-gray-500'}`}
          >
            <Scan className="w-4 h-4" />
            Escáner
            {cart.length > 0 && <span className="inline-flex items-center justify-center bg-blue-600 text-white text-xs font-bold rounded-full min-w-[20px] h-5 px-1">{cart.length}</span>}
          </button>
          <button
            onClick={() => setMobileTab('pay')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 text-sm font-bold border-b-2 transition-colors ${mobileTab === 'pay' ? 'border-green-600 text-green-700 bg-green-50' : 'border-transparent text-gray-500'}`}
          >
            <Banknote className="w-4 h-4" />
            Cobrar
            {cart.length > 0 && <span className="inline-flex items-center justify-center bg-green-600 text-white text-xs font-bold rounded-full px-2 h-5 text-xs">${calculateTotalsWithTax().total.toFixed(2)}</span>}
          </button>
        </div>

        {/* Scanner tab */}
        {mobileTab === 'scanner' && (
          <div className="flex flex-col flex-1 overflow-hidden bg-white">
            {/* Search bar */}
            <div className="flex-shrink-0 p-3 bg-gradient-to-r from-blue-600 to-blue-700">
              <div className="relative" ref={searchContainerRef}>
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5 z-10" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Buscar producto o escanear codigo..."
                  value={searchTerm}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') { e.preventDefault(); if (showResults && searchResults.length > 0) { setSelectedResultIndex(i => Math.min(i + 1, searchResults.length - 1)); } return; }
                    if (e.key === 'ArrowUp') { e.preventDefault(); if (showResults && searchResults.length > 0) { setSelectedResultIndex(i => Math.max(i - 1, 0)); } return; }
                    if (e.key === 'Escape') { setShowResults(false); setSelectedResultIndex(-1); return; }
                    if (e.key === 'Enter' && searchTerm.trim()) {
                      e.preventDefault();
                      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
                      if (selectedResultIndex >= 0 && searchResults[selectedResultIndex]) { handleSelectProduct(searchResults[selectedResultIndex]); setSelectedResultIndex(-1); return; }
                      const term = searchTerm.trim();
                      if (searchResults.length === 1) { handleSelectProduct(searchResults[0]); }
                      else { const exactMatch = searchResults.find(p => { if (p.sku === term) return true; if (!p.barcode) return false; return p.barcode.split(',').map(b => b.trim()).includes(term); }); if (exactMatch) { handleSelectProduct(exactMatch); } else { searchProductByBarcode(term); setSearchTerm(''); setShowResults(false); } }
                      setSelectedResultIndex(-1);
                    }
                  }}
                  onFocus={() => { if (searchResults.length > 0) setShowResults(true); }}
                  className="w-full pl-10 pr-14 py-3 border-2 border-white rounded-xl focus:ring-4 focus:ring-blue-300 text-base font-medium shadow-lg"
                  autoComplete="off"
                  inputMode="search"
                />
                <button onClick={() => setShowBarcodeScanner(true)} className="absolute right-2 top-1/2 transform -translate-y-1/2 p-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors shadow-lg">
                  <Scan className="w-5 h-5" />
                </button>
                {showResults && searchResults.length > 0 && (
                  <div ref={searchResultsRef} className="absolute z-50 w-full mt-2 bg-white border-2 border-gray-200 rounded-xl shadow-2xl max-h-[60vh] overflow-y-auto">
                    {searchResults.map((product, idx) => (
                      <button key={product.id} data-idx={idx} onClick={() => { handleSelectProduct(product); setSelectedResultIndex(-1); }} className={`w-full text-left px-4 py-3 border-b border-gray-100 last:border-b-0 transition-colors ${selectedResultIndex === idx ? 'bg-blue-100' : 'hover:bg-blue-50'}`}>
                        <div className="flex justify-between items-center">
                          <div className="flex-1 min-w-0 pr-2">
                            <p className="text-base font-bold text-gray-900 truncate">{product.name}</p>
                            <p className="text-xs text-gray-500 truncate">{product.sku && `SKU: ${product.sku}`}{product.sku && product.barcode && ' | '}{product.barcode && `Cód: ${product.barcode}`}</p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="text-lg font-black text-blue-700">${(product.price_pv_sta || product.price || 0).toFixed(2)}</p>
                            <p className={`text-xs font-semibold ${(product.stock_exhibition || 0) + (product.stock_warehouse || 0) > 0 ? 'text-green-600' : 'text-red-600'}`}>
                              Stock: {(product.stock_exhibition || 0) + (product.stock_warehouse || 0)}
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {showResults && searchTerm.length > 0 && searchResults.length === 0 && (
                  <div className="absolute z-50 w-full mt-2 bg-white border-2 border-gray-200 rounded-xl shadow-2xl p-4">
                    <p className="text-sm text-gray-500 text-center">No se encontraron productos</p>
                  </div>
                )}
                {showFundaPicker && fundaProducts.length > 0 && (
                  <div className="absolute z-50 w-full mt-2 bg-white border-2 border-green-300 rounded-xl shadow-2xl overflow-hidden">
                    <div className="bg-green-600 px-4 py-3 flex items-center justify-between">
                      <span className="text-white font-bold text-base">Funda Frutas y Verduras</span>
                      <button onClick={() => { setShowFundaPicker(false); setSearchTerm(''); }} className="text-white hover:text-green-200 text-lg font-bold">x</button>
                    </div>
                    <div className="p-3 grid grid-cols-2 gap-3">
                      {fundaProducts.sort((a, b) => (a.price_pv_sta || 0) - (b.price_pv_sta || 0)).map((funda) => {
                        const price = funda.price_pv_sta || funda.price || 0;
                        const isOne = price <= 1;
                        return (
                          <button key={funda.id} onClick={() => handleSelectFunda(funda)} className={`flex flex-col items-center justify-center p-4 rounded-xl border-2 transition-all ${isOne ? 'bg-green-50 border-green-400' : 'bg-blue-50 border-blue-400'}`}>
                            <span className={`text-3xl font-black mb-1 ${isOne ? 'text-green-700' : 'text-blue-700'}`}>${price.toFixed(2)}</span>
                            <span className={`text-sm font-semibold ${isOne ? 'text-green-600' : 'text-blue-600'}`}>{isOne ? 'Funda pequeña' : 'Funda grande'}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Last scanned / not found banners */}
            {lastScannedProduct && (
              <div className="flex items-center gap-2 px-3 py-2 bg-green-50 border-b border-green-200 flex-shrink-0 animate-pulse">
                <div className="w-2 h-2 rounded-full bg-green-500 flex-shrink-0" />
                <span className="text-xs font-semibold text-green-700 truncate">Agregado: {lastScannedProduct.name}</span>
              </div>
            )}
            {scanNotFound && (
              <div className="flex items-center gap-2 px-3 py-2 bg-red-100 border-b-2 border-red-400 flex-shrink-0">
                <div className="w-2 h-2 rounded-full bg-red-600 flex-shrink-0 animate-pulse" />
                <span className="text-sm font-bold text-red-700 truncate">NO ENCONTRADO: {scanNotFound.barcode}</span>
              </div>
            )}

            {/* Products list header */}
            <div className="flex-shrink-0 bg-blue-600 px-3 py-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">PRODUCTOS</h3>
                {cart.length > 0 && <span className="bg-white/20 text-white text-xs font-bold px-2 py-0.5 rounded-full">{cart.length}</span>}
              </div>
              {cart.length > 0 && (
                <div className="flex items-center gap-2">
                  {selectedProductIds.size > 0 && (
                    <button onClick={deselectAllProducts} className="text-xs bg-blue-500 hover:bg-blue-400 text-white px-2 py-1 rounded-lg font-bold">Limpiar sel.</button>
                  )}
                  <button onClick={() => { if (confirm('¿Borrar todos los productos del carrito?')) { setCart([]); setSelectedProductIds(new Set()); } }} className="flex items-center gap-1 text-xs bg-red-500 hover:bg-red-400 text-white px-2 py-1 rounded-lg font-bold">
                    <Trash2 className="w-3 h-3" />Borrar
                  </button>
                </div>
              )}
            </div>

            {/* Cart items — scrollable */}
            {cart.length === 0 ? (
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center">
                  <ShoppingCart className="w-16 h-16 text-gray-300 mx-auto mb-3" />
                  <p className="text-base text-gray-400">Agregue productos para comenzar</p>
                </div>
              </div>
            ) : (
              <div ref={tableScrollRef} className="flex-1 overflow-y-auto">
                <table className="w-full">
                  <thead className="bg-gray-100 sticky top-0 z-10">
                    <tr>
                      <th className="px-2 py-2 text-left text-xs font-bold text-gray-700 w-8">
                        <input type="checkbox" checked={selectedProductIds.size === cart.length && cart.length > 0} onChange={(e) => e.target.checked ? selectAllProducts() : deselectAllProducts()} className="w-4 h-4 cursor-pointer" />
                      </th>
                      <th className="px-2 py-2 text-left text-xs font-bold text-gray-700">Producto</th>
                      <th className="px-2 py-2 text-center text-xs font-bold text-gray-700 w-20">Cant.</th>
                      <th className="px-2 py-2 text-right text-xs font-bold text-gray-700 w-20">Total</th>
                      <th className="px-1 py-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {cart.map((item) => {
                      const price = item.priceType === 'pv_may' ? item.product.price_wholesale
                        : item.priceType === 'pv_esp' ? item.product.price_special
                        : item.priceType === 'pv_box' ? item.product.price_box
                        : (item.product.price_pv_sta || item.product.price || 0);
                      const itemTotal = price * item.quantity;
                      const isSelected = selectedProductIds.has(item.cartItemId);
                      return (
                        <tr key={item.cartItemId} onClick={() => toggleProductSelection(item.cartItemId)} className={`border-b border-gray-100 cursor-pointer transition-colors ${isSelected ? 'bg-blue-50 border-l-4 border-l-blue-500' : 'hover:bg-gray-50'}`}>
                          <td className="px-2 py-2" onClick={(e) => { e.stopPropagation(); toggleProductSelection(item.cartItemId); }}>
                            <input type="checkbox" checked={isSelected} onChange={() => {}} className="w-4 h-4 cursor-pointer" />
                          </td>
                          <td className="px-2 py-2">
                            <p className="text-xs font-semibold text-gray-900 leading-tight line-clamp-2">{item.product.name}</p>
                            <p className="text-xs text-blue-600 font-bold">${price.toFixed(2)}</p>
                          </td>
                          <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-center gap-1">
                              <button onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)} className="w-7 h-7 flex items-center justify-center bg-gray-200 hover:bg-gray-300 rounded-lg text-gray-700 font-bold text-base">-</button>
                              <span className="w-8 text-center text-sm font-bold">{item.quantity}</span>
                              <button onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)} className="w-7 h-7 flex items-center justify-center bg-gray-200 hover:bg-gray-300 rounded-lg text-gray-700 font-bold text-base">+</button>
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right">
                            <span className="text-sm font-bold text-gray-900">${itemTotal.toFixed(2)}</span>
                          </td>
                          <td className="px-1 py-2" onClick={(e) => e.stopPropagation()}>
                            <button onClick={() => removeFromCart(item.cartItemId)} className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Quick pay button at bottom when cart has items */}
            {cart.length > 0 && (
              <div className="flex-shrink-0 p-2 bg-gray-50 border-t border-gray-200">
                <button onClick={() => setMobileTab('pay')} className="w-full bg-gradient-to-r from-green-600 to-green-700 text-white py-3 rounded-lg font-bold text-base flex items-center justify-center gap-2 shadow">
                  <Banknote className="w-5 h-5" />
                  Cobrar ${calculateTotalsWithTax().total.toFixed(2)}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Pay tab */}
        {mobileTab === 'pay' && (
          <div className="flex flex-col flex-1 overflow-y-auto bg-white">
            <div className="flex items-center justify-between p-3 border-b-2 border-gray-200 bg-gray-50 flex-shrink-0">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-gray-900">PRODUCTOS</h2>
                {cart.length > 0 && <span className="inline-flex items-center justify-center bg-blue-600 text-white text-sm font-bold rounded-full min-w-[24px] h-6 px-1">{cart.length}</span>}
                {saleCustomerName && <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-100 text-green-800 text-xs font-bold rounded-lg truncate max-w-[100px]"><User className="w-3 h-3 flex-shrink-0" /><span className="truncate">{saleCustomerName}</span></span>}
              </div>
              <div className="flex items-center gap-1">
                {cart.length > 0 && (
                  <>
                    <button onClick={saveCurrentCart} className="p-1.5 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg" title="Guardar carrito"><Save className="w-4 h-4" /></button>
                    <button onClick={startNewCart} className="p-1.5 text-green-600 bg-green-50 hover:bg-green-100 rounded-lg" title="Nuevo carrito"><PlusCircle className="w-4 h-4" /></button>
                  </>
                )}
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="flex-1 flex items-center justify-center p-6">
                <div className="text-center">
                  <div className="bg-gray-100 p-6 rounded-full mb-4 inline-block"><ShoppingCart className="w-14 h-14 text-gray-400" /></div>
                  <p className="text-base font-semibold text-gray-500 mb-1">Carrito Vacío</p>
                  <button onClick={() => setMobileTab('scanner')} className="mt-3 px-4 py-2 bg-blue-600 text-white text-sm font-bold rounded-lg">Ir a Escáner</button>
                </div>
              </div>
            ) : (
              <div className="p-4 space-y-3">
                <div className="bg-gradient-to-r from-blue-600 to-blue-700 p-4 rounded-xl shadow-xl">
                  <div className="text-center">
                    <p className="text-blue-100 text-sm font-medium mb-1">TOTAL A PAGAR</p>
                    <p className="text-white text-5xl font-bold mb-1">${calculateTotalsWithTax().total.toFixed(2)}</p>
                    <p className="text-blue-100 text-sm">{cart.length} {cart.length === 1 ? 'producto' : 'productos'}</p>
                  </div>
                </div>
                {calculateTotalsWithTax().savings > 0 && (
                  <div className="bg-gradient-to-r from-green-500 to-green-600 rounded-lg px-3 py-2 text-center shadow border border-green-400 flex items-center justify-center gap-3">
                    <span className="text-green-50 text-xs font-medium">AHORRO:</span>
                    <span className="text-white font-bold text-xl">${calculateTotalsWithTax().savings.toFixed(2)}</span>
                    <span className="text-green-50 text-xs">al por mayor</span>
                  </div>
                )}
                <div className="bg-gray-50 p-3 rounded-lg space-y-1">
                  <div className="flex justify-between text-sm"><span className="text-gray-600 font-medium">Subtotal:</span><span className="font-bold text-gray-900">${calculateTotalsWithTax().subtotal.toFixed(2)}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-gray-600 font-medium">IVA:</span><span className="font-bold text-gray-900">${calculateTotalsWithTax().tax.toFixed(2)}</span></div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-900 mb-2 text-center">MÉTODO DE PAGO</label>
                  <div className="grid grid-cols-3 gap-2">
                    <button onClick={() => setPaymentMethod('cash')} className={`flex flex-col items-center justify-center p-3 border-2 rounded-lg transition-all ${paymentMethod === 'cash' ? 'border-green-600 bg-green-50 text-green-700 shadow-md' : 'border-gray-300 bg-white'}`}><Banknote className="w-6 h-6 mb-1" /><span className="font-bold text-sm">Efectivo</span></button>
                    <button onClick={() => setPaymentMethod('card')} className={`flex flex-col items-center justify-center p-3 border-2 rounded-lg transition-all ${paymentMethod === 'card' ? 'border-green-600 bg-green-50 text-green-700 shadow-md' : 'border-gray-300 bg-white'}`}><CreditCard className="w-6 h-6 mb-1" /><span className="font-bold text-sm">Tarjeta</span></button>
                    <button onClick={() => setPaymentMethod('transfer')} className={`flex flex-col items-center justify-center p-3 border-2 rounded-lg transition-all ${paymentMethod === 'transfer' ? 'border-green-600 bg-green-50 text-green-700 shadow-md' : 'border-gray-300 bg-white'}`}><Smartphone className="w-6 h-6 mb-1" /><span className="font-bold text-sm">Transfer</span></button>
                  </div>
                </div>
                <button onClick={handleProcessPayment} disabled={processing} className="w-full bg-gradient-to-r from-green-600 to-green-700 text-white py-4 rounded-xl font-bold text-xl hover:from-green-700 hover:to-green-800 transition-all shadow-lg disabled:opacity-50">
                  {processing ? 'Procesando...' : 'COBRAR'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── DESKTOP LAYOUT ── */}
      <div className="hidden lg:flex flex-1 overflow-hidden">
        <div className="max-w-7xl mx-auto h-full p-4 w-full">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 h-full">
            <div className="lg:col-span-2 flex flex-col bg-white rounded-xl shadow-lg border-2 border-gray-200 overflow-hidden">
              <div className="flex-shrink-0 p-4 bg-gradient-to-r from-blue-600 to-blue-700">
                <div className="flex items-center space-x-3 mb-3">
                  <div className="bg-white/20 p-3 rounded-lg">
                    <Scan className="w-6 h-6 text-white" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-xl font-bold text-white">Escáner de Productos</h3>
                    <p className="text-sm text-blue-100">Escanee código de barras o busque por nombre &nbsp;·&nbsp; <span className="font-bold text-yellow-200">Shift+P</span> = consultar precio</p>
                  </div>
                </div>
                <div className="relative" ref={searchContainerRef}>
                  <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5 z-10" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Buscar producto o escanear codigo..."
                    value={searchTerm}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        if (showResults && searchResults.length > 0) {
                          setSelectedResultIndex(i => Math.min(i + 1, searchResults.length - 1));
                          setTimeout(() => {
                            const el = searchResultsRef.current?.querySelector(`[data-idx="${Math.min(selectedResultIndex + 1, searchResults.length - 1)}"]`) as HTMLElement | null;
                            el?.scrollIntoView({ block: 'nearest' });
                          }, 0);
                        }
                        return;
                      }
                      if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        if (showResults && searchResults.length > 0) {
                          setSelectedResultIndex(i => Math.max(i - 1, 0));
                          setTimeout(() => {
                            const el = searchResultsRef.current?.querySelector(`[data-idx="${Math.max(selectedResultIndex - 1, 0)}"]`) as HTMLElement | null;
                            el?.scrollIntoView({ block: 'nearest' });
                          }, 0);
                        }
                        return;
                      }
                      if (e.key === 'Escape') {
                        setShowResults(false);
                        setSelectedResultIndex(-1);
                        return;
                      }
                      if (e.key === 'Enter' && searchTerm.trim()) {
                        e.preventDefault();
                        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
                        // Si hay un item seleccionado con flechas, usarlo
                        if (selectedResultIndex >= 0 && searchResults[selectedResultIndex]) {
                          handleSelectProduct(searchResults[selectedResultIndex]);
                          setSelectedResultIndex(-1);
                          return;
                        }
                        const term = searchTerm.trim();
                        if (searchResults.length === 1) {
                          handleSelectProduct(searchResults[0]);
                        } else {
                          const exactMatch = searchResults.find(p => {
                            if (p.sku === term) return true;
                            if (!p.barcode) return false;
                            return p.barcode.split(',').map(b => b.trim()).includes(term);
                          });
                          if (exactMatch) {
                            handleSelectProduct(exactMatch);
                          } else {
                            searchProductByBarcode(term);
                            setSearchTerm('');
                            setShowResults(false);
                          }
                        }
                        setSelectedResultIndex(-1);
                      }
                    }}
                    onFocus={() => {
                      if (searchResults.length > 0) {
                        setShowResults(true);
                      }
                    }}
                    className="w-full pl-12 pr-14 py-4 border-2 border-white rounded-xl focus:ring-4 focus:ring-blue-300 focus:border-white text-lg font-medium shadow-lg"
                  />
                  <button
                    onClick={() => setShowBarcodeScanner(true)}
                    className="absolute right-2 top-1/2 transform -translate-y-1/2 p-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors shadow-lg"
                    title="Escanear con cámara"
                  >
                    <Scan className="w-5 h-5" />
                  </button>


                  {showResults && searchResults.length > 0 && (
                    <div ref={searchResultsRef} className="absolute z-50 w-full mt-2 bg-white border-2 border-gray-200 rounded-xl shadow-2xl max-h-[500px] overflow-y-auto">
                      {searchResults.map((product, idx) => (
                        <button
                          key={product.id}
                          data-idx={idx}
                          onClick={() => { handleSelectProduct(product); setSelectedResultIndex(-1); }}
                          className={`w-full text-left px-6 py-4 border-b border-gray-100 last:border-b-0 transition-colors ${selectedResultIndex === idx ? 'bg-blue-100 border-l-4 border-blue-500' : 'hover:bg-blue-50'}`}
                        >
                          <div className="flex justify-between items-center">
                            <div className="flex-1 min-w-0 pr-4">
                              <p className="text-lg font-bold text-gray-900 mb-1">
                                {product.name}
                              </p>
                              <p className="text-sm text-gray-600">
                                {product.sku && `SKU: ${product.sku}`}
                                {product.sku && product.barcode && ' | '}
                                {product.barcode && `Código: ${product.barcode}`}
                              </p>
                              <div className="mt-2 flex items-center gap-2 flex-wrap">
                                {(() => {
                                  const totalSt = (product.stock_exhibition || 0) + (product.stock_warehouse || 0);
                                  return (
                                    <span className={`text-sm font-semibold px-2 py-1 rounded ${
                                      totalSt > 10
                                        ? 'bg-green-100 text-green-700'
                                        : totalSt > 0
                                        ? 'bg-yellow-100 text-yellow-700'
                                        : 'bg-red-100 text-red-700'
                                    }`}>
                                      Stock: {totalSt}
                                    </span>
                                  );
                                })()}
                                {product.price_wholesale > 0 && (
                                  <span className="text-xs font-semibold px-2 py-1 rounded bg-green-100 text-green-700">
                                    Mayor: ${product.price_wholesale.toFixed(2)}
                                  </span>
                                )}
                                {product.price_special > 0 && (
                                  <span className="text-xs font-semibold px-2 py-1 rounded bg-amber-100 text-amber-700">
                                    Especial: ${product.price_special.toFixed(2)}
                                  </span>
                                )}
                                {(product as any).price_box > 0 && (
                                  <span className="text-xs font-semibold px-2 py-1 rounded bg-orange-100 text-orange-700">
                                    Caja: ${(product as any).price_box.toFixed(2)}
                                    {(product as any).units_per_box > 1 && ` (×${(product as any).units_per_box})`}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <p className="text-3xl font-bold text-blue-600">
                                ${getProductPrice(product).toFixed(2)}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {showResults && searchTerm.length > 0 && searchResults.length === 0 && (
                    <div className="absolute z-50 w-full mt-2 bg-white border-2 border-gray-200 rounded-xl shadow-2xl p-6">
                      <p className="text-base text-gray-500 text-center">
                        No se encontraron productos
                      </p>
                    </div>
                  )}

                  {showFundaPicker && fundaProducts.length > 0 && (
                    <div className="absolute z-50 w-full mt-2 bg-white border-2 border-green-300 rounded-xl shadow-2xl overflow-hidden">
                      <div className="bg-green-600 px-4 py-3 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-white font-bold text-base">Funda Frutas y Verduras</span>
                        </div>
                        <button
                          onClick={() => { setShowFundaPicker(false); setSearchTerm(''); }}
                          className="text-white hover:text-green-200 text-lg font-bold"
                        >
                          x
                        </button>
                      </div>
                      <div className="p-3 grid grid-cols-2 gap-3">
                        {fundaProducts
                          .sort((a, b) => (a.price_pv_sta || 0) - (b.price_pv_sta || 0))
                          .map((funda) => {
                            const price = funda.price_pv_sta || funda.price || 0;
                            const isOne = price <= 1;
                            return (
                              <button
                                key={funda.id}
                                onClick={() => handleSelectFunda(funda)}
                                className={`flex flex-col items-center justify-center p-4 rounded-xl border-2 transition-all hover:scale-105 ${
                                  isOne
                                    ? 'bg-green-50 border-green-400 hover:bg-green-100'
                                    : 'bg-blue-50 border-blue-400 hover:bg-blue-100'
                                }`}
                              >
                                <span className={`text-4xl font-black mb-1 ${isOne ? 'text-green-700' : 'text-blue-700'}`}>
                                  ${price.toFixed(2)}
                                </span>
                                <span className={`text-sm font-semibold ${isOne ? 'text-green-600' : 'text-blue-600'}`}>
                                  {isOne ? 'Funda pequeña' : 'Funda grande'}
                                </span>
                                <span className={`text-xs mt-1 px-2 py-0.5 rounded-full ${
                                  isOne ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'
                                }`}>
                                  Stock: {funda.stock_exhibition}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white overflow-hidden flex flex-col" style={{ flex: '1 1 0', minHeight: 0 }}>
                {cart.length > 0 && (
                  <div className="flex-shrink-0 bg-blue-600 px-4 py-2 border-b border-blue-700">
                    <p className="text-xs text-white text-center font-medium">
                      <strong>Atajos rápidos:</strong> Click en fila para seleccionar |
                      <kbd className="mx-1 px-1.5 py-0.5 bg-blue-500 border border-blue-400 rounded text-xs font-bold">N</kbd> Normal |
                      <kbd className="mx-1 px-1.5 py-0.5 bg-green-500 border border-green-400 rounded text-xs font-bold">M</kbd> Mayor |
                      <kbd className="mx-1 px-1.5 py-0.5 bg-amber-500 border border-amber-400 rounded text-xs font-bold">E</kbd> Especial |
                      <kbd className="mx-1 px-1.5 py-0.5 bg-orange-500 border border-orange-400 rounded text-xs font-bold">C</kbd> Caja
                      {selectedProductIds.size === 0 && <span className="ml-2 text-blue-200">(Sin selección = todos)</span>}
                    </p>
                  </div>
                )}
                <div className="flex-shrink-0 bg-blue-600 px-4 py-3 flex items-center justify-between">
                  <h3 className="text-lg font-bold text-white">PRODUCTOS ESCANEADOS</h3>
                  <div className="flex items-center gap-2">
                    {cart.length > 0 && selectedProductIds.size > 0 && (
                      <>
                        <span className="text-sm text-blue-100">
                          {selectedProductIds.size} seleccionado(s)
                        </span>
                        <button
                          onClick={deselectAllProducts}
                          className="text-xs bg-blue-500 hover:bg-blue-400 text-white px-3 py-1 rounded-lg font-bold"
                        >
                          Limpiar sel.
                        </button>
                      </>
                    )}
                    {cart.length > 0 && (
                      <button
                        onClick={() => {
                          if (confirm('¿Borrar todos los productos del carrito?')) {
                            setCart([]);
                            setSelectedProductIds(new Set());
                          }
                        }}
                        className="flex items-center gap-1 text-xs bg-red-500 hover:bg-red-400 text-white px-3 py-1 rounded-lg font-bold transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        Borrar todo
                      </button>
                    )}
                  </div>
                </div>

                {cart.length === 0 ? (
                  <div className="flex items-center justify-center" style={{ minHeight: '300px', flex: '1 1 0' }}>
                    <div className="text-center">
                      <ShoppingCart className="w-20 h-20 text-gray-300 mx-auto mb-4" />
                      <p className="text-xl text-gray-400">Agregue productos para comenzar</p>
                      <p className="text-sm text-gray-500 mt-2">Escanee código de barras o busque por nombre</p>
                    </div>
                  </div>
                ) : (
                  <div ref={tableScrollRef} className="overflow-y-auto" style={{ flex: '1 1 0', minHeight: 0 }}>
                    <table className="w-full">
                      <thead className="bg-gray-100 sticky top-0 z-10">
                        <tr>
                          <th className="px-2 py-2 text-left text-xs font-bold text-gray-700 uppercase w-10">
                            <input
                              type="checkbox"
                              checked={selectedProductIds.size === cart.length && cart.length > 0}
                              onChange={(e) => e.target.checked ? selectAllProducts() : deselectAllProducts()}
                              className="w-4 h-4 cursor-pointer"
                            />
                          </th>
                          <th className="px-2 py-2 text-left text-xs font-bold text-gray-700 uppercase">Descripción</th>
                          <th className="px-2 py-2 text-center text-xs font-bold text-gray-700 uppercase w-24">Precio</th>
                          <th className="px-2 py-2 text-center text-xs font-bold text-gray-700 uppercase w-24">Cant.</th>
                          <th className="px-2 py-2 text-right text-xs font-bold text-gray-700 uppercase w-24">Total</th>
                          <th className="px-2 py-2 text-center text-xs font-bold text-gray-700 uppercase w-12"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {cart.map((item, index) => {
                          const itemPrice = getProductPrice(item.product, item.priceType);
                          const normalPrice = item.product.price_pv_sta || 0;
                          const hasDiscount = item.priceType !== 'pv_sta' && itemPrice < normalPrice;
                          const savings = hasDiscount ? (normalPrice - itemPrice) * item.quantity : 0;
                          const isSelected = selectedProductIds.has(item.cartItemId);
                          const priceTypeLabel = item.priceType === 'pv_may' ? ' (MAYOR)' : item.priceType === 'pv_esp' ? ' (ESPECIAL)' : item.priceType === 'pv_box' ? ' (CAJA)' : '';
                          const isLastItem = index === 0;

                          return (
                            <tr
                              key={item.cartItemId}
                              ref={isLastItem ? lastCartItemRef : null}
                              onClick={() => toggleProductSelection(item.cartItemId)}
                              className={`hover:bg-gray-50 transition-colors cursor-pointer ${
                                isSelected ? 'bg-blue-50 border-l-4 border-blue-500' : ''
                              }`}
                            >
                              <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleProductSelection(item.cartItemId)}
                                  className="w-4 h-4 cursor-pointer"
                                />
                              </td>
                              <td className="px-2 py-2">
                                <div className="flex flex-col">
                                  <span className="font-bold text-gray-900 text-sm leading-tight">
                                    {item.product.name}
                                  </span>
                                  <span className="text-xs text-gray-400">
                                    SKU: {item.product.sku}
                                    {priceTypeLabel && (
                                      <span className={`ml-1 font-bold ${
                                        item.priceType === 'pv_may' ? 'text-green-600' : item.priceType === 'pv_box' ? 'text-orange-600' : 'text-amber-600'
                                      }`}>
                                        {priceTypeLabel}
                                        {item.priceType === 'pv_box' && (item.product as any).units_per_box > 1 && (
                                          <span className="text-orange-500"> ×{(item.product as any).units_per_box}uds</span>
                                        )}
                                      </span>
                                    )}
                                  </span>
                                  {hasDiscount && (
                                    <span className="text-xs text-green-600 font-semibold">
                                      Ahorro: ${savings.toFixed(2)}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-2 py-2 text-center">
                                <div className="flex flex-col items-center">
                                  {hasDiscount && (
                                    <span className="text-xs text-gray-400 line-through">
                                      ${normalPrice.toFixed(2)}
                                    </span>
                                  )}
                                  <span className={`text-base font-bold ${hasDiscount ? 'text-green-600' : 'text-blue-600'}`}>
                                    ${itemPrice.toFixed(2)}
                                  </span>
                                </div>
                              </td>
                              <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                                <div className="flex flex-col items-center gap-0.5">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    key={item.cartItemId + '-' + item.quantity}
                                    defaultValue={item.quantity}
                                    onClick={(e) => (e.target as HTMLInputElement).select()}
                                    onBlur={(e) => {
                                      const raw = e.target.value.replace(',', '.');
                                      const value = parseFloat(raw);
                                      if (!isNaN(value) && value > 0) {
                                        updateQuantity(item.cartItemId, value);
                                      } else {
                                        e.target.value = String(item.quantity);
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                    }}
                                    className={`w-20 text-base font-bold text-gray-900 text-center border-2 rounded-lg px-1 py-1 outline-none ${item.product.sold_by_weight ? 'border-orange-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-200' : 'border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-200'}`}
                                  />
                                  {item.product.sold_by_weight && (
                                    <span className="text-xs font-semibold text-orange-600 bg-orange-50 px-1 py-0.5 rounded">kg</span>
                                  )}
                                </div>
                              </td>
                              <td className="px-2 py-2 text-right">
                                <span className="text-base font-bold text-gray-900">
                                  ${(itemPrice * item.quantity).toFixed(2)}
                                </span>
                              </td>
                              <td className="px-2 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                                <button
                                  onClick={() => removeFromCart(item.cartItemId)}
                                  className="p-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

              </div>
            </div>

            <div className="lg:col-span-1 flex flex-col">
              <div className="bg-white rounded-xl shadow-lg border-2 border-gray-200 flex flex-col overflow-hidden" style={{height:'100%'}}>
                <div className="flex items-center justify-between p-4 border-b-2 border-gray-200 bg-gray-50 flex-shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <h2 className="text-xl font-bold text-gray-900 flex-shrink-0">PRODUCTOS</h2>
                    {cart.length > 0 && (
                      <span className="inline-flex items-center justify-center bg-blue-600 text-white text-sm font-bold rounded-full min-w-[28px] h-7 px-2 flex-shrink-0">
                        {cart.length}
                      </span>
                    )}
                    {saleCustomerName && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 bg-green-100 text-green-800 text-xs font-bold rounded-lg truncate max-w-[120px]" title={saleCustomerName}>
                        <User className="w-3 h-3 flex-shrink-0" />
                        <span className="truncate">{saleCustomerName}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {cart.length > 0 && (
                      <>
                        <button
                          onClick={saveCurrentCart}
                          className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                          title="Guardar carrito"
                        >
                          <Save className="w-4 h-4" />
                        </button>
                        <button
                          onClick={startNewCart}
                          className="p-2 text-green-600 bg-green-50 hover:bg-green-100 rounded-lg transition-colors"
                          title="Nuevo carrito"
                        >
                          <PlusCircle className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {lastScannedProduct && (
                  <div className="flex items-center gap-2 px-4 py-2 bg-green-50 border-b border-green-200 flex-shrink-0 animate-pulse">
                    <div className="w-2 h-2 rounded-full bg-green-500 flex-shrink-0" />
                    <span className="text-xs font-semibold text-green-700 truncate">
                      Agregado: {lastScannedProduct.name}
                    </span>
                  </div>
                )}
                {scanNotFound && (
                  <div className="flex items-center gap-2 px-4 py-2 bg-red-100 border-b-2 border-red-400 flex-shrink-0">
                    <div className="w-2 h-2 rounded-full bg-red-600 flex-shrink-0 animate-pulse" />
                    <span className="text-sm font-bold text-red-700 truncate">
                      NO ENCONTRADO: {scanNotFound.barcode}
                    </span>
                  </div>
                )}

                <div className="flex-1 flex flex-col items-center justify-center p-4 overflow-auto">
                  {cart.length === 0 ? (
                    <div className="text-center">
                      <div className="bg-gray-100 p-6 rounded-full mb-4 inline-block">
                        <ShoppingCart className="w-16 h-16 text-gray-400" />
                      </div>
                      <p className="text-lg font-semibold text-gray-500 mb-2">Carrito Vacío</p>
                      <p className="text-sm text-gray-400">Escanee productos para comenzar</p>
                    </div>
                  ) : (
                    <div className="w-full max-w-md">
                      <div className="bg-gradient-to-r from-blue-600 to-blue-700 p-4 rounded-xl shadow-xl mb-3">
                        <div className="text-center">
                          <p className="text-blue-100 text-sm font-medium mb-1">TOTAL A PAGAR</p>
                          <p className="text-white text-5xl font-bold mb-1">
                            ${calculateTotalsWithTax().total.toFixed(2)}
                          </p>
                          <p className="text-blue-100 text-sm">
                            {cart.length} {cart.length === 1 ? 'producto' : 'productos'}
                          </p>
                        </div>
                      </div>

                      {calculateTotalsWithTax().savings > 0 && (
                        <div className="bg-gradient-to-r from-green-500 to-green-600 rounded-lg px-3 py-2 text-center mb-3 shadow border border-green-400 flex items-center justify-center gap-3">
                          <span className="text-green-50 text-xs font-medium">AHORRO:</span>
                          <span className="text-white font-bold text-xl">
                            ${calculateTotalsWithTax().savings.toFixed(2)}
                          </span>
                          <span className="text-green-50 text-xs">al por mayor</span>
                        </div>
                      )}

                      <div className="bg-gray-50 p-3 rounded-lg space-y-1 mb-3">
                        <div className="flex justify-between text-sm">
                          <span className="text-gray-600 font-medium">Subtotal:</span>
                          <span className="font-bold text-gray-900">${calculateTotalsWithTax().subtotal.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-gray-600 font-medium">IVA:</span>
                          <span className="font-bold text-gray-900">${calculateTotalsWithTax().tax.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {cart.length > 0 && (
                  <div className="flex-shrink-0 p-3 bg-gray-50 border-t-2 border-gray-200 space-y-2">
                    <div>
                      <label className="block text-xs font-bold text-gray-900 mb-1 text-center">
                        MÉTODO DE PAGO
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          onClick={() => setPaymentMethod('cash')}
                          className={`flex flex-col items-center justify-center p-2 border-2 rounded-lg transition-all ${
                            paymentMethod === 'cash'
                              ? 'border-green-600 bg-green-50 text-green-700 shadow-md'
                              : 'border-gray-300 hover:border-gray-400 bg-white'
                          }`}
                        >
                          <Banknote className="w-5 h-5 mb-0.5" />
                          <span className="font-bold text-xs">Efectivo</span>
                        </button>
                        <button
                          onClick={() => setPaymentMethod('card')}
                          className={`flex flex-col items-center justify-center p-2 border-2 rounded-lg transition-all ${
                            paymentMethod === 'card'
                              ? 'border-green-600 bg-green-50 text-green-700 shadow-md'
                              : 'border-gray-300 hover:border-gray-400 bg-white'
                          }`}
                        >
                          <CreditCard className="w-5 h-5 mb-0.5" />
                          <span className="font-bold text-xs">Tarjeta</span>
                        </button>
                        <button
                          onClick={() => setPaymentMethod('transfer')}
                          className={`flex flex-col items-center justify-center p-2 border-2 rounded-lg transition-all ${
                            paymentMethod === 'transfer'
                              ? 'border-green-600 bg-green-50 text-green-700 shadow-md'
                              : 'border-gray-300 hover:border-gray-400 bg-white'
                          }`}
                        >
                          <Smartphone className="w-5 h-5 mb-0.5" />
                          <span className="font-bold text-xs">Transfer</span>
                        </button>
                      </div>
                    </div>

                    <button
                      onClick={handleProcessPayment}
                      disabled={processing}
                      className="w-full bg-gradient-to-r from-green-600 to-green-700 text-white py-3 rounded-lg font-bold text-lg hover:from-green-700 hover:to-green-800 transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {processing ? 'Procesando...' : 'COBRAR'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>{/* end desktop layout */}

      {scanNotFound && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            {/* Header */}
            <div className="bg-red-600 px-6 py-5 text-center">
              <div className="bg-white/20 rounded-full w-14 h-14 flex items-center justify-center mx-auto mb-3">
                <AlertTriangle className="w-8 h-8 text-white" />
              </div>
              <p className="text-white text-xl font-black">PRODUCTO NO ENCONTRADO</p>
              <p className="text-red-100 text-sm font-mono mt-1 bg-red-700/50 rounded-lg px-3 py-1.5 inline-block">
                {scanNotFound.barcode}
              </p>
            </div>

            {quickRegisterBarcode === null ? (
              /* Action choice */
              <div className="p-6 space-y-3">
                <button
                  onClick={() => {
                    setQuickRegisterBarcode(scanNotFound.barcode);
                    setQuickRegisterForm({ name: '', price: '', stock: '1' });
                    setQuickRegisterSuccess(false);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl transition-colors text-left"
                >
                  <div className="bg-amber-500 rounded-lg p-2 flex-shrink-0">
                    <Zap className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <p className="font-bold text-gray-900 text-sm">Registrar producto nuevo</p>
                    <p className="text-xs text-gray-500">Crear con nombre, precio y stock para cobrar ya</p>
                  </div>
                </button>
                <button
                  onClick={() => setScanNotFound(null)}
                  className="w-full px-4 py-2.5 border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 transition-colors text-sm font-medium"
                >
                  Cerrar
                </button>
              </div>
            ) : quickRegisterSuccess ? (
              /* Success state */
              <div className="p-6 text-center">
                <div className="w-14 h-14 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <CheckCircle className="w-8 h-8 text-green-600" />
                </div>
                <p className="font-bold text-gray-900 mb-1">Producto registrado</p>
                <p className="text-sm text-gray-500 mb-4">Ya está disponible en el carrito</p>
                <button
                  onClick={() => { setScanNotFound(null); setQuickRegisterBarcode(null); }}
                  className="w-full px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl transition-colors text-sm font-semibold"
                >
                  Continuar
                </button>
              </div>
            ) : (
              /* Quick register form */
              <form
                className="p-6 space-y-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!quickRegisterForm.name.trim()) return;
                  if (!quickRegisterForm.price || parseFloat(quickRegisterForm.price) <= 0) return;
                  setQuickRegisterLoading(true);
                  try {
                    const price = parseFloat(quickRegisterForm.price);
                    const stock = parseFloat(quickRegisterForm.stock) || 1;
                    const barcode = quickRegisterBarcode?.trim() || null;
                    const unitCost = Math.max(0, price - 0.02);
                    const { data, error } = await supabase.from('products').insert({
                      name: quickRegisterForm.name.trim(),
                      barcode,
                      price, price_pv: price, price_pv_sta: price,
                      price_wholesale: price, price_special: price, price_box: price,
                      cost: unitCost, unit_cost: unitCost, profit_per_unit: price - unitCost, total_potential_profit: stock * (price - unitCost),
                      stock_exhibition: stock, stock_warehouse: 0,
                      min_stock: 1, units_per_box: 1, iva_percentage: 15, has_iva: false,
                      active: true, sold_by_weight: false, needs_review: true,
                    }).select().single();
                    if (error) throw error;
                    // Refresh local products list and add to cart
                    setProducts(prev => [...prev, data as Product]);
                    setCart(prev => [{ cartItemId: crypto.randomUUID(), product: data as Product, quantity: 1, priceType: 'pv_sta' }, ...prev]);
                    setQuickRegisterSuccess(true);
                  } catch {
                    alert('Error al guardar el producto');
                  } finally {
                    setQuickRegisterLoading(false);
                  }
                }}
              >
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Nombre <span className="text-red-500">*</span></label>
                  <input
                    autoFocus
                    type="text"
                    value={quickRegisterForm.name}
                    onChange={e => setQuickRegisterForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none text-sm"
                    placeholder="Nombre del producto"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Código de barras</label>
                  <div className="flex gap-2 items-center px-3 py-2 border border-gray-200 rounded-xl bg-gray-50 text-sm text-gray-600">
                    <ScanLine className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <span className="font-mono">{quickRegisterBarcode || '—'}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Precio ($) <span className="text-red-500">*</span></label>
                    <input
                      type="number" step="0.01" min="0.01"
                      value={quickRegisterForm.price}
                      onChange={e => setQuickRegisterForm(f => ({ ...f, price: e.target.value }))}
                      onWheel={e => e.currentTarget.blur()}
                      className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none text-sm"
                      placeholder="0.00" required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Stock inicial</label>
                    <input
                      type="number" step="1" min="1"
                      value={quickRegisterForm.stock}
                      onChange={e => setQuickRegisterForm(f => ({ ...f, stock: e.target.value }))}
                      onWheel={e => e.currentTarget.blur()}
                      className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none text-sm"
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setQuickRegisterBarcode(null)}
                    className="flex-1 px-3 py-2.5 border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 transition-colors text-sm"
                  >
                    Volver
                  </button>
                  <button
                    type="submit"
                    disabled={quickRegisterLoading}
                    className="flex-1 px-3 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-white rounded-xl transition-colors text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    {quickRegisterLoading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Zap className="w-4 h-4" />}
                    {quickRegisterLoading ? 'Guardando...' : 'Guardar y Cobrar'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Stock warning modal */}
      {stockWarning && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="bg-amber-500 px-6 py-5 text-center">
              <div className="bg-white/20 rounded-full w-14 h-14 flex items-center justify-center mx-auto mb-3">
                <AlertTriangle className="w-8 h-8 text-white" />
              </div>
              <p className="text-white text-lg font-black">Stock Insuficiente</p>
              <p className="text-amber-100 text-sm mt-1 truncate">{stockWarning.product.name}</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex justify-between items-center bg-amber-50 rounded-xl p-4 border border-amber-200">
                <div className="text-center flex-1">
                  <p className="text-xs text-gray-500 font-medium">Solicitado</p>
                  <p className="text-2xl font-black text-gray-800">{stockWarning.requested}</p>
                </div>
                <div className="w-px h-10 bg-amber-200" />
                <div className="text-center flex-1">
                  <p className="text-xs text-gray-500 font-medium">Disponible</p>
                  <p className="text-2xl font-black text-amber-600">{stockWarning.available}</p>
                </div>
              </div>
              <button
                onClick={() => {
                  const prod = stockWarning.product;
                  const needed = stockWarning.requested - stockWarning.available;
                  setStockWarning(null);
                  setRestockAmount(String(needed > 0 ? needed : 1));
                  setRestockProduct(prod);
                }}
                className="w-full px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <PackagePlus className="w-5 h-5" />
                Reponer stock ahora
              </button>
              <button
                onClick={() => setStockWarning(null)}
                className="w-full px-4 py-2.5 border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 transition-colors text-sm"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Direct price modal - shown when * prefix is used (fruits/vegetables) */}
      {directPriceProduct && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="bg-green-600 px-6 py-5 text-center">
              <div className="bg-white/20 rounded-full w-14 h-14 flex items-center justify-center mx-auto mb-3">
                <DollarSign className="w-8 h-8 text-white" />
              </div>
              <p className="text-white text-lg font-black">{directPriceProduct.name}</p>
              <p className="text-green-100 text-xs mt-1">Ingrese el valor a cobrar</p>
            </div>
            <form
              className="p-6 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const price = parseFloat(directPriceValue);
                if (!price || price <= 0) return;
                const customProduct = { ...directPriceProduct, price_pv_sta: price, price_pv: price, price_wholesale: price, price_special: price, price_box: price };
                setCart(prev => [{ cartItemId: crypto.randomUUID(), product: customProduct as any, quantity: 1, priceType: 'pv_sta' as const }, ...prev]);
                setDirectPriceProduct(null);
                setDirectPriceValue('');
                if (searchInputRef.current) searchInputRef.current.focus();
              }}
            >
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Valor a cobrar ($)</label>
                <input
                  autoFocus
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={directPriceValue}
                  onChange={e => setDirectPriceValue(e.target.value)}
                  onWheel={e => e.currentTarget.blur()}
                  onClick={e => (e.target as HTMLInputElement).select()}
                  className="w-full px-3 py-3 border-2 border-green-300 rounded-xl focus:ring-2 focus:ring-green-400 focus:border-transparent outline-none text-2xl font-bold text-center"
                  placeholder="0.00"
                  required
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setDirectPriceProduct(null); setDirectPriceValue(''); }}
                  className="flex-1 px-3 py-2.5 border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 transition-colors text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 px-3 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl transition-colors text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <ShoppingCart className="w-4 h-4" />
                  Agregar al carrito
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Restock modal - shown when product has zero stock */}
      {restockProduct && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="bg-orange-500 px-6 py-5 text-center">
              <div className="bg-white/20 rounded-full w-14 h-14 flex items-center justify-center mx-auto mb-3">
                <PackagePlus className="w-8 h-8 text-white" />
              </div>
              <p className="text-white text-lg font-black">SIN STOCK</p>
              <p className="text-orange-100 text-sm mt-1 font-medium">{restockProduct.name}</p>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-gray-600 text-center">Agrega unidades al stock para poder vender este producto</p>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Unidades a agregar</label>
                <input
                  autoFocus
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={restockAmount}
                  onChange={e => setRestockAmount(e.target.value)}
                  onWheel={e => e.currentTarget.blur()}
                  onClick={e => (e.target as HTMLInputElement).select()}
                  className="w-full px-3 py-3 border-2 border-orange-300 rounded-xl focus:ring-2 focus:ring-orange-400 focus:border-transparent outline-none text-lg font-bold text-center"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setRestockProduct(null)}
                  className="flex-1 px-3 py-2.5 border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 transition-colors text-sm"
                >
                  Cancelar
                </button>
                <button
                  disabled={restockLoading}
                  onClick={async () => {
                    const units = parseFloat(restockAmount);
                    if (!units || units <= 0) return;
                    setRestockLoading(true);
                    try {
                      const newExhibition = (restockProduct.stock_exhibition || 0) + units;
                      const { error } = await supabase.from('products').update({ stock_exhibition: newExhibition }).eq('id', restockProduct.id);
                      if (error) throw error;
                      const updatedProduct = { ...restockProduct, stock_exhibition: newExhibition };
                      setProducts(prev => prev.map(p => p.id === restockProduct.id ? updatedProduct : p));
                      setCart(prev => {
                        const existing = prev.find(item => item.product.id === restockProduct.id);
                        if (existing) {
                          // Merge: update quantity and product stock on the existing cart line
                          return prev.map(item =>
                            item.product.id === restockProduct.id
                              ? { ...item, product: updatedProduct, quantity: Math.min(item.quantity, newExhibition) }
                              : item
                          );
                        }
                        return [{ cartItemId: crypto.randomUUID(), product: updatedProduct, quantity: 1, priceType: 'pv_sta' as const }, ...prev];
                      });
                      setRestockProduct(null);
                    } catch {
                      alert('Error al actualizar el stock');
                    } finally {
                      setRestockLoading(false);
                    }
                  }}
                  className="flex-1 px-3 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white rounded-xl transition-colors text-sm font-semibold flex items-center justify-center gap-2"
                >
                  {restockLoading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <PackagePlus className="w-4 h-4" />}
                  {restockLoading ? 'Guardando...' : 'Agregar y Vender'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showPaymentModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 gap-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-gray-200 flex-shrink-0">
              <h2 className="text-xl font-bold text-gray-900">Confirmar Pago</h2>
              <button
                onClick={() => {
                  setShowPaymentModal(false);
                  if (saleCustomerType !== 'con_factura') {
                    setSaleCustomerType('ticket');
                    setSaleCustomerName('');
                    setSaleCustomerIdentification('');
                    setSaleCustomerEmail('');
                    setSaleCustomerPhone('');
                    setSaleCustomerAddress('');
                  }
                }}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                ✕
              </button>
            </div>

            {/* Sticky top: Tipo de cliente + Total + Recibido + Vuelto always visible */}
            <div className="flex-shrink-0 bg-white px-6 pt-4 pb-3 border-b border-gray-200 space-y-3">
              {/* Tipo de cliente - siempre visible arriba */}
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">Tipo de Comprobante:</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => { setSaleCustomerType('ticket'); setCustomerSriError(''); setCustomerSriFound(false); }}
                    className={`py-2 px-2 rounded-lg border-2 text-sm font-semibold transition-all ${
                      saleCustomerType === 'ticket'
                        ? 'border-green-600 bg-green-50 text-green-700'
                        : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400'
                    }`}
                  >
                    Ticket
                  </button>
                  <button
                    type="button"
                    disabled={calculateTotalsWithTax().total >= 50}
                    onClick={() => { setSaleCustomerType('consumidor_final'); setCustomerSriError(''); setCustomerSriFound(false); }}
                    title={calculateTotalsWithTax().total >= 50 ? 'Ventas de $50 o más requieren datos del cliente' : ''}
                    className={`py-2 px-2 rounded-lg border-2 text-sm font-semibold transition-all ${
                      calculateTotalsWithTax().total >= 50
                        ? 'border-gray-200 bg-gray-50 text-gray-300 cursor-not-allowed'
                        : saleCustomerType === 'consumidor_final'
                          ? 'border-gray-600 bg-gray-100 text-gray-700'
                          : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400'
                    }`}
                  >
                    C. Final
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSaleCustomerType('con_factura'); setCustomerSriError(''); setCustomerSriFound(false); }}
                    className={`py-2 px-2 rounded-lg border-2 text-sm font-semibold transition-all ${
                      saleCustomerType === 'con_factura'
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400'
                    }`}
                  >
                    Con Factura
                  </button>
                </div>
                {calculateTotalsWithTax().total >= 50 && (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 font-medium mt-2">
                    Ventas de $50 o mas requieren identificacion del cliente (obligatorio SRI).
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="bg-blue-50 p-3 rounded-lg flex-1 text-center">
                  <p className="text-xs text-gray-500">TOTAL A PAGAR</p>
                  <p className="text-2xl font-bold text-blue-600">
                    ${calculateTotalsWithTax().total.toFixed(2)}
                  </p>
                </div>
                {paymentMethod === 'cash' && (
                  <div className={`p-3 rounded-lg flex-1 text-center border-2 ${changeAmount > 0 ? 'bg-green-50 border-green-300' : changeAmount < 0 && amountReceived !== '' ? 'bg-red-50 border-red-300' : 'bg-gray-50 border-gray-200'}`}>
                    <p className="text-xs text-gray-500">{changeAmount < 0 && amountReceived !== '' ? 'FALTA' : 'VUELTO'}</p>
                    <p className={`text-2xl font-bold ${changeAmount > 0 ? 'text-green-600' : changeAmount < 0 && amountReceived !== '' ? 'text-red-600' : 'text-gray-400'}`}>
                      {amountReceived !== '' ? `$${Math.abs(changeAmount).toFixed(2)}` : '$0.00'}
                    </p>
                  </div>
                )}
              </div>
              {paymentMethod === 'cash' && (
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Dinero Recibido:</label>
                  <input
                    type="number"
                    step="0.01"
                    value={amountReceived}
                    onChange={(e) => {
                      const value = e.target.value;
                      setAmountReceived(value);
                      const received = parseFloat(value) || 0;
                      const total = calculateTotalsWithTax().total;
                      setChangeAmount(received - total);
                      if (received === 50 || received === 100) {
                        setLargeBillAmount(received as 50 | 100);
                      } else {
                        setLargeBillAmount(null);
                      }
                    }}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-xl font-bold text-center"
                    placeholder="0.00"
                    autoFocus
                  />
                </div>
              )}
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">

              {/* Datos adicionales para Con Factura */}
              {saleCustomerType === 'con_factura' && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-blue-600 uppercase tracking-wide">Datos del cliente para factura:</p>

                  {/* Búsqueda por nombre */}
                  <div className="relative">
                    <input
                      type="text"
                      value={customerNameSearch}
                      onChange={e => searchCustomersByName(e.target.value)}
                      onBlur={() => setTimeout(() => setCustomerNameSearchOpen(false), 180)}
                      placeholder="Buscar cliente por nombre..."
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 pl-8"
                    />
                    <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                    {customerNameSearchOpen && customerNameResults.length > 0 && (
                      <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border-2 border-blue-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                        {customerNameResults.map((c, i) => (
                          <button
                            key={i}
                            type="button"
                            onMouseDown={() => selectCustomerFromSearch(c)}
                            className="w-full text-left px-3 py-2.5 hover:bg-blue-50 transition-colors border-b border-gray-100 last:border-0"
                          >
                            <div className="font-semibold text-gray-900 text-sm">{c.razon_social}</div>
                            <div className="text-xs text-gray-500 font-mono">{c.identificacion}</div>
                          </button>
                        ))}
                      </div>
                    )}
                    {customerNameSearchOpen && customerNameSearch.length >= 2 && customerNameResults.length === 0 && (
                      <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg px-3 py-2 text-xs text-gray-500 text-center">
                        Sin resultados — ingresa la cedula/RUC directamente
                      </div>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      value={saleCustomerIdentification}
                      onChange={async (e) => {
                        const val = e.target.value.replace(/\s/g, '');
                        setSaleCustomerIdentification(val);
                        setSaleCustomerName('');
                        setSaleCustomerEmail('');
                        setSaleCustomerPhone('');
                        setSaleCustomerAddress('');
                        setCustomerSriError('');
                        setCustomerSriFound(false);
                        if (val.length >= 10) {
                          setCustomerLookupLoading(true);
                          // 1. Buscar primero en BD local
                          const { data } = await supabase
                            .from('customers')
                            .select('*')
                            .eq('identificacion', val.trim())
                            .maybeSingle();
                          if (data) {
                            setSaleCustomerName(data.razon_social || '');
                            setSaleCustomerEmail((data.email || '').toLowerCase());
                            setSaleCustomerPhone(data.telefono || '');
                            setSaleCustomerAddress(data.direccion || '');
                            setCustomerSriFound(true);
                            setCustomerLookupLoading(false);
                            return;
                          }
                          // 2. Si no está en BD local, consultar al SRI
                          if (val.length === 10 || val.length === 13) {
                            // Validar cédula matemáticamente (algoritmo módulo 10)
                            const isCedulaValida = (() => {
                              if (val.length !== 10) return false;
                              const prov = parseInt(val.substring(0, 2));
                              if (prov < 1 || prov > 24) return false;
                              if (parseInt(val[2]) >= 6) return false;
                              const coef = [2,1,2,1,2,1,2,1,2];
                              let suma = 0;
                              for (let i = 0; i < 9; i++) {
                                let v = parseInt(val[i]) * coef[i];
                                if (v >= 10) v -= 9;
                                suma += v;
                              }
                              const dv = suma % 10 === 0 ? 0 : 10 - (suma % 10);
                              return dv === parseInt(val[9]);
                            })();
                            try {
                              const sriResp = await fetch(
                                `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lookup-sri-contribuyente?identificacion=${val}`,
                                { headers: { 'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` } }
                              );
                              const sriData = await sriResp.json();
                              if (!sriResp.ok || sriData.error) {
                                if (isCedulaValida) {
                                  // Cedula valida pero no encontrada en el API — permitir ingreso manual
                                  setCustomerSriError('__manual__');
                                } else {
                                  setCustomerSriError(sriData.error || 'No encontrado en el SRI');
                                }
                              } else {
                                setSaleCustomerName(sriData.razonSocial || '');
                                setSaleCustomerAddress(sriData.direccion || '');
                                setCustomerSriFound(true);
                              }
                            } catch {
                              if (isCedulaValida) {
                                setCustomerSriError('__manual__');
                              } else {
                                setCustomerSriError('No se pudo conectar al SRI. Ingrese los datos manualmente.');
                              }
                            }
                          }
                          setCustomerLookupLoading(false);
                        }
                      }}
                      placeholder="RUC / Cédula"
                      className={`w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${customerSriError ? 'border-red-400 bg-red-50' : 'border-gray-300'}`}
                    />
                    {customerLookupLoading && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                      </div>
                    )}
                    {!customerLookupLoading && customerSriFound && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-500">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                      </div>
                    )}
                    {!customerLookupLoading && customerSriError && customerSriError !== '__manual__' && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-red-500">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                      </div>
                    )}
                    {!customerLookupLoading && customerSriError === '__manual__' && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-amber-500">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
                      </div>
                    )}
                  </div>
                  {customerSriError && customerSriError !== '__manual__' && (
                    <p className="text-xs text-red-600 font-medium flex items-center gap-1">
                      <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
                      {customerSriError}
                    </p>
                  )}
                  {customerSriError === '__manual__' && (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5 font-medium flex items-center gap-1">
                      <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
                      Cedula valida. No encontrada en el servicio en linea — ingrese el nombre manualmente.
                    </p>
                  )}
                  {customerSriFound && !customerSriError && (
                    <p className="text-xs text-emerald-600 font-medium">Datos obtenidos del SRI. Verifique y complete si es necesario.</p>
                  )}
                  <input
                    type="text"
                    value={saleCustomerName}
                    onChange={(e) => setSaleCustomerName(e.target.value)}
                    placeholder="Nombre / Razón Social"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                  <input
                    type="text"
                    inputMode="email"
                    value={saleCustomerEmail}
                    onChange={(e) => setSaleCustomerEmail(e.target.value.toLowerCase())}
                    placeholder="Correo electrónico"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                  <input
                    type="text"
                    value={saleCustomerPhone}
                    onChange={(e) => setSaleCustomerPhone(e.target.value)}
                    placeholder="Teléfono (opcional)"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                  <input
                    type="text"
                    value={saleCustomerAddress}
                    onChange={(e) => setSaleCustomerAddress(e.target.value)}
                    placeholder="Dirección (opcional)"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
              )}

              {paymentMethod === 'cash' && largeBillAmount && (
                <div className="bg-amber-50 border-2 border-amber-400 rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-2xl">⚠️</span>
                    <p className="font-bold text-amber-800">Billete de Alto Valor</p>
                  </div>
                  <p className="text-sm text-amber-700 mb-3">
                    Se detectó pago con billete de ${largeBillAmount}. Por seguridad, se requiere registro fotográfico y datos del cliente.
                  </p>
                  <button
                    onClick={() => {
                      setShowLargeBillModal(true);
                      setShowPaymentModal(false);
                    }}
                    className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-2 px-4 rounded-lg transition-colors"
                  >
                    Registrar Billete y Cliente
                  </button>
                </div>
              )}

              {paymentMethod === 'card' && (
                <div className="bg-gray-50 p-4 rounded-lg">
                  <p className="text-sm text-gray-600 text-center">
                    Pago con tarjeta por ${calculateTotalsWithTax().total.toFixed(2)}
                  </p>
                </div>
              )}

              {paymentMethod === 'transfer' && (
                <div className="space-y-3">
                  <div className="bg-gray-50 p-2 rounded-lg border-2 border-gray-200">
                    <p className="text-xs font-semibold text-gray-700 mb-1.5">Seleccione el tipo de pago:</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => setTransferType('bank')}
                        className={`p-2 border-2 rounded-lg transition-all ${
                          transferType === 'bank'
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : 'border-gray-300 hover:border-gray-400'
                        }`}
                      >
                        <span className="font-medium text-xs">Transferencia</span>
                      </button>
                      <button
                        onClick={() => setTransferType('qr')}
                        className={`p-2 border-2 rounded-lg transition-all ${
                          transferType === 'qr'
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : 'border-gray-300 hover:border-gray-400'
                        }`}
                      >
                        <span className="font-medium text-xs">QR</span>
                      </button>
                    </div>
                  </div>

                  {transferType === 'bank' && (
                    <div className="bg-blue-50 p-3 rounded-lg border-2 border-blue-200 space-y-2 max-h-[350px] overflow-y-auto">
                      <div className="text-center mb-2">
                        <h4 className="font-bold text-gray-900 text-sm">SUPERTIENDA LAS AMERICAS</h4>
                        <p className="text-xs text-gray-600 mt-0.5">Monto: <span className="font-bold text-blue-600">${calculateTotalsWithTax().total.toFixed(2)}</span></p>
                      </div>

                      <div className="bg-white p-2 rounded-lg border border-gray-200">
                        <p className="font-semibold text-gray-900 mb-1 text-xs">BANCO DEL AUSTRO</p>
                        <div className="space-y-0.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-gray-600">Tipo:</span>
                            <span className="font-medium">CUENTA CORRIENTE</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">Cuenta:</span>
                            <span className="font-medium">0700357066</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">RUC:</span>
                            <span className="font-medium">0190452190001</span>
                          </div>
                        </div>
                      </div>

                      <div className="bg-white p-2 rounded-lg border border-gray-200">
                        <p className="font-semibold text-gray-900 mb-1 text-xs">COOPERATIVA JEP</p>
                        <div className="space-y-0.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-gray-600">Tipo:</span>
                            <span className="font-medium">CUENTA DE AHORROS</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">Cuenta:</span>
                            <span className="font-medium">406150768200</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">RUC:</span>
                            <span className="font-medium">0190452190001</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {transferType === 'qr' && (
                    <div className="bg-white p-3 rounded-lg border-2 border-blue-200 max-h-[350px] overflow-y-auto">
                      <div className="text-center mb-2">
                        <p className="font-bold text-gray-900 text-sm mb-0.5">COOPERATIVA JEP</p>
                        <p className="text-xs text-gray-600">Escanee el código QR</p>
                        <p className="text-xs font-semibold text-blue-600 mt-0.5">${calculateTotalsWithTax().total.toFixed(2)}</p>
                      </div>
                      <div className="flex justify-center">
                        <img
                          src="/WhatsApp_Image_2026-03-16_at_9.53.31_PM.jpeg"
                          alt="QR Code Cooperativa JEP"
                          className="w-full max-w-[280px] h-auto rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {paymentMethod === 'transfer' && transferType && !paymentConfirmed && (
                <button
                  onClick={() => setPaymentConfirmed(true)}
                  className="w-full px-3 py-2.5 bg-green-600 text-white rounded-lg font-semibold hover:bg-green-700 transition-colors mb-2 text-sm"
                >
                  OK - Pago Realizado
                </button>
              )}

              {paymentMethod === 'transfer' && paymentConfirmed && !paymentProofFile && (
                <div className="mb-2">
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Subir Comprobante de Pago
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) setPaymentProofFile(file);
                    }}
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                  {paymentProofFile && (
                    <p className="text-xs text-green-600 mt-1">
                      Archivo: {paymentProofFile.name}
                    </p>
                  )}
                </div>
              )}

            </div>

            <div className="flex gap-3 p-6 border-t border-gray-200 flex-shrink-0">
              <button
                onClick={() => {
                  setShowPaymentModal(false);
                  setTransferType(null);
                  setPaymentConfirmed(false);
                  setPaymentProofFile(null);
                  if (saleCustomerType !== 'con_factura') {
                    setSaleCustomerType('ticket');
                    setSaleCustomerName('');
                    setSaleCustomerIdentification('');
                    setSaleCustomerEmail('');
                    setSaleCustomerPhone('');
                    setSaleCustomerAddress('');
                  }
                }}
                className="flex-1 px-4 py-3 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={processSale}
                disabled={
                  processing ||
                  (paymentMethod === 'cash' && (!amountReceived || parseFloat(amountReceived) <= 0)) ||
                  (paymentMethod === 'cash' && changeAmount < 0) ||
                  (paymentMethod === 'transfer' && !paymentProofFile) ||
                  (saleCustomerType === 'con_factura' && (!saleCustomerIdentification.trim() || !saleCustomerName.trim())) ||
                  (saleCustomerType === 'con_factura' && !!customerSriError && customerSriError !== '__manual__')
                }
                className="flex-1 px-4 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {processing ? (uploadingProof ? 'Subiendo comprobante...' : 'Procesando...') : 'Confirmar'}
              </button>
            </div>
          </div>

          {/* Panel lateral de vuelto — visible solo en efectivo con monto ingresado */}
          {paymentMethod === 'cash' && amountReceived !== '' && parseFloat(amountReceived) > 0 && (
            <div className={`bg-white rounded-2xl shadow-2xl w-72 flex-shrink-0 overflow-hidden border-4 ${changeAmount >= 0 ? 'border-green-400' : 'border-red-400'}`}>
              <div className={`px-5 py-4 ${changeAmount >= 0 ? 'bg-green-600' : 'bg-red-600'}`}>
                <p className="text-white font-bold text-sm uppercase tracking-widest text-center">
                  {changeAmount >= 0 ? 'VUELTO A DAR' : 'FALTA'}
                </p>
              </div>
              <div className="px-5 py-6 text-center">
                <p className={`text-7xl font-black leading-none ${changeAmount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  ${Math.abs(changeAmount).toFixed(2)}
                </p>
              </div>
              <div className="border-t border-gray-100 px-5 py-4 space-y-2 bg-gray-50">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 font-medium">Total:</span>
                  <span className="font-bold text-gray-900">${calculateTotalsWithTax().total.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 font-medium">Recibiste:</span>
                  <span className="font-bold text-blue-600">${parseFloat(amountReceived).toFixed(2)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {showInvoiceModal && completedSaleId && (
        <InvoiceCreationModal
          saleId={completedSaleId}
          initialInvoiceType={pendingInvoiceCustomerType}
          initialCustomerData={pendingInvoiceCustomerData}
          onClose={() => {
            setShowInvoiceModal(false);
            setCompletedSaleId(null);
            setPendingInvoiceCustomerType('none');
            setPendingInvoiceCustomerData(undefined);
            setCart([]);
            setAmountReceived('');
            setChangeAmount(0);
            setPaymentConfirmed(false);
            setPaymentProofFile(null);
            setTransferType(null);
            setLargeBillAmount(null);
            setSaleCustomerType('ticket');
            setSaleCustomerName('');
            setSaleCustomerIdentification('');
            setSaleCustomerEmail('');
            setSaleCustomerPhone('');
            setSaleCustomerAddress('');
          }}
        />
      )}

      {showTicketPrintConfirm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xs overflow-hidden">
            <div className="bg-gray-50 px-6 py-5 border-b border-gray-200 flex items-center gap-3">
              <Printer className="w-6 h-6 text-gray-700" />
              <h2 className="text-lg font-bold text-gray-900">Imprimir Ticket</h2>
            </div>
            <div className="p-6 text-center">
              <p className="text-gray-700 text-base mb-6">La venta fue registrada exitosamente.</p>
              <p className="text-gray-500 text-sm mb-6">Desea imprimir el ticket?</p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => {
                    const pending = pendingTicketPrintRef.current;
                    pendingTicketPrintRef.current = null;
                    setShowTicketPrintConfirm(false);
                    if (pending) printThermalReceipt(pending.receiptData, pending.printerSettings).catch(console.error);
                  }}
                  className="py-3 bg-gray-900 text-white rounded-xl font-bold text-base hover:bg-gray-700 transition-colors flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  Si
                </button>
                <button
                  onClick={() => {
                    pendingTicketPrintRef.current = null;
                    setShowTicketPrintConfirm(false);
                  }}
                  className="py-3 bg-gray-100 text-gray-700 rounded-xl font-bold text-base hover:bg-gray-200 transition-colors"
                >
                  No
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCartSelector && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-gray-200">
              <h2 className="text-xl font-bold text-gray-900">Carritos Guardados</h2>
              <button
                onClick={() => setShowCartSelector(false)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {savedCarts.length === 0 ? (
                <div className="text-center py-12">
                  <ShoppingCart className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500 mb-2">No hay carritos guardados</p>
                  <p className="text-sm text-gray-400">Guarde un carrito para atender múltiples clientes</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {savedCarts.map((savedCart) => (
                    <div
                      key={savedCart.id}
                      className={`border rounded-lg p-4 transition-all ${
                        currentCartId === savedCart.id
                          ? 'border-green-500 bg-green-50'
                          : 'border-gray-200 hover:border-blue-300 hover:bg-blue-50'
                      }`}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex-1">
                          <h3 className="font-semibold text-gray-900 mb-0.5">{savedCart.name}</h3>
                          {savedCart.customerName && (
                            <p className="text-xs font-semibold text-blue-600 mb-0.5">
                              Cliente: {savedCart.customerName}
                            </p>
                          )}
                          <p className="text-xs text-gray-500">
                            {new Date(savedCart.timestamp).toLocaleString('es-ES')}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {currentCartId !== savedCart.id && (
                            <button
                              onClick={() => loadCart(savedCart.id)}
                              className="px-3 py-1.5 text-sm text-white bg-blue-500 hover:bg-blue-600 rounded transition-colors"
                            >
                              Cargar
                            </button>
                          )}
                          <button
                            onClick={() => deleteCart(savedCart.id)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-gray-600">Productos:</span>
                          <span className="font-semibold text-gray-900">
                            {savedCart.items.reduce((sum, item) => sum + item.quantity, 0)} unidades
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-gray-600">Total:</span>
                          <span className="font-semibold text-blue-600">
                            ${savedCart.items.reduce((sum, item) => sum + (item.product.price_pv_sta || 0) * item.quantity, 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-gray-600">Método de pago:</span>
                          <span className="text-gray-900">
                            {savedCart.paymentMethod === 'cash' ? (
                              <span className="flex items-center gap-1">
                                <Banknote className="w-3 h-3" /> Efectivo
                              </span>
                            ) : savedCart.paymentMethod === 'card' ? (
                              <span className="flex items-center gap-1">
                                <CreditCard className="w-3 h-3" /> Tarjeta
                              </span>
                            ) : (
                              <span className="flex items-center gap-1">
                                <Smartphone className="w-3 h-3" /> Transferencia
                              </span>
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 pt-3 border-t border-gray-200">
                        <p className="text-xs font-semibold text-gray-700 mb-2">Items:</p>
                        <div className="space-y-1 max-h-32 overflow-y-auto">
                          {savedCart.items.map((item, idx) => (
                            <div key={idx} className="flex justify-between text-xs text-gray-600">
                              <span className="truncate pr-2">{item.product.name}</span>
                              <span className="font-semibold whitespace-nowrap">
                                {item.quantity} × ${(item.product.price_pv_sta || 0).toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-200 bg-gray-50">
              <button
                onClick={startNewCart}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-white bg-green-600 hover:bg-green-700 rounded-lg transition-colors font-semibold"
              >
                <PlusCircle className="w-5 h-5" />
                Iniciar Nuevo Carrito
              </button>
            </div>
          </div>
        </div>
      )}

      {showReprintModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <div className="flex items-center gap-3">
                <Printer className="w-6 h-6 text-purple-600" />
                <h2 className="text-xl font-bold text-gray-900">Reimprimir Ticket</h2>
              </div>
              <button
                onClick={() => {
                  setShowReprintModal(false);
                  setReprintSearchTerm('');
                }}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="p-6 border-b border-gray-200">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input
                  type="text"
                  placeholder="Buscar por No. venta, nombre, RUC/cédula o valor..."
                  value={reprintSearchTerm}
                  onChange={(e) => setReprintSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  autoFocus
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <div className="grid gap-3">
                {recentSales
                  .filter((sale) => {
                    if (!reprintSearchTerm.trim()) return true;
                    const search = reprintSearchTerm.toLowerCase();
                    return (
                      sale.sale_number.toLowerCase().includes(search) ||
                      sale.total.toString().includes(search) ||
                      (sale.customer_name || '').toLowerCase().includes(search) ||
                      (sale.customer_identification || '').toLowerCase().includes(search)
                    );
                  })
                  .map((sale) => {
                    const custType = sale.customer_type || 'ticket';
                    const custLabel =
                      custType === 'consumidor_final'
                        ? 'Consumidor Final'
                        : custType === 'con_factura' && sale.customer_name
                        ? sale.customer_name
                        : 'Ticket';
                    const custColor =
                      custType === 'consumidor_final'
                        ? 'bg-gray-100 text-gray-600'
                        : custType === 'con_factura'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-green-100 text-green-700';

                    return (
                      <div
                        key={sale.id}
                        className="bg-gray-50 rounded-lg border border-gray-200 p-4 hover:border-blue-300 hover:bg-blue-50 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex-1">
                            <div className="flex items-center flex-wrap gap-2 mb-2">
                              <h3 className="text-base font-bold text-gray-900">{sale.sale_number}</h3>
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${custColor}`}>
                                {custLabel}
                              </span>
                              {sale.customer_identification && (
                                <span className="text-xs text-gray-500 font-medium">
                                  {sale.customer_identification}
                                </span>
                              )}
                              <span className="text-sm text-gray-500 ml-auto">
                                {new Date(sale.created_at).toLocaleString('es-EC', {
                                  year: 'numeric',
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-4 text-sm">
                              <div>
                                <span className="text-gray-600">Subtotal:</span>
                                <span className="ml-2 font-semibold text-gray-900">${parseFloat(sale.subtotal.toString()).toFixed(2)}</span>
                              </div>
                              <div>
                                <span className="text-gray-600">IVA:</span>
                                <span className="ml-2 font-semibold text-gray-900">${parseFloat(sale.tax.toString()).toFixed(2)}</span>
                              </div>
                              <div>
                                <span className="text-gray-600">Total:</span>
                                <span className="ml-2 font-bold text-blue-600 text-base">${parseFloat(sale.total.toString()).toFixed(2)}</span>
                              </div>
                            </div>
                            <div className="mt-2 flex items-center gap-2 flex-wrap">
                              {sale.payment_method === 'cash' && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
                                  <Banknote className="w-3 h-3" />
                                  Efectivo
                                </span>
                              )}
                              {sale.payment_method === 'card' && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                                  <CreditCard className="w-3 h-3" />
                                  Tarjeta
                                </span>
                              )}
                              {sale.payment_method === 'transfer' && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                                  <Smartphone className="w-3 h-3" />
                                  Transferencia
                                </span>
                              )}
                              {sale.payment_method === 'cash' && (sale as any).amount_received > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                                  Recibido: ${parseFloat((sale as any).amount_received).toFixed(2)}
                                </span>
                              )}
                              {sale.payment_method === 'cash' && (sale as any).change_given > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-800">
                                  Vuelto: ${parseFloat((sale as any).change_given).toFixed(2)}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => handlePrintReceipt(sale)}
                            disabled={printing === sale.id}
                            className="ml-4 flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium flex-shrink-0"
                          >
                            <Printer className="w-4 h-4" />
                            {printing === sale.id ? 'Imprimiendo...' : 'Reimprimir'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
              {recentSales.filter((sale) => {
                if (!reprintSearchTerm.trim()) return true;
                const search = reprintSearchTerm.toLowerCase();
                return (
                  sale.sale_number.toLowerCase().includes(search) ||
                  sale.total.toString().includes(search) ||
                  (sale.customer_name || '').toLowerCase().includes(search) ||
                  (sale.customer_identification || '').toLowerCase().includes(search)
                );
              }).length === 0 && (
                <div className="text-center py-12">
                  <Printer className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No se encontraron ventas</p>
                </div>
              )}
            </div>

            <div className="p-6 border-t border-gray-200 bg-gray-50">
              <p className="text-sm text-gray-600 text-center">
                Mostrando las últimas 50 ventas
              </p>
            </div>
          </div>
        </div>
      )}

      {showBarcodeScanner && (
        <BarcodeScanner
          onScan={(barcode) => {
            const trimmedBarcode = barcode.trim();
            const product = products.find((p) => {
              if (!p.barcode) return false;
              const barcodes = p.barcode.split(',').map(b => b.trim());
              return barcodes.includes(trimmedBarcode);
            });
            if (product) {
              addToCart(product);
            } else {
              alert(`No se encontró ningún producto con el código de barras: ${barcode}`);
            }
            setShowBarcodeScanner(false);
          }}
          onClose={() => setShowBarcodeScanner(false)}
        />
      )}

      {showSessionClosureModal && currentSession && currentEmployee && (
        <SessionClosureModal
          sessionId={currentSession.id}
          employeeName={`${currentEmployee.first_name} ${currentEmployee.last_name}`}
          loginTime={currentSession.login_time}
          onClose={() => setShowSessionClosureModal(false)}
          onConfirmClose={() => {
            logoutEmployee('pos');
            setCart([]);
            localStorage.removeItem('pos_register_number');
            setActiveRegisterNumber(0);
            setRegisterReady(false);
            setShowSessionClosureModal(false);
          }}
        />
      )}

      {showCashRegisterOpen && currentEmployee && (
        <CashRegisterModal
          type="apertura"
          sessionId={currentSession?.id || null}
          employeeName={`${currentEmployee.first_name} ${currentEmployee.last_name}`}
          registerNumber={activeRegisterNumber}
          storeId={activeStore?.id || null}
          onClose={() => setShowCashRegisterOpen(false)}
          onConfirm={(total) => {
            setOpeningCashAmount(total);
            setShowCashRegisterOpen(false);
          }}
        />
      )}

      {showCashRegisterClose && currentEmployee && (
        <CashRegisterModal
          type="cierre"
          sessionId={currentSession?.id || null}
          employeeName={`${currentEmployee.first_name} ${currentEmployee.last_name}`}
          loginTime={currentSession?.login_time}
          openingAmount={openingCashAmount || 0}
          registerNumber={activeRegisterNumber}
          storeId={activeStore?.id || null}
          onClose={() => setShowCashRegisterClose(false)}
          onConfirm={() => {
            setShowCashRegisterClose(false);
          }}
        />
      )}

      {showLargeBillModal && largeBillAmount && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-gradient-to-r from-amber-600 to-amber-700 p-6 border-b border-amber-800">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold text-white flex items-center gap-2">
                    <span className="text-3xl">💵</span>
                    Registro de Billete de ${largeBillAmount}
                  </h2>
                  <p className="text-amber-50 text-sm mt-1">Por seguridad, registre el billete y datos del cliente</p>
                </div>
                <button
                  onClick={() => {
                    setShowLargeBillModal(false);
                    setShowPaymentModal(true);
                    setBillCustomerName('');
                    setBillCustomerId('');
                    setBillCustomerPhone('');
                    setBillPhotoFile(null);
                    setBillPhotoPreview(null);
                  }}
                  className="text-white hover:text-amber-100 transition-colors"
                >
                  <span className="text-3xl">✕</span>
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              <div className="bg-amber-50 border-2 border-amber-200 rounded-lg p-4">
                <p className="text-amber-800 font-semibold flex items-center gap-2">
                  <span>⚠️</span>
                  Importante: Capture una foto clara del billete y verifique los datos del cliente
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    Foto del Billete *
                  </label>
                  <input
                    ref={billPhotoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setBillPhotoFile(file);
                        const reader = new FileReader();
                        reader.onload = (e) => setBillPhotoPreview(e.target?.result as string);
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="hidden"
                  />

                  {billPhotoPreview ? (
                    <div className="relative">
                      <img
                        src={billPhotoPreview}
                        alt="Preview del billete"
                        className="w-full h-64 object-cover rounded-lg border-2 border-gray-300"
                      />
                      <button
                        onClick={() => {
                          setBillPhotoFile(null);
                          setBillPhotoPreview(null);
                          if (billPhotoInputRef.current) {
                            billPhotoInputRef.current.value = '';
                          }
                        }}
                        className="absolute top-2 right-2 bg-red-600 text-white p-2 rounded-full hover:bg-red-700 transition-colors"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => billPhotoInputRef.current?.click()}
                      className="w-full border-2 border-dashed border-gray-300 rounded-lg p-8 hover:border-amber-500 hover:bg-amber-50 transition-colors flex flex-col items-center gap-3"
                    >
                      <div className="text-6xl">📷</div>
                      <p className="font-semibold text-gray-700">Tomar Foto del Billete</p>
                      <p className="text-sm text-gray-500">Click para abrir la cámara</p>
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    Nombre Completo del Cliente *
                  </label>
                  <input
                    type="text"
                    value={billCustomerName}
                    onChange={(e) => setBillCustomerName(e.target.value)}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent"
                    placeholder="Ej: Juan Pérez García"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    Cédula o Identificación *
                  </label>
                  <input
                    type="text"
                    value={billCustomerId}
                    onChange={(e) => setBillCustomerId(e.target.value)}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent"
                    placeholder="Ej: 1234567890"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    Teléfono (Opcional)
                  </label>
                  <input
                    type="tel"
                    value={billCustomerPhone}
                    onChange={(e) => setBillCustomerPhone(e.target.value)}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent"
                    placeholder="Ej: 0987654321"
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-4 border-t-2 border-gray-200">
                <button
                  onClick={() => {
                    setShowLargeBillModal(false);
                    setShowPaymentModal(true);
                    setBillCustomerName('');
                    setBillCustomerId('');
                    setBillCustomerPhone('');
                    setBillPhotoFile(null);
                    setBillPhotoPreview(null);
                  }}
                  className="flex-1 bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold py-3 px-4 rounded-lg transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={async () => {
                    if (!billPhotoFile) {
                      alert('Por favor tome una foto del billete');
                      return;
                    }
                    if (!billCustomerName.trim()) {
                      alert('Por favor ingrese el nombre del cliente');
                      return;
                    }
                    if (!billCustomerId.trim()) {
                      alert('Por favor ingrese la cédula del cliente');
                      return;
                    }

                    setShowLargeBillModal(false);
                    setShowPaymentModal(true);
                  }}
                  disabled={!billPhotoFile || !billCustomerName.trim() || !billCustomerId.trim()}
                  className="flex-1 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white font-bold py-3 px-4 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Continuar con el Pago
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCardRechargeModal && (
        <CardRechargeModal onClose={() => setShowCardRechargeModal(false)} />
      )}

      {showCashboxWithdrawalModal && (
        <CashboxWithdrawalModal onClose={() => setShowCashboxWithdrawalModal(false)} />
      )}
    </div>
  );
}
