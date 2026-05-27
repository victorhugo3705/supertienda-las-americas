import { useEffect, useRef, useId } from 'react';
import { X, Camera } from 'lucide-react';

interface BarcodeScannerProps {
  onScan: (barcode: string) => void;
  onClose: () => void;
}

export default function BarcodeScanner({ onScan, onClose }: BarcodeScannerProps) {
  const rawId = useId();
  const scannerId = `bcs-${rawId.replace(/:/g, '')}`;
  const scannerRef = useRef<any>(null);
  const didScanRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    didScanRef.current = false;

    let raf1: number;
    let raf2: number;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (mountedRef.current) startScanner();
      });
    });

    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      stopScanner();
    };
  }, []);

  const stopScanner = async () => {
    const s = scannerRef.current;
    if (!s) return;
    scannerRef.current = null;
    try {
      if (s.getState && s.getState() === 2) await s.stop();
      if (s.clear) s.clear();
    } catch {
      // ignore cleanup errors
    }
  };

  const buildConfig = (width: number) => {
    const qrboxW = Math.min(Math.floor(width * 0.8), 280);
    const qrboxH = Math.floor(qrboxW * 0.5);
    return { fps: 10, qrbox: { width: qrboxW, height: qrboxH } };
  };

  const buildFormats = async () => {
    const { Html5QrcodeSupportedFormats } = await import('html5-qrcode');
    return [
      Html5QrcodeSupportedFormats.EAN_13,
      Html5QrcodeSupportedFormats.EAN_8,
      Html5QrcodeSupportedFormats.CODE_128,
      Html5QrcodeSupportedFormats.CODE_39,
      Html5QrcodeSupportedFormats.UPC_A,
      Html5QrcodeSupportedFormats.UPC_E,
      Html5QrcodeSupportedFormats.ITF,
      Html5QrcodeSupportedFormats.QR_CODE,
    ];
  };

  const onSuccess = (decoded: string) => {
    if (didScanRef.current || !mountedRef.current) return;
    didScanRef.current = true;
    stopScanner().then(() => {
      if (mountedRef.current) onScan(decoded);
    });
  };

  const startScanner = async () => {
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const el = document.getElementById(scannerId);
      if (!el || !mountedRef.current) return;

      const formats = await buildFormats();
      const config = { ...buildConfig(el.clientWidth || 300), formatsToSupport: formats };

      // Step 1: enumerate cameras and prefer a rear one by deviceId
      // This avoids the "black screen" bug where facingMode constraint is accepted
      // but the stream never activates on some Android browsers.
      let rearDeviceId: string | null = null;
      try {
        const cameras = await Html5Qrcode.getCameras();
        if (cameras && cameras.length > 0) {
          const rear = cameras.find(c =>
            /back|rear|environment|trasera|posterior/i.test(c.label)
          );
          // On most phones the last camera in the list is the rear one
          rearDeviceId = (rear ?? cameras[cameras.length - 1]).id;
        }
      } catch {
        // getCameras not supported — fall through to facingMode
      }

      const scanner = new Html5Qrcode(scannerId, { verbose: false });
      scannerRef.current = scanner;

      if (rearDeviceId) {
        try {
          await scanner.start(rearDeviceId, config, onSuccess, () => {});
          return;
        } catch {
          // deviceId start failed — try facingMode below
          try { await scanner.stop(); } catch {}
          try { scanner.clear(); } catch {}
          scannerRef.current = null;
        }
      }

      // Step 2: facingMode constraint
      const scanner2 = new Html5Qrcode(scannerId, { verbose: false });
      scannerRef.current = scanner2;
      try {
        await scanner2.start(
          { facingMode: { exact: 'environment' } },
          config,
          onSuccess,
          () => {}
        );
        return;
      } catch {
        try { await scanner2.stop(); } catch {}
        try { scanner2.clear(); } catch {}
        scannerRef.current = null;
      }

      // Step 3: ideal (not exact) environment
      const scanner3 = new Html5Qrcode(scannerId, { verbose: false });
      scannerRef.current = scanner3;
      await scanner3.start(
        { facingMode: { ideal: 'environment' } },
        config,
        onSuccess,
        () => {}
      );
    } catch (err) {
      console.error('BarcodeScanner error:', err);
    }
  };

  const handleClose = () => {
    mountedRef.current = false;
    stopScanner().then(() => onClose());
  };

  return (
    <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-[9999] p-4">
      <div className="bg-gray-900 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden border border-gray-700">
        <div className="flex justify-between items-center px-5 py-4 border-b border-gray-700">
          <div className="flex items-center gap-3">
            <Camera className="w-5 h-5 text-teal-400" />
            <h2 className="text-lg font-bold text-white">Escanear con Cámara</h2>
          </div>
          <button
            onClick={handleClose}
            className="text-gray-500 hover:text-white transition-colors p-1 rounded-lg hover:bg-gray-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4">
          <div className="mb-3 bg-gray-800 border border-gray-700 rounded-xl p-3">
            <ul className="text-sm text-gray-300 space-y-1">
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 inline-block flex-shrink-0" />
                Permite el acceso a la cámara cuando se solicite
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 inline-block flex-shrink-0" />
                Centra el código de barras dentro del recuadro
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 inline-block flex-shrink-0" />
                Mantén firme el celular con buena iluminación
              </li>
            </ul>
          </div>

          <div
            id={scannerId}
            className="rounded-xl overflow-hidden border border-gray-700 bg-black w-full"
            style={{ minHeight: '220px' }}
          />

          <button
            onClick={handleClose}
            className="mt-4 w-full py-3 border border-gray-600 rounded-xl text-gray-300 hover:bg-gray-800 transition-colors font-medium"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
