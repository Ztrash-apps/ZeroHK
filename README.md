# ZeroHK

Editor de escritorio para crear, importar, ejecutar y sincronizar barras de automatización compatibles con **AutoHotkey v2**.

ZeroHK permite configurar atajos sin escribir código AHK manualmente. Cada perfil conserva sus propias acciones, tiempos, apariencia y comportamiento de envío.

## Funciones principales

- Crear varios perfiles y buscar rápidamente una barra.
- Añadir acciones nuevas siempre al inicio de la lista.
- Capturar teclas, combinaciones y botones del mouse, incluidos botones laterales y entradas adicionales reconocidas por Windows.
- Importar perfiles `.ahk` existentes o perfiles `.json` de ZeroHK.
- Generar, iniciar, recargar, pausar, reanudar y cerrar scripts AHK desde la aplicación.
- Cerrar automáticamente el AHK administrado anterior al iniciar otro perfil.
- Mantener ZeroHK en segundo plano mediante la bandeja del sistema e iniciarlo con Windows.
- Mantener una sola instancia: al abrir ZeroHK nuevamente, restaura y enfoca la ventana existente.
- Elegir temas visuales inspirados en ZeroOne, con identidad y colores adaptados al tema.
- Buscar actualizaciones desde GitHub Releases e instalarlas desde la app.

## Acciones disponibles

- Enviar una variante de texto al azar.
- Pegar una imagen y después escribir texto.
- Crear saludos según la hora con emojis configurables.
- Recargar el script (`Reload`).
- Cerrar el script (`ExitApp`).
- Pausar o reanudar el script (`Pause`).
- Suspender o activar sus atajos (`Suspend`).
- Reservar un atajo sin asignarle una acción.

En las acciones de contenido, el envío automático se configura de forma individual y puede usar `Enter` o `Ctrl + Enter`.

## Variables rápidas

| Variable | Resultado |
| --- | --- |
| `{clip}` | Texto actual del portapapeles |
| `{hora}` | Hora actual en formato `HH:00` |
| `{antes}` | Hora anterior en formato `HH:00` |
| `{hm}` | Hora y minuto actuales |
| `{hma}` | Hora y minuto de una hora antes |
| `{nl}` | Salto de línea dentro del mismo mensaje |

El editor ampliado permite trabajar cómodamente con textos largos. Al seleccionar una palabra o frase y pulsar `Ctrl + F2`, se pueden reemplazar todas sus coincidencias dentro de la acción.

## Portapapeles y tiempos

Cada perfil permite elegir entre pegado seguro con `Ctrl + V` o escritura directa con `SendText`, además de ajustar por separado:

- espera previa al pegado;
- retrasos mínimo y máximo del texto;
- espera para cargar y pegar imágenes;
- pausa entre imagen y texto;
- espera antes de restaurar el portapapeles.

El modo de portapapeles espera a que Windows confirme el contenido y restaura lo que el usuario tenía copiado, reduciendo errores cuando el equipo está lento.

## Sincronización entre PCs

ZeroHK puede sincronizar perfiles completos mediante grupos independientes de Supabase. Una PC puede pertenecer a varios grupos sin conectar indirectamente a sus integrantes: por ejemplo, `Principal + Caja 1`, `Principal + Caja 2` y otro grupo opcional con las tres PCs. Cada perfil elige un único destino desde **Guardar archivo en** o permanece en **Solo en esta PC**. La selección queda guardada y todos los cambios de sus barras y ajustes se actualizan juntos. Para sumar varias PCs al mismo grupo, se genera un código nuevo desde la tarjeta de ese grupo para cada equipo.

Cuando una barra compartida cambia, las demás PCs de su grupo reciben la versión nueva. Si existen cambios locales sin guardar o dos equipos intentan guardar versiones diferentes, ZeroHK detiene la sobrescritura y permite elegir entre la versión local y la versión de la nube.

Cada grupo incluye **Desvincular esta PC**. Salir de un grupo no desconecta a sus otros miembros ni borra los perfiles del equipo: los perfiles asignados a ese grupo pasan automáticamente a **Solo en esta PC**.

Si una versión anterior de la sincronización dejó perfiles huérfanos, el panel muestra **Quitar perfiles de la sincronización anterior**. La limpieza utiliza los identificadores conservados por el sistema antiguo y requiere confirmación, por lo que no elimina perfiles locales nuevos ni contenido de los grupos actuales.

La configuración del cliente usa una URL y una clave **publicable** de Supabase. Nunca se debe incluir una clave `service_role` en esta aplicación.

Para preparar una instancia nueva de Supabase:

1. Crear un proyecto y habilitar los inicios de sesión anónimos en Authentication.
2. Ejecutar [`supabase/zerohk-sync.sql`](supabase/zerohk-sync.sql) en el SQL Editor.
3. Ejecutar [`supabase/zerohk-sync-update.sql`](supabase/zerohk-sync-update.sql) para habilitar la eliminación sincronizada.
4. Ejecutar [`supabase/zerohk-sync-groups.sql`](supabase/zerohk-sync-groups.sql) para habilitar múltiples grupos y migrar el espacio anterior a **Grupo principal**.
5. Ejecutar [`supabase/zerohk-sync-images.sql`](supabase/zerohk-sync-images.sql) para crear el bucket privado y sus políticas por grupo.
6. Configurar la URL base y la clave publicable en `sync-service.js`.
7. Instalar la misma versión de ZeroHK en las PCs y vincularlas desde **Sincronizar PCs**.

Las imágenes de perfiles compartidos se suben al bucket privado `zerohk-images`. Cada PC descarga automáticamente su propia copia dentro de los datos locales de ZeroHK; no es necesario que la ruta original exista en los demás equipos. Las imágenes de perfiles configurados como **Solo en esta PC** no se suben.

## Desarrollo

Requisitos:

- Windows 10 u 11;
- Node.js 22 o una versión LTS compatible;
- AutoHotkey v2 para ejecutar los scripts generados.

Instalación y ejecución:

```powershell
npm install
npm start
```

Ejecutar las pruebas:

```powershell
npm test
```

Los perfiles se guardan en los datos de usuario de Electron y los scripts generados se mantienen fuera del control de versiones.

## Compilar el instalador

```powershell
npm run build
```

El instalador NSIS se genera en `dist/`. En modo de desarrollo, el panel de actualizaciones indica **Modo desarrollo** porque `electron-updater` solamente funciona en una aplicación empaquetada.

## Publicar una actualización

El workflow de GitHub Actions crea una Release de Windows cada vez que se publica una etiqueta `v*`. La etiqueta debe coincidir con la versión de `package.json`.

```powershell
npm version patch -m "Release v%s"
git push origin main --follow-tags
```

También se puede usar `minor` o `major`. No guardes tokens de GitHub, claves privadas, certificados ni archivos de entorno en el repositorio; el workflow utiliza el `GITHUB_TOKEN` temporal de GitHub Actions.

## Tecnologías

- Electron
- Node.js
- AutoHotkey v2
- Supabase
- electron-builder y NSIS
- electron-updater y GitHub Releases

## Licencia

Proyecto privado de Ztrash-apps. Consulta `package.json` para conocer el estado actual de la licencia.
