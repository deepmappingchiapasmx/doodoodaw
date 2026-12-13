# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). El proyecto aún no tiene versiones estables (0.1.0 en desarrollo).

## [Sin publicar] — 2026-12-13

### Añadido
- **Motor nativo en Rust** en `src-tauri/`: `engine.rs` (NativeEngine con `cpal`, transporte, clips, render a WAV 44.1 kHz/16-bit), `synth.rs` (sintetizador polifónico de 4 osciladores, ADSR y filtro), `effects.rs` (12 efectos de insert), `mixer.rs` (sends, returns, grupos y bus master con limitador) y `lib.rs` (comandos IPC de Tauri).
- **Tauri 2**: `src-tauri/tauri.conf.json` con instalador NSIS (español/inglés) y scripts `tauri`, `tauri:dev`, `tauri:build` y `tauri:info`.
- **Puente TypeScript** `NativeEngineBridge.ts` que implementa `DddEngine` sobre los comandos de Tauri.
- **Deshacer/rehacer** (Ctrl+Z / Ctrl+Y y botones ↶/↷ en la barra de transporte).
- Modelo de proyecto con **automatización**, **sends/returns** y **grupos** (esquema versión 6).
- Documentación: [BUILD_INSTALER.md](BUILD_INSTALER.md), [FASE2_NATIVE_ENGINE.md](FASE2_NATIVE_ENGINE.md) y [ANALYSIS_AND_COMPARISON.md](ANALYSIS_AND_COMPARISON.md).

### Cambiado
- Ajustes en el motor Web Audio, efectos, serialización, proyecto de ejemplo, transporte, clips y estilos para el nuevo modelo.
- [README.md](README.md), [AGENTS.md](AGENTS.md) y [docs/ROADMAP.md](docs/ROADMAP.md) actualizados al estado actual.

### Pendiente
- Compilar y probar el motor nativo y el instalador en una máquina con Rust; generar los íconos de `src-tauri/icons/`.

## Publicación inicial
- Código publicado como proyecto open source (AGPL-3.0-or-later), con guía de instalación paso a paso y capturas.
