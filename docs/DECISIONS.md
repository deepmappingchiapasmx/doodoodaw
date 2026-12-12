# Registro de decisiones arquitectónicas

Formato estilo ADR. **Una decisión por archivo, o este documento si es pequeña.**
Al añadir una decisión, actualiza también `AGENTS.md` §4 si es vinculante.

**Regla:** no se revierte una decisión de este documento sin escribir aquí la
nueva decisión y su motivo. Las decisionesHuérfanas son la causa más común de
que un proyecto open source se degrade.

---

## AD-001 — Separación estricta entre UI y motor de audio

**Estado:** Aceptada · Fase 1

La interfaz de usuario depende de la *interfaz* `DddEngine`, nunca de una
implementación concreta.

```
UI (React/TS)  ──depende──▶  DddEngine (interfaz)  ◀──implementa──  WebAudioEngine
                                                          └──implementa──  NativeEngine (Rust)
```

**Contexto.** El motor de producción será un módulo nativo en Rust (Fase 2).
Si la UI se construyera acoplada a Web Audio, habría que reescribirla entera al
llegar el motor nativo.

**Consecuencias.**
- Se puede construir y validar toda la interfaz antes de tener el motor nativo.
- La UI se puede testear con un motor simulado.
- Coste: hay que mantener la interfaz `DddEngine` como contrato real, no como
  un wrapper nominal. Un método que la UI necesite se **añade a la interfaz**.

**Alternativas descartadas.** Escribir la UI contra la Web Audio API
directamente — funcionaría, pero obligaría a reescribir toda la UI en la Fase 2.

---

## AD-002 — Stack: React 19 + TypeScript 5.9 + Vite 8, Tauri 2 y Rust después

**Estado:** Aceptada · Fase 1

| Capa | Elección | Alternativas descartadas |
|---|---|---|
| UI | React 19 | Svelte, Vue, Solid — todos válidos; React tiene el ecosistema más amplio y más documentación para este dominio |
| Build | Vite 8 | Webpack (lento), Next (innecesario) |
| Desktop | Tauri 2 | Electron (binario de ~150 MB), nativo puro (mucho trabajo de plataforma) |
| Motor | Rust + `cpal` | C++/JUCE (más maduro pero C++ es mucho más costoso de mantener para un equipo pequeño) |
| Hosting VST3 | `crank` | Implementar el protocolo a mano |

**Decisiones dentro de esta AD:**

- **TypeScript fijado en 5.9.x, no en la rama 7.x.** TS 7 es el compilador
  nativo nuevo; no está validado contra este toolchain. Se reevalúa cuando se
  estabilice.
- **Sin librería de UI externa.** Ni Material UI, ni Tailwind, ni Chakra. El
  aspecto de DDD es propio y está en `src/styles/`. Una librería de componentes
  arrastraría un aspecto que no queremos y dificultad para ajustarlo.
- **TypeScript estricto real**, con `noUncheckedIndexedAccess`. No se relajan
  los flags para que algo compile.
- **Dependencias mínimas.** Cada dependencia nueva se justifica. Cero
  dependencias de estado: React + `useReducer` basta para la Fase 1.

---

## AD-003 — Formatos de plugin: VST3 + CLAP + LV2. VST2 prohibido.

**Estado:** Aceptada · Fase 1 (aplica a la Fase 3)

**Motivos para no soportar VST2:**

1. El código del SDK de VST2 **no está incluido** en la licencia MIT del SDK de
   VST3 (nota explícita del SDK: *"VST 2 API source code is NOT part of this
   VST 3 license"*).
2. Steinberg lo **descatalogó en marzo de 2022** y dejó de distribuirlo.
3. Los hosts grandes lo abandonan; queda una cola larga de plugins legacy.
4. CLAP cubre el mismo hueco con licencia MIT y un modelo mucho más simple.

**Motivos a favor:**

| Formato | Licencia SDK | Estado |
|---|---|---|
| VST3 | **MIT** desde el SDK 3.8 (octubre 2025) | Estándar de facto. A favor. |
| CLAP | MIT | Sucesor de VST2, API limpia. A favor. |
| LV2 | ISC | Especificación abierta. Barato de soportar. |

**Consecuencia operativa:** si en el futuro hay que dar soporte legacy, se hace
como módulo opcional aparte, no en el núcleo.

---

## AD-004 — El audio en tiempo real es Rust, no Web Audio

**Estado:** Aceptada · Fase 1 (declarada, se aplica en Fase 2)

Web Audio API se usa **solo** en la Fase 1 para el prototipo.

**Motivo:** la Web Audio API depende del hilo principal del navegador, tiene
jitter de varios milisegundos y no permite narración de audio (control de
sample-accurate). Un DAW para directo no puede depender de eso.

**Consecuencias.**
- Fase 1 sirve para validar *interfaz y flujo de trabajo*, no el audio final.
- El contrato `DddEngine` es la frontera. Cambiar de motor no toca la UI.
- Fase 2 introduces latencia real y posibilidad de dropouts, que no existen
  en el prototipo. **Que el prototipo suene bien no significa que el motor
  esté listo.**

---

## AD-005 — Licencia AGPL-3.0-or-later

**Estado:** Aceptada · Fase 1

**Motivo:** garantiza que las mejoras vuelvan a la comunidad y es compatible con
los SDK que DDD consume (VST3 MIT, CLAP MIT, LV2 ISC, `crank` MIT/Apache).

**Consecuencia:** si alguna vez hay dependencias con licencia incompatible, hay
que revisarlo *antes* de integrarlas.

---

## AD-007 — Efectos de insert por pista, declarados como datos

**Estado:** Aceptada · Fase 1.8

Cada pista tiene una cadena de insertores. Un efecto se declara como
`EffectDef` (parámetros con rango, curva y valor por defecto) y se construye
como nodos de Web Audio. La UI solo edita números; nunca toca `AudioNode`.

**Por qué declarativo:** separar "qué es un delay" de "cómo suena un delay"
permite que la biblioteca crezca sin tocar la interfaz, y que un futuro motor
en Rust pueda reutilizar la misma lista de parámetros.

**Consecuencias.**
- Los parámetros se guardan como números en el proyecto, no como referencias a
  la definición. Así un proyecto sigue cargando si la definición cambia.
- El `bypass` es una ganancia después del efecto: conmutar es instantáneo y el
  efecto conserva sus valores.
- La reverb **sintetiza** su respuesta al impulso (ruido con caída exponencial).
  No hay ficheros .wav de IR en el repositorio.

## AD-008 — Vocoder de banco de filtros, no FFT

**Estado:** Aceptada · Fase 1.8

El vocoder de DDD reparte el modulador en bandas, mide la energía de cada una
con un `AnalyserNode` y usa esa energía como ganancia de la banda equivalente
del portador.

**Por qué no FFT:** un vocoder por FFT en un hilo de audio compartido es caro
y frágil en Web Audio, donde no hay control del hilo. El banco de filtros
cuesta una fracción y produce el resultado clásico de "robot cantando" que
aparece en house y dub.

**Honestidad:** **no es un vocoder de grado de estudio y no pretende serlo.**
No tiene desplazamiento de formantes niadon de fase. Está documentado como
limitación, no escondido. Si alguna vez hace falta calidad de estudio, el
motor nativo (Fase 2) es el sitio correcto para reimplementarlo.

## AD-006 — Sin ingeniería inversa de software propietario

**Estado:** Aceptada · Fase 1

DDD **no** desensambla binarios de Ableton ni de ningún competidor para derivar
implementación.

**Contexto.** El proyecto seplanteó inicialmente usar el MCP `REA`
(github.com/morluto/rea) para analizar Ableton Live. Se evaluó y **se descartó**:

1. El EULA de Ableton prohíbe la ingeniería inversa.
2. No aporta nada al objetivo: el modelo de dominio de un DAW ya está
   documentado públicamente por la API LOM/Remote Scripts de Ableton, que sí es
   un camino legítimo.
3. Construir un competidor a partir del código de otro es un problema de
   propiedad intelectual, no de ingeniería.

**Lo que sí es legítimo y sí se usa:** la **LOM / Remote Script API** de
Ableton (pública y documentada) como *referencia de conceptos de dominio*.
Consultar documentación pública está permitido; desensamblar no.

**Consecuencia:** si una tarea pide extraer lógica de un producto propietario,
se rechaza y se ofrece la alternativa legal. Ver `AGENTS.md` §2.1.

## AD-009 — Planificador de lookahead en el prototipo

**Estado:** Aceptada · Fase 1.10

El secuenciador y los loops del prototipo no se disparan desde
`requestAnimationFrame`. El fotograma solo pinta el playhead y los medidores.
El audio se programa en `AudioContext.currentTime`, unos 100 ms por delante,
con un despertador cada 25 ms.

La cuenta está en `src/core/engine/scheduler.ts`. El tiempo musical sigue en
pulsos. Los segundos solo aparecen al convertir un pulso al reloj del
`AudioContext`, siempre desde el ancla del transporte. Un temporizador que
llega tarde no empuja la nota siguiente: la nota atrasada más de 20 ms se
salta, porque soltar un montón de notas a la vez suena peor que un hueco.

`setTransportSettings` espeja el tempo y la rejilla. Sin ese setter, cambiar
el número en pantalla dejaba el reloj del motor en el tempo anterior.

**Lo que esto no arregla.** Sigue siendo Web Audio (AD-004). La latencia de
salida depende del navegador. Una pestaña oculta puede frenar el temporizador
de JavaScript; las notas ya entregadas al reloj de audio siguen en su sitio.
Comprobar de oído que el compás es estable sigue pendiente: el desarrollo no
tiene tarjeta de sonido en el entorno de la sesión.

Comprobación sin audio: `node --experimental-strip-types src/core/engine/scheduler.check.ts`.

## AD-010 — Audio de programa generado, en `content/audio`

**Estado:** Aceptada · ubicación. La reproducción desde estos ficheros sigue pendiente.

Los audios propios del programa (los que genere el bot de Grok para DDD) se
guardan en `content/audio`. No son una sample library de terceros: son
generaciones originales para este proyecto, con la misma licencia
AGPL-3.0-or-later. Copiar o imitar una grabación comercial concreta sigue
prohibido (`AGENTS.md` §2.1 y §4.5).

El motor de hoy sigue sintetizando las 29 voces. Esta carpeta es el sitio
donde el bot deja los WAV. Conectarlos a la biblioteca es un paso aparte,
cuando los ficheros existan.

Contrato de formato y nombres: `content/audio/README.md`.
El prompt para el bot que los genera: `content/audio/PROMPT-BOT.md`.

## AD-011 — Instrumento Osciladores

**Estado:** Aceptada · Fase 1.11

El instrumento para crear sonido en el momento se llama **Osciladores**.
Es de DDD: hasta cuatro osciladores, una envolvente de amplitud, un filtro
paso-bajo y un solo camino de FM del oscilador 2 hacia el 1. No es la matriz
de un sintetizador comercial, y no usa el nombre de ninguno.

El parche vive en el secuenciador de la pista (`source: 'osc'`, `osc`).
Así entra por `setTrackSequencer`, que es el setter que el motor ya escucha.
La altura sale de la tónica y la octava del proyecto, más el grado del paso.
El esquema del proyecto pasa a v3. Un proyecto v2 recibe un parche por
defecto al abrirse.

**Limitación:** sigue siendo Web Audio (AD-004). Sirve para componer y buscar
un sonido con el transporte en marcha. El directo con baja latencia espera
al motor nativo. No hay entrada de teclado MIDI todavía: se toca desde el
secuenciador y con el botón "Probar nota".

## AD-012 — La pantalla se compone como una sesión

**Estado:** Aceptada · Fase 1.12

El usuario trabaja con el modelo de sesión (pistas, escenas, arreglo). La
interfaz de DDD sigue ese modelo porque es el flujo que ya practica. Es
referencia de uso, no una copia: colores, textos, nombres y código son de DDD.
No se copian gráficos, el logotipo ni los nombres comerciales de otro DAW
(`AGENTS.md` §2.1).

Composición:

- **Session**: las pistas son columnas, las escenas son filas, el botón de
  escena está a la derecha de cada fila y cada columna termina en un ■ que
  para esa pista.
- Una ranura vacía para la pista. No dispara la escena.
- En una pista suena un solo clip de sesión. Lanzar otro lo sustituye.
- Lanzar una escena con la ranura vacía para esa pista.
- Si el transporte ya va, el lanzamiento y la parada esperan a la rejilla
  del proyecto (`scale.gridBeats`, el control Rejilla). Si está parado, el
  clic arranca el transporte y el clip entra en ese momento.
- **Arrangement** es la otra vista principal. Tab (sin modificadores) alterna
  las dos. Pads sigue siendo la vista de directo, porque ahí está REC.
- El **navegador** (biblioteca) queda a la izquierda. El **detalle** (Notas,
  Dispositivos, Voz) queda abajo y sigue a la pista seleccionada.
- La barra de escala queda siempre visible.

No cambia el esquema del proyecto: qué paneles están abiertos es estado de
la ventana, no del archivo.

El motor no ve los clips nuevos si React solo hace `setProject`. `syncProject`
copia ranuras, línea de tiempo y pistas nuevas sin cortar el audio. Play en
Arrangement reproduce esos clips. Un clip de Session en marcha sustituye a la
línea de tiempo en esa pista hasta que se para.