# Control del Tambo

Aplicación web estática para visualizar producción diaria, acumulado mensual, promedio diario, precio SIGLEA nacional y estimación del 0,5%.

## Importante sobre SIGLEA automático

El sitio no inventa precios ni usa valores de ejemplo como datos reales. OCLA publica series y tableros oficiales, pero no se ha confirmado en esta entrega un endpoint JSON público, estable y con permiso de uso directo desde el navegador. Por eso el módulo admite:
- carga manual verificada de cada mes desde el panel privado;
- conexión futura a un feed JSON propio mediante `SIGLEA_FEED_URL`.

No se debe confundir el precio SIGLEA por kg de sólidos útiles con el precio por litro. Para el cálculo del tambo debe cargarse la serie nacional correcta expresada en $/litro. Verificar período, unidad y fuente oficial antes de guardar.

Fuente de consulta: https://www.ocla.org.ar/contents/newschart/portfolio/?categoryid=16

## 1. Crear Supabase

1. Crear un proyecto en https://supabase.com/
2. En SQL Editor ejecutar `supabase/schema.sql`.
3. En Authentication > Providers habilitar Google.
4. Configurar Google OAuth en Google Cloud Console y cargar el Client ID/Secret en Supabase.
5. En Supabase > Authentication > URL Configuration, agregar como Redirect URLs:
   - `http://localhost:8000/**` (pruebas)
   - `https://TU-USUARIO.github.io/TU-REPO/**`
   - `https://TU-PROYECTO.vercel.app/**`
   Si se usa dominio propio, agregarlo también.
6. Copiar Project URL y anon/publishable key desde Project Settings > API.

## 2. Configurar la web

Editar `js/config.js`:
- `SUPABASE_URL`: Project URL.
- `SUPABASE_ANON_KEY`: anon/publishable key.
- `SIGLEA_FEED_URL`: opcional; URL de JSON propio, vacío si no existe.

La anon/publishable key puede estar en el frontend porque las tablas están protegidas por RLS. Nunca usar `service_role` en el navegador.

## 3. Google OAuth

En Google Cloud Console:
- Crear proyecto y configurar OAuth consent screen.
- Crear credencial OAuth Client ID tipo Web application.
- En Authorized JavaScript origins agregar los dominios de GitHub Pages y Vercel.
- En Authorized redirect URIs agregar el callback que informa Supabase (Authentication > Providers > Google).
- Copiar Client ID y Client Secret en el proveedor Google de Supabase.

Cualquier cuenta Google autenticada podrá cargar, editar y borrar datos, de acuerdo con la decisión del propietario. Si luego se desea restringirlo, se deben cambiar las políticas RLS.

## 4. Publicar en GitHub Pages

1. Subir todos los archivos al repositorio.
2. En Settings > Pages elegir Deploy from a branch, rama `main`, carpeta `/ (root)`.
3. Esperar la URL publicada.
4. Agregar esa URL a Supabase Redirect URLs y Google Authorized JavaScript origins.

## 5. Publicar en Vercel

1. Importar el mismo repositorio en https://vercel.com/
2. Framework Preset: Other.
3. Build command y Output Directory: dejar vacíos (sitio estático).
4. Deploy.
5. Agregar el dominio `*.vercel.app` a Supabase Redirect URLs y Google Authorized JavaScript origins.

No se requiere `vercel.json` para esta aplicación estática.

## 6. Datos y cálculos

- Producción mensual: suma de litros de los registros del mes seleccionado.
- Promedio diario: producción mensual / cantidad de días con registro.
- Comisión: litros del mes × precio SIGLEA del mes anterior ($/litro) × 0,005.
- El precio del mes actual se muestra como referencia; para estimar la comisión se usa el mes anterior.
- Se conserva un registro por fecha. Si se vuelve a cargar la misma fecha, se actualiza ese día, no se duplica.

## 7. Feed JSON opcional de precios

Si más adelante se dispone de una fuente oficial o un proceso de extracción autorizado, publicar un JSON accesible por HTTPS con esta forma:

```json
[
  {"month":"2026-10","price":550.25,"source":"URL de la publicación oficial"}
]
```

El campo `price` debe ser el precio nacional por litro, no $/kg de sólidos útiles. La sincronización se ejecuta al abrir la web y, si hay sesión iniciada, importa/actualiza los períodos del feed.

## 8. Prueba local

Con Python instalado:
`python -m http.server 8000`
Abrir `http://localhost:8000`.
