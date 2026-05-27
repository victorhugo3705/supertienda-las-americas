import { useState } from 'react';
import { X, LogIn, ShoppingCart, Store } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useStore } from '../contexts/StoreContext';
import type { WorkSession } from '../types/auth';

interface LoginModalProps {
  onClose: () => void;
  onSuccess: (registerNumber?: number) => void;
  type: 'admin' | 'employee';
  module?: WorkSession['module'];
  title: string;
}

export default function LoginModal({ onClose, onSuccess, type, module, title }: LoginModalProps) {
  const { loginAdmin, loginEmployee } = useAuth();
  const { stores, activeStore, setActiveStore } = useStore();
  const [emailOrCedula, setEmailOrCedula] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [registerNumber, setRegisterNumber] = useState<number>(1);
  const [selectedStoreId, setSelectedStoreId] = useState<string>(activeStore?.id || stores[0]?.id || '');

  const showRegisterSelector = type === 'employee' && module === 'pos';
  const showStoreSelector = type === 'employee';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let success = false;

      if (type === 'admin') {
        success = await loginAdmin(emailOrCedula, password);
      } else if (type === 'employee' && module) {
        // Set active store before login
        const chosenStore = stores.find((s) => s.id === selectedStoreId);
        if (chosenStore) setActiveStore(chosenStore);
        success = await loginEmployee(emailOrCedula, password, module);
      }

      if (success) {
        onSuccess(showRegisterSelector ? registerNumber : undefined);
      } else {
        setError('Credenciales incorrectas o usuario inactivo');
      }
    } catch {
      setError('Error al iniciar sesión');
    } finally {
      setLoading(false);
    }
  };

  const storeColors: Record<string, string> = {
    principal: 'border-blue-600 bg-blue-50 text-blue-700 shadow-md',
    sucursal: 'border-emerald-600 bg-emerald-50 text-emerald-700 shadow-md',
  };
  const storeColorsInactive = 'border-gray-200 bg-white text-gray-500 hover:border-gray-300 hover:bg-gray-50';
  const storeIconColors: Record<string, string> = {
    principal: 'text-blue-600',
    sucursal: 'text-emerald-600',
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full">
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 className="text-2xl font-bold text-gray-900">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}

          {/* Store selector */}
          {showStoreSelector && stores.length > 0 && (
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Tienda
              </label>
              <div className="grid grid-cols-2 gap-3">
                {stores.map((store) => {
                  const isSelected = selectedStoreId === store.id;
                  return (
                    <button
                      key={store.id}
                      type="button"
                      onClick={() => setSelectedStoreId(store.id)}
                      className={`flex flex-col items-center gap-2 py-3 px-3 rounded-xl border-2 font-bold transition-all ${
                        isSelected ? (storeColors[store.code] || storeColors.principal) : storeColorsInactive
                      }`}
                    >
                      <Store className={`w-6 h-6 ${isSelected ? (storeIconColors[store.code] || 'text-blue-600') : 'text-gray-400'}`} />
                      <span className="text-xs text-center leading-tight">{store.name}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-400 mt-2">Selecciona la tienda en la que vas a trabajar</p>
            </div>
          )}

          {/* Register selector (POS only) */}
          {showRegisterSelector && (
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Punto de Cobro (Caja)
              </label>
              <div className="grid grid-cols-3 gap-3">
                {[1, 2, 3].map(n => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRegisterNumber(n)}
                    className={`flex flex-col items-center gap-2 py-3 px-2 rounded-xl border-2 font-bold transition-all ${
                      registerNumber === n
                        ? 'border-blue-600 bg-blue-50 text-blue-700 shadow-md'
                        : 'border-gray-200 bg-white text-gray-500 hover:border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    <ShoppingCart className={`w-6 h-6 ${registerNumber === n ? 'text-blue-600' : 'text-gray-400'}`} />
                    <span className="text-sm">Caja {n}</span>
                  </button>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-2">Selecciona el punto de cobro que vas a operar</p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {type === 'employee' ? 'Cédula o Correo Electrónico' : 'Correo Electrónico'}
            </label>
            <input
              type="text"
              value={emailOrCedula}
              onChange={(e) => setEmailOrCedula(e.target.value)}
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder={type === 'employee' ? 'Ingrese su cédula o email' : 'Ingrese su email'}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Contraseña</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center font-medium"
            >
              <LogIn className="w-5 h-5 mr-2" />
              {loading ? 'Ingresando...' : 'Ingresar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
