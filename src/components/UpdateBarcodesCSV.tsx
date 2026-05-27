import { useState, useEffect } from 'react';
import { Upload, X, CheckCircle, AlertCircle, Loader } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface UpdateBarcodesCSVProps {
  onClose: () => void;
  onComplete: () => void;
}

interface UpdateStats {
  total: number;
  processed: number;
  successful: number;
  failed: number;
  notFound: number;
  errors: string[];
}

export default function UpdateBarcodesCSV({ onClose, onComplete }: UpdateBarcodesCSVProps) {
  const [updating, setUpdating] = useState(false);
  const [stats, setStats] = useState<UpdateStats>({
    total: 0,
    processed: 0,
    successful: 0,
    failed: 0,
    notFound: 0,
    errors: []
  });
  const [completed, setCompleted] = useState(false);

  const handleClose = () => {
    if (updating && !completed) {
      if (confirm('¿Estás seguro de que quieres cancelar la actualización en progreso?')) {
        onClose();
      }
    } else {
      onClose();
    }
  };

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [updating, completed]);

  const parseCSVLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];

      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  };

  const processCSV = async (file: File) => {
    setUpdating(true);
    setCompleted(false);

    const reader = new FileReader();

    reader.onerror = () => {
      alert('Error al leer el archivo. Por favor intenta de nuevo.');
      setUpdating(false);
      setCompleted(false);
    };

    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;

        if (!text || text.trim().length === 0) {
          alert('El archivo está vacío');
          setUpdating(false);
          return;
        }

        const lines = text.split('\n').filter(line => line.trim());

        if (lines.length === 0) {
          alert('El archivo CSV está vacío');
          setUpdating(false);
          return;
        }

        const headers = parseCSVLine(lines[0]);
        const dataLines = lines.slice(1);

        setStats({
          total: dataLines.length,
          processed: 0,
          successful: 0,
          failed: 0,
          notFound: 0,
          errors: []
        });

        const { data: existingProducts } = await supabase
          .from('products')
          .select('id, sku, name');

        const productMapBySku = new Map(
          existingProducts?.map(p => [p.sku?.toLowerCase(), p]) || []
        );

        const productMapByName = new Map(
          existingProducts?.map(p => [p.name.toLowerCase(), p]) || []
        );

        let processed = 0;
        let successful = 0;
        let failed = 0;
        let notFound = 0;
        const errors: string[] = [];

        for (let i = 0; i < dataLines.length; i++) {
          await new Promise(resolve => setTimeout(resolve, 0));

          const line = dataLines[i];
          try {
            const values = parseCSVLine(line);
            if (values.length < headers.length) {
              processed++;
              failed++;
              errors.push(`Línea ${i + 2}: Formato incorrecto`);
              continue;
            }

            const rowData: any = {};
            headers.forEach((header, index) => {
              rowData[header.trim()] = values[index];
            });

            const codigoBarras = rowData['CodigoBarras'] || rowData['Codigo de Barras'] || rowData['CODIGO_BARRAS'] || rowData['codigo_barras'] || '';
            const identificador = rowData['SKU'] || rowData['Codigo'] || rowData['CODIGO'] || rowData['Nombre'] || rowData['NOMBRE'] || rowData['Descripcion'] || rowData['DESCRIPCION'] || '';

            if (!codigoBarras || !identificador) {
              processed++;
              failed++;
              errors.push(`Línea ${i + 2}: Faltan datos (CodigoBarras o SKU/Nombre)`);
              continue;
            }

            let product = productMapBySku.get(identificador.toLowerCase());

            if (!product) {
              product = productMapByName.get(identificador.toLowerCase());
            }

            if (!product) {
              processed++;
              notFound++;
              errors.push(`Línea ${i + 2}: Producto "${identificador}" no encontrado`);
              continue;
            }

            const { error: updateError } = await supabase
              .from('products')
              .update({ barcode: codigoBarras })
              .eq('id', product.id);

            if (updateError) {
              failed++;
              errors.push(`Línea ${i + 2}: Error al actualizar "${product.name}" - ${updateError.message}`);
            } else {
              successful++;
            }

            processed++;

            if (processed % 10 === 0) {
              setStats({
                total: dataLines.length,
                processed,
                successful,
                failed,
                notFound,
                errors: errors.slice(-20)
              });
              await new Promise(resolve => setTimeout(resolve, 100));
            }
          } catch (error: any) {
            failed++;
            errors.push(`Línea ${i + 2}: ${error.message}`);
            processed++;
          }
        }

        setStats({
          total: dataLines.length,
          processed,
          successful,
          failed,
          notFound,
          errors: errors.slice(-50)
        });

        setCompleted(true);
        setUpdating(false);
      } catch (error: any) {
        console.error('Error procesando CSV:', error);
        alert(`Error al procesar el archivo: ${error.message || 'Error desconocido'}`);
        setUpdating(false);
        setCompleted(false);
      }
    };

    reader.readAsText(file, 'UTF-8');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.name.endsWith('.csv')) {
      processCSV(file);
    } else {
      alert('Por favor selecciona un archivo CSV válido');
    }
  };

  const progress = stats.total > 0 ? (stats.processed / stats.total) * 100 : 0;

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b border-gray-200 flex justify-between items-center">
          <h2 className="text-2xl font-bold text-gray-900">Actualizar Códigos de Barra desde CSV</h2>
          <button
            onClick={handleClose}
            className="text-gray-500 hover:text-gray-700 transition-colors"
            title="Cerrar"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {!updating && !completed && (
            <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
              <Upload className="w-16 h-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                Selecciona tu archivo CSV
              </h3>
              <p className="text-sm text-gray-600 mb-4">
                El archivo debe contener las columnas:
              </p>
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
                <p className="text-sm font-semibold text-blue-900 mb-2">Columnas requeridas:</p>
                <ul className="text-xs text-blue-800 space-y-1 text-left max-w-md mx-auto">
                  <li><strong>CodigoBarras</strong> o <strong>Codigo de Barras</strong>: El nuevo código de barras</li>
                  <li><strong>SKU</strong> o <strong>Codigo</strong> o <strong>Nombre</strong>: Para identificar el producto existente</li>
                </ul>
              </div>
              <p className="text-xs text-gray-500 mb-4">
                El sistema buscará el producto por SKU primero, y si no lo encuentra, por nombre
              </p>
              <label className="inline-flex items-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer transition-colors">
                <input
                  type="file"
                  accept=".csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                Seleccionar Archivo
              </label>
            </div>
          )}

          {updating && (
            <div className="space-y-4">
              <div className="flex items-center justify-center mb-4">
                <Loader className="w-8 h-8 text-blue-600 animate-spin" />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-sm text-gray-600">
                  <span>Progreso</span>
                  <span>{stats.processed} / {stats.total} ({progress.toFixed(1)}%)</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-4 overflow-hidden">
                  <div
                    className="bg-blue-600 h-full transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs text-gray-500 text-center mt-2">
                  Actualizando códigos de barra... Por favor espera.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-4 mt-4">
                <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
                  <p className="text-sm text-green-600 font-medium">Exitosos</p>
                  <p className="text-2xl font-bold text-green-700">{stats.successful}</p>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-center">
                  <p className="text-sm text-red-600 font-medium">Fallidos</p>
                  <p className="text-2xl font-bold text-red-700">{stats.failed}</p>
                </div>
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-center">
                  <p className="text-sm text-yellow-600 font-medium">No encontrados</p>
                  <p className="text-2xl font-bold text-yellow-700">{stats.notFound}</p>
                </div>
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-center">
                  <p className="text-sm text-blue-600 font-medium">Pendientes</p>
                  <p className="text-2xl font-bold text-blue-700">{stats.total - stats.processed}</p>
                </div>
              </div>

              {stats.errors.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 mt-4">
                  <h4 className="text-sm font-semibold text-red-800 mb-2 flex items-center">
                    <AlertCircle className="w-4 h-4 mr-2" />
                    Últimos errores
                  </h4>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {stats.errors.map((error, index) => (
                      <p key={index} className="text-xs text-red-600">{error}</p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {completed && (
            <div className="text-center space-y-4">
              <CheckCircle className="w-16 h-16 text-green-600 mx-auto" />
              <h3 className="text-xl font-bold text-gray-900">Actualización Completada</h3>

              <div className="grid grid-cols-3 gap-4 mt-6">
                <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
                  <p className="text-sm text-green-600 font-medium">Actualizados</p>
                  <p className="text-3xl font-bold text-green-700">{stats.successful}</p>
                </div>
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-center">
                  <p className="text-sm text-yellow-600 font-medium">No encontrados</p>
                  <p className="text-3xl font-bold text-yellow-700">{stats.notFound}</p>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-center">
                  <p className="text-sm text-red-600 font-medium">Errores</p>
                  <p className="text-3xl font-bold text-red-700">{stats.failed}</p>
                </div>
              </div>

              {stats.errors.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 mt-4 text-left">
                  <h4 className="text-sm font-semibold text-red-800 mb-2 flex items-center">
                    <AlertCircle className="w-4 h-4 mr-2" />
                    Errores encontrados
                  </h4>
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {stats.errors.map((error, index) => (
                      <p key={index} className="text-xs text-red-600">{error}</p>
                    ))}
                  </div>
                </div>
              )}

              <button
                onClick={() => {
                  onComplete();
                  onClose();
                }}
                className="mt-6 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                Finalizar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
