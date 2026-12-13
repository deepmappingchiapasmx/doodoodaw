# DooDooDaw (DDD) — Contexto para asistentes de IA

> **Lee este archivo COMPLETO antes de escribir una sola línea de código.**
> Este es el documento de continuidad del proyecto. Cualquier IA (o persona) que
> retome DDD debe empezar por aquí. Si algo aquí contradice lo que te piden en
> una conversación, gana este archivo. Si necesitas cambiar una decisión
> architectural, actualiza `docs/DECISIONS.md` en el mismo commit.

---

## 1. Identidad del proyecto

| Campo | Valor |
|---|---|
| Nombre | **DooDooDaw** |
| Abreviatura | **DDD** |
| Ruta raíz | `la carpeta del proyecto (raíz del repo)` |
| Versión | `0.1.0` |
| Fase actual | **Fase 2 en código (motor nativo Rust + cpal completo, listo para compilar). Siguiente: instalar Rust y ejecutar `tauri:build`** |
| Licencia | **AGPL-3.0-or-later** |
| Idioma del código | Inglés (nombres de tipos, funciones, variables) |
| Idioma de la interfaz | Español por defecto, con i18n preparado |

**Novedades desde la última sesión:**
- **Tauri 2 integrado:** `src-tauri/` con `Cargo.toml`, `tauri.conf.json` (instalador NSIS `.exe`), `main.rs`, `lib.rs` (todos los comandos IPC).
- **Motor nativo Rust completo:** `src-tauri/src/engine.rs` (NativeEngine), `synth.rs` (polifónico 4 osciladores + ADSR + filtro), `effects.rs` (12 efectos de insert), `mixer.rs` (sends/returns/grupos/master con limitador).
- **Puente TypeScript:** `src/core/engine/NativeEngineBridge.ts` implementa `DddEngine` sobre todos los comandos Tauri (render WAV, automatización, mute/solo, efectos).
- **Deshacer/rehacer:** `Project.undoHistory`, `ProjectSnapshot`, `SCHEMA_VERSION = 6`, botones ↶/↷ en TransportBar, atajos Ctrl+Z / Ctrl+Y.
- **Automatización en modelo:** `Project.automation`, `AutomationLane`, `AutomationPoint` con serialización.
- **Sends/returns/grupos:** `Project.returnTracks`, `Project.sends`, `Project.groups`, `Track.groupId`, `Track.outputTo`, `TrackMixer.sends`.
- **Documentación:** `FASE2_NATIVE_ENGINE.md` (guía completa de compilación e instalador).

**No confundir:** el proyecto se llama **DooDooDaw / DDD**. Nombres antiguos
como `DPStudio`, `DP Live` o `DPLive` están **obsoletos**. No los reintroduzcas.

---

## 2. Visión

**DooDooDaw es una estación de trabajo de audio digital (DAW) open source,
orientada a tres cosas que los DAW actuales hacen mal:**

1. **Directos y ejecuciones rápidas.** Lanzar material musical en segundos, sin
   fricción, con control físico (MIDI/pads) y sin menús.
2. **Producción con menos pasos.** Un mismo proyecto debe servir para componer,
   para repetir en directo y para postproducción, sin exportaciones intermedias
   ni formatos de conversión entre entornos.
3. **Postproducción integrada.** Render a disco, bounce de stems y export como
   acción de primera clase, no como un diálogo olvidado.

El flujo de trabajo y la interfaz **se inspiran en Ableton Live** porque es lo
que el usuario conoce y por lo que pide orientación. Eso es una referencia de
*experiencia de uso*, no una copia de implementación.

### 2.1 Qué NO es DDD

Esto es vinculante. No lo incumpleas aunque parezca más rápido hacerlo:

- **DDD no es un clon de Ableton Live.** No reimplementamos su código, su
  estructura interna ni sus algoritmos propriétaire.
- **DDD no usa ingeniería inversa de software propietario.** No se analizan
  binarios de Ableton ni de ningún competidor para derivar implementación.
  (El proyecto REA se evaluó al inicio y **se descartó**: el EULA de Ableton lo
  prohíbe y no aportaba nada al objetivo.)
- **DDD no soporta VST2.** Ver §4.3. Es una decisión legal *y* técnica.
- **DDD no copia assets, textos, nombres Commerciales ni código de terceros.**
  Todo lo que entra al repo debe tener licencia compatible con AGPL.

Si una tarea parece pedir cualquiera de estas cosas, **para y pregunta**.

---

## 3. Estado actual

**Fases 1 → 1.9 completadas.** Estado verificado: typecheck limpio, build
correcto, sin errores de consola. Lo que existe hoy:

- Scaffold Vite + React 19 + TypeScript estricto
- Modelo de datos de proyecto (`src/core/types.ts`), **esquema v4**
- **Interfaz `DddEngine` como frontera** entre UI y motor de audio
- Implementación de referencia: `WebAudioEngine` (motor de prototipo)
- **Session View**: pistas en columnas, escenas en filas, lanzador de escena a la derecha, ■ por pista (AD-012)
- **Arrangement View**: línea de tiempo con clips arrastrables y redimensionables. Tab alterna con Session
- **Pads View**: rejillas 4×4 / 4×8 / 8×8 / 4×16 para directo. Sigue siendo su propia vista porque ahí está REC
- **Navegador** a la izquierda (biblioteca) y **detalle** abajo (Notas, Dispositivos, Voz), siguiendo la pista elegida
- **Cadena de efectos**: 12 insertores por pista, con rack, bypass y reordenación
- **Secuenciador por pasos**: rejilla de 16 pasos de la pista elegida, sincronizada al transporte
- **Osciladores**: 4 osciladores, ADSR, filtro y FM simple, en el secuenciador (AD-011)
- **Arpegiador**: ascendente, descendente, ida y vuelta, aleatorio (1/1 a 1/8)
- **Pad de voz**: micrófono enrutado a una pista, con 8 presets de deformación
- **Biblioteca**: 40 voces sintéticas (percusión, bajos, teclas, pads/leads; incluye percusión latina, acid y stab Detroit)
- **Grabador de loops en vivo**: captura la salida y la asigna al primer pad
  libre, en una pista "Grabaciones"
- **Barra de escala y rejilla**: tónica, escala, octava, cuantización. Siempre visible. La rejilla también fija cuándo entran y salen los clips de Session
- **Importación de audio real** (WAV/MP3/FLAC/OGG) con decodificación y picos
- Reproducción de clips de audio reales, estirados al tempo del proyecto
- Guardado/carga en JSON + localStorage, con migración desde el esquema v1
- **Volumen master** global en la barra de transporte (0–200 %), guardado en el proyecto
- **Atajos de teclado**: Espacio (play/stop), Enter (siguiente escena), Tab (alternar vistas), Supr (borrar clip de Arrangement)
- **Autoguardado** en el navegador (~15 s tras la última edición)
- **Añadir pistas y escenas** desde la vista Session (botones «+ Pista» / «+ Escena»)
- **Eliminar pista** desde su cabecera (botón «×»), limpiando sus clips, arreglo y pads
- **Copiar clips entre pistas** arrastrando con Alt (duplica con id nueva)
- **Eliminar escena** desde su fila (botón «×»), desplazando las siguientes y limpiando referencias
- **Metrónomo** con acento en el primer tiempo de cada compás (botón «Metro» en el transporte)
- **Forma de onda** dentro de los clips de audio (los picos ya estaban calculados)
- **Medidor de nivel master** en la barra de transporte (se enciende en rojo cerca de saturar)
- **Renombrar escenas** (el nombre de cada escena es editable en su fila)
- **Quitar un clip** de una ranura de Session con la tecla Supr

**Cadena de efectos.** Cada pista tiene insertores. Las declaraciones están en
`src/core/audio/effects.ts` (datos) y los nodos se construyen allí mismo. La UI
(`src/ui/DeviceRack.tsx`) solo edita números.

### 3.3 El motor tiene su propia copia del proyecto

El motor lee `this.project`. Si editas el modelo en React y solo haces
`setProject`, **el motor no se entera** hasta el efecto de `App`, que llama
`syncProject`. Ese método copia ranuras, línea de tiempo y pistas nuevas sin
cortar el audio. El mixer y el secuenciador, además, se espejan con
`setTrackParam` y `setTrackSequencer`. Si añades algo que el motor lea del
proyecto y el efecto no lo cubre, **añade también su setter**, o quedará mudo
sin avisar.

**AD-008 es una limitación declarada, no un descuido:** el vocoder es un banco
de filtros, no un FFT. No lo vendas como vocoder de estudio.

### 3.0 Pendiente, en orden de prioridad

| # | Qué | Bloquea |
|---|---|---|
| 1 | **Instalar Rust** (https://rustup.rs/) y compilar el motor nativo | Requisito previo para todo lo de Fase 2+ |
| 2 | **Ejecutar `npm run tauri:build`** para generar el instalador `.exe` | Distribución de escritorio |
| 3 | **Verificar en navegador real** que el secuenciador va a tiempo y el pad de voz suena | El planificador de lookahead ya está en el código (AD-009). Falta escucharlo |
| 4 | **Afinar Osciladores de oído** (AD-011). El prototipo ya suena desde el secuenciador | Creación de sonido en el momento |
| 5 | **Voces por género**: Detroit, acid, percusión latina, bossa, salsa, merengue, jazz | Que la biblioteca encaje con lo que hace el usuario |
| 6 | **Warp markers**: marcadores de tiempo/frecuencia para sincronizar audio | Alineación de samples |
| 7 | **Editor de samples y espectro** | Postpro |
| 8 | **Alojar VST3 / CLAP** (jc303 para acid house, Surge XT, Dexed, OB-Xf, Stochas — todos GPL-3.0) | Ecosistema (Fase 3) |
| 9 | **APC Mini MK2** por Web MIDI (rejilla 8x8 mapeada a los pads, retroiluminación) | Directo (Fase 4) |
| 10 | **Render a disco / bounce de stems** | Postproducción (Fase 4) |
| 11 | **Automatización de parámetros** (grabar, editar, reproducir curvas) | Producción profesional (Fase 4) |

**Lo que NO existe todavía:** motor nativo compilado (Rust no instalado en esta máquina),
hosting de VST3/CLAP, MIDI por cable, editor de samples, warp markers, render a disco,
búsqueda de plugins instalados, grabación de audio multitrack.

### 3.0 bis Cómo retomar el trabajo

1. `npm install` (si hace falta) y `npm run dev`
2. Leer este archivo y `docs/DECISIONS.md`
3. `npm run typecheck` debe estar limpio antes de tocar nada
4. La historia de git es un único commit inicial: no hay historial útil todavía

### 3.2 Contenido y grabación

**Lo que suena hoy es sintetizado.** No hay ficheros de audio de terceros en el
repositorio, así que DDD no hereda licencias de sample libraries. Las voces
están en la tabla `VOICES` de `WebAudioEngine.ts` y se etiquetan en `types.ts`
(`VOICE_LABELS`, `VOICE_CATEGORY`).

Los WAV propios que genere el bot de Grok se dejan en `content/audio`
(AD-010). El motor todavía no los carga.

**El grabador de loops** funciona así:

```
REC (Pads) → engine.startRecording()
           → AudioWorklet 'ddd-recorder' acumula el bus master
REC otra vez → engine.stopRecording() → AudioAsset
            → placeRecordedLoop() en App.tsx
            → pista "Grabaciones" + primer pad libre
```

El worklet vive en `public/ddd-recorder.worklet.js` y se carga con
`audioWorklet.addModule()`. **No lo muevas a `src/`**: el navegador lo carga por
URL, no por el bundler. Si lo mueves, se rompe silenciosamente.

**Limitación conocida:** la captura usa `ctx.currentTime` para el contador y el
worklet para los muestras, así que la duración es correcta, pero **el audio
importado no sobrevive a recargar** (ver §3.1) y los loops grabados tampoco:
el `AudioBuffer` se pierde. Persistirlos en disco es trabajo pendiente.

> Lee `docs/ROADMAP.md` para el detalle por fase y lo que falta.

### 3.1 Conceptos del modelo añadidos en el esquema v2

Todos en `src/core/types.ts`:

| Concepto | Campo | Para qué |
|---|---|---|
| `AudioAsset` | `assets: Record<AssetId, AudioAsset>` | Audio importado |
| `ArrangementClip` | `arrangement: ArrangementClip[]` | Clip colocado en la línea de tiempo |
| `PadGrid` / `PadMapping` | `pads: PadGrid` | Banco de pads de directo |
| `ScaleSettings` | `scale: ScaleSettings` | Tónica, escala, octava, rejilla |
| `findClip()` | helper | Localiza un clip por id en cualquier vista |

**Regla importante sobre assets:** el `AudioBuffer` vive solo en memoria y **no
se serializa**. Al recargar un proyecto, los clips de audio no suenan hasta que
el usuario vuelva a cargar el archivo original. Es intencionado: meter audio
en megabytes dentro de un JSON no es aceptable. La resolución automática de
assets (planned, `FileSystemAccessHandle`) sigue pendiente.

---

## 4. Decisiones arquitectónicas (vinculantes)

Estas decisiones **no se revierten sin actualizar `docs/DECISIONS.md`**.
Formato completo de cada decisión en ese archivo; aquí el resumen operativo.

### 4.1 AD-001 — Separación UI / Motor estricta

```
┌──────────────────────────────────────────┐
│  UI  ·  React + TypeScript                │
│  Solo estado visual e interacción         │
│  NUNCA toca la Web Audio API directamente │
└───────────────────┬──────────────────────┘
                    │  interfaz DddEngine
                    │  (src/core/engine/Engine.ts)
┌───────────────────▼──────────────────────┐
│  Motor  ·  intercambiable                 │
│  Fase 1: WebAudioEngine (TypeScript)     │
│  Fase 3: NativeEngine (Rust vía Tauri)   │
└──────────────────────────────────────────┘
```

**Regla dura:** ningún componente de `src/ui/` importa nada de
`src/core/engine/`. La UI solo conoce la interfaz `DddEngine`.
Esto es lo que permite sustituir el motor sin reescribir la interfaz, y es la
razón por la que la Fase 1 se puede hacer antes de tener el motor nativo.

### 4.2 AD-002 — Stack tecnológico

| Capa | Tecnología | Versión | Razón |
|---|---|---|---|
| Interfaz | React | 19.3.x | Ecosistema, iteración visual rápida |
| Lenguaje UI | TypeScript | 5.9.x (modo `strict`) | Seguridad de tipos en un dominio complejo |
| Build | Vite | 8.3.x | Arranque instantáneo, HMR |
| Empaquetado desktop | Tauri | 2.x (Fase 2) | Binario pequeño, backend Rust |
| Motor nativo | Rust | estable (Fase 2) | Audio en tiempo real sin GC |
| Hosting VST3 | `crank` (Rust) | — | Aísla plugins en procesos separados |

**TypeScript está fijado en 5.9.x a propósito.** No subir a la rama 7.x sin
evaluar: es el compilador nativo nuevo y no se ha validado contra este toolchain.

**Dependencias:** mínimas y justificadas. Cada dependencia nueva debe justificarse
en el PR. Nada de librerías de UI pesadas (no Material UI, no Tailwind): el
look de DDD es propio y el CSS es propio (`src/styles/`).

### 4.3 AD-003 — Formatos de plugin: VST3 + CLAP + LV2. Nunca VST2.

| Formato | Licencia SDK | Decisión |
|---|---|---|
| **VST3** | MIT (desde SDK 3.8, oct 2025) | **Soportar** — es el estándar de facto |
| **CLAP** | MIT | **Soportar** — sucesor de VST2, mucho más simple |
| **LV2** | ISC | Soportar (especificación abierta) |
| **VST2** | *No distribuida* | **PROHIBIDO** |
| AAX | Propietario | Fuera de alcance |
| AU | Propietario (solo macOS) | Fuera de alcance en v1 |

**Por qué está prohibido VST2:**
1. El SDK de VST2 **no está incluido** en la licencia MIT del SDK de VST3.
2. Steinberg lo **descatalogó en marzo de 2022** y ya no lo distribuye.
3. Ableton, Logic, Cubase, Reaper y FL Studio lo están abandonando.
4. No es viable para un proyecto open source nuevo.

Si alguien pide VST2, la respuesta es no, y la razón es §2.1 + esta tabla.

### 4.4 AD-004 — Audio en tiempo real siempre en Rust

Web Audio API sirve **solo** para el prototipo de Fase 1 y para previsualización.
El motor de producción (Fase 2+) es Rust con `cpal`. Nunca se promete
latencia baja con la Web Audio API: tiene jitter de varios milisegundos y
depende del hilo principal. La interfaz `DddEngine` es lo que hace posible
esta transición sin reescribir nada.

### 4.5 AD-005 — Licencia AGPL-3.0-or-later

Elegida porque es compatible con los SDK que DDD necesita consumir
y garantiza que las mejoras vuelvan a la comunidad. Si el proyecto cambia de
licencia, hay que revisar VST3/CLAP/JUCE antes, no después.

---

## 5. Convenciones de código

### 5.1 Estructura de carpetas

```
src/
  core/                  Modelo y lógica. Sin JSX.
    types.ts             Modelo de datos del proyecto (fuente de verdad)
    engine/              Frontera UI <-> Motor
      Engine.ts          Interfaz DddEngine  <- IMPORTANTE, léelo primero
      WebAudioEngine.ts  Implementación Fase 1
    project/
      serialization.ts   Guardado/carga JSON
  ui/                    Componentes React. Sin acceso directo al motor.
    TransportBar.tsx
    SessionView.tsx
    TrackHeader.tsx
    ClipSlot.tsx
    SceneBar.tsx
  styles/
    global.css           Tokens de diseño + estilos base
```

### 5.2 Reglas

1. **TypeScript estricto, siempre.** `strict`, `noUnusedLocals`,
   `noUnusedParameters` y `noUncheckedIndexedAccess` están activos. No los
   relajes para que compile.
2. **La UI no conoce el motor.** Solo la interfaz `DddEngine`. Si un componente
   necesita un método que no está en la interfaz, se **añade a la interfaz**,
   no se hace un `import` del motor.
3. **Los datos de verdad viven en `core/types.ts`.** Si añades un campo al
   proyecto, actualiza ahí, y actualiza la versión del esquema.
4. **Formato de transporte musical en beats y samples**, nunca en segundos, en
   la capa de modelo. El BPM es del proyecto; el sample rate es del host.
5. **Los identificadores son UUID v4**, nunca índices de array. El orden lo
  fija el usuario.
6. **Nada de lógica de audio en componentes React.** Los componentes pintan y
   despachan; el motor calcula.
7. **Comentarios en inglés**, salvo que expliquen una decisión de producto.

### 5.3 Rendimiento

El audio nunca debe depender del hilo de React. Los medidores (meters) se
actualizan por suscripción a eventos del motor, nunca por `setState` a 60 Hz
sobre el árbol completo. Si añades un medidor, usa el mecanismo de eventos.

---

## 6. Roadmap

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Validación del flujo de trabajo con el usuario | Hecho |
| **1** | **Session View, clips, escenas, mixer, persistencia** | **En curso** |
| 2 | Motor nativo Rust + Tauri, baja latencia, grabación | Pendiente |
| 3 | Hosting VST3 / CLAP / LV2 | Pendiente |
| 4 | MIDI real, MIDI Map, Arrangement View, render y stems | Pendiente |
| 5 | Publicación open source, comunidad | Pendiente |

Detalle en `docs/ROADMAP.md`.

---

## 7. Cómo trabajar aquí (instrucciones para la IA)

### Antes de empezar

1. **Lee este archivo entero.** Luego `docs/DECISIONS.md`.
2. Ejecuta `npm run typecheck`. Debe estar limpio **antes** de tocar nada.
3. `npm run dev` y comprueba que la app arranca.

### Durante

4. Trabaja en **incrementos pequeños y verificables**. Un cambio, compila,
   se ve en pantalla, se da por bueno.
5. **No refactorices de paso.** Si un cambio grande es necesario, sepáralo.
6. Si rompes una decisión de §4, para y pregunta. No lo hagas "porque es mejor".
7. Si algo no está claro en este documento, **pregúntalo**. No lo inventes.
   La ambigüedad aquí cuesta días.

### Antes de terminar

8. `npm run typecheck` limpio.
9. `npm run build` correcto.
10. Actualiza §3 (Estado actual) y `docs/ROADMAP.md` si cambió el alcance.
11. Si tomaste una decisión arquitectónica, añádela a `docs/DECISIONS.md`.

### Qué hacer ante peticiones que violan §2.1

Si te piden clonar Ableton, extraer código propietario, ingeniería inversa de
un competidor o soportar VST2: **explica por qué no (§2.1 y §4.3) y ofrece la
alternativa legal**. No lo ejecutes y no lo rodees.

---

## 8. Persona con la que trabajas

No programa. Sigue instrucciones técnicas paso a paso con detalle.

**Cómo colaborar con esta persona:**

- Explica **qué vas a hacer y por qué** antes de hacerlo, en lenguaje claro.
- Si das por hecho un comando, **dilo** (qué ejecutar, dónde, qué esperar ver).
- Si algo no compila, **diagnostica tú** el error antes de pedirle nada. Pídele
  cosas concretas, no "hay un error".
- Si una decisión es reversible y obvia, **decídela tú y dilo**. No gastes
  su tiempo en decisiones técnicas menores.
- Las decisiones de **producto** (cómo se comporta, cómo se ve, qué atajos) le
  corresponden a él. Pregunta en esos casos.
- Si una tarea es más grande de lo que parece, **dilo antes** de empezar, con
  una estimación honesta.

---

## 9. Recursos externos

- **Web Audio API** — https://developer.mozilla.org/docs/Web/API/Web_Audio_API
- **VST 3 SDK (MIT)** — https://github.com/steinbergmedia/vst3sdk
- **CLAP** — https://clevertap.github.io/clap/
- **LV2** — https://lv2plug.in/
- **`crank` (hosting VST3 en Rust)** — https://github.com/earendil-works/crank
- **`cpal` (audio multiplataforma)** — https://docs.rs/cpal/
- **Tauri 2** — https://tauri.app/
- **Ableton LOM / Remote Script API** — solo como referencia de *conceptos*
  de domain model. Es API pública y documentada; consultarla es legítimo.

**Nota sobre Ableton:** la API LOM es pública y documentada por Ableton, y
consultarla está permitido. Lo que **no** se hace es desensamblar sus binarios
para derivar implementación. Mantén esa línea clara.

---

*Última actualización: Fase 1.12 (composición de la sesión, AD-012). Actualiza este documento cada vez
que cambie el estado, no solo al terminar una fase.*