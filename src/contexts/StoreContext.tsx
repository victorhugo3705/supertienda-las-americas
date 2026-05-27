import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';

export interface Store {
  id: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  active: boolean;
}

interface StoreContextType {
  stores: Store[];
  activeStore: Store | null;
  setActiveStore: (store: Store) => void;
  isConsolidatedView: boolean;
  setConsolidatedView: (v: boolean) => void;
  loadingStores: boolean;
  principalStore: Store | null;
  sucursalStore: Store | null;
}

const StoreContext = createContext<StoreContextType | null>(null);

const STORAGE_KEY = 'active_store_id';

export function StoreProvider({ children }: { children: ReactNode }) {
  const [stores, setStores] = useState<Store[]>([]);
  const [activeStore, setActiveStoreState] = useState<Store | null>(null);
  const [isConsolidatedView, setConsolidatedView] = useState(false);
  const [loadingStores, setLoadingStores] = useState(true);

  useEffect(() => {
    loadStores();
  }, []);

  const loadStores = async () => {
    const { data } = await supabase
      .from('stores')
      .select('*')
      .eq('active', true)
      .order('created_at', { ascending: true });

    if (data && data.length > 0) {
      setStores(data);
      const savedId = localStorage.getItem(STORAGE_KEY);
      const saved = savedId ? data.find((s) => s.id === savedId) : null;
      // Default to principal store
      const principal = data.find((s) => s.code === 'principal') || data[0];
      setActiveStoreState(saved || principal);
    }
    setLoadingStores(false);
  };

  const setActiveStore = (store: Store) => {
    setActiveStoreState(store);
    localStorage.setItem(STORAGE_KEY, store.id);
  };

  const principalStore = stores.find((s) => s.code === 'principal') || null;
  const sucursalStore = stores.find((s) => s.code === 'sucursal') || null;

  return (
    <StoreContext.Provider
      value={{
        stores,
        activeStore,
        setActiveStore,
        isConsolidatedView,
        setConsolidatedView,
        loadingStores,
        principalStore,
        sucursalStore,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
