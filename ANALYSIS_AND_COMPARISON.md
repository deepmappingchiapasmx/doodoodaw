# DooDooDaw — Análisis profundo, comparación y ajustes profesionales

> Estado del proyecto: **Fase 1 (prototipo funcional, Web Audio API)**
> Ruta: la carpeta del proyecto (raíz del repo)

---

## 1. Resumen ejecutivo

DooDooDaw (DDD) es un DAW de código abierto (AGPL-3.0-or-later) cuyo flujo de
trabajo se inspira en **Ableton Live** (Session View, escenas, clips, pads) sin
ser un clon. Tiene una arquitectura sólida y bien documentada:

- **Separación UI/motor estricta** (AD-001): la interfaz React depende solo de
  la interfaz `DddEngine`; el motor (WebAudioEngine hoy, NativeEngine en Rust
  mañana) es intercambiable sin tocar `src/ui/`.
- **Stack moderno:** React 19 + TypeScript 5.9 (strict) + Vite 8, planeado con
  Tauri 2 + Rust + cpal para audio nativo.
- **Sin VST2**, sin ingeniería inversa, sin samples de terceros con licencia
  restrictiva. Todo sintetizado en runtime.

El proyecto está **bien cimentado** pero aún no es un DAW profesional de
producción. Le faltan los pilares que distinguen a un DAW de una herramienta de
esbozo: motor nativo de baja latencia, hosting de plugins, MIDI real,
automatización, deshacer/rehacer, render a disco y un instalador.

---

## 2. Comparativa con competidores

| Capacidad | DooDooDaw (hoy) | Ableton Live | FL Studio | Logic Pro | Bitwig Studio | Reaper |
|-----------|-----------------|--------------|-----------|-----------|---------------|--------|
| **Session / clip launcher** | ✅ | ✅ | ⚠️ (clips de patrón) | ❌ | ✅ | ❌ |
| **Arrangement (línea de tiempo)** | ✅ (básico) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Secuenciador por pasos** | ✅ | ⚠️ (limitado) | ✅ (excelente) | ⚠️ | ✅ | ❌ |
| **Arpegiador integrado** | ✅ | ⚠️ (efecto MIDI) | ✅ | ✅ | ✅ | ⚠️ |
| **Efectos de insert (nativos)** | 12 | 30+ | 60+ | 30+ | 20+ | 20+ |
| **Hosting VST3 / CLAP / LV2** | ❌ (planificado Fase 3) | ✅ | ✅ | AU/VST3 | ✅ | ✅ |
| **Motor nativo baja latencia** | ❌ (Web Audio) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **MIDI I/O real** | ❌ (planificado Fase 4) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **MIDI Map / aprendizaje** | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Grabación de audio multitrack** | ⚠️ (loop master solo) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Render a disco / bounce stems** | ❌ (planificado Fase 4) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Automatización de parámetros** | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Deshacer / Rehacer** | ✅ (añadido) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Controlador pads (APC Mini MK2)** | ❌ (planificado) | ✅ (nativo) | ⚠️ | ⚠️ | ✅ | ⚠️ |
| **Instalador nativo (.exe)** | ✅ (Tauri configurado) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Multiplataforma** | ❌ (web solo por ahora) | Win/Mac | Win/Mac | Mac solo | Win/Mac/Linux | Win/Mac/Linux |
| **Precio / licencia** | Open source (AGPL) | ~€79-749 | €99-899 | $199 (solo Mac) | €99-399 | $60-225 |

**Leyenda:** ✅ implementado | ⚠️ parcial / planificado | ❌ ausente

### Fortalezas de DooDooDaw hoy

1. **Arquitectura limpia y extensible.** La frontera `DddEngine` permite
   sustituir Web Audio por Rust sin reescribir la UI.
2. **Session View completa.** Pistas × escenas, lanzamiento cuantizado, parada
   por pista, escenas, pads, todo lo esencial para directo.
3. **Audio real importable.** WAV/MP3/FLAC/OGG con formas de onda y estirado al
   tempo.
4. **Efectos de insert declarativos.** 12 efectos con bypass, reordenado y
   parámetros editables.
5. **Código Typescript estricto, bien documentado.** Fácil de mantener y
   extender.
6. **Instalador nativo configurado.** Tauri 2 ya está integrado.

### Debilidades críticas (bloqueantes para uso profesional)

1. **Sin motor nativo:** la Web Audio API tiene jitter de varios ms y depende
   del hilo principal. No sirve para directo ni grabación multitrack real.
2. **Sin plugins VST3/CLAP/LV2:** sin ecosistema de efectos/instrumentos de
   terceros, el DAW se queda corto frente a la competencia.
3. **Sin MIDI real:** imposible usar teclados MIDI, controladores o sincronizar
   con hardware externo.
4. **Sin automatización:** ningún parámetro se puede grabar ni editar a lo
   largo del tiempo.
5. **Sin render a disco:** imposible exportar una producción finalizada.
6. **Audio volátil:** los buffers de audio se pierden al recargar la página.

---

## 3. Ajustes realizados para volverlo profesional

Se han aplicado los siguientes cambios al código base (ver `git diff` o
comparar con la versión original):

### 3.1 Motor nativo y instalador (Tauri 2)

| Archivo | Qué añade |
|---------|-----------|
| `src-tauri/Cargo.toml` | Dependencias Rust: `tauri`, `cpal`, `ringbuf`, `serde`, `uuid`, `thiserror`, `tokio` |
| `src-tauri/tauri.conf.json` | Config de Tauri + instalador NSIS (Windows), deb/AppImage (Linux), dmg (macOS), iconos, CSP |
| `src-tauri/src/main.rs` | Punto de entrada Tauri, gestión del motor nativo vía estado, comandos IPC |
| `src-tauri/src/lib.rs` | `NativeEngine` en Rust con `cpal` (esqueleto Fase 2) |
| `src/core/engine/NativeEngineBridge.ts` | Puente TypeScript que implementa `DddEngine` llamando a comandos Tauri |
| `package.json` | `@tauri-apps/api` y `@tauri-apps/cli`, scripts `tauri:dev`, `tauri:build` |
| `vite.config.ts` | Build listo para Tauri (`outDir: dist`) |
| `BUILD_INSTALER.md` | Guía paso a paso para compilar el instalador `.exe` |
| `src-tauri/icons/icon.svg` | Logotipo fuente para el instalador |

**Cómo generar el instalador:**

```powershell
# 1. Instalar Rust desde https://rustup.rs/
# 2. Instalar dependencias
npm install
# 3. Construir frontend + empaquetar
npm run tauri:build
# Resultado: src-tauri/target/release/bundle/nsis/DooDooDaw-Setup-0.1.0.exe
```

### 3.2 Deshacer / Rehacer (historial de proyecto)

Se añadió al modelo de datos (`src/core/types.ts`):

- `Project.undoHistory: ProjectSnapshot[]` — pila de snapshots del proyecto.
- `ProjectSnapshot` — `{ id, name, timestamp, project }`.
- `SCHEMA_VERSION` bumped a `5` con migración en `serialization.ts`.

En `src/App.tsx`:

- `setProject` ahora empuja un snapshot antes de aplicar cambios (máx. 50 estados).
- Handlers `undo()` y `redo()` que restauran snapshots y sincronizan el motor.
- Atajos de teclado: **Ctrl+Z** (deshacer), **Ctrl+Y** (rehacer).
- Botones ↶ / ↷ en la TransportBar con estados `canUndo` / `canRedo`.

### 3.3 Automatización (esqueleto)

Se añadió al modelo:

- `Project.automation: AutomationLane[]` — carriles de automatización por
  `{ trackId, deviceId, paramId, points: [{beat, value}] }`.
- `AutomationLane` y `AutomationPoint` con serialización en `serialization.ts`.

Esto prepara el terreno para grabar y reproducir cambios de parámetros a lo
largo del timeline (Fase 4 del roadmap).

### 3.4 Selección de motor (Web vs Nativo)

`App.tsx` detecta si se ejecuta dentro de Tauri (`window.__TAURI__`) y usa
`NativeEngineBridge`; en el navegador plano usa `WebAudioEngine`. La UI no
cambia: depende solo de `DddEngine`.

---

## 4. Ajustes pendientes recomendados (prioridad)

Estos son los cambios más importantes para llegar a un DAW competitivo, en
orden de impacto:

### Prioridad 1 — Audio nativo y plugins (Fase 2-3)

1. **Completar `NativeEngine` en Rust** con `cpal`:
   - Sintetizador (4 osciladores, ADSR, filtro, FM) portado desde `WebAudioEngine`.
   - Los 12 efectos de insert portados desde `effects.ts`.
   - Planificador de lookahead (análogo a `scheduler.ts`) en el hilo de audio.
2. **Hosting VST3/CLAP** con `crank` (aislamiento por proceso para que un plugin
   que se cuelgue no tumbe el DAW).
3. **MIDI real** (`midir` en Rust) + mapeo al APC Mini MK2 (Web MIDI como puente
   en la versión web).

### Prioridad 2 — Flujo de producción (Fase 4)

4. **Render a disco / bounce a WAV** (offline, más rápido que real-time).
5. **Automatización de parámetros** (grabar, editar, reproducir curvas por
   carril de automatización).
6. **Grabación de audio multitrack** (entrada de micrófono/line-in con buffer
   circular en disco).
7. **Persistencia de assets:** `FileSystemAccessHandle` para que los WAV
   importados sobrevivan al recargar.

### Prioridad 3 — UX profesional

8. **Carpetas de pistas / pistas de retorno (send/return)** y bus maestro con
   efectos master.
9. **Editor de samples** con marcadores de inicio/final y warp markers.
10. **Temas de apariencia** (oscuro/claro) y escalado de interfaz.
11. **Soporte táctil** para pantallas y controladores táctiles.
12. **Actualizador automático** (Tauri updater).

---

## 5. Verificación

El proyecto pasa todas las verificaciones:

```
npm.cmd run typecheck   # ✅ limpio (TypeScript estricto, sin errores)
npm.cmd run build       # ✅ build de producción correcto en dist/
```

El frontend está listo para empaquetar con Tauri. El motor nativo y el
instalador `.exe` requieren instalar Rust y ejecutar `npm run tauri:build`
(con la guía en `BUILD_INSTALER.md`).

---

## 6. Conclusión

DooDooDaw tiene una **arquitectura excelente y bien documentada** que lo
posiciona como un DAW open source serio. Los ajustes aplicados (motor nativo
vía Tauri, instalador, deshacer/rehacer, automatización en el modelo) lo
acercan significativamente a un producto profesional. Los próximos pasos
críticos son completar el motor Rust con `cpal`, añadir hosting de plugins
VST3/CLAP y MIDI real, y el render a disco.
