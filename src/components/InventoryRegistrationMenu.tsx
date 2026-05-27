import { useState, useEffect } from 'react';
import { Package, PackagePlus, FileText, X, Apple, Zap } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Category } from '../types/database';
import ProductModal from './ProductModal';
import BatchInvoiceEntry from './BatchInvoiceEntry';
import MultiProductInvoice from './MultiProductInvoice';
import FruitsVegetablesEntry from './FruitsVegetablesEntry';
import QuickProductEntry from './QuickProductEntry';

interface InventoryRegistrationMenuProps {
  onClose: () => void;
  onSave: () => void;
  currentUser?: { id: string; first_name: string; last_name: string };
}

type RegistrationType = 'single' | 'batch' | 'multi' | 'fruits' | 'quick' | null;

export default function InventoryRegistrationMenu({
  onClose,
  onSave,
  currentUser
}: InventoryRegistrationMenuProps) {
  const [selectedType, setSelectedType] = useState<RegistrationType>(null);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('name');

    if (!error && data) {
      setCategories(data);
    }
  };

  const registrationOptions = [
    {
      id: 'single' as RegistrationType,
      title: 'Productos por Peso',
      description: 'Para productos como pollo, carne, etc. Ingresa valor total y libras, calcula precio por libra automáticamente',
      icon: Package,
      color: 'blue',
    },
    {
      id: 'batch' as RegistrationType,
      title: 'Factura con Productos Iguales',
      description: 'Registra múltiples unidades del mismo producto o productos similares (ej: diferentes sabores)',
      icon: FileText,
      color: 'green',
    },
    {
      id: 'multi' as RegistrationType,
      title: 'Factura con Productos Diferentes',
      description: 'Registra una factura con productos completamente diferentes, cada uno con su categoría',
      icon: PackagePlus,
      color: 'purple',
    },
    {
      id: 'fruits' as RegistrationType,
      title: 'Frutas y Verduras',
      description: 'Sistema especial para frutas y verduras sin factura formal (S/N)',
      icon: Apple,
      color: 'orange',
    },
    {
      id: 'quick' as RegistrationType,
      title: 'Registro Rapido',
      description: 'Producto nuevo sin factura ni proveedor. Solo nombre, precio y cantidad para cobrar de inmediato en caja',
      icon: Zap,
      color: 'amber',
    },
  ];

  if (selectedType === 'single') {
    return (
      <ProductModal
        categories={categories}
        onClose={() => setSelectedType(null)}
        onSave={() => {
          onSave();
          setSelectedType(null);
        }}
        currentUser={currentUser}
      />
    );
  }

  if (selectedType === 'batch') {
    return (
      <BatchInvoiceEntry
        categories={categories}
        onClose={() => setSelectedType(null)}
        onSave={() => {
          onSave();
          setSelectedType(null);
        }}
        currentUser={currentUser}
      />
    );
  }

  if (selectedType === 'multi') {
    return (
      <MultiProductInvoice
        categories={categories}
        onClose={() => setSelectedType(null)}
        onSave={() => {
          onSave();
          setSelectedType(null);
        }}
      />
    );
  }

  if (selectedType === 'fruits') {
    return (
      <FruitsVegetablesEntry
        onClose={() => setSelectedType(null)}
        onSuccess={() => {
          onSave();
          setSelectedType(null);
        }}
      />
    );
  }

  if (selectedType === 'quick') {
    return (
      <QuickProductEntry
        onClose={() => setSelectedType(null)}
        onSave={() => {
          onSave();
        }}
        currentUser={currentUser}
      />
    );
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-gray-900">
            Selecciona el Tipo de Registro
          </h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6">
          <p className="text-gray-600 mb-6">
            Elige cómo deseas registrar tus productos en el inventario:
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {registrationOptions.map((option) => {
              const Icon = option.icon;
              const colorClasses = {
                blue: {
                  bg: 'bg-blue-50',
                  border: 'border-blue-200',
                  hover: 'hover:border-blue-400 hover:bg-blue-100',
                  icon: 'text-blue-600',
                  title: 'text-blue-900',
                },
                green: {
                  bg: 'bg-green-50',
                  border: 'border-green-200',
                  hover: 'hover:border-green-400 hover:bg-green-100',
                  icon: 'text-green-600',
                  title: 'text-green-900',
                },
                purple: {
                  bg: 'bg-purple-50',
                  border: 'border-purple-200',
                  hover: 'hover:border-purple-400 hover:bg-purple-100',
                  icon: 'text-purple-600',
                  title: 'text-purple-900',
                },
                orange: {
                  bg: 'bg-orange-50',
                  border: 'border-orange-200',
                  hover: 'hover:border-orange-400 hover:bg-orange-100',
                  icon: 'text-orange-600',
                  title: 'text-orange-900',
                },
                amber: {
                  bg: 'bg-amber-50',
                  border: 'border-amber-200',
                  hover: 'hover:border-amber-400 hover:bg-amber-100',
                  icon: 'text-amber-600',
                  title: 'text-amber-900',
                },
              }[option.color];

              return (
                <button
                  key={option.id}
                  onClick={() => setSelectedType(option.id)}
                  className={`${colorClasses.bg} ${colorClasses.border} ${colorClasses.hover} border-2 rounded-lg p-6 text-left transition-all transform hover:scale-105 hover:shadow-lg`}
                >
                  <div className="flex flex-col items-center text-center h-full">
                    <div className={`${colorClasses.bg} rounded-full p-4 mb-4`}>
                      <Icon className={`w-12 h-12 ${colorClasses.icon}`} />
                    </div>
                    <h3 className={`text-lg font-bold mb-2 ${colorClasses.title}`}>
                      {option.title}
                    </h3>
                    <p className="text-sm text-gray-600 flex-grow">
                      {option.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-8 bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h4 className="font-bold text-blue-900 mb-2">¿Cuál opción elegir?</h4>
            <ul className="space-y-2 text-sm text-blue-800">
              <li className="flex items-start gap-2">
                <span className="font-bold mt-0.5">•</span>
                <span>
                  <strong>Productos por Peso:</strong> Para pollo, carne y otros productos que se venden por libra. Calcula automáticamente el costo por libra
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold mt-0.5">•</span>
                <span>
                  <strong>Factura Productos Iguales:</strong> Para cuando compras múltiples unidades del mismo producto o variantes similares (ej: diferentes sabores de la misma marca)
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold mt-0.5">•</span>
                <span>
                  <strong>Factura Productos Diferentes:</strong> Para facturas con productos completamente distintos que pertenecen a diferentes categorías
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold mt-0.5">•</span>
                <span>
                  <strong>Frutas y Verduras:</strong> Sistema especial para productos sin factura formal (usa S/N), calcula el costo unitario automáticamente
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold mt-0.5">•</span>
                <span>
                  <strong>Registro Rapido:</strong> Para productos nuevos sin factura ni proveedor. Solo ingresa nombre, precio y unidades. El producto queda disponible de inmediato en Punto de Venta para cobrarlo
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
