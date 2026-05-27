import { useState } from 'react';
import { useAuth } from './contexts/AuthContext';
import Layout from './components/Layout';
import PointOfSale from './components/PointOfSale';
import Inventory from './components/Inventory';
import AdminPanel from './components/AdminPanel';
import PriceChecker from './components/PriceChecker';
import PurchaseOrdersPanel from './components/PurchaseOrdersPanel';

export default function App() {
  const [currentView, setCurrentView] = useState('pos');
  const { getModuleSession } = useAuth();
  const posSession = getModuleSession('pos');
  const posActive = posSession?.session?.module === 'pos';

  if (posActive) {
    if (currentView === 'price-checker') {
      return <><PriceChecker onBack={() => setCurrentView('pos')} /><PurchaseOrdersPanel /></>;
    }
    return <><PointOfSale onViewChange={setCurrentView} /><PurchaseOrdersPanel /></>;
  }

  const renderView = () => {
    switch (currentView) {
      case 'admin':
        return <AdminPanel />;
      case 'pos':
        return <PointOfSale onViewChange={setCurrentView} />;
      case 'inventory':
        return <Inventory />;
      case 'price-checker':
        return <PriceChecker onBack={() => setCurrentView('pos')} />;
      default:
        return <AdminPanel />;
    }
  };

  return (
    <>
      <Layout currentView={currentView} onViewChange={setCurrentView}>
        {renderView()}
      </Layout>
      <PurchaseOrdersPanel />
    </>
  );
}
