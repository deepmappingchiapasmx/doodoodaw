# Construcción del instalador de DooDooDaw

Esta guía explica cómo compilar el motor nativo de audio (Rust + cpal) y
empaquetar DooDooDaw como una aplicación de escritorio con instalador
(`.exe` en Windows, `.dmg`/`.pkg` en macOS, `.deb`/`.AppImage` en Linux)
usando **Tauri 2**.

---

## Requisitos previos

| Herramienta | Versión | Notas |
|-------------|---------|-------|
| Node.js | 22.19+ / 24.11+ / 26+ | Probado con 24.19 |
| npm | cualquiera | Viene con Node |
| Rust | estable | `rustup` |
| WebView2 (Windows) | — | Viene con Windows 10/11 |
| Xcode + Command Line Tools (macOS) | — | Solo para macOS |
| build-essential, libwebkit2gtk (Linux) | — | Solo para Linux |

### 1. Instalar Rust (Windows)

Descarga e instala **rustup** desde https://rustup.rs/ . Durante la
instalación, marca la opción para añadir Rust al `PATH`. Después, en una
terminal nueva:

```powershell
cargo --version
rustc --version
```

Deben mostrar versiones sin error.

### 2. Instalar las dependencias del proyecto

```powershell
cd doodoodaw
npm install
```

---

## Paso a paso para generar el instalador

### Paso A: Construir el frontend

```powershell
npm run build
```

Esto genera `dist/` con el HTML, CSS y JS listos para empaquetar.

### Paso B: Compilar el motor nativo y empaquetar

```powershell
npm run tauri:build
```

Esto:
1. Compila el backend Rust (`src-tauri/`) con `cargo build --release`.
2. Une el frontend de `dist/` en el binario.
3. Genera el instalador según `src-tauri/tauri.conf.json`.

En Windows, el instalador resultante estará en:

```
src-tauri/target/release/bundle/nsis/DooDooDaw-Setup-0.1.0.exe
```

### Paso C: Probar el instalador

1. Ejecuta `DooDooDaw-Setup-0.1.0.exe`.
2. Sigue el asistente (idioma español/inglés, menú Inicio, acceso directo en escritorio).
3. Lanza DooDooDaw desde el menú Inicio.

---

## Estructura del empaquetado

```
src-tauri/
├── Cargo.toml              # Dependencias Rust (cpal, tauri, serde, uuid…)
├── tauri.conf.json         # Configuración de Tauri + instalador (NSIS/Wix)
├── src/
│   ├── main.rs             # Punto de entrada Tauri + comandos IPC
│   └── lib.rs              # NativeEngine (esqueleto Fase 2, cpal)
└── icons/
    ├── icon.svg            # Fuente vectorial del logotipo
    ├── 32x32.png
    ├── 128x128.png
    ├── 128x128@2x.png
    ├── icns/icon.icns      # macOS
    └── ico/icon.ico        # Windows
```

### `tauri.conf.json` — puntos clave del instalador

- **Identificador:** `com.doodoodaw.app`
- **Instalador Windows (NSIS):**
  - Nombre del archivo: `DooDooDaw-Setup-${version}.exe`
  - Idiomas: español e inglés
  - Acceso directo en menú Inicio y escritorio
  - Instalación por máquina (todos los usuarios)
  - WebView2: instalador offline (no requiere descargar el runtime en el momento de instalar)
- **macOS:** `.app` + `.dmg` (zip), firma desactivada por defecto.
- **Linux:** `.deb` + `.AppImage`, categoría `AudioVideo`.

---

## Comandos útiles

| Comando | Qué hace |
|---------|----------|
| `npm run dev` | Inicia el frontend en modo desarrollo (puerto 5173) |
| `npm run tauri:dev` | Inicia frontend + backend Rust en modo desarrollo |
| `npm run build` | Construye el frontend de producción en `dist/` |
| `npm run tauri:build` | Compila Rust y genera el instalador |
| `npm run typecheck` | Verifica tipos de TypeScript (modo estricto) |

---

## Próximos pasos para el motor nativo (Fase 2)

El archivo `src-tauri/src/lib.rs` contiene el esqueleto de `NativeEngine`
con `cpal`. Para completar el audio de baja latencia:

1. Implementar la síntesis de los 4 osciladores y las 40 voces en Rust.
2. Portar los 12 efectos de insert (EQ, filtro, compresor, delay, reverb…).
3. Implementar el planificador de lookahead (análogo a `scheduler.ts`).
4. Conectar los comandos Tauri (`cmd_*`) con el motor Rust real.
5. Añadir grabación de audio y MIDI mediante `cpal` + `midir`.

Hasta que el motor nativo esté completo, la app funcionará con el prototipo
Web Audio API cuando se ejecute en el navegador (`npm run dev`).

---

## Licencia

DooDooDaw está bajo **AGPL-3.0-or-later**. Las mejoras al motor o al
instalador deben devolverse a la comunidad bajo la misma licencia.
