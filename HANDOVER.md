# DooDooDaw (DDD) — Documento de traspaso para otro programador

> Copia y pega este archivo completo (desde la línea 1) como prompt inicial
> de la otra sesión. Está escrito para que alguien que **nunca ha visto el
> proyecto** pueda continuar sin preguntar nada.
>
> Última actualización: 16 de octubre de 2026.

---

## 1. Qué es este software

**DooDooDaw (DDD)** es una **estación de trabajo de audio digital (DAW) de código
abierto**, en fase de prototipo. Todavía **no** es un producto: es un
prototipo funcional con la arquitectura pensada para poder convertirse en uno.

**Ruta del proyecto:** `la carpeta del proyecto (raíz del repo)`
**Licencia:** AGPL-3.0-or-later
**Repositorio:** Git, rama `main`, un commit inicial (`a263d85`)

El flujo de trabajo y la interfaz **se inspiran en Ableton Live** porque el
usuario lo conoce y por eso pide orientación. Es una referencia de *experiencia
de uso*, **no** una copia de implementación.

---

## 2. Qué queremos hacer con él

Tres objetivos, en orden de importancia real:

1. **Directos y ejecuciones rápidas.** Lanzar material musical en segundos, sin
   menús, controlado con pads o MIDI.
2. **Producción con menos pasos.** Un mismo proyecto debe servir para componer,
   repetir en directo y postproducir, sin exportar a formatos intermedios.
3. **Postproducción integrada.** Render a disco, bounce de stems y exportación
   como acción de primera clase.

**Música que hace el usuario:** electrónica (house, acid house, Detroit house,
drum and bass) y además jazz, percusión latina, salsa, merengue y bossa nova.
Tiene un **APC Mini MK2** (controlador de 64 pads con LED RGB) que quiere usar
como controlador principal.

---

## 3. Cómo se ejecuta

```bash
cd doodoodaw
npm install        # Node 22.19+ / 24.11+ / 26+. Probado con 24.19
npm run dev        # http://localhost:5173
npm run typecheck  # debe salir limpio antes de tocar nada
npm run build      # typecheck + build de producción
```

**Antes de hacer nada, lee `AGENTS.md` y `docs/DECISIONS.md`.** Ahí está el
contexto completo. Este documento es el resumen.

---

## 4. Arquitectura — y lo que NO hay que tocar sin motivo

### 4.1 La regla que sostiene todo el proyecto

```
Interfaz React  ──depende──▶  interfaz DddEngine  ◀──implementa──  WebAudioEngine
                                                          └──implementa──  NativeEngine (Rust, pendiente)
```

**Ningún componente de `src/ui/` importa nada de `src/core/engine/`.** La UI
solo conoce la interfaz `DddEngine`, definida en
`src/core/engine/Engine.ts`. Si un componente necesita un método que no está en
la interfaz, **se añade a la interfaz**, no se importa el motor.

Esto es lo que permite tener toda la interfaz terminada antes de que exista el
motor nativo. Si alguien lo rompe, la Fase 2 entera hay que reescribirla.

### 4.2 Stack

| Capa | Tecnología | Por qué |
|---|---|---|
| Interfaz | React 19 + TypeScript 5.9 estricto | Ecosistema, iteración visual rápida |
| Build | Vite 8 | Arranque instantáneo |
| Motor (prototipo) | Web Audio API | Solo para validar la UI y el flujo |
| Motor (producción) | **Rust + cpal + Tauri 2 — pendiente** | Audio en tiempo real sin GC |

**TypeScript está fijado en 5.9.x a propósito.** La rama 7.x es el compilador
nativo nuevo y no está validado contra este toolchain.

**Sin framework de UI.** Ni Tailwind, ni Material. El aspecto es propio y está
en `src/styles/global.css`.

### 4.3 El motor tiene su propia copia del proyecto

`WebAudioEngine` guarda `this.project`. **Si editas el modelo en React y solo
haces `setProject`, el motor no se entera.** Por eso el mixer y el secuenciador
se espejan con métodos dedicados (`setTrackParam`, `setTrackSequencer`).

> **Esto costó una hora de depuración.** Si añades algo que el motor lea del
> proyecto, añade también su setter o quedará mudo sin avisar.

### 4.4 Formatos de plugin

| Formato | Licencia | Decisión |
|---|---|---|
| **VST3** | MIT (desde SDK 3.8, oct 2025) | **Soportar** |
| **CLAP** | MIT | **Soportar** |
| LV2 | ISC | Soportar |
| **VST2** | *No distribuida* | **PROHIBIDO** |

VST2 está fuera porque el SDK de VST2 no está en la licencia MIT, Steinberg lo
descatalogó en 2022, y los hosts grandes lo abandonan.

### 4.5 Todo el sonido es sintetizado

**No hay ni un sample de terceros en el repositorio.** Las 40 voces están
sintetizadas en runtime y la reverb sintetiza su propia respuesta al impulso.
Esto evita heredar licencias de sample libraries. Si alguien quiere meter
sonido real de terceros, tiene que añadir un proceso de revisión de licencia.

Los WAV propios del programa (generados por el bot, no copiados de una
librería) van a `content\audio`. Contrato en
`content/audio/README.md` (AD-010). El motor todavía no los reproduce.

---

## 5. Qué está hecho

### 5.1 Cómo está compuesta la pantalla (AD-012)

Ya no son seis páginas que se reemplazan. Session y Arrangement son las dos
vistas principales (Tab alterna). Pads es la tercera, porque ahí está REC.

| Zona | Qué hace |
|---|---|
| **Session** | Pistas en columnas, escenas en filas, botón de escena a la derecha, ■ al final de cada pista. Ranura vacía = parar esa pista |
| **Arrangement** | Línea de tiempo, clips arrastrables y con duración ajustable, cuantizado |
| **Pads** | Rejillas 4×4 a 4×16, grabador de loops con botón REC |
| **Navegador** (izquierda) | Biblioteca: 40 voces, colocación con un clic en la pista elegida |
| **Detalle** (abajo) | Notas (secuenciador de la pista elegida), Dispositivos, Voz |
| **Rejilla** | Siempre visible. Cuantiza el secuenciador y el lanzamiento de clips |

Un clip de sesión por pista. Si el transporte ya va, lanzar y parar esperan
a la rejilla. Esto no se ha comprobado de oído.

### 5.2 El motor de audio

- **40 voces** sintetizadas (percusión, bajos, teclas, pads y leads)
- **12 efectos de insert** por pista, reordenables y con bypass
- **Arpegiador**: ascendente, descendente, ida y vuelta, aleatorio (1/1 a 1/8)
- **Grabación de la salida** con `AudioWorklet`
- **Entrada de micrófono** con permisos desactivados a propósito
- Reloj de transporte basado en `AudioContext.currentTime`

### 5.3 El modelo de proyecto (esquema v3)

`Project` contiene `tracks`, `scenes`, `slots`, `assets`, `arrangement`, `pads`
y `scale`. Cada pista tiene `mixer`, `devices` (efectos) y `sequencer`.

Migración automática desde el esquema v1 al abrir. JSON plano, sin audio
incrustado.

---

## 6. Lo que NO está verificado — léelo antes de prometer nada

Esto es lo más importante de este documento:

1. **Nadie ha escuchado si el secuenciador va a tiempo.** El planificador de
   lookahead ya está en el código (AD-009) y la rejilla pasa una comprobación
   numérica, pero el compás **no** se ha comprobado de oído. **Es lo primero
   que hay que hacer con altavoces.**
2. **La entrada de micrófono no se ha probado con un micrófono real.**
3. **El grabador de loops se verificó capturando 14,5 s** y creando pista y pad,
   pero **no se ha escuchado** si el resultado es musicalmente utilizable.
4. **El audio importado y los loops grabados se pierden al recargar.** El
   `AudioBuffer` vive solo en memoria; no se serializa a propósito. Resolverlo
   con `FileSystemAccessHandle` está pendiente.

---

## 7. Lo que yo NO pude hacer, y que tú sí puedes

Esta es la parte que justifica este traspaso. Cada punto es trabajo real:

### 7.1 Compilar y empaquetar el motor nativo

**Estado:** la interfaz `DddEngine` ya está preparada para que un motor nativo
la implemente, pero **Rust no está instalado** en esta máquina.

Trabajo real: instalar el toolchain de Rust, crear el proyecto Tauri 2,
implementar `NativeEngine` que cumpla `DddEngine` con `cpal` (WASAPI en
Windows, CoreAudio en macOS, ALSA en Linux), y generar un `.exe` instalable.
**Esto no se puede hacer en JavaScript de navegador.**

### 7.2 Alojar VST3 y CLAP

**Estado:** imposible en el navegador. Un VST3 es una biblioteca nativa que hay
que cargar y ejecutar en proceso.

Trabajo real: integrar el SDK de VST3 (MIT) y `crank` (Rust) o `vst3-host`
(Rust), con **aislamiento por proceso** para que un plugin que se cuelga no
tumbe el DAW. **Plugins libres ya identificados y compatibles (GPL-3.0):**
jc303 (clone del TB-303, ideal para acid house), Surge XT, Dexed, OB-Xf,
Stochas. Se instalan aparte y DDD los aloja: **no se empaquetan dentro**.

### 7.3 Planificador de tiempo — hecho en el prototipo, sin escucha

El secuenciador ya no dispara "ahora" desde el refresco de pantalla. El
fotograma pinta. Las notas se programan 100 ms por delante en
`AudioContext.currentTime` (`src/core/engine/scheduler.ts`, AD-009). Un paso
atrasado más de 20 ms se salta.

Sigue pendiente **escucharlo**. Y sigue siendo Web Audio: una pestaña oculta
puede frenar el temporizador, y la latencia de salida es la del navegador.

### 7.4 Latencia real

Web Audio depende del hilo principal y no sirve para directo ni para cantar
encima. Solo el motor nativo lo arregla. Hasta entonces, **el pad de voz y el
grabador son herramientas de diseño de sonido, no de directo.** Está escrito en
la propia interfaz, no escondido.

### 7.5 MIDI por cable y el APC Mini MK2

**Estado:** no implementado. Web MIDI existe en el navegador, pero no puedo
enchufar el controlador del usuario ni probar la retroiluminación RGB.

Trabajo real: `navigator.requestMIDIAccess()`, mapear la rejilla 8×8 del APC a
los pads de DDD, y enviar color por nota MIDI o SysEx. También MIDI real para
entrada de teclado.

### 7.6 Rendimiento y/audio

Nadie ha medido el comportamiento con muchas voces sonando ni los medidores a
60 Hz con decenas de pistas. Tampoco hay sistema de **deshacer/rehacer**, ni
**automatización de parámetros**, que cualquier DAW necesita.

---

## 8. Pendientes por prioridad

| # | Qué | Por qué |
|---|---|---|
| 1 | **Probar con sonido real**: ¿el secuenciador va a tiempo? ¿el pad de voz suena? | Sin esto, todo lo demás son suposiciones |
| 2 | **Escuchar el planificador de lookahead** (§7.3, AD-009) | El código está. Falta el oído |
| 3 | **Afinar Osciladores de oído** (AD-011) | El prototipo ya está: 4 osciladores, ADSR, filtro, FM simple |
| 4 | **Voces por género**: Detroit, acid, percusión latina, bossa, salsa, merengue, jazz | Que la biblioteca encaje con lo que hace el usuario |
| 5 | **Motor nativo en Rust + Tauri** → `.exe` | Baja latencia, uso en directo |
| 6 | **Alojar VST3 / CLAP** | Ecosistema. jc303 es lo primero para acid house |
| 7 | **Warp markers**: marcadores de tiempo/frecuencia para sincronizar audio | Alineación de samples |
| 8 | **Editor de samples y espectro** | Postpro |
| 9 | **APC Mini MK2** por Web MIDI | Directo |
| 10 | **Deshacer/rehacer y automatización** | Esenciales en cualquier DAW |

---

## 9. Reglas del proyecto

1. **`npm run typecheck` limpio antes y después.** `strict`,
   `noUnusedLocals` y `noUncheckedIndexedAccess` están activos. No los relajes.
2. **La UI no toca el motor.** Solo la interfaz `DddEngine` (§4.1).
3. **El motor tiene su propia copia del proyecto.** Añade setters (§4.3).
4. **Los datos de verdad viven en `src/core/types.ts`.** Si añades un campo,
   actualiza ahí y sube `SCHEMA_VERSION`; la migración va en
   `src/core/project/serialization.ts`.
5. **El tiempo va en pulsos y samples, nunca en segundos.** El tempo es del
   proyecto; el sample rate es del host.
6. **Los identificadores son UUID v4**, nunca índices de array.
7. **Nada de lógica de audio en componentes React.** Los componentes pintan y
   despachan; el motor calcula.
8. **Si tomas una decisión arquitectónica, añádela a `docs/DECISIONS.md`.**
   Una decisión huérfana es la causa más común de que un proyecto open source se
   degrade.
9. **Declara las limitaciones, no las escondas.** El vocoder no es un FFT y
   está documentado como tal (`AD-008`). La latencia del pad de voz está
   escrita en la interfaz. Sigue esa costumbre.
10. **El usuario no programa.** Explica qué vas a hacer y por qué antes de
    hacerlo, y di los comandos concretos. Diagnostica tú los errores antes de
    pedirle nada.

---

## 10. Lo que este proyecto NO va a hacer

- **No será un clon de Ableton Live.** No se reimplementa su código.
- **No se hace ingeniería inversa de software propietario.** El proyecto `REA`
  se evaluó al principio y **se descartó**: el EULA de Ableton lo prohíbe y no
  aportaba nada. Lo que sí es legítimo es la **API LOM / Remote Script**, que
  es pública y documentada.
- **No tendrá VST2.** Ver §4.4.
- **No incluirá samples de terceros** sin revisión de licencia (§4.5).

Si alguien pide una de estas cosas, explica por qué no y ofrece la alternativa.

---

**Documento generado al cerrar la primera jornada de desarrollo.
Cualquier duda sobre el estado actual: `AGENTS.md` §3.**