/*
  # Agregar campos laborales a tabla users

  ## Descripción
  Añade los campos necesarios para gestión laboral y nómina (rol de pago) a la
  tabla de empleados existente. Estos campos son requeridos por el SRI y el IESS
  en Ecuador para el cálculo correcto de aportes y beneficios.

  ## Cambios en tabla `users`
  - `fecha_ingreso` - Fecha de inicio del contrato (para calcular tiempo de servicio)
  - `fecha_salida` - Fecha de fin del contrato (nullable)
  - `sueldo_basico` - Sueldo mensual base en USD
  - `tipo_contrato` - Tipo de contrato: indefinido, plazo_fijo, por_horas, temporal
  - `jornada_laboral` - Jornada: tiempo_completo, medio_tiempo, por_horas
  - `horas_semana` - Horas de trabajo por semana (default 40)
  - `numero_iess` - Número de afiliación al IESS
  - `cuenta_bancaria` - Número de cuenta para depósito de sueldo
  - `banco` - Nombre del banco
  - `sector` - Área de trabajo: caja, bodega, administracion, otro

  ## Seguridad
  Hereda las políticas RLS existentes de la tabla users (sin cambios).
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'fecha_ingreso') THEN
    ALTER TABLE users ADD COLUMN fecha_ingreso date;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'fecha_salida') THEN
    ALTER TABLE users ADD COLUMN fecha_salida date;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'sueldo_basico') THEN
    ALTER TABLE users ADD COLUMN sueldo_basico numeric(10,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'tipo_contrato') THEN
    ALTER TABLE users ADD COLUMN tipo_contrato text DEFAULT 'indefinido';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'jornada_laboral') THEN
    ALTER TABLE users ADD COLUMN jornada_laboral text DEFAULT 'tiempo_completo';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'horas_semana') THEN
    ALTER TABLE users ADD COLUMN horas_semana numeric(5,2) DEFAULT 40;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'numero_iess') THEN
    ALTER TABLE users ADD COLUMN numero_iess text DEFAULT '';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'cuenta_bancaria') THEN
    ALTER TABLE users ADD COLUMN cuenta_bancaria text DEFAULT '';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'banco') THEN
    ALTER TABLE users ADD COLUMN banco text DEFAULT '';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'sector') THEN
    ALTER TABLE users ADD COLUMN sector text DEFAULT 'otro';
  END IF;
END $$;
