import { useState, useEffect } from 'react';
import { Settings, Save, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { SystemSettings as SystemSettingsType } from '../types/database';

export default function SystemSettings() {
  const [settings, setSettings] = useState<SystemSettingsType | null>(null);
  const [formData, setFormData] = useState({
    expiration_warning_days: 7,
    wholesale_profit_percentage: 8,
    special_profit_percentage: 8,
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('system_settings')
      .select('*')
      .single();

    if (data) {
      setSettings(data);
      setFormData({
        expiration_warning_days: data.expiration_warning_days,
        wholesale_profit_percentage: data.wholesale_profit_percentage || 8,
        special_profit_percentage: data.special_profit_percentage || 8,
      });
    }
    setLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    if (!settings) {
      setMessage({ type: 'error', text: 'No se pudieron cargar las configuraciones' });
      setSaving(false);
      return;
    }

    const { error } = await supabase
      .from('system_settings')
      .update({
        expiration_warning_days: formData.expiration_warning_days,
        wholesale_profit_percentage: formData.wholesale_profit_percentage,
        special_profit_percentage: formData.special_profit_percentage,
        updated_at: new Date().toISOString(),
      })
      .eq('id', settings.id);

    if (error) {
      console.error('Error updating settings:', error);
      setMessage({ type: 'error', text: `Error al guardar la configuración: ${error.message}` });
    } else {
      setMessage({ type: 'success', text: 'Configuración guardada exitosamente. Recargue la página para ver los cambios en las alertas.' });
      loadSettings();
    }

    setSaving(false);
  };

  if (loading) {
    return <div className="text-center py-12">Cargando configuración...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 mb-6">
        <Settings className="w-8 h-8 text-blue-600" />
        <h2 className="text-2xl font-bold text-gray-900">Configuración del Sistema</h2>
      </div>

      {message && (
        <div
          className={`p-4 rounded-lg border ${
            message.type === 'success'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center">
            <AlertCircle className="w-5 h-5 mr-2" />
            <span>{message.text}</span>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white/90 backdrop-blur-sm rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              Alertas de Productos por Caducar
            </h3>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">
                Días de Anticipación para Alertas
              </label>
              <input
                type="number"
                min="1"
                max="365"
                required
                value={formData.expiration_warning_days}
                onChange={(e) =>
                  setFormData({ ...formData, expiration_warning_days: parseInt(e.target.value) })
                }
                className="w-full max-w-xs px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <p className="text-sm text-gray-500">
                El sistema notificará cuando un producto esté a {formData.expiration_warning_days} días o menos de caducar.
                También mostrará productos ya caducados.
              </p>
              <p className="text-xs text-blue-600 mt-1">
                Después de guardar los cambios, las alertas se actualizarán automáticamente en 30 segundos o al recargar la página.
              </p>
            </div>
          </div>

          <div className="border-t border-gray-200 pt-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              Porcentajes de Ganancia
            </h3>
            <div className="space-y-6">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">
                  Precio Venta al Por Mayor (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  value={formData.wholesale_profit_percentage}
                  onChange={(e) =>
                    setFormData({ ...formData, wholesale_profit_percentage: parseFloat(e.target.value) })
                  }
                  className="w-full max-w-xs px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                <p className="text-sm text-gray-500">
                  Porcentaje de ganancia sobre el costo para venta al por mayor ({formData.wholesale_profit_percentage}%)
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">
                  Precio Venta Especial (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  value={formData.special_profit_percentage}
                  onChange={(e) =>
                    setFormData({ ...formData, special_profit_percentage: parseFloat(e.target.value) })
                  }
                  className="w-full max-w-xs px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                <p className="text-sm text-gray-500">
                  Porcentaje de ganancia sobre el costo para venta especial ({formData.special_profit_percentage}%)
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              <Save className="w-5 h-5 mr-2" />
              {saving ? 'Guardando...' : 'Guardar Configuración'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
