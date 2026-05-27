import { useState, useRef } from 'react';
import { Upload, Download, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface SupplierRow {
  ci_ruc: string;
  proveedor: string;
  direccion: string;
  telefonos: string;
  correo: string;
}

interface ImportResult {
  success: number;
  errors: { row: number; error: string; data: any }[];
  duplicates: number;
  updated: number;
}

interface ImportProgress {
  current: number;
  total: number;
  currentSupplier: string;
}

export default function ImportSuppliersCSV() {
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = () => {
    const template = `CI/RUC,Proveedor,Dirección,Telefonos,Correo
0190386252001,CONORQUE CIA.LTDA.,CIRCUNVALACION SUR SN-Y VIA ALA CARCEL,,recaudacion@megatiendadelsur.com.ec
0190432718001,ASBRASTOR CIA LTDA,OCTAVIO CHACON S/N CORNELIO VEINTIMILLA,,contabilidad@asbrastor.com`;

    const blob = new Blob([template], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla_proveedores.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const parseCSV = (text: string): SupplierRow[] => {
    const lines = text.split('\n').filter(line => line.trim());
    const suppliers: SupplierRow[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const matches = line.match(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g);
      if (!matches || matches.length < 2) continue;

      const cleanValue = (val: string) => {
        let cleaned = val.replace(/^,/, '').trim();
        if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
          cleaned = cleaned.slice(1, -1).replace(/""/g, '"');
        }
        return cleaned;
      };

      const ci_ruc = cleanValue(matches[0] || '');
      const proveedor = cleanValue(matches[1] || '');
      const direccion = cleanValue(matches[2] || '');
      const telefonos = cleanValue(matches[3] || '');
      const correo = cleanValue(matches[4] || '');

      if (ci_ruc && proveedor) {
        suppliers.push({
          ci_ruc: ci_ruc.trim(),
          proveedor: proveedor.trim(),
          direccion: direccion.trim(),
          telefonos: telefonos.trim(),
          correo: correo.trim()
        });
      }
    }

    return suppliers;
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setResult(null);
    setProgress(null);

    try {
      const text = await file.text();
      const suppliers = parseCSV(text);

      if (suppliers.length === 0) {
        alert('No se encontraron proveedores válidos en el archivo');
        setImporting(false);
        return;
      }

      const importResult: ImportResult = {
        success: 0,
        errors: [],
        duplicates: 0,
        updated: 0
      };

      const { data: existingSuppliers } = await supabase
        .from('suppliers')
        .select('id, ruc, name, address, phone, email');

      const existingByRUC = new Map(
        existingSuppliers?.map(s => [s.ruc, s]) || []
      );

      const existingByName = new Map(
        existingSuppliers?.map(s => [s.name.toUpperCase(), s]) || []
      );

      for (let i = 0; i < suppliers.length; i++) {
        const supplier = suppliers[i];

        setProgress({
          current: i + 1,
          total: suppliers.length,
          currentSupplier: supplier.proveedor
        });

        try {
          const existingByRUCMatch = existingByRUC.get(supplier.ci_ruc);
          const existingByNameMatch = existingByName.get(supplier.proveedor.toUpperCase());
          const existingSupplier = existingByRUCMatch || existingByNameMatch;

          if (existingSupplier) {
            const updateData: any = {};
            let hasUpdates = false;

            if (supplier.direccion && (!existingSupplier.address || existingSupplier.address === '')) {
              updateData.address = supplier.direccion;
              hasUpdates = true;
            }

            if (supplier.telefonos && (!existingSupplier.phone || existingSupplier.phone === '')) {
              updateData.phone = supplier.telefonos;
              hasUpdates = true;
            }

            if (supplier.correo && (!existingSupplier.email || existingSupplier.email === '')) {
              updateData.email = supplier.correo;
              hasUpdates = true;
            }

            if (!existingByRUCMatch && supplier.ci_ruc) {
              updateData.ruc = supplier.ci_ruc;
              hasUpdates = true;
            }

            if (hasUpdates) {
              const { error } = await supabase
                .from('suppliers')
                .update(updateData)
                .eq('id', existingSupplier.id);

              if (error) {
                importResult.errors.push({
                  row: i + 2,
                  error: error.message,
                  data: supplier
                });
              } else {
                importResult.updated++;
              }
            } else {
              importResult.duplicates++;
            }
          } else {
            const { error } = await supabase
              .from('suppliers')
              .insert({
                name: supplier.proveedor,
                ruc: supplier.ci_ruc,
                address: supplier.direccion || null,
                phone: supplier.telefonos || null,
                email: supplier.correo || null,
                notes: 'Proveedor importado desde CSV'
              });

            if (error) {
              if (error.code === '23505') {
                importResult.duplicates++;
              } else {
                importResult.errors.push({
                  row: i + 2,
                  error: error.message,
                  data: supplier
                });
              }
            } else {
              importResult.success++;
            }
          }
        } catch (err) {
          importResult.errors.push({
            row: i + 2,
            error: err instanceof Error ? err.message : 'Error desconocido',
            data: supplier
          });
        }
      }

      setProgress(null);
      setResult(importResult);
    } catch (error) {
      console.error('Error al procesar archivo:', error);
      alert('Error al procesar el archivo. Verifica que sea un CSV válido.');
    } finally {
      setImporting(false);
      setProgress(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-lg border-2 border-gray-200 p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-3">
          <div className="bg-blue-100 p-3 rounded-lg">
            <Upload className="w-6 h-6 text-blue-600" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Importar Proveedores desde CSV</h2>
            <p className="text-sm text-gray-600">Carga masiva de proveedores desde archivo CSV</p>
          </div>
        </div>
        <button
          onClick={downloadTemplate}
          className="inline-flex items-center px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors space-x-2"
        >
          <Download className="w-4 h-4" />
          <span>Descargar Plantilla</span>
        </button>
      </div>

      <div className="mb-6">
        <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFileUpload}
            disabled={importing}
            className="hidden"
            id="csv-upload-suppliers"
          />
          <label
            htmlFor="csv-upload-suppliers"
            className={`cursor-pointer flex flex-col items-center space-y-3 ${
              importing ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          >
            <Upload className="w-12 h-12 text-gray-400" />
            <div>
              <p className="text-lg font-semibold text-gray-700">
                {importing ? 'Importando...' : 'Click para seleccionar archivo CSV'}
              </p>
              <p className="text-sm text-gray-500 mt-1">
                Formato: CI/RUC, Proveedor, Dirección, Teléfonos, Correo
              </p>
            </div>
          </label>
        </div>
      </div>

      {progress && (
        <div className="bg-gradient-to-r from-green-50 to-green-100 border-2 border-green-300 rounded-lg p-6 mb-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-lg font-bold text-green-900">
                  Procesando proveedor {progress.current} de {progress.total}
                </p>
                <p className="text-sm text-green-700 mt-1">
                  {progress.currentSupplier}
                </p>
              </div>
              <div className="text-right">
                <p className="text-3xl font-bold text-green-600">
                  {Math.round((progress.current / progress.total) * 100)}%
                </p>
                <p className="text-xs text-green-600">
                  Faltan {progress.total - progress.current}
                </p>
              </div>
            </div>

            <div className="w-full bg-green-200 rounded-full h-4 overflow-hidden">
              <div
                className="bg-gradient-to-r from-green-500 to-green-600 h-4 rounded-full transition-all duration-300 ease-out flex items-center justify-end pr-2"
                style={{ width: `${(progress.current / progress.total) * 100}%` }}
              >
                <span className="text-xs text-white font-semibold">
                  {progress.current}/{progress.total}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center space-x-2 text-green-600">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-green-600"></div>
              <span className="text-sm font-medium">Importando datos...</span>
            </div>
          </div>
        </div>
      )}

      {!progress && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
          <div className="flex items-start space-x-3">
            <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-blue-800">
              <p className="font-semibold mb-2">Instrucciones:</p>
              <ul className="list-disc list-inside space-y-1">
                <li>El archivo debe ser formato CSV (separado por comas)</li>
                <li>La primera fila debe contener los encabezados</li>
                <li>Columnas requeridas: CI/RUC (obligatorio), Proveedor (obligatorio)</li>
                <li>Columnas opcionales: Dirección, Teléfonos, Correo</li>
                <li>Los proveedores duplicados (mismo RUC o nombre) serán omitidos</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <p className="text-sm text-green-700 font-semibold mb-1">Nuevos Proveedores</p>
              <p className="text-3xl font-bold text-green-600">{result.success}</p>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <p className="text-sm text-blue-700 font-semibold mb-1">Actualizados</p>
              <p className="text-3xl font-bold text-blue-600">{result.updated}</p>
            </div>

            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <p className="text-sm text-yellow-700 font-semibold mb-1">Sin Cambios</p>
              <p className="text-3xl font-bold text-yellow-600">{result.duplicates}</p>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <p className="text-sm text-red-700 font-semibold mb-1">Errores</p>
              <p className="text-3xl font-bold text-red-600">{result.errors.length}</p>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <h3 className="text-lg font-semibold text-red-900 mb-3">Detalles de Errores:</h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {result.errors.map((error, idx) => (
                  <div key={idx} className="bg-white rounded p-3 text-sm border border-red-200">
                    <p className="font-semibold text-red-800">Fila {error.row}:</p>
                    <p className="text-red-700">{error.error}</p>
                    <p className="text-gray-600 text-xs mt-1">
                      Proveedor: {error.data.proveedor} | RUC: {error.data.ci_ruc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(result.success > 0 || result.updated > 0) && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <p className="text-green-800 font-semibold">
                {result.success > 0 && `✓ Se crearon ${result.success} proveedores nuevos.`}
                {result.updated > 0 && ` Se actualizaron ${result.updated} proveedores existentes con información faltante.`}
                {result.duplicates > 0 && ` ${result.duplicates} proveedores ya tenían toda su información completa.`}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
