export interface User {
  id: string;
  email: string;
  role: 'admin' | 'employee';
  first_name: string;
  last_name: string;
  cedula: string;
  photo_url: string | null;
  pos_password: string | null;
  inventory_password: string | null;
  active: boolean;
  // Campos laborales
  fecha_ingreso: string | null;
  fecha_salida: string | null;
  sueldo_basico: number;
  tipo_contrato: string;
  jornada_laboral: string;
  horas_semana: number;
  numero_iess: string;
  cuenta_bancaria: string;
  banco: string;
  sector: string;
  created_at: string;
  updated_at: string;
}

export interface WorkSession {
  id: string;
  user_id: string;
  module: 'pos' | 'inventory' | 'inventory_exhibition' | 'inventory_warehouse';
  login_time: string;
  logout_time: string | null;
  created_at: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface CreateUserData {
  email: string;
  pos_password?: string;
  inventory_password?: string;
  first_name: string;
  last_name: string;
  cedula: string;
  photo_url?: string;
  role: 'admin' | 'employee';
}
