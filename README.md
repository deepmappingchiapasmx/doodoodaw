# DooDooDaw (DDD)

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE) ![React 19](https://img.shields.io/badge/React-19-61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6) [![CI](https://github.com/deepmappingchiapasmx/doodoodaw/actions/workflows/ci.yml/badge.svg)](https://github.com/deepmappingchiapasmx/doodoodaw/actions/workflows/ci.yml)

*English summary below.*
**DAW open source para directos, producción rápida y postproducción.**

> Un DAW con el flujo de trabajo de Ableton Live, pensado para que un mismo
> proyecto sirva para componer, repetir en directo y postproducir.

---

## Estado

**Fase 1 — Interfaz Session View.** Prototipo funcional, motor de audio
simulado vía Web Audio API.

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Validación del flujo de trabajo | Hecho |
| **1** | **Session View, clips, escenas, mixer, persistencia** | **En curso** |
| 2 | Motor nativo (Rust + Tauri), baja latencia, grabación | Pendiente |
| 3 | Hosting VST3 / CLAP / LV2 | Pendiente |
| 4 | MIDI real, MIDI Map, Arrangement View, render y stems | Pendiente |
| 5 | Publicación open source | **Hecho (código publicado; sin release estable)** |

---

## Requisitos

- **Node.js 22.19+**, **24.11+** o **26+** (probado con 24.19)
- npm

## Puesta en marcha

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`.

## Otros comandos

```bash
npm run typecheck   # TypeScript estricto, sin emitir
npm run build       # typecheck + build de producción en dist/
npm run preview     # sirve el build de producción
```

---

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


## English summary

**DooDooDaw (DDD)** is an open-source DAW (digital audio workstation) for live performance, fast production and post-production, with a clip-launching workflow inspired by Ableton Live's *Session View* (inspired by the workflow, not a copy of its implementation). The current prototype runs in the browser (React 19 + TypeScript + Web Audio API) and includes Session, Arrangement and Pads views, a step sequencer, voice recording, scales, an audio library and project persistence. The roadmap moves real-time audio to **Rust + Tauri** (`cpal`) and adds **VST3 / CLAP / LV2** plugin hosting and MIDI mapping (e.g. APC Mini MK2).

```bash
npm install && npm run dev     # http://localhost:5173
npm run typecheck && npm run build
```

Contributors who know Web Audio, React, Rust/Tauri or plugin hosting are very welcome — see [docs/ROADMAP.md](docs/ROADMAP.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the `good first issue` label.

## Contribuir · Contributing

¿Quieres ayudar? Revisa los issues marcados como [`good first issue`](https://github.com/deepmappingchiapasmx/doodoodaw/issues?q=is%3Aopen+label%3A%22good+first+issue%22), lee [CONTRIBUTING.md](CONTRIBUTING.md) y abre un Pull Request. Las preguntas e ideas van en [Discussions](https://github.com/deepmappingchiapasmx/doodoodaw/discussions). Este proyecto sigue el [Código de Conducta](CODE_OF_CONDUCT.md) (Contributor Covenant).

Want to help? Check the `good first issue` label, read CONTRIBUTING.md and open a Pull Request. Spanish and English are both welcome.

## Créditos · Credits

Creado por **Estanyol · Deep Mapping** — estudio de videomapping y arte audiovisual en San Cristóbal de las Casas, Chiapas, México.
🌐 [deepmapping-chiapas.mx](https://deepmapping-chiapas.mx) · ✉️ deepmapping.chiapas@gmail.com

## Licencia · License

**AGPL-3.0-or-later** — ver [LICENSE](LICENSE). Se eligió AGPL (decisión AD-005 en [docs/DECISIONS.md](docs/DECISIONS.md)) para que las mejoras vuelvan a la comunidad, también cuando DDD se use como servicio; es compatible con los SDK previstos (VST3 MIT, CLAP MIT, LV2 ISC).
