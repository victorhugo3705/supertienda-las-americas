import { X, Calendar, CreditCard, Banknote } from 'lucide-react';
import type { Sale, SaleItem } from '../types/database';

interface SaleDetailModalProps {
  sale: Sale;
  items: SaleItem[];
  onClose: () => void;
}

export default function SaleDetailModal({ sale, items, onClose }: SaleDetailModalProps) {
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('es-MX', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center p-6 border-b border-gray-200">
          <h2 className="text-2xl font-bold text-gray-900">Detalles de Venta</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-sm text-gray-500 mb-1">Número de Venta</div>
              <div className="text-lg font-semibold text-gray-900">{sale.sale_number}</div>
            </div>
            <div>
              <div className="text-sm text-gray-500 mb-1 flex items-center">
                <Calendar className="w-4 h-4 mr-1" />
                Fecha
              </div>
              <div className="text-lg font-semibold text-gray-900">
                {formatDate(sale.created_at)}
              </div>
            </div>
            <div>
              <div className="text-sm text-gray-500 mb-1">Método de Pago</div>
              <div className="text-lg font-semibold text-gray-900 flex items-center">
                {sale.payment_method === 'cash' ? (
                  <>
                    <Banknote className="w-5 h-5 mr-2 text-green-600" />
                    Efectivo
                  </>
                ) : (
                  <>
                    <CreditCard className="w-5 h-5 mr-2 text-blue-600" />
                    Tarjeta
                  </>
                )}
              </div>
            </div>
            <div>
              <div className="text-sm text-gray-500 mb-1">Estado</div>
              <span
                className={`inline-flex px-3 py-1 text-sm font-semibold rounded-full ${
                  sale.status === 'completed'
                    ? 'bg-green-100 text-green-800'
                    : sale.status === 'cancelled'
                    ? 'bg-red-100 text-red-800'
                    : 'bg-gray-100 text-gray-800'
                }`}
              >
                {sale.status === 'completed'
                  ? 'Completada'
                  : sale.status === 'cancelled'
                  ? 'Cancelada'
                  : sale.status}
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-3">Productos</h3>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                      Producto
                    </th>
                    <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">
                      Cantidad
                    </th>
                    <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">
                      Precio
                    </th>
                    <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">
                      Subtotal
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3 text-sm text-gray-900">{item.product_name}</td>
                      <td className="px-4 py-3 text-sm text-gray-900 text-right">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900 text-right">
                        ${item.unit_price.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-gray-900 text-right">
                        ${item.subtotal.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border-t border-gray-200 pt-4">
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Subtotal:</span>
                <span className="font-semibold text-gray-900">${sale.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">IVA:</span>
                <span className="font-semibold text-gray-900">${sale.tax.toFixed(2)}</span>
              </div>
              {sale.discount > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Descuento:</span>
                  <span className="font-semibold text-red-600">
                    -${sale.discount.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-lg font-bold border-t border-gray-200 pt-2">
                <span>Total:</span>
                <span className="text-blue-600">${sale.total.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {sale.notes && (
            <div>
              <div className="text-sm text-gray-500 mb-1">Notas</div>
              <div className="text-sm text-gray-900 bg-gray-50 p-3 rounded-lg">
                {sale.notes}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end p-6 border-t border-gray-200">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
