# Historial de cambios

## 0.2.13 - 2026-08-09

### Reconocimiento estructural de barras AHK

- Analiza arreglos y catálogos con nombres como `variants`, `variantes`, `mensajes`, `opciones` y `respuestas`.
- Sigue mensajes asignados a `msg`, `message`, `mensaje`, `text` o `texto` hasta su envío mediante el portapapeles.
- Importa cadenas concatenadas con `.=` y cadenas multilínea de continuación de AutoHotkey.
- Reconoce rutas de imagen expresadas como `imagePath`, `rutaImagen`, `imagenRuta` o `rutaImagenCompleta`.
- Distingue catálogos vacíos y mensajes vacíos como atajos reservados sin acción.
- Conserva como código AHK personalizado las automatizaciones interactivas que no pueden representarse visualmente sin alterar su funcionamiento.
- Añade casos de compatibilidad sintéticos para alias, arreglos globales, rutas en español, portapapeles y automatizaciones interactivas.
- Valida la importación y regeneración completa de las barras SPINWIN, OASIS, PLATII, SLOTEAMOS, TITO y TRBT.

## 0.2.12 - 2026-08-09

### Importador AHK ampliado

- Reconoce mensajes enviados directamente mediante `PasteMessage` y `SendText`.
- Importa variables `msg` concatenadas en varias líneas y constantes globales de texto.
- Convierte valores dinámicos del portapapeles a `{clip}`.
- Detecta envío automático en `SendVariant` y `PasteMessage`.
- Importa saludos separados por mañana, tarde y noche.
- Recupera los nombres de las acciones desde el catálogo comentado de atajos.
- Reconoce las 28 acciones de `SLOTEAMOS_ZABOMOD.ahk` sin clasificarlas como acciones vacías.
- Importa matrices anidadas de confirmación y beneficio conservando sus saltos de línea.
- Detecta usuarios copiados que se anteponen a una variante y los convierte a `{clip}`.
- Excluye comentarios del análisis para evitar falsos positivos de envío automático y acciones del sistema.
- Reconoce las 53 variantes de `NumpadAdd` utilizadas por `TITO_SABOMOD.ahk`.

## 0.2.11 - 2026-08-09

### Subida fiable de imágenes

- Espera a que termine una sincronización activa antes de guardar cambios nuevos.
- Comprueba que cada imagen referenciada exista realmente en Supabase Storage.
- Vuelve a subir automáticamente una imagen cuando el bucket está vacío o falta el objeto esperado.
- Evita indicar que el guardado fue correcto cuando la sincronización no pudo ejecutarse.
- Confirma visualmente cuántas imágenes quedaron sincronizadas.

## 0.2.10 - 2026-08-09

### Imágenes sincronizadas

- Sube las imágenes de perfiles compartidos a un bucket privado de Supabase Storage.
- Descarga automáticamente una copia local en cada PC del grupo.
- Utiliza una huella SHA-256 para subir nuevamente una imagen solamente cuando cambia.
- Evita compartir las rutas originales del equipo y mantiene locales las imágenes de perfiles no sincronizados.
- Incluye la migración `zerohk-sync-images.sql` con límite de 15 MB y políticas de acceso por grupo.

## 0.2.9 - 2026-08-09

### Vinculación y portapapeles

- Recupera automáticamente la identidad local cuando Supabase detecta un identificador de PC duplicado.
- Reintenta la vinculación con el mismo código sin eliminar perfiles ni barras locales.
- Copia los códigos mediante el proceso principal de Electron y confirma el resultado antes de mostrar **Copiado**.

## 0.2.8 - 2026-08-09

### Sincronización entre PCs

- Confirma visualmente cuando otra PC se conecta a un grupo y muestra su nombre.
- Actualiza la cantidad de equipos conectados mientras el código sigue vigente.
- Reinicia completamente el código anterior al seleccionar **Crear otro grupo**.
- Añade un botón para copiar el código de vinculación con confirmación visual.
- Convierte los errores de Supabase en mensajes claros y elimina `[object Object]` de la interfaz.

### Actualizador

- Evita mostrar trazas técnicas completas cuando GitHub no encuentra los archivos de actualización.
