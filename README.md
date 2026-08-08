# ZeroHK 0.2

Editor local para crear, importar y controlar perfiles compatibles con AutoHotkey v2.

## Ejecutar

Abrí `start.bat` o ejecutá `npm start`.

## Funciones

- Crear perfiles con acciones de texto o imagen + texto.
- Importar perfiles `.ahk` generados por ZeroHK o perfiles `.json`.
- Generar el archivo AHK.
- Iniciar el AHK directamente desde ZeroHK.
- Pausar, reanudar o cerrar únicamente el proceso iniciado para ese perfil.
- Elegir entre los temas EVA-01, EVA-00, EVA-02, EVA-05, EVA-13 y Rei.

Los perfiles se guardan localmente en `data/profiles.json` y los scripts en `generated`.

## Instalador y actualizaciones

ZeroHK usa `electron-updater` y las Releases de `Ztrash-apps/ZeroHK`. El actualizador sólo se activa en una instalación empaquetada; al ejecutar `npm start` muestra **Modo desarrollo**.

Para construir un instalador local sin publicarlo:

```powershell
npm run dist
```

Los archivos se generan en `dist/`, incluido `latest.yml`, que permite comprobar la integridad de cada actualización.

### Publicar la primera versión

Después de guardar y subir estos cambios:

```powershell
git tag v0.2.0
git push origin main
git push origin v0.2.0
```

La acción de GitHub ejecutará las pruebas, construirá el instalador para Windows y creará la Release automáticamente.

### Publicar versiones siguientes

```powershell
npm version patch -m "Release v%s"
git push origin main --follow-tags
```

`npm version patch` cambia, por ejemplo, `0.2.0` a `0.2.1`. También pueden usarse `minor` o `major`. La etiqueta debe coincidir siempre con la versión de `package.json`.

No guardes tokens de GitHub en el repositorio. El workflow utiliza el `GITHUB_TOKEN` temporal proporcionado por GitHub Actions.
