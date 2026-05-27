import { useState, useRef } from 'react';
import { Upload, CheckCircle, XCircle, AlertCircle, Download } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface CustomerRow {
  ci_ruc: string;
  cliente: string;
  ciudad: string;
  direccion: string;
  zona: string;
  telefonos: string;
  correo: string;
}

interface ImportResult {
  success: number;
  errors: { row: number; error: string; data: any }[];
  duplicates: number;
}

interface ImportProgress {
  current: number;
  total: number;
  currentCustomer: string;
}

export default function ImportCustomersCSV() {
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = () => {
    const template = `CI/RUC,Cliente,Ciudad,Dirección,Zona,Telefonos,Correo
0999999999,CLIENTE EJEMPLO,CUENCA,AV EJEMPLO 123,CENTRO,0999999999,ejemplo@gmail.com`;

    const blob = new Blob([template], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'plantilla_clientes.csv';
    link.click();
  };

  const parseCSV = (text: string): CustomerRow[] => {
    const lines = text.split('\n').filter(line => line.trim());
    const rows: CustomerRow[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const values: string[] = [];
      let currentValue = '';
      let insideQuotes = false;

      for (let j = 0; j < line.length; j++) {
        const char = line[j];

        if (char === '"') {
          insideQuotes = !insideQuotes;
        } else if (char === ',' && !insideQuotes) {
          values.push(currentValue.trim());
          currentValue = '';
        } else {
          currentValue += char;
        }
      }

      values.push(currentValue.trim());

      if (values.length >= 7 && values[0]) {
        rows.push({
          ci_ruc: values[0],
          cliente: values[1] || '',
          ciudad: values[2] || '',
          direccion: values[3] || '',
          zona: values[4] || '',
          telefonos: values[5] || '',
          correo: values[6] || ''
        });
      }
    }

    return rows;
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setResult(null);
    setProgress(null);

    try {
      const text = await file.text();
      const customers = parseCSV(text);

      if (customers.length === 0) {
        alert('No se encontraron clientes válidos en el archivo');
        setImporting(false);
        return;
      }

      const importResult: ImportResult = {
        success: 0,
        errors: [],
        duplicates: 0
      };

      const { data: existingCustomers } = await supabase
        .from('customers')
        .select('identificacion');

      const existingIds = new Set(
        existingCustomers?.map(c => c.identificacion) || []
      );

      for (let i = 0; i < customers.length; i++) {
        const customer = customers[i];

        setProgress({
          current: i + 1,
          total: customers.length,
          currentCustomer: customer.cliente
        });

        try {
          if (existingIds.has(customer.ci_ruc)) {
            importResult.duplicates++;
            continue;
          }

          const tipoIdentificacion =
            customer.ci_ruc.length === 10 ? 'cedula' :
            customer.ci_ruc.length === 13 ? 'ruc' :
            'pasaporte';

          const direccionCompleta = [
            customer.direccion,
            customer.zona,
            customer.ciudad
          ].filter(Boolean).join(', ');

          const { error } = await supabase
            .from('customers')
            .insert({
              tipo_identificacion: tipoIdentificacion,
              identificacion: customer.ci_ruc,
              razon_social: customer.cliente,
              email: customer.correo || null,
              telefono: customer.telefonos || null,
              direccion: direccionCompleta || null
            });

          if (error) {
            if (error.code === '23505') {
              importResult.duplicates++;
            } else {
              importResult.errors.push({
                row: i + 2,
                error: error.message,
                data: customer
              });
            }
          } else {
            importResult.success++;
          }
        } catch (err) {
          importResult.errors.push({
            row: i + 2,
            error: err instanceof Error ? err.message : 'Error desconocido',
            data: customer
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
            <h2 className="text-xl font-bold text-gray-800">Importar Clientes desde CSV</h2>
            <p className="text-sm text-gray-600">Carga masiva de clientes desde archivo CSV</p>
          </div>
        </div>
        <button
          onClick={downloadTemplate}
          className="flex items-center space-x-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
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
            id="csv-upload"
          />
          <label
            htmlFor="csv-upload"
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
                Formato: CI/RUC, Cliente, Ciudad, Dirección, Zona, Teléfonos, Correo
              </p>
            </div>
          </label>
        </div>
      </div>

      {progress && (
        <div className="bg-gradient-to-r from-blue-50 to-blue-100 border-2 border-blue-300 rounded-lg p-6 mb-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-lg font-bold text-blue-900">
                  Procesando cliente {progress.current} de {progress.total}
                </p>
                <p className="text-sm text-blue-700 mt-1">
                  {progress.currentCustomer}
                </p>
              </div>
              <div className="text-right">
                <p className="text-3xl font-bold text-blue-600">
                  {Math.round((progress.current / progress.total) * 100)}%
                </p>
                <p className="text-xs text-blue-600">
                  Faltan {progress.total - progress.current}
                </p>
              </div>
            </div>

            <div className="w-full bg-blue-200 rounded-full h-4 overflow-hidden">
              <div
                className="bg-gradient-to-r from-blue-500 to-blue-600 h-4 rounded-full transition-all duration-300 ease-out flex items-center justify-end pr-2"
                style={{ width: `${(progress.current / progress.total) * 100}%` }}
              >
                <span className="text-xs text-white font-semibold">
                  {progress.current}/{progress.total}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center space-x-2 text-blue-600">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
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
                <li>El campo CI/RUC es obligatorio y debe ser único</li>
                <li>Se detectará automáticamente si es cédula (10 dígitos) o RUC (13 dígitos)</li>
                <li>Los clientes duplicados (mismo CI/RUC) serán omitidos</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-green-50 border-2 border-green-200 rounded-lg p-4">
              <div className="flex items-center space-x-3">
                <CheckCircle className="w-8 h-8 text-green-600" />
                <div>
                  <p className="text-2xl font-bold text-green-700">{result.success}</p>
                  <p className="text-sm text-green-600">Importados</p>
                </div>
              </div>
            </div>

            <div className="bg-yellow-50 border-2 border-yellow-200 rounded-lg p-4">
              <div className="flex items-center space-x-3">
                <AlertCircle className="w-8 h-8 text-yellow-600" />
                <div>
                  <p className="text-2xl font-bold text-yellow-700">{result.duplicates}</p>
                  <p className="text-sm text-yellow-600">Duplicados</p>
                </div>
              </div>
            </div>

            <div className="bg-red-50 border-2 border-red-200 rounded-lg p-4">
              <div className="flex items-center space-x-3">
                <XCircle className="w-8 h-8 text-red-600" />
                <div>
                  <p className="text-2xl font-bold text-red-700">{result.errors.length}</p>
                  <p className="text-sm text-red-600">Errores</p>
                </div>
              </div>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div className="bg-red-50 border-2 border-red-200 rounded-lg p-4">
              <h3 className="font-semibold text-red-800 mb-3">Errores encontrados:</h3>
              <div className="max-h-60 overflow-y-auto space-y-2">
                {result.errors.map((error, index) => (
                  <div key={index} className="bg-white rounded p-3 text-sm">
                    <p className="font-semibold text-red-700">Fila {error.row}:</p>
                    <p className="text-red-600">{error.error}</p>
                    <p className="text-gray-600 mt-1">
                      {error.data.ci_ruc} - {error.data.cliente}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
