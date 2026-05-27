import { useState, useEffect } from 'react';
import { Save, AlertCircle, CheckCircle, FileKey, Globe } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { SRIConfiguration } from '../types/database';

export default function SRIConfiguration() {
  const [config, setConfig] = useState<SRIConfiguration | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [formData, setFormData] = useState({
    ruc: '',
    razon_social: '',
    nombre_comercial: '',
    direccion_matriz: '',
    direccion_sucursal: '',
    obligado_contabilidad: true,
    contribuyente_especial: '',
    ambiente: 'pruebas',
    tipo_emision: 'normal',
    establecimiento: '001',
    punto_emision: '001',
    secuencial_factura: 1,
    certificado_digital: '',
    clave_certificado: '',
    url_recepcion: 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline?wsdl',
    url_autorizacion: 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline?wsdl',
    tarifa_iva: 15,
  });

  useEffect(() => {
    loadConfiguration();
  }, []);

  const loadConfiguration = async () => {
    try {
      const { data, error } = await supabase
        .from('sri_configuration')
        .select('*')
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setConfig(data);
        setFormData({
          ruc: data.ruc,
          razon_social: data.razon_social,
          nombre_comercial: data.nombre_comercial || '',
          direccion_matriz: data.direccion_matriz,
          direccion_sucursal: data.direccion_sucursal || '',
          obligado_contabilidad: data.obligado_contabilidad,
          contribuyente_especial: data.contribuyente_especial || '',
          ambiente: data.ambiente,
          tipo_emision: data.tipo_emision,
          establecimiento: data.establecimiento,
          punto_emision: data.punto_emision,
          secuencial_factura: data.secuencial_factura,
          certificado_digital: data.certificado_digital || '',
          clave_certificado: data.clave_certificado || '',
          url_recepcion: data.url_recepcion || '',
          url_autorizacion: data.url_autorizacion || '',
          tarifa_iva: (data as any).tarifa_iva ?? 15,
        });
      }
    } catch (error) {
      console.error('Error loading SRI configuration:', error);
      setMessage({ type: 'error', text: 'Error al cargar la configuración' });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      const dataToSave = {
        ...formData,
        nombre_comercial: formData.nombre_comercial || null,
        direccion_sucursal: formData.direccion_sucursal || null,
        contribuyente_especial: formData.contribuyente_especial || null,
        certificado_digital: formData.certificado_digital || null,
        clave_certificado: formData.clave_certificado || null,
        url_recepcion: formData.url_recepcion || null,
        url_autorizacion: formData.url_autorizacion || null,
        updated_at: new Date().toISOString(),
      };

      if (config) {
        const { error } = await supabase
          .from('sri_configuration')
          .update(dataToSave)
          .eq('id', config.id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('sri_configuration')
          .insert(dataToSave);

        if (error) throw error;
      }

      setMessage({ type: 'success', text: 'Configuración guardada exitosamente' });
      await loadConfiguration();
    } catch (error: any) {
      console.error('Error saving configuration:', error);
      const detail = error?.message || error?.details || error?.hint || JSON.stringify(error);
      setMessage({ type: 'error', text: `Error al guardar: ${detail}` });
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setFormData({ ...formData, certificado_digital: base64.split(',')[1] });
    };
    reader.readAsDataURL(file);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-500">Cargando configuración...</div>
      </div>
    );
  }

  return (
    <div className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200">
      <div className="p-6 border-b border-gray-200">
        <h2 className="text-xl font-bold text-gray-900">Configuración SRI Ecuador</h2>
        <p className="text-sm text-gray-600 mt-1">
          Configure los datos para la emisión de facturas electrónicas
        </p>
      </div>

      {message && (
        <div
          className={`mx-6 mt-6 p-4 rounded-lg flex items-start ${
            message.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle className="w-5 h-5 mr-2 flex-shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 mr-2 flex-shrink-0 mt-0.5" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="p-6">
        <div className="space-y-8">
          {/* Información del Emisor */}
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center">
              <Globe className="w-5 h-5 mr-2" />
              Información del Emisor
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  RUC *
                </label>
                <input
                  type="text"
                  required
                  value={formData.ruc}
                  onChange={(e) => setFormData({ ...formData, ruc: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="1234567890001"
                  maxLength={13}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Razón Social *
                </label>
                <input
                  type="text"
                  required
                  value={formData.razon_social}
                  onChange={(e) => setFormData({ ...formData, razon_social: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="SUPERTIENDA LAS AMERICAS"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Nombre Comercial
                </label>
                <input
                  type="text"
                  value={formData.nombre_comercial}
                  onChange={(e) => setFormData({ ...formData, nombre_comercial: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Las Américas"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Contribuyente Especial
                </label>
                <input
                  type="text"
                  value={formData.contribuyente_especial}
                  onChange={(e) => setFormData({ ...formData, contribuyente_especial: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Número de contribuyente especial"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Dirección Matriz *
                </label>
                <input
                  type="text"
                  required
                  value={formData.direccion_matriz}
                  onChange={(e) => setFormData({ ...formData, direccion_matriz: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Calle Principal y Secundaria"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Dirección Sucursal
                </label>
                <input
                  type="text"
                  value={formData.direccion_sucursal}
                  onChange={(e) => setFormData({ ...formData, direccion_sucursal: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Dirección de la sucursal"
                />
              </div>

              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="obligado_contabilidad"
                  checked={formData.obligado_contabilidad}
                  onChange={(e) => setFormData({ ...formData, obligado_contabilidad: e.target.checked })}
                  className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <label htmlFor="obligado_contabilidad" className="ml-2 text-sm text-gray-700">
                  Obligado a llevar contabilidad
                </label>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Tarifa IVA vigente (%)
                </label>
                <select
                  value={formData.tarifa_iva}
                  onChange={(e) => setFormData({ ...formData, tarifa_iva: parseFloat(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value={12}>12% — Tarifa anterior</option>
                  <option value={15}>15% — Tarifa vigente (desde abril 2024)</option>
                  <option value={0}>0% — Solo tarifa cero</option>
                </select>
                <p className="text-xs text-gray-500 mt-1">
                  Si el SRI cambia la tarifa, actualiza este valor aquí. Se aplicará en facturas, retenciones y ATS.
                </p>
              </div>
            </div>
          </div>

          {/* Configuración Técnica */}
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Configuración Técnica</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Ambiente *
                </label>
                <select
                  value={formData.ambiente}
                  onChange={(e) => setFormData({ ...formData, ambiente: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="pruebas">Pruebas</option>
                  <option value="produccion">Producción</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Tipo de Emisión *
                </label>
                <select
                  value={formData.tipo_emision}
                  onChange={(e) => setFormData({ ...formData, tipo_emision: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="normal">Normal</option>
                  <option value="contingencia">Contingencia</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Establecimiento *
                </label>
                <input
                  type="text"
                  required
                  value={formData.establecimiento}
                  onChange={(e) => setFormData({ ...formData, establecimiento: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="001"
                  maxLength={3}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Punto de Emisión *
                </label>
                <input
                  type="text"
                  required
                  value={formData.punto_emision}
                  onChange={(e) => setFormData({ ...formData, punto_emision: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="001"
                  maxLength={3}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Secuencial Inicial *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={formData.secuencial_factura}
                  onChange={(e) => setFormData({ ...formData, secuencial_factura: parseInt(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="1"
                />
              </div>
            </div>
          </div>

          {/* Certificado Digital */}
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center">
              <FileKey className="w-5 h-5 mr-2" />
              Certificado Digital
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Archivo del Certificado (.p12)
                </label>
                <input
                  type="file"
                  accept=".p12,.pfx"
                  onChange={handleFileUpload}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                {formData.certificado_digital && (
                  <p className="text-sm text-green-600 mt-1">Certificado cargado</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Contraseña del Certificado
                </label>
                <input
                  type="password"
                  value={formData.clave_certificado}
                  onChange={(e) => setFormData({ ...formData, clave_certificado: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Contraseña del certificado .p12"
                />
              </div>
            </div>
          </div>

          {/* URLs del SRI */}
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4">URLs del SRI</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  URL de Recepción
                </label>
                <input
                  type="url"
                  value={formData.url_recepcion}
                  onChange={(e) => setFormData({ ...formData, url_recepcion: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="https://celcer.sri.gob.ec/..."
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  URL de Autorización
                </label>
                <input
                  type="url"
                  value={formData.url_autorizacion}
                  onChange={(e) => setFormData({ ...formData, url_autorizacion: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="https://celcer.sri.gob.ec/..."
                />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-5 h-5 mr-2" />
            {saving ? 'Guardando...' : 'Guardar Configuración'}
          </button>
        </div>
      </form>
    </div>
  );
}
