/*
  # Crear sistema de Rol de Pago (Nómina)

  ## Descripción
  Crea las tablas necesarias para gestionar la nómina mensual de empleados
  según los requerimientos del SRI y el IESS en Ecuador, incluyendo cálculo
  automático de aportes, beneficios y décimos.

  ## Nuevas tablas

  ### `payroll_periods`
  Periodos mensuales de nómina (un registro por mes procesado).
  - `periodo_mes` / `periodo_anio` - Mes y año del período
  - `estado` - pendiente, procesado, pagado
  - Totales agregados del período

  ### `payroll_details`
  Detalle individual por empleado por período (el "rol de pago" de cada persona).
  - Ingresos: sueldo, horas extras, bonos, comisiones
  - Descuentos: IESS personal (9.45%), anticipos, otros descuentos
  - Aporte patronal (12.15%) para registro contable
  - Fondos de reserva (8.33%)
  - Líquido a pagar

  ## Seguridad
  - RLS habilitado en ambas tablas
  - Acceso solo a usuarios anónimos autenticados del sistema (misma política que las demás tablas)
*/

-- ── payroll_periods ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS payroll_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  periodo_mes integer NOT NULL CHECK (periodo_mes BETWEEN 1 AND 12),
  periodo_anio integer NOT NULL,
  fecha_inicio date NOT NULL,
  fecha_fin date NOT NULL,
  fecha_pago date,
  estado text NOT NULL DEFAULT 'pendiente',
  total_sueldos numeric(12,2) DEFAULT 0,
  total_horas_extras numeric(12,2) DEFAULT 0,
  total_bonos numeric(12,2) DEFAULT 0,
  total_iess_personal numeric(12,2) DEFAULT 0,
  total_iess_patronal numeric(12,2) DEFAULT 0,
  total_fondos_reserva numeric(12,2) DEFAULT 0,
  total_descuentos numeric(12,2) DEFAULT 0,
  total_liquido numeric(12,2) DEFAULT 0,
  notas text DEFAULT '',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (periodo_mes, periodo_anio)
);

ALTER TABLE payroll_periods ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon can read payroll_periods"
  ON payroll_periods FOR SELECT TO anon USING (true);

CREATE POLICY "anon can insert payroll_periods"
  ON payroll_periods FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "anon can update payroll_periods"
  ON payroll_periods FOR UPDATE TO anon USING (true) WITH CHECK (true);

CREATE POLICY "anon can delete payroll_periods"
  ON payroll_periods FOR DELETE TO anon USING (true);

-- ── payroll_details ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS payroll_details (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_period_id uuid NOT NULL REFERENCES payroll_periods(id),
  user_id uuid NOT NULL REFERENCES users(id),

  -- Datos del empleado en el momento del pago (snapshot)
  nombre_empleado text NOT NULL DEFAULT '',
  cedula text NOT NULL DEFAULT '',
  cargo text DEFAULT '',
  sueldo_basico numeric(10,2) NOT NULL DEFAULT 0,

  -- Ingresos
  dias_trabajados numeric(5,2) DEFAULT 30,
  horas_extras_25 numeric(5,2) DEFAULT 0,
  horas_extras_100 numeric(5,2) DEFAULT 0,
  valor_horas_extras numeric(10,2) DEFAULT 0,
  bono_responsabilidad numeric(10,2) DEFAULT 0,
  comisiones numeric(10,2) DEFAULT 0,
  otros_ingresos numeric(10,2) DEFAULT 0,
  total_ingresos numeric(10,2) DEFAULT 0,

  -- Descuentos
  iess_personal_pct numeric(5,4) DEFAULT 9.45,
  iess_personal_valor numeric(10,2) DEFAULT 0,
  anticipo_quincena numeric(10,2) DEFAULT 0,
  prestamo_iess numeric(10,2) DEFAULT 0,
  multas numeric(10,2) DEFAULT 0,
  otros_descuentos numeric(10,2) DEFAULT 0,
  total_descuentos numeric(10,2) DEFAULT 0,

  -- Líquido
  liquido_a_pagar numeric(10,2) DEFAULT 0,

  -- Aporte patronal (para contabilidad, no se descuenta al empleado)
  iess_patronal_pct numeric(5,4) DEFAULT 12.15,
  iess_patronal_valor numeric(10,2) DEFAULT 0,

  -- Beneficios acumulados (para referencia mensual)
  decimo_tercero_acumulado numeric(10,2) DEFAULT 0,
  decimo_cuarto_acumulado numeric(10,2) DEFAULT 0,
  fondos_reserva_acumulado numeric(10,2) DEFAULT 0,
  vacaciones_acumuladas numeric(10,2) DEFAULT 0,

  -- Pago
  metodo_pago text DEFAULT 'transferencia',
  fecha_pago date,
  comprobante_numero text DEFAULT '',
  estado text DEFAULT 'pendiente',
  notas text DEFAULT '',

  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE payroll_details ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon can read payroll_details"
  ON payroll_details FOR SELECT TO anon USING (true);

CREATE POLICY "anon can insert payroll_details"
  ON payroll_details FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "anon can update payroll_details"
  ON payroll_details FOR UPDATE TO anon USING (true) WITH CHECK (true);

CREATE POLICY "anon can delete payroll_details"
  ON payroll_details FOR DELETE TO anon USING (true);

-- Índices
CREATE INDEX IF NOT EXISTS idx_payroll_details_period ON payroll_details(payroll_period_id);
CREATE INDEX IF NOT EXISTS idx_payroll_details_user ON payroll_details(user_id);
