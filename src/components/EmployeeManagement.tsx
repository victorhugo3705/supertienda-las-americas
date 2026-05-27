import { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, CircleUser as UserCircle, Upload, Briefcase, CreditCard, Building2, Calendar } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { User } from '../types/auth';

const TIPOS_CONTRATO = [
  { value: 'indefinido', label: 'Indefinido' },
  { value: 'plazo_fijo', label: 'Plazo Fijo' },
  { value: 'por_horas', label: 'Por Horas' },
  { value: 'temporal', label: 'Temporal / Eventual' },
];

const JORNADAS = [
  { value: 'tiempo_completo', label: 'Tiempo Completo (40h/sem)' },
  { value: 'medio_tiempo', label: 'Medio Tiempo (20h/sem)' },
  { value: 'por_horas', label: 'Por Horas' },
];

const SECTORES = [
  { value: 'caja', label: 'Caja / Ventas' },
  { value: 'bodega', label: 'Bodega / Inventario' },
  { value: 'administracion', label: 'Administración' },
  { value: 'otro', label: 'Otro' },
];

const SUELDO_BASICO_2024 = 460.00;

const emptyForm = {
  email: '',
  pos_password: '',
  inventory_password: '',
  first_name: '',
  last_name: '',
  cedula: '',
  photo_url: '',
  role: 'employee' as 'admin' | 'employee',
  fecha_ingreso: '',
  sueldo_basico: String(SUELDO_BASICO_2024),
  tipo_contrato: 'indefinido',
  jornada_laboral: 'tiempo_completo',
  horas_semana: '40',
  numero_iess: '',
  cuenta_bancaria: '',
  banco: '',
  sector: 'caja',
};

export default function EmployeeManagement() {
  const [employees, setEmployees] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<User | null>(null);
  const [uploading, setUploading] = useState(false);
  const [activeTab, setActiveTab] = useState<'personal' | 'laboral' | 'acceso'>('personal');
  const [formData, setFormData] = useState({ ...emptyForm });

  useEffect(() => { loadEmployees(); }, []);

  const loadEmployees = async () => {
    setLoading(true);
    const { data } = await supabase.from('users').select('*').order('first_name');
    if (data) setEmployees(data as User[]);
    setLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: any = {
        email: formData.email,
        first_name: formData.first_name,
        last_name: formData.last_name,
        cedula: formData.cedula,
        photo_url: formData.photo_url || null,
        role: formData.role,
        fecha_ingreso: formData.fecha_ingreso || null,
        sueldo_basico: parseFloat(formData.sueldo_basico) || 0,
        tipo_contrato: formData.tipo_contrato,
        jornada_laboral: formData.jornada_laboral,
        horas_semana: parseFloat(formData.horas_semana) || 40,
        numero_iess: formData.numero_iess,
        cuenta_bancaria: formData.cuenta_bancaria,
        banco: formData.banco,
        sector: formData.sector,
      };
      if (formData.pos_password) payload.pos_password = formData.pos_password;
      if (formData.inventory_password) payload.inventory_password = formData.inventory_password;

      if (editingEmployee) {
        await supabase.from('users').update(payload).eq('id', editingEmployee.id);
      } else {
        await supabase.from('users').insert([{ ...payload, active: true }]);
      }

      setShowModal(false);
      setEditingEmployee(null);
      setFormData({ ...emptyForm });
      loadEmployees();
    } catch {
      alert('Error al guardar el empleado');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Está seguro de eliminar este empleado?')) return;
    await supabase.from('users').delete().eq('id', id);
    loadEmployees();
  };

  const handleEdit = (emp: User) => {
    setEditingEmployee(emp);
    setFormData({
      email: emp.email,
      pos_password: '',
      inventory_password: '',
      first_name: emp.first_name,
      last_name: emp.last_name,
      cedula: emp.cedula,
      photo_url: emp.photo_url || '',
      role: emp.role,
      fecha_ingreso: emp.fecha_ingreso ? emp.fecha_ingreso.substring(0, 10) : '',
      sueldo_basico: String(emp.sueldo_basico ?? SUELDO_BASICO_2024),
      tipo_contrato: emp.tipo_contrato || 'indefinido',
      jornada_laboral: emp.jornada_laboral || 'tiempo_completo',
      horas_semana: String(emp.horas_semana ?? 40),
      numero_iess: emp.numero_iess || '',
      cuenta_bancaria: emp.cuenta_bancaria || '',
      banco: emp.banco || '',
      sector: emp.sector || 'caja',
    });
    setActiveTab('personal');
    setShowModal(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { alert('La imagen debe ser menor a 5MB'); return; }
    if (!file.type.startsWith('image/')) { alert('Solo se permiten archivos de imagen'); return; }
    setUploading(true);
    try {
      const ext = file.name.split('.').pop();
      const path = `${Date.now()}-${Math.random().toString(36).substring(7)}.${ext}`;
      const { error } = await supabase.storage.from('employee-photos').upload(path, file);
      if (error) throw error;
      const { data: pub } = supabase.storage.from('employee-photos').getPublicUrl(path);
      setFormData(prev => ({ ...prev, photo_url: pub.publicUrl }));
    } catch { alert('Error al subir la imagen'); }
    finally { setUploading(false); }
  };

  const toggleActive = async (emp: User) => {
    await supabase.from('users').update({ active: !emp.active }).eq('id', emp.id);
    loadEmployees();
  };

  const mesesServicio = (fecha: string | null) => {
    if (!fecha) return null;
    const d = new Date(fecha);
    const now = new Date();
    return Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
  };

  const field = (label: string, children: React.ReactNode) => (
    <div>
      <label className="block text-xs font-semibold text-gray-600 mb-1">{label}</label>
      {children}
    </div>
  );

  const inp = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input {...props} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500" />
  );

  const sel = (props: React.SelectHTMLAttributes<HTMLSelectElement> & { children: React.ReactNode }) => (
    <select {...props} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500" />
  );

  if (loading) return <div className="text-center py-12 text-gray-500">Cargando empleados...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Gestión de Personal</h2>
          <p className="text-sm text-gray-500 mt-0.5">{employees.filter(e => e.active).length} empleados activos</p>
        </div>
        <button
          onClick={() => { setEditingEmployee(null); setFormData({ ...emptyForm }); setActiveTab('personal'); setShowModal(true); }}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition-colors"
        >
          <Plus className="w-4 h-4" /> Nuevo Empleado
        </button>
      </div>

      <div className="grid gap-4">
        {employees.map(emp => {
          const meses = mesesServicio(emp.fecha_ingreso);
          return (
            <div key={emp.id} className={`bg-white rounded-xl border shadow-sm p-5 ${!emp.active ? 'opacity-60' : 'border-gray-200'}`}>
              <div className="flex items-start gap-4">
                {emp.photo_url ? (
                  <img src={emp.photo_url} alt="" className="w-14 h-14 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                    <UserCircle className="w-8 h-8 text-blue-400" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-gray-900">{emp.first_name} {emp.last_name}</h3>
                      <p className="text-xs text-gray-500">{emp.cedula} · {emp.email}</p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${emp.active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                        {emp.active ? 'Activo' : 'Inactivo'}
                      </span>
                      <button onClick={() => handleEdit(emp)} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600 transition-colors">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDelete(emp.id)} className="p-1.5 hover:bg-red-50 rounded-lg text-red-500 transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-gray-50 rounded-lg px-3 py-2">
                      <p className="text-xs text-gray-500">Sueldo básico</p>
                      <p className="text-sm font-bold text-gray-900">${Number(emp.sueldo_basico || 0).toFixed(2)}</p>
                    </div>
                    <div className="bg-gray-50 rounded-lg px-3 py-2">
                      <p className="text-xs text-gray-500">Contrato</p>
                      <p className="text-sm font-semibold text-gray-700 capitalize">{(emp.tipo_contrato || 'indefinido').replace('_', ' ')}</p>
                    </div>
                    <div className="bg-gray-50 rounded-lg px-3 py-2">
                      <p className="text-xs text-gray-500">Ingreso</p>
                      <p className="text-sm font-semibold text-gray-700">
                        {emp.fecha_ingreso ? new Date(emp.fecha_ingreso).toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                      </p>
                    </div>
                    <div className="bg-gray-50 rounded-lg px-3 py-2">
                      <p className="text-xs text-gray-500">Tiempo servicio</p>
                      <p className="text-sm font-semibold text-gray-700">
                        {meses !== null ? (meses >= 12 ? `${Math.floor(meses / 12)}a ${meses % 12}m` : `${meses} meses`) : '—'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-2">
                    {emp.numero_iess && (
                      <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-medium">IESS: {emp.numero_iess}</span>
                    )}
                    {emp.sector && (
                      <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{SECTORES.find(s => s.value === emp.sector)?.label || emp.sector}</span>
                    )}
                    {emp.pos_password && <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">Acceso POS</span>}
                    {emp.inventory_password && <span className="text-xs bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full">Acceso Inventario</span>}
                    <button onClick={() => toggleActive(emp)} className="text-xs text-gray-400 hover:text-gray-600 px-2 py-0.5 rounded-full hover:bg-gray-100 transition-colors">
                      {emp.active ? 'Desactivar' : 'Reactivar'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {employees.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <UserCircle className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p>No hay empleados registrados</p>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <h3 className="text-lg font-bold text-gray-900">
                {editingEmployee ? 'Editar Empleado' : 'Nuevo Empleado'}
              </h3>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600 text-xl font-bold leading-none">&times;</button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-gray-200 px-5">
              {[
                { id: 'personal', label: 'Datos Personales', icon: UserCircle },
                { id: 'laboral', label: 'Datos Laborales', icon: Briefcase },
                { id: 'acceso', label: 'Acceso al Sistema', icon: CreditCard },
              ].map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as any)}
                  className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === t.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                >
                  <t.icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto">
              <div className="p-5 space-y-4">

                {/* TAB: Personal */}
                {activeTab === 'personal' && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      {field('Nombres *', inp({ value: formData.first_name, onChange: e => setFormData(p => ({ ...p, first_name: e.target.value })), required: true, placeholder: 'Nombres completos' }))}
                      {field('Apellidos *', inp({ value: formData.last_name, onChange: e => setFormData(p => ({ ...p, last_name: e.target.value })), required: true, placeholder: 'Apellidos completos' }))}
                      {field('Cédula *', inp({ value: formData.cedula, onChange: e => setFormData(p => ({ ...p, cedula: e.target.value })), required: true, placeholder: '0000000000' }))}
                      {field('Email *', inp({ type: 'email', value: formData.email, onChange: e => setFormData(p => ({ ...p, email: e.target.value })), required: true }))}
                      {field('Rol en el sistema', (
                        <select value={formData.role} onChange={e => setFormData(p => ({ ...p, role: e.target.value as any }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                          <option value="employee">Empleado</option>
                          <option value="admin">Administrador</option>
                        </select>
                      ))}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Foto de Perfil</label>
                      <div className="flex items-center gap-4">
                        {formData.photo_url ? (
                          <img src={formData.photo_url} alt="" className="w-16 h-16 rounded-full object-cover border border-gray-200" />
                        ) : (
                          <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center">
                            <UserCircle className="w-8 h-8 text-gray-300" />
                          </div>
                        )}
                        <label className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg cursor-pointer transition-colors">
                          <Upload className="w-4 h-4" />
                          {uploading ? 'Subiendo...' : 'Subir foto'}
                          <input type="file" accept="image/*" onChange={handleImageUpload} disabled={uploading} className="hidden" />
                        </label>
                        {formData.photo_url && (
                          <button type="button" onClick={() => setFormData(p => ({ ...p, photo_url: '' }))} className="text-xs text-red-500 hover:text-red-700">Quitar foto</button>
                        )}
                      </div>
                    </div>
                  </>
                )}

                {/* TAB: Laboral */}
                {activeTab === 'laboral' && (
                  <>
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-700">
                      Estos datos son requeridos para calcular el Rol de Pago, el IESS y los beneficios de ley (décimo tercero, décimo cuarto, fondos de reserva).
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      {field('Sueldo Básico (USD/mes) *', inp({ type: 'number', step: '0.01', min: '0', value: formData.sueldo_basico, onChange: e => setFormData(p => ({ ...p, sueldo_basico: e.target.value })), required: true, placeholder: String(SUELDO_BASICO_2024) }))}
                      {field('Fecha de Ingreso *', inp({ type: 'date', value: formData.fecha_ingreso, onChange: e => setFormData(p => ({ ...p, fecha_ingreso: e.target.value })), required: true }))}
                      {field('Tipo de Contrato', (
                        <select value={formData.tipo_contrato} onChange={e => setFormData(p => ({ ...p, tipo_contrato: e.target.value }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                          {TIPOS_CONTRATO.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                        </select>
                      ))}
                      {field('Jornada Laboral', (
                        <select value={formData.jornada_laboral} onChange={e => setFormData(p => ({ ...p, jornada_laboral: e.target.value }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                          {JORNADAS.map(j => <option key={j.value} value={j.value}>{j.label}</option>)}
                        </select>
                      ))}
                      {field('Horas por Semana', inp({ type: 'number', step: '0.5', min: '0', max: '40', value: formData.horas_semana, onChange: e => setFormData(p => ({ ...p, horas_semana: e.target.value })) }))}
                      {field('Área / Sector', (
                        <select value={formData.sector} onChange={e => setFormData(p => ({ ...p, sector: e.target.value }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                          {SECTORES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                        </select>
                      ))}
                    </div>

                    <div className="border-t border-gray-200 pt-4">
                      <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-gray-400" /> IESS y Datos Bancarios
                      </h4>
                      <div className="grid grid-cols-2 gap-4">
                        {field('N° Afiliación IESS', inp({ value: formData.numero_iess, onChange: e => setFormData(p => ({ ...p, numero_iess: e.target.value })), placeholder: 'Número de afiliación' }))}
                        {field('Banco', inp({ value: formData.banco, onChange: e => setFormData(p => ({ ...p, banco: e.target.value })), placeholder: 'Banco Pichincha, Pacífico...' }))}
                        {field('N° Cuenta Bancaria', inp({ value: formData.cuenta_bancaria, onChange: e => setFormData(p => ({ ...p, cuenta_bancaria: e.target.value })), placeholder: '22001234567' }))}
                      </div>
                    </div>

                    {/* Preview cálculos */}
                    {formData.sueldo_basico && parseFloat(formData.sueldo_basico) > 0 && (() => {
                      const s = parseFloat(formData.sueldo_basico);
                      const iessP = s * 0.0945;
                      const iessE = s * 0.1215;
                      const fr = s * 0.0833;
                      const d13 = s / 12;
                      const d14 = SUELDO_BASICO_2024 / 12;
                      const vac = s / 24;
                      const liquido = s - iessP;
                      return (
                        <div className="border border-gray-200 rounded-xl overflow-hidden">
                          <div className="bg-gray-50 px-4 py-2 text-xs font-semibold text-gray-600 uppercase tracking-wide">
                            Vista previa — Cálculos mensuales estimados
                          </div>
                          <div className="grid grid-cols-3 divide-x divide-gray-100">
                            <div className="p-3 text-center">
                              <p className="text-xs text-gray-500">Sueldo bruto</p>
                              <p className="text-base font-bold text-gray-900">${s.toFixed(2)}</p>
                            </div>
                            <div className="p-3 text-center">
                              <p className="text-xs text-gray-500">IESS personal (9.45%)</p>
                              <p className="text-base font-bold text-red-600">-${iessP.toFixed(2)}</p>
                            </div>
                            <div className="p-3 text-center">
                              <p className="text-xs text-gray-500">Líquido a pagar</p>
                              <p className="text-base font-bold text-green-700">${liquido.toFixed(2)}</p>
                            </div>
                          </div>
                          <div className="grid grid-cols-4 divide-x divide-gray-100 border-t border-gray-100 bg-blue-50/40">
                            <div className="p-2 text-center">
                              <p className="text-xs text-gray-500">Aporte patronal</p>
                              <p className="text-sm font-semibold text-gray-700">${iessE.toFixed(2)}</p>
                              <p className="text-xs text-gray-400">12.15%</p>
                            </div>
                            <div className="p-2 text-center">
                              <p className="text-xs text-gray-500">Fondo reserva</p>
                              <p className="text-sm font-semibold text-gray-700">${fr.toFixed(2)}</p>
                              <p className="text-xs text-gray-400">8.33%/mes</p>
                            </div>
                            <div className="p-2 text-center">
                              <p className="text-xs text-gray-500">Décimo 13° (prov.)</p>
                              <p className="text-sm font-semibold text-gray-700">${d13.toFixed(2)}</p>
                              <p className="text-xs text-gray-400">/mes</p>
                            </div>
                            <div className="p-2 text-center">
                              <p className="text-xs text-gray-500">Décimo 14° (prov.)</p>
                              <p className="text-sm font-semibold text-gray-700">${d14.toFixed(2)}</p>
                              <p className="text-xs text-gray-400">/mes</p>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}

                {/* TAB: Acceso */}
                {activeTab === 'acceso' && (
                  <>
                    <p className="text-sm text-gray-500">Configure las contraseñas de acceso para cada módulo del sistema. Deje en blanco para no dar acceso.{editingEmployee ? ' Deje vacío para mantener la contraseña actual.' : ''}</p>
                    <div className="space-y-4">
                      {field('Contraseña para Punto de Venta (POS)', inp({ type: 'password', value: formData.pos_password, onChange: e => setFormData(p => ({ ...p, pos_password: e.target.value })), placeholder: 'Dejar vacío para sin acceso' }))}
                      {field('Contraseña para Inventario', inp({ type: 'password', value: formData.inventory_password, onChange: e => setFormData(p => ({ ...p, inventory_password: e.target.value })), placeholder: 'Dejar vacío para sin acceso' }))}
                    </div>
                  </>
                )}
              </div>

              <div className="flex gap-3 p-5 border-t border-gray-200 bg-gray-50">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 text-sm font-medium transition-colors">
                  Cancelar
                </button>
                <button type="submit" className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition-colors">
                  {editingEmployee ? 'Actualizar Empleado' : 'Crear Empleado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
