# DooDooDaw — Fase 2: Motor Nativo (Rust + cpal)

> Estado: **Código completo, listo para compilar**
> Requisito: Instalar [Rust](https://rustup.rs/) (toolchain estable)

---

## 1. Qué se implementó

El motor nativo de audio en Rust reemplaza al prototipo Web Audio API, proporcionando:
- **Baja latencia real** mediante `cpal` (WASAPI en Windows, CoreAudio en macOS, ALSA en Linux)
- **Sintetizador polifónico** con 4 osciladores, envolventes ADSR y filtros
- **Mezclador profesional** con volumen, pan, mute/solo/arm, sends/returns, grupos y bus master con limitador
- **12 efectos de insert** (EQ, filtro, compresor, distorsión, bitcrusher, chorus, phaser, tremolo, delay, reverb, voice, vocoder)
- **Planificador de lookahead** (100 ms de anticipación, 25 ms de despertador)
- **Render a WAV offline** (44.1 kHz, 16-bit PCM estéreo)
- **Automatización de parámetros** por carril
- **Metrónomo** con acento en el downbeat

---

## 2. Estructura del código Rust (`src-tauri/src/`)

```
src-tauri/src/
├── main.rs           # Punto de entrada Tauri + gestor de comandos IPC
├── lib.rs            # Todos los comandos Tauri (cmd_*) y gestión del motor
├── engine.rs         # NativeEngine principal: ciclo de vida, transporte, clips, render WAV
├── synth.rs          # Sintetizador polifónico: osciladores, ADSR, filtros, notas activas
├── effects.rs        # 12 efectos de insert con procesamiento estéreo
└── mixer.rs          # Mezclador: pistas, returns, grupos, bus master con limitador
```

### `engine.rs` — NativeEngine
- `init()` — Inicializa el dispositivo de salida de audio vía `cpal` y arranca el stream de callback
- `load_project()` — Parsea el proyecto JSON y construye el mezclador con pistas, efectos, sends y return tracks
- `play(scene)` / `stop()` — Control de transporte con anclaje de tempo
- `launch_clip(trackId, slotIndex)` — Dispara un clip de sesión (sintetizador, oscilador, audio o MIDI)
- `set_track_param(trackId, param, value)` — Volumen, pan de una pista
- `set_master_volume(value)` — Ganancia del bus master
- `add_effect/remove_effect/set_effect_param/set_effect_enabled` — Gestión de la cadena de insert
- `set_track_mute/solo` — Silencio y solo por pista
- `set_metronome(enabled)` — Clic de metrónomo
- `set_automation_lane/remove_automation_lane` — Carril de automatización de parámetros
- `render_to_wav()` — Render offline a WAV PCM 16-bit

### `synth.rs` — Sintetizador
- `Oscillator` — Osilador con fase acumulativa (seno, triángulo, sierra, cuadrada)
- `Envelope` — Involucra ADSR completa
- `LowpassFilter` — Filtro pasa-bajo de un polo
- `OscPatch` / `InstrumentVoice` — Parche de hasta 4 osciladores con FM, filtro y envolvente
- `ActiveNote` / `PolySynth` — Polifonía con robo de voces (máx. 64)

### `effects.rs` — Efectos de insert
- 12 tipos: EQ3, filtro, compresor, distorsión, bitcrusher, chorus, phaser, tremolo, delay, reverb, voice, vocoder
- Cada efecto con sus propios parámetros y estado de procesamiento
- Procesamiento estéreo frame por frame

### `mixer.rs` — Mezclador
- `Track` — Pista con cadena de efectos, mezclador y routing de salida
- `TrackGroup` — Carpeta/grupo de pistas con mezclador compartido
- `MasterBus` — Bus master con efectos y limitador de techo (ceiling)
- `SendRouting` — Envíos pre-fader de pista a return track
- `render_stereo()` — Mezcla final de todas las pistas al bus master

---

## 3. Comandos Tauri (IPC frontend → Rust)

| Comando | Parámetros | Retorno | Descripción |
|---------|-----------|---------|-------------|
| `cmd_init` | — | `void` | Inicializa el dispositivo de audio |
| `cmd_load_project` | `project: JSON` | `void` | Carga proyecto en el motor nativo |
| `cmd_play` | `scene?: u32` | `void` | Inicia reproducción |
| `cmd_stop` | — | `void` | Detiene todo |
| `cmd_launch_clip` | `trackId, slotIndex` | `void` | Dispara clip de sesión |
| `cmd_stop_clip` | `trackId, slotIndex` | `void` | Detiene clip de sesión |
| `cmd_set_track_param` | `trackId, param, value` | `void` | Volumen/pan de pista |
| `cmd_set_master_volume` | `value` | `void` | Ganancia master |
| `cmd_add_effect` | `trackId, type` | `String (id)` | Añade efecto a pista |
| `cmd_remove_effect` | `trackId, effectId` | `void` | Quita efecto |
| `cmd_set_effect_param` | `trackId, effectId, paramId, value` | `void` | Cambia parámetro de efecto |
| `cmd_set_effect_enabled` | `trackId, effectId, enabled` | `void` | Activa/desactiva efecto |
| `cmd_set_track_mute` | `trackId, muted` | `void` | Mute de pista |
| `cmd_set_track_solo` | `trackId, solo` | `void` | Solo de pista |
| `cmd_toggle_metronome` | `enabled` | `void` | Metrónomo on/off |
| `cmd_set_automation_lane` | `trackId, deviceId, paramId, points` | `void` | Carril de automatización |
| `cmd_remove_automation_lane` | `laneId` | `void` | Elimina carril de automatización |
| `cmd_render_to_wav` | — | `Option<[bytes, sampleRate]>` | Render offline a WAV |

---

## 4. Puente TypeScript (`src/core/engine/NativeEngineBridge.ts`)

Implementa la interfaz `DddEngine` frente al motor Rust vía `invoke()` de Tauri. La UI (`src/ui/`) no cambia: depende solo de `DddEngine`.

En `src/App.tsx`, el motor se selecciona automáticamente:
- Si `window.__TAURI__` existe → `NativeEngineBridge` (Rust nativo)
- Si no → `WebAudioEngine` (prototipo Web Audio)

---

## 5. Cómo compilar el instalador (.exe)

### Paso 1: Instalar Rust
Descargar e instalar desde https://rustup.rs/ . Durante la instalación, marcar "Add Rust to PATH".

Verificar instalación:
```powershell
cargo --version
rustc --version
```

### Paso 2: Instalar dependencias del proyecto
```powershell
cd doodoodaw
npm install
```

### Paso 3: Construir el frontend
```powershell
npm run build
```

### Paso 4: Compilar Rust y empaquetar
```powershell
npm run tauri:build
```

Resultado en Windows:
```
src-tauri/target/release/bundle/nsis/DooDooDaw-Setup-0.1.0.exe
```

### Paso 5: Probar el instalador
Ejecutar el `.exe`, seguir el asistente (idioma español/inglés, menú Inicio, acceso directo en escritorio).

---

## 6. Comandos útiles

| Comando | Qué hace |
|---------|----------|
| `npm run dev` | Frontend en modo desarrollo (puerto 5173) |
| `npm run tauri:dev` | Frontend + backend Rust en desarrollo |
| `npm run build` | Build de producción en `dist/` |
| `npm run tauri:build` | Compila Rust y genera instalador |
| `npm run typecheck` | Verifica TypeScript estricto |

---

## 7. Próximos pasos (Fase 3 y 4)

### Fase 3 — Hosting VST3 / CLAP / LV2
- Integrar `crank` (Rust) para aislamiento por proceso de plugins
- Escaneo de plugins instalados en el sistema
- Interfaz de plugin embebida en la ventana

### Fase 4 — MIDI real, automatización, render y stems
- Entrada/salida MIDI vía `midir` (Rust)
- MIDI Map visual con modo de aprendizaje
- Automatización de parámetros grabada y reproducida
- Render a disco offline más rápido que real-time
- Bounce de stems por pista

### Fase 5 — Publicación
- Repositorio público open source (AGPL-3.0-or-later)
- Build reproducible
- Guía de contribución

---

## 8. Licencia

**AGPL-3.0-or-later**. Las mejoras al motor Rust o al instalador deben devolverse a la comunidad bajo la misma licencia.
