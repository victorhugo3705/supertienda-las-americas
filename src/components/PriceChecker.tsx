import { useState, useEffect, useRef, useCallback } from 'react';
import { Scan, X, Wifi, WifiOff, RefreshCw, ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';
import BarcodeScanner from './BarcodeScanner';

interface Product {
  id: string;
  name: string;
  price_pv_sta: number;
  price_pv: number;
  price: number;
  barcode: string;
  has_iva: boolean;
  category?: string;
}

const DISPLAY_SECONDS = 15;

export default function PriceChecker({ onBack }: { onBack?: () => void }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [searching, setSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [lastBarcode, setLastBarcode] = useState('');
  const [gunBuffer, setGunBuffer] = useState('');
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  const resetTimerRef = useRef<number | null>(null);
  const countdownRef = useRef<number | null>(null);
  const gunBufferRef = useRef('');
  const gunLastKeyTimeRef = useRef(0);

  // track online status
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const clearTimers = () => {
    if (resetTimerRef.current) { clearTimeout(resetTimerRef.current); resetTimerRef.current = null; }
    if (countdownRef.current) { clearInterval(countdownRef.current); countdownRef.current = null; }
  };

  const startCountdown = () => {
    setCountdown(DISPLAY_SECONDS);
    countdownRef.current = window.setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(countdownRef.current!);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const resetToIdle = useCallback(() => {
    clearTimers();
    setProduct(null);
    setNotFound(false);
    setCountdown(0);
    setLastBarcode('');
    setGunBuffer('');
    gunBufferRef.current = '';
  }, []);

  const scheduleReset = useCallback(() => {
    clearTimers();
    startCountdown();
    resetTimerRef.current = window.setTimeout(() => {
      resetToIdle();
    }, DISPLAY_SECONDS * 1000);
  }, [resetToIdle]);

  // Escape = volver al POS
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showBarcodeScanner) {
        onBack?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showBarcodeScanner, onBack]);

  // pistola lectora — captura input de teclado rápido
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // ignore when modal open or focused on input
      if (showBarcodeScanner) return;
      if (e.key === 'Escape') return; // handled above
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const now = Date.now();
      const timeDiff = now - gunLastKeyTimeRef.current;
      gunLastKeyTimeRef.current = now;

      // reset buffer if too much time between keystrokes (manual typing)
      if (timeDiff > 80) {
        gunBufferRef.current = '';
      }

      if (e.key === 'Enter') {
        const code = gunBufferRef.current.trim();
        gunBufferRef.current = '';
        if (code.length >= 3) {
          searchByBarcode(code);
        }
        return;
      }

      // only accumulate printable single chars
      if (e.key.length === 1) {
        gunBufferRef.current += e.key;
        setGunBuffer(gunBufferRef.current);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showBarcodeScanner]);

  // cleanup on unmount
  useEffect(() => {
    return () => clearTimers();
  }, []);

  const searchByBarcode = async (code: string) => {
    if (!code.trim()) return;
    clearTimers();
    setSearching(true);
    setNotFound(false);
    setProduct(null);
    setLastBarcode(code);
    setGunBuffer('');
    gunBufferRef.current = '';

    try {
      const trimmedCode = code.trim();

      // first try exact match via LIKE (works for comma-separated barcodes)
      const { data: likeResults, error: likeError } = await supabase
        .from('products')
        .select('id, name, price_pv_sta, price_pv, price, barcode, has_iva, categories(name)')
        .like('barcode', `%${trimmedCode}%`);

      if (likeError) throw likeError;

      // verify exact token match (avoid partial matches like 123 inside 1234)
      const found = likeResults?.find(p => {
        if (!p.barcode) return false;
        return p.barcode.split(',').map((b: string) => b.trim()).some(
          (b: string) => b === trimmedCode
        );
      });

      if (found) {
        const cat = (found as any).categories?.name || '';
        setProduct({ ...found, category: cat });
        setNotFound(false);
        scheduleReset();
      } else {
        setProduct(null);
        setNotFound(true);
        scheduleReset();
      }
    } catch (err) {
      console.error('Error buscando producto:', err);
      setNotFound(true);
      scheduleReset();
    } finally {
      setSearching(false);
    }
  };

  const handleCameraBarcode = (scannedCode: string) => {
    setShowBarcodeScanner(false);
    searchByBarcode(scannedCode);
  };

  const displayPrice = product
    ? (product.price_pv_sta > 0 ? product.price_pv_sta : product.price_pv > 0 ? product.price_pv : product.price)
    : 0;

  const regularPrice = product?.price_pv > 0 && product.price_pv_sta > 0 && product.price_pv !== product.price_pv_sta
    ? product.price_pv
    : null;

  return (
    <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* animated background */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-blue-900/20 rounded-full blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-teal-900/20 rounded-full blur-3xl" />
      </div>

      {/* header */}
      <div className="relative z-10 w-full max-w-2xl">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <img
              src="/logo-supertienda.png"
              alt="Supertienda Las Américas"
              className="h-12 w-auto object-contain"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
            <div>
              <h1 className="text-xl font-bold text-white leading-tight">Supertienda Las Américas</h1>
              <p className="text-gray-400 text-sm">Consulta de Precios</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {gunBuffer && (
              <span className="font-mono bg-gray-800 text-green-400 px-2 py-0.5 rounded text-xs">
                {gunBuffer}
              </span>
            )}
            {isOnline ? <Wifi className="w-4 h-4 text-green-500" /> : <WifiOff className="w-4 h-4 text-red-500" />}
            {onBack && (
              <button
                onClick={onBack}
                className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-sm font-semibold transition-all border border-white/20"
              >
                <ArrowLeft className="w-4 h-4" />
                Volver al POS
                <span className="text-white/50 text-xs ml-1">(Esc)</span>
              </button>
            )}
          </div>
        </div>

        {/* IDLE state */}
        {!product && !searching && !notFound && (
          <div className="text-center">
            <div className="w-32 h-32 rounded-full bg-gray-800 border-4 border-gray-700 flex items-center justify-center mx-auto mb-8 animate-pulse">
              <Scan className="w-16 h-16 text-gray-400" />
            </div>
            <h2 className="text-3xl font-bold text-white mb-3">Escanea un producto</h2>
            <p className="text-gray-400 mb-2">Usa la pistola lectora o la cámara del celular</p>
            <p className="text-gray-600 text-sm mb-8">El escáner de pistola funciona automáticamente</p>

            <button
              onClick={() => setShowBarcodeScanner(true)}
              className="inline-flex items-center gap-3 px-8 py-4 bg-teal-600 hover:bg-teal-500 text-white rounded-2xl font-bold text-lg transition-all shadow-lg shadow-teal-900/40 active:scale-95"
            >
              <Scan className="w-6 h-6" />
              Usar Cámara del Celular
            </button>
          </div>
        )}

        {/* SEARCHING */}
        {searching && (
          <div className="text-center">
            <div className="w-24 h-24 rounded-full border-4 border-teal-600 border-t-transparent animate-spin mx-auto mb-6" />
            <p className="text-white text-xl font-semibold">Buscando producto...</p>
            {lastBarcode && <p className="text-gray-400 font-mono mt-2">{lastBarcode}</p>}
          </div>
        )}

        {/* NOT FOUND */}
        {notFound && !searching && (
          <div className="bg-gray-900 border-2 border-red-800 rounded-3xl p-10 text-center shadow-2xl">
            <div className="w-20 h-20 bg-red-900/40 rounded-full flex items-center justify-center mx-auto mb-5">
              <X className="w-10 h-10 text-red-400" />
            </div>
            <h3 className="text-2xl font-bold text-white mb-2">Producto no encontrado</h3>
            {lastBarcode && (
              <p className="text-gray-500 font-mono text-sm mb-4">Código: {lastBarcode}</p>
            )}
            <p className="text-gray-400 mb-8">
              Este código no está registrado en el inventario.
            </p>

            {/* countdown bar */}
            {countdown > 0 && (
              <div className="mb-6">
                <div className="h-1.5 bg-gray-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-red-600 rounded-full transition-all duration-1000"
                    style={{ width: `${(countdown / DISPLAY_SECONDS) * 100}%` }}
                  />
                </div>
                <p className="text-gray-600 text-xs mt-2">Volviendo en {countdown}s...</p>
              </div>
            )}

            <button
              onClick={resetToIdle}
              className="inline-flex items-center gap-2 px-6 py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-xl font-medium transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              Escanear otro
            </button>
          </div>
        )}

        {/* PRODUCT FOUND */}
        {product && !searching && (
          <div className="relative">
            {/* countdown bar at top */}
            {countdown > 0 && (
              <div className="absolute -top-2 left-0 right-0 h-1 bg-gray-800 rounded-full overflow-hidden z-20">
                <div
                  className="h-full bg-teal-500 rounded-full transition-all duration-1000"
                  style={{ width: `${(countdown / DISPLAY_SECONDS) * 100}%` }}
                />
              </div>
            )}

            <div className="bg-gradient-to-br from-gray-900 to-gray-800 border border-gray-700 rounded-3xl overflow-hidden shadow-2xl">
              {/* product name bar */}
              <div className="bg-gray-800 px-8 pt-8 pb-4 border-b border-gray-700">
                <div className="inline-flex items-center gap-2 bg-teal-900/50 text-teal-300 text-xs font-bold px-3 py-1 rounded-full border border-teal-700 mb-3">
                  <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse inline-block" />
                  PRECIO VIGENTE
                </div>
                <h2 className="text-2xl font-bold text-white leading-snug">
                  {product.name}
                </h2>
                {product.category && (
                  <p className="text-gray-500 text-sm mt-1">{product.category}</p>
                )}
              </div>

              {/* price display */}
              <div className="px-8 py-10 text-center">
                <p className="text-gray-400 text-sm font-medium mb-2 uppercase tracking-widest">Precio al público</p>
                <div className="flex items-start justify-center gap-2">
                  <span className="text-4xl font-bold text-white mt-3">$</span>
                  <span className="text-8xl font-black text-white leading-none tracking-tight">
                    {Math.floor(displayPrice).toString().padStart(1, '0')}
                  </span>
                  <span className="text-4xl font-bold text-gray-300 mt-3">
                    .{(displayPrice % 1).toFixed(2).slice(2)}
                  </span>
                </div>

                {product.has_iva ? (
                  <span className="inline-block mt-3 text-xs text-amber-400 bg-amber-900/30 border border-amber-700 px-3 py-1 rounded-full font-medium">
                    Incluye IVA 15%
                  </span>
                ) : (
                  <span className="inline-block mt-3 text-xs text-green-400 bg-green-900/30 border border-green-700 px-3 py-1 rounded-full font-medium">
                    Sin IVA
                  </span>
                )}

                {regularPrice && (
                  <div className="mt-4">
                    <p className="text-gray-600 text-xs">Precio regular</p>
                    <p className="text-xl font-semibold line-through text-gray-600">${regularPrice.toFixed(2)}</p>
                  </div>
                )}
              </div>

              {/* bottom bar */}
              <div className="bg-teal-700 px-8 py-5 flex items-center justify-between">
                <p className="text-teal-100 font-bold text-lg">¡Supertienda Las Américas!</p>
                <div className="flex items-center gap-3">
                  {countdown > 0 && (
                    <span className="text-teal-200 text-sm font-mono">{countdown}s</span>
                  )}
                  <button
                    onClick={resetToIdle}
                    className="bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Siguiente
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {showBarcodeScanner && (
        <BarcodeScanner
          onScan={handleCameraBarcode}
          onClose={() => setShowBarcodeScanner(false)}
        />
      )}
    </div>
  );
}
