# DooDooDaw (DDD)

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE) ![React 19](https://img.shields.io/badge/React-19-61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6) [![CI](https://github.com/deepmappingchiapasmx/doodoodaw/actions/workflows/ci.yml/badge.svg)](https://github.com/deepmappingchiapasmx/doodoodaw/actions/workflows/ci.yml)

*English summary below.*
**DAW open source para directos, producción rápida y postproducción.**

> Un DAW con el flujo de trabajo de Ableton Live, pensado para que un mismo
> proyecto sirva para componer, repetir en directo y postproducir.

---

## Estado

**Fase 1 — Interfaz Session View.** Prototipo funcional, motor de audio
simulado vía Web Audio API. El repositorio ya incluye el **motor nativo (Rust + cpal) y la
configuración del instalador de escritorio (Tauri 2)**, pendientes de compilar y probar.

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Validación del flujo de trabajo | Hecho |
| **1** | **Session View, clips, escenas, mixer, persistencia** | **En curso** |
| 1.13 | Deshacer/rehacer, automatización y sends/returns/grupos en el modelo, puente al motor nativo | **Hecho (en código)** |
| 2 | Motor nativo (Rust + cpal) e instalador .exe con Tauri | **En código; pendiente de compilar y probar** |
| 3 | Hosting VST3 / CLAP / LV2 | Pendiente |
| 4 | MIDI real, MIDI Map, Arrangement View, render y stems | Pendiente |
| 5 | Publicación open source | **Hecho (código publicado; sin release estable)** |

---

## Novedades (13 de diciembre de 2026)

- **Motor nativo en Rust** (`src-tauri/src/`): motor con `cpal`, sintetizador polifónico de 4 osciladores con ADSR y filtro, 12 efectos de insert y mezclador con sends, returns, grupos y bus master con limitador. Incluye render offline a WAV y metrónomo.
- **Puente TypeScript** (`src/core/engine/NativeEngineBridge.ts`): implementa la interfaz `DddEngine` sobre los comandos de Tauri, de modo que la interfaz usa el mismo código con el motor del navegador o el nativo.
- **Deshacer / rehacer** (Ctrl+Z / Ctrl+Y, botones ↶ y ↷) y esquema de proyecto versión 6 (automatización, sends/returns y grupos en el modelo).
- **Instalador de escritorio con Tauri 2** configurado (NSIS para Windows; macOS y Linux en la configuración). Guía en [BUILD_INSTALER.md](BUILD_INSTALER.md) y [FASE2_NATIVE_ENGINE.md](FASE2_NATIVE_ENGINE.md).
- Análisis de competidores y ajustes recomendados en [ANALYSIS_AND_COMPARISON.md](ANALYSIS_AND_COMPARISON.md).
- Historial completo en [CHANGELOG.md](CHANGELOG.md).

> El motor nativo y el instalador **aún no se han compilado ni probado en una máquina con Rust**; la versión que puedes usar hoy es la del navegador (pasos de abajo).

## Instalación paso a paso

DooDooDaw es una aplicación web (React + TypeScript + Vite) que corre **en tu navegador**; todavía no hay instalador ni *releases*. Para probarla la ejecutas en tu computadora con Node.js. No necesitas saber programar: son 5 pasos.

### Paso 1. Instala Node.js

Necesitas **Node.js 22.19+, 24.11+ o 26+** (probado con 24.x; la versión *LTS* actual sirve). Descárgalo de <https://nodejs.org/> y ejecuta el instalador con las opciones por defecto.

Comprueba en una terminal (en Windows: **PowerShell**; en macOS: *Terminal*):

```bash
node --version    # debe mostrar v22.19 o superior (v24.x también sirve)
npm --version
```

> Si `node` no se reconoce, cierra y vuelve a abrir la terminal. En Linux puedes usar [nvm](https://github.com/nvm-sh/nvm): `nvm install --lts`.

### Paso 2. Descarga el proyecto

- *Sin Git:* abre <https://github.com/deepmappingchiapasmx/doodoodaw>, pulsa **Code → Download ZIP** (o <https://github.com/deepmappingchiapasmx/doodoodaw/archive/refs/heads/main.zip>), **extrae** el ZIP y abre una terminal dentro de la carpeta `doodoodaw-main` (en Windows: en el Explorador escribe `powershell` en la barra de direcciones y Enter).
- *Con Git* ([git-scm.com](https://git-scm.com/downloads)):

```bash
git clone https://github.com/deepmappingchiapasmx/doodoodaw.git
cd doodoodaw
```

### Paso 3. Instala las dependencias

```bash
npm install
```

(o `npm ci` para instalar exactamente las versiones del `package-lock.json`). Tarda menos de un minuto.

### Paso 4. Inicia el programa

```bash
npm run dev
```

Verás algo como `Local: http://localhost:5173/`. Abre esa dirección en **Google Chrome o Microsoft Edge** (recomendados por su Web Audio). Para detenerlo pulsa **Ctrl + C** en la terminal.

### Paso 5. Verifica que funciona

Debe verse la pantalla de la captura: barra de transporte arriba, la rejilla de clips (*Session View*) y el navegador de sonidos a la izquierda. Pulsa **▶ Play** o haz clic en un clip: debe sonar (la primera interacción activa el audio del navegador).

![Session View](docs/capturas/01-session-view.png)

### Comandos útiles

```bash
npm run typecheck   # TypeScript estricto, sin emitir
npm run build       # typecheck + build de producción en dist/
npm run preview     # sirve el build de producción en http://localhost:4173
```

Para publicarlo en tu propio servidor estático, sube el contenido de `dist/` tras `npm run build`. *Verificado en Linux con Node 24: `npm ci`, `npm run dev`, `typecheck`, `build` y `preview`. En Windows/macOS los comandos son los mismos.*

## Instalador de escritorio (experimental, Tauri 2)

Para compilar la versión de escritorio necesitas, además de Node.js, [Rust](https://rustup.rs/) (toolchain estable) y WebView2 (viene con Windows 10/11).

```bash
npm install
npm run tauri:build   # compila el motor Rust y genera el instalador
```

En Windows el instalador queda en `src-tauri/target/release/bundle/nsis/` (nombre `DooDooDaw-Setup-<versión>.exe`). Para desarrollo con el motor nativo usa `npm run tauri:dev`.

> **Nota:** los íconos rasterizados que pide `src-tauri/tauri.conf.json` (PNG, ICO, ICNS) no están en el repositorio; solo está el logotipo vectorial `src-tauri/icons/icon.svg`. Genera los íconos antes de compilar (por ejemplo con `npx tauri icon src-tauri/icons/icon.svg`). Guía completa en [BUILD_INSTALER.md](BUILD_INSTALER.md).

## Primeros pasos: tu primera sesión

> Esta es una **versión prototipo (Fase 1)**: el audio usa la Web Audio API del navegador y algunos sonidos son sintetizados. El motor nativo en Rust ya está en el repositorio (ver *Novedades*), pendiente de compilar y probar.

**1. Conoce la pantalla (Session View).** Cada **columna** es una pista (Kick, Hat, Bass…); cada **cuadro** es un clip; cada **fila** a la derecha es una **escena** (Intro, Groove, Break, Full). Abajo hay el panel de detalle (*Notas*, *Dispositivos*, *Voz*). Arriba: transporte (Play, Stop, Metro, tempo, volumen master) y selector de vistas.

**2. Lanza clips.** Haz clic en un clip para tocarlo (se cuantiza al compás), o en el nombre de una **escena** para lanzar toda la fila a la vez. Para parar una pista, usa el cuadro ■ bajo ella. **Espacio** = Play/Stop, **Enter** = siguiente escena.

![Lanzar un clip](docs/capturas/02-lanzar-clip.png)

**3. Agrega sonidos.** En el **Navegador** (izquierda) elige una categoría (*Percusión, Bajos, Teclas, Pads y Leads*), la *Pista destino* y haz clic en un sonido para colocarlo en un hueco de esa pista (**Mayús+clic** para solo escucharlo). **Doble clic** en un hueco vacío crea un clip de un compás.

**4. Programa un patrón.** Con un clip seleccionado, abre **Notas** y pulsa **Kick** en *"Añadir secuenciador a:"*. Aparece una rejilla de 16 pasos: haz clic en los pasos para activarlos (**Mayús+clic** sube la nota, **Alt+clic** ajusta la intensidad). Elige escala y tónica en la barra superior para que todo suene afinado.

![Secuenciador de pasos](docs/capturas/03-secuenciador.png)

**5. Añade efectos.** En **Dispositivos** agrega efectos a la pista seleccionada con *"+ Añadir efecto…"*; la señal va de izquierda a derecha.

![Dispositivos](docs/capturas/04-dispositivos.png)

**6. Voz y micrófono.** En **Voz** pulsa **Abrir micro** (el navegador pedirá permiso), elige la pista de voz y un efecto de personaje (*Grave, Zumbido, Coro, Destruido…*). Usa audífonos para evitar acoples; la latencia del navegador es alta, sirve para probar ideas.

![Voz](docs/capturas/05-voz.png)

**7. Arma tu canción en la línea de tiempo (Arrangement).** Pulsa **Arrangement** (o **Tab**). El botón **+** de cada pista añade su clip al final; arrastra para mover, usa el borde derecho para cambiar la duración, **Supr** para borrar, y los botones **−/+** para el zoom.

Atajos de teclado en la línea de tiempo:
- **+ / −** acercar y alejar el zoom.
- **Supr** (o **Retroceso**) borra el clip seleccionado.
- **Ctrl+D** duplica el clip seleccionado, colocándolo justo a continuación.
- **← / →** desplazan el clip seleccionado un paso de la rejilla (`gridBeats` de la barra de escala).

![Arrangement](docs/capturas/06-arrangement.png)

**8. Toca en vivo con Pads.** La vista **Pads** ofrece rejillas de 4×4 hasta 8×8 y 4×16 (pensadas para controladores como el APC Mini). **Mayús+clic** asigna el clip seleccionado a un pad, y **REC** graba un loop.

![Pads](docs/capturas/07-pads.png)

**9. Guarda tu trabajo.** **Guardar** lo almacena en este navegador (también hay guardado automático ~15 s tras editar); **Exportar** descarga un archivo `.json`; **Abrir** lo recarga; **Ejemplo** carga el proyecto demo; **Nuevo** empieza en blanco; **+ Audio** importa WAV/MP3/FLAC/OGG.

*Capturas reales (Chrome 1440×900) del prototipo en ejecución.*

## Solución de problemas

| Síntoma | Solución |
| --- | --- |
| `node` o `npm` "no se reconoce" | Reinstala Node.js desde nodejs.org y **cierra y abre** la terminal. |
| `npm install` falla con *Unsupported engine* o errores de Vite | Tu Node es viejo. Actualiza a 22.19+ / 24.11+ / 26+ (`node --version`). |
| `npm run dev` dice que el puerto 5173 está ocupado | Cierra el otro proceso o usa `npm run dev -- --port 5180`. |
| Pantalla en blanco | Abre la consola del navegador (**F12**) y busca errores; borra los datos del sitio (localStorage) si tu proyecto guardado está corrupto y reinicia. |
| No suena nada | Haz clic en la página (los navegadores bloquean el audio hasta que interactúas), sube el volumen master y revisa que la pista no esté en **M** (mute). |
| El micrófono no abre | Permite el micrófono en el candado de la barra de direcciones. Funciona en `localhost` o HTTPS. |
| Se pierde mi proyecto | El guardado vive en el navegador (por sitio y navegador). Usa **Exportar** para tener una copia `.json`. |
| *(Windows)* `npm run` bloqueado: *la ejecución de scripts está deshabilitada* | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` o usa `cmd` en lugar de PowerShell. |
| Algo no coincide con esta guía | Abre un [issue](https://github.com/deepmappingchiapasmx/doodoodaw/issues) con tu sistema, versión de Node y navegador. |

## English quick start

1. Install **Node.js 22.19+ / 24.11+ / 26+** from <https://nodejs.org/> and check `node --version`.
2. Get the code: `git clone https://github.com/deepmappingchiapasmx/doodoodaw.git && cd doodoodaw` (or download the ZIP and extract it).
3. `npm install`
4. `npm run dev` and open <http://localhost:5173> in Chrome or Edge (stop with Ctrl+C).
5. Click a clip (or **▶ Play**) to hear it — the browser needs a first click to start audio.

**Using it:** launch clips and scenes in *Session View*; add sounds from the *Navegador* (browser) panel; open *Notas* to program a 16-step pattern; add effects in *Dispositivos*; try the mic in *Voz*; arrange in *Arrangement*; perform with *Pads*; **Guardar** saves in your browser and **Exportar** downloads a `.json`. Space = play/stop, Enter = next scene, Tab = switch Session/Arrangement.

**Other commands:** `npm run typecheck`, `npm run build` (output in `dist/`), `npm run preview`. The UI is in Spanish; translations and the items in the roadmap are welcome.

## Documentación

| Archivo | Para qué |
|---|---|
| **[AGENTS.md](AGENTS.md)** | **Contexto para IAs. Léelo antes de tocar el código.** |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decisiones arquitectónicas y su porqué |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Detalle de fases y tareas |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Diagramas y flujo de datos |

---

## Principios

1. **La UI nunca toca el motor directamente.** Todo pasa por la interfaz
   `DddEngine`. Es lo que permite empezar la interfaz antes de tener el motor.
2. **Sin ingeniería inversa de software propietario.** DDD se inspira en el
   flujo de trabajo de Ableton Live, no en su implementación.
3. **VST3 + CLAP + LV2. Nunca VST2.** VST2 está descatalogado desde 2022 y su
   SDK no tiene licencia open source.
4. **Audio en tiempo real siempre en Rust.** La Web Audio API es solo para el
   prototipo.
5. **AGPL-3.0-or-later.** Las mejoras vuelven a la comunidad.

---


## Contribuir · Contributing

¿Quieres ayudar? Revisa los issues marcados como [`good first issue`](https://github.com/deepmappingchiapasmx/doodoodaw/issues?q=is%3Aopen+label%3A%22good+first+issue%22), lee [CONTRIBUTING.md](CONTRIBUTING.md) y abre un Pull Request. Las preguntas e ideas van en [Discussions](https://github.com/deepmappingchiapasmx/doodoodaw/discussions). Este proyecto sigue el [Código de Conducta](CODE_OF_CONDUCT.md) (Contributor Covenant).

Want to help? Check the `good first issue` label, read CONTRIBUTING.md and open a Pull Request. Spanish and English are both welcome.

## Créditos · Credits

Creado por **Estanyol · Deep Mapping** — estudio de videomapping y arte audiovisual en San Cristóbal de las Casas, Chiapas, México.
🌐 [deepmapping-chiapas.mx](https://deepmapping-chiapas.mx) · ✉️ deepmapping.chiapas@gmail.com

## Licencia · License

**AGPL-3.0-or-later** — ver [LICENSE](LICENSE). Se eligió AGPL (decisión AD-005 en [docs/DECISIONS.md](docs/DECISIONS.md)) para que las mejoras vuelvan a la comunidad, también cuando DDD se use como servicio; es compatible con los SDK previstos (VST3 MIT, CLAP MIT, LV2 ISC).
