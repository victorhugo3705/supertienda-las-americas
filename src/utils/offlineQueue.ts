export interface OfflineSaleItem {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  subtotal: number;
}

export interface OfflineSale {
  id: string;
  timestamp: number;
  subtotal: number;
  tax: number;
  total: number;
  payment_method: 'cash' | 'card' | 'transfer';
  amount_received: number;
  change_given: number;
  customer_type: 'ticket' | 'consumidor_final' | 'con_factura';
  customer_name: string;
  customer_identification: string;
  created_by: string | null;
  register_number: number;
  store_id: string | null;
  items: OfflineSaleItem[];
  stock_updates: Array<{
    product_id: string;
    new_stock_exhibition: number;
    new_stock_warehouse: number;
    total_potential_profit: number;
    store_id: string | null;
  }>;
  synced: boolean;
  sync_error?: string;
}

const STORAGE_KEY = 'pos_offline_queue';

export function getOfflineQueue(): OfflineSale[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function addToOfflineQueue(sale: OfflineSale): void {
  const queue = getOfflineQueue();
  queue.push(sale);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
}

export function markSaleSynced(id: string): void {
  const queue = getOfflineQueue();
  const updated = queue.map(s => s.id === id ? { ...s, synced: true } : s);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
}

export function markSaleError(id: string, error: string): void {
  const queue = getOfflineQueue();
  const updated = queue.map(s => s.id === id ? { ...s, sync_error: error } : s);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
}

export function removeFromOfflineQueue(id: string): void {
  const queue = getOfflineQueue();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(queue.filter(s => s.id !== id)));
}

export function clearSyncedSales(): void {
  const queue = getOfflineQueue();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(queue.filter(s => !s.synced)));
}

export function getPendingCount(): number {
  return getOfflineQueue().filter(s => !s.synced).length;
}
