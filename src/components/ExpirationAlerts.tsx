import { useState, useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Product, SystemSettings } from '../types/database';

interface ExpirationAlertsProps {
  onClose?: () => void;
}

export default function ExpirationAlerts({ onClose }: ExpirationAlertsProps) {
  const [expiringProducts, setExpiringProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadData = async () => {
    setLoading(true);

    const [settingsResult, productsResult] = await Promise.all([
      supabase.from('system_settings').select('*').single(),
      supabase.from('products').select('*').not('expiration_date', 'is', null),
    ]);

    if (settingsResult.data) {
      setSettings(settingsResult.data);

      if (productsResult.data) {
        const warningDays = settingsResult.data.expiration_warning_days;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const warningDate = new Date();
        warningDate.setDate(today.getDate() + warningDays);
        warningDate.setHours(23, 59, 59, 999);

        const expiring = productsResult.data.filter(product => {
          if (!product.expiration_date) return false;
          const expirationDate = new Date(product.expiration_date);
          expirationDate.setHours(23, 59, 59, 999);
          return expirationDate <= warningDate;
        });

        expiring.sort((a, b) => {
          const dateA = new Date(a.expiration_date!).getTime();
          const dateB = new Date(b.expiration_date!).getTime();
          return dateA - dateB;
        });

        setExpiringProducts(expiring);
      }
    }

    setLoading(false);
  };

  if (loading) {
    return null;
  }

  if (expiringProducts.length === 0) {
    return null;
  }

  return (
    <div className="bg-orange-50 border-l-4 border-orange-400 p-4 rounded-lg shadow-sm mb-6">
      <div className="flex items-start">
        <div className="flex-shrink-0">
          <AlertTriangle className="h-6 w-6 text-orange-400" />
        </div>
        <div className="ml-3 flex-1">
          <h3 className="text-sm font-bold text-orange-800">
            Alerta de Productos ({expiringProducts.length})
          </h3>
          <div className="mt-2 text-sm text-orange-700">
            <p className="mb-2">
              Productos caducados o que caducarán en los próximos {settings?.expiration_warning_days} días:
            </p>
            <ul className="list-disc list-inside space-y-1">
              {expiringProducts.slice(0, 5).map(product => {
                const expirationDate = new Date(product.expiration_date!);
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const daysUntilExpiration = Math.ceil(
                  (expirationDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
                );
                const isExpired = daysUntilExpiration < 0;

                const locations = [];
                if (product.stock_warehouse && product.stock_warehouse > 0) {
                  locations.push(`Bodega: ${product.stock_warehouse}`);
                }
                if (product.stock_exhibition && product.stock_exhibition > 0) {
                  locations.push(`Exhibición: ${product.stock_exhibition}`);
                }
                const locationText = locations.length > 0 ? ` [${locations.join(', ')}]` : '';

                return (
                  <li key={product.id} className={isExpired ? 'text-red-700 font-bold' : ''}>
                    <span className="font-semibold">{product.name}</span>{locationText} -
                    {isExpired ? (
                      <>
                        <span className="text-red-800">CADUCADO</span> desde: {expirationDate.toLocaleDateString('es-MX')}
                        ({Math.abs(daysUntilExpiration)} {Math.abs(daysUntilExpiration) === 1 ? 'día' : 'días'} atrás)
                      </>
                    ) : (
                      <>
                        Caduca: {expirationDate.toLocaleDateString('es-MX')}
                        ({daysUntilExpiration} {daysUntilExpiration === 1 ? 'día' : 'días'})
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            {expiringProducts.length > 5 && (
              <p className="mt-2 text-xs">
                Y {expiringProducts.length - 5} productos más...
              </p>
            )}
          </div>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="ml-auto flex-shrink-0 text-orange-400 hover:text-orange-600"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>
    </div>
  );
}
