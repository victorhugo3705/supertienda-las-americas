import { useState } from 'react';
import { Shield, Package, ShoppingCart, Tag, Store, ChevronDown, Check } from 'lucide-react';
import { useStore } from '../contexts/StoreContext';
import { useAuth } from '../contexts/AuthContext';

interface LayoutProps {
  children: React.ReactNode;
  currentView: string;
  onViewChange: (view: string) => void;
}

export default function Layout({ children, currentView, onViewChange }: LayoutProps) {
  const { stores, activeStore, setActiveStore } = useStore();
  const { isAdmin } = useAuth();
  const [showStoreMenu, setShowStoreMenu] = useState(false);

  const navItems = [
    { id: 'admin', label: 'Administración', icon: Shield },
    { id: 'pos', label: 'Punto de Venta', icon: ShoppingCart },
    { id: 'inventory', label: 'Ingreso de Productos y Facturas', icon: Package },
    { id: 'price-checker', label: 'Consultar Precio', icon: Tag },
  ];

  const storeColor = activeStore?.code === 'principal'
    ? 'bg-blue-600 text-white'
    : 'bg-emerald-600 text-white';

  return (
    <div className="min-h-screen">
      <nav className="bg-white/95 backdrop-blur-sm shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-20 items-center">
            <div className="flex items-center gap-4">
              <img
                src="/WhatsApp_Image_2026-03-10_at_3.08.06_PM.jpeg"
                alt="Supertienda Las Américas"
                className="h-16 w-auto object-contain"
              />
              {/* Store badge */}
              {activeStore && (
                <div className="relative">
                  {isAdmin ? (
                    <button
                      onClick={() => setShowStoreMenu(!showStoreMenu)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all hover:opacity-90 ${storeColor}`}
                    >
                      <Store className="w-3.5 h-3.5" />
                      {activeStore.name}
                      <ChevronDown className="w-3 h-3 opacity-70" />
                    </button>
                  ) : (
                    <span className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold ${storeColor}`}>
                      <Store className="w-3.5 h-3.5" />
                      {activeStore.name}
                    </span>
                  )}

                  {showStoreMenu && isAdmin && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setShowStoreMenu(false)} />
                      <div className="absolute left-0 top-full mt-1 z-20 bg-white border border-gray-200 rounded-xl shadow-lg min-w-[220px] py-1 overflow-hidden">
                        <p className="px-3 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wide">Cambiar tienda</p>
                        {stores.map((store) => (
                          <button
                            key={store.id}
                            onClick={() => { setActiveStore(store); setShowStoreMenu(false); }}
                            className={`w-full flex items-center justify-between px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors ${
                              activeStore.id === store.id ? 'text-blue-700 font-semibold' : 'text-gray-700'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className={`w-2.5 h-2.5 rounded-full ${store.code === 'principal' ? 'bg-blue-500' : 'bg-emerald-500'}`} />
                              <span>{store.name}</span>
                            </div>
                            {activeStore.id === store.id && <Check className="w-4 h-4 text-blue-600" />}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex space-x-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => onViewChange(item.id)}
                    className={`inline-flex items-center px-4 py-2 text-sm font-medium rounded-md transition-colors ${
                      currentView === item.id
                        ? 'bg-blue-50 text-blue-700 border-b-2 border-blue-600'
                        : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                    }`}
                  >
                    <Icon className="w-5 h-5 mr-2" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </nav>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
}
