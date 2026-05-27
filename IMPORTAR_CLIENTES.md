# Guía para Importar Clientes desde Excel

## Paso 1: Convertir Excel a CSV

### Opción A: Usando Excel o LibreOffice

1. Abre tu archivo Excel con los datos de clientes
2. Asegúrate que las columnas estén en este orden:
   - Columna A: CI/RUC
   - Columna B: Cliente (Nombre completo)
   - Columna C: Ciudad
   - Columna D: Dirección
   - Columna E: Zona
   - Columna F: Teléfonos
   - Columna G: Correo

3. Ve a **Archivo → Guardar como**
4. En "Tipo de archivo", selecciona **CSV (delimitado por comas) (*.csv)**
5. Guarda el archivo con el nombre que prefieras

### Opción B: Usando Google Sheets

1. Sube tu archivo Excel a Google Drive
2. Ábrelo con Google Sheets
3. Ve a **Archivo → Descargar → Valores separados por comas (.csv)**

## Paso 2: Verificar el Formato del CSV

Tu archivo CSV debe verse así (abre con un editor de texto):

```
CI/RUC,Cliente,Ciudad,Dirección,Zona,Telefonos,Correo
0100102116,PIEDRA AECUENCA,CUENCA,AV EJEMPLO,CENTRO,4203699,ejemplo@gmail.com
0104986515,GUIZHPA,VICTORIA,CALLE PRINCIPAL,NORTE,0939262638,cliente@gmail.com
```

**Importante:**
- La primera fila DEBE contener los encabezados
- Los valores deben estar separados por comas
- No debe haber comas dentro de los valores (o deben estar entre comillas)

## Paso 3: Importar en el Sistema

1. Ve al módulo **Gestión de Clientes**
2. Click en el botón **"Importar CSV"** (botón verde)
3. Click en **"Descargar Plantilla"** para ver un ejemplo
4. Selecciona tu archivo CSV
5. El sistema procesará los datos y mostrará:
   - ✅ Clientes importados exitosamente
   - ⚠️ Clientes duplicados (ya existen en el sistema)
   - ❌ Errores encontrados

## Notas Importantes

- El campo **CI/RUC** es obligatorio y debe ser único
- Si un cliente ya existe (mismo CI/RUC), será omitido
- El sistema detecta automáticamente:
  - Cédula: 10 dígitos
  - RUC: 13 dígitos
  - Pasaporte: otros casos
- La dirección se formará automáticamente combinando: Dirección + Zona + Ciudad

## Ejemplo de Archivo

Incluimos un archivo de ejemplo en: `public/ejemplo_clientes.csv`

Puedes descargarlo y usarlo como referencia para el formato correcto.
