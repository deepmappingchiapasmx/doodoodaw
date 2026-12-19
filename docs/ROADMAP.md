# Roadmap detallado

Estado: **Fase 1 en curso.** Fecha de inicio: 2026-10-14.

---

## Fase 0 — Validación ✅ Completada

Definir el flujo de trabajo objetivo antes de escribir código.

- [x] Objetivo general definido: DAW para directo + producción + postpro
- [x] Decisión de stack tomada (`docs/DECISIONS.md`)
- [x] Formatos de plugin decidida: VST3 + CLAP + LV2
- [x] Licencia decidida: AGPL-3.0-or-later

---

## Fase 1 — Interfaz Session View 🔄 En curso

Objetivo: **algo que se pueda abrir, ver y tocar.** Motor de audio simulado.

### 1.1 Base
- [x] Scaffold Vite + React 19 + TypeScript estricto
- [x] Modelo de datos (`src/core/types.ts`)
- [x] Interfaz `DddEngine` como frontera UI/motor
- [x] Estructura de carpetas y convenciones documentadas

### 1.2 Interfaz
- [x] Barra de transporte (reproducción, tempo, compás, posición)
- [x] Session View: rejilla de pistas × clips
- [x] Cabecera de pista: nombre, tipo, color
- [x] Mixer por pista: volumen, pan, mute, solo, armado
- [x] Lanza-clips con clic
- [x] Barra de escenas y disparo de escena
- [x] Selección y feedback visual de estado (reproduciendo / armado / vacío)

### 1.3 Motor simulado
- [x] `WebAudioEngine`: síntesis simple para que cada clip suene distinto
- [x] Reproducción de escena (dispara todos los clips a la vez)
- [x] Medidores de nivel por pista
- [x] Reloj de transporte basado en `AudioContext`

### 1.4 Persistencia
- [x] Guardar proyecto en `localStorage`
- [x] Exportar a archivo `.json`
- [x] Importar desde archivo `.json`
- [x] Proyecto de ejemplo precargado

### 1.5 Pendiente en esta fase
- [x] Atajos de teclado (Espacio = play/stop, Enter = siguiente escena, Tab = alternar vistas)
- [ ] Selección rectangular de varios clips
- [x] Guardado automático (~15 s tras la última edición)
- [x] Control de volumen global (master)
- [ ] Ajustes de appearance (tamaño de celdas)

### 1.5 Ampliación — Vistas y audio real 🔄 En curso

Objetivo: las superficies que pide el usuario para directo y producción.

- [x] Sistema de vistas: Session / Arrangement / Pads
- [x] **Arrangement View**: línea de tiempo con clips
- [x] Arrastrar clips para moverlos en el tiempo
- [x] Redimensionar duración desde el borde derecho
- [x] Cuantización al arrastrar (se respeta `scale.gridBeats`)
- [x] Zoom de la línea de tiempo
- [x] Añadir clips a la línea de tiempo desde cada pista
- [x] Añadir pistas y escenas desde la vista Session
- [x] **Pads View** con rejillas 4×4 / 4×8 / 8×8 / 4×16
- [x] Asignar clips a pads (Mayús+clic sobre el clip seleccionado)
- [x] **Importación de audio real** (decodificación + picos de onda)
- [x] Reproducción de clips de audio con estiramiento al tempo
- [x] **Barra de escala**: tónica, escala, octava, rejilla de cuantización
- [x] Cheat sheet de notas de la escala actual
- [x] Migración automática de proyectos del esquema v1 a v2

Pendiente en este bloque:
- [ ] Solución de assets al recargar (`FileSystemAccessHandle`)
- [ ] Persistir loops grabados en disco
- [x] Onda dibujada dentro de los clips (Session View)
- [ ] Selección múltiple de clips
- [x] Copiar clips entre pistas arrastrando (Alt+arrastrar)
- [x] Atajos de teclado para la línea de tiempo (+/- zoom, Supr borra, Ctrl+D duplica, ←/→ desplaza por rejilla)

---

## Fase 1.7 — Contenido y grabación en vivo ✅ Completada

Objetivo: biblioteca de sonido y captura de loops sin salir de la interfaz.

- [x] **Biblioteca** con 4 categorías: Percusión (13), Bajos (3), Teclas (5),
      Pads y Leads (8)
- [x] Colocar una voz en la pista destino con un clic
- [x] Previsualizar una voz con Mayús+clic sin ocuparla
- [x] Selección de pista destino
- [x] **29 voces nuevas** sintetizadas, sin ficheros de audio de terceros
- [x] Soporte de mezcla de ruido + tono (caja, palmas, metal, flauta)
- [x] **Grabador de loops** con `AudioWorklet` en el bus master
- [x] Botón REC con contador de tiempo
- [x] Al parar: el loop se recorta a barras completas
- [x] El loop va a una pista "Grabaciones" y al **primer pad libre**
- [x] Las grabaciones aparecen en la Biblioteca para reutilizarlas

Decisión de diseño: **el contenido es 100 % sintetizado.** Ningún sample de
tercero entra en el repositorio, así que DDD no hereda licencias de sample
libraries. La downside es que no hay "sonido real" de estudio; la upside es que
el proyecto es libre de verdad.

Pendiente:
- [ ] Guardar los loops grabados junto al proyecto
- [ ] Exportar un loop como fichero WAV
- [ ] Recortar el loop a mano (marcadores de entrada/salida)

---

## Fase 1.8 — Cadena de efectos ✅ Completada

- [x] Cadena de insertores por pista (input → fx → volumen → pan → medidor)
- [x] 12 efectos: EQ 3 bandas, Filtro, Compresor, Distorsión, Bitcrusher,
      Chorus, Phaser, Tremolo, Delay, Reverb, Deformador de voz, Vocoder
- [x] Rack de dispositivos con parámetros editables
- [x] Bypass por efecto conservando valores
- [x] Reordenar la cadena
- [x] Reverb con respuesta al impulso sintetizada
- [x] Deformador de voz: tono, saturación, formante, Q, mezcla
- [x] Vocoder de banco de filtros (ver AD-008)

---

## Fase 1.9 — Secuenciador, arpegio y voz ✅ Completada

### Secuenciador por pasos
- [x] Rejilla de 16 pasos por pista, en pulsos (sigue al tempo)
- [x] Modo Ritmo (ignora notas) y modo Nota (usa la escala activa)
- [x] Las notas se eligen por grado de la escala: no puedes meter una que chille
- [x] Intensidad por paso (4 niveles con Alt+clic)
- [x] Reproducción sincronizada con el transporte, reloj en el motor
- [x] Selector de voz por pista, con categoría percusión/melódica

### Arpegiador
- [x] Ascendente, descendente, ida y vuelta, aleatorio
- [x] Velocidad 1/1 a 1/8
- [x] Integrado: los pasos activos forman el acorde, no hace falta otra vista

### Pad de voz
- [x] Entrada de micrófono enrutada a una pista
- [x] 8 presets: Limpia, Radio, Robot, Roedor, Grave, Zumbido, Coro, Destruido
- [x] Cada preset reemplaza la cadena de insertores de esa pista
- [x] Los presets reconstruyen la cadena (no se pueden desenlazar nodos)

**Limitación declarada:** la entrada del navegador tiene latencia alta. El pad
de voz sirve para buscar sonidos, **no** para cantar encima en directo.

---

## Fase 1.10 — Planificador de lookahead ✅ Código listo

Objetivo: que el compás no dependa del refresco de pantalla.

- [x] Reloj musical en pulsos, convertido al reloj de audio solo en la frontera (`scheduler.ts`)
- [x] Ventana de 100 ms y despertador de 25 ms (patrón de lookahead)
- [x] Un paso atrasado más de 20 ms se salta, no se amontona en "ahora"
- [x] Loops programados en su tiempo exacto, no al notar que terminó el anterior
- [x] Tempo y rejilla espejados con `setTransportSettings`
- [x] Comprobación de la rejilla sin tarjeta de sonido (`scheduler.check.ts`)
- [ ] Escuchar en un navegador real si el compás se sostiene

Decisión: `docs/DECISIONS.md` AD-009. La latencia de salida sigue siendo la del
navegador (AD-004).

---

## Fase 1.11 — Osciladores ✅ Prototipo

Sintetizador propio para hacer sonido en el momento, desde el secuenciador.

- [x] Hasta 4 osciladores: seno, triángulo, sierra, cuadrada
- [x] Octava, desafinación en cents y nivel por oscilador
- [x] Envolvente ADSR y filtro paso-bajo con resonancia
- [x] La envolvente del filtro abre el corte en el ataque
- [x] FM simple: el oscilador 2 mueve la altura del 1
- [x] Presets: Bajo, Lead, Pad, Stab, Campana
- [x] La nota sigue la tónica y la octava de la barra de escala
- [x] El parche se guarda con el proyecto (esquema v3)
- [ ] Escucharlo y afinar los presets con altavoces

Decisión: AD-011. El nombre en pantalla es Osciladores.

---

## Fase 1.12 — Composición de la sesión ✅ En código

La pantalla deja de ser seis páginas sueltas y pasa a componerse como una
sesión de directo. Decisión: AD-012. No es una copia de otro DAW: es el
mismo flujo (pistas, escenas, arreglo) con la interfaz de DDD.

- [x] Session: pistas en columnas, escenas en filas, botón de escena a la derecha
- [x] ■ al final de cada columna, y ranura vacía, paran esa pista
- [x] Un clip de sesión por pista; lanzar otro lo sustituye
- [x] Una escena con ranura vacía para esa pista
- [x] Lanzamiento y parada cuantizados a la rejilla si el transporte ya va
- [x] Tab alterna Session y Arrangement; Pads sigue accesible (ahí está REC)
- [x] Navegador a la izquierda; detalle abajo (Notas, Dispositivos, Voz)
- [x] La barra de escala queda siempre visible
- [ ] Comprobar en el navegador, con altavoces, que la rejilla se siente a tiempo
- [x] La duración del clip se muestra en compases (4 tiempos = 1 compás en 4/4)
- [x] Doble clic en una ranura vacía crea un clip de un compás; se puede arrastrar
- [x] El detalle edita el nombre y los compases del clip elegido
- [x] Play en Arrangement reproduce los clips de la línea de tiempo
- [x] Un clip de Session en una pista sustituye a la línea de tiempo en esa pista
- [x] `syncProject` lleva al motor los clips nuevos sin recargar el proyecto

### Audio de programa (bot)

Los WAV que genere el bot van a `content/audio`. El motor todavía no los
reproduce: las 29 voces siguen sintetizadas. Ver AD-010.

**Bug encontrado y corregido durante esta fase:** el motor mantiene su propia
copia del proyecto (AD-001), así que las ediciones del secuenciador no llegaban.
Se añadió `setTrackSequencer()` para espejarlas, igual que ya se hacía con el
mixer. Sin esto la rejilla no sonaba.

---

## Fase 2 — Motor nativo 🔲 Pendiente

Objetivo: audio real de baja latencia.

- [ ] Proyecto Rust + Tauri 2
- [ ] Implementar `NativeEngine` que cumple `DddEngine`
- [ ] Audio con `cpal`: WASAPI en Windows, CoreAudio en macOS, ALSA en Linux
- [ ] Latencia baja, informe de estabilidad (dropouts / xrun)
- [ ] Grabación de audio y MIDI
- [ ] Reproducción de archivos reales (WAV, MP3, FLAC) y sample-accurate
- [ ] Empaquetado como `.exe` instalable

**Nota:** hasta aquí, el sonido del prototipo es sintetizado. El audio real
llega aquí, y ahí es cuando aparecen los requisitos de latencia.

---

## Fase 3 — Plugins 🔲 Pendiente

Objetivo: cargar VST3, CLAP y LV2.

- [ ] Escaneo de plugins del sistema
- [ ] `crank`: host de VST3 con aislamiento por proceso
- [ ] Host de CLAP (API más simple, buen primer objetivo)
- [ ] Abrir la interfaz del plugin dentro de la ventana
- [ ] Guardar el estado del plugin dentro del proyecto
- [ ] Manejo de crash de plugin sin tumbar DDD
- [ ] Instrumentos y efectos propios de DDD

---

## Fase 4 — Flow de trabajo completo 🔲 Pendiente

Objetivo: lo que diferencia a DDD.

### 4.1 MIDI
- [ ] Entrada/salida MIDI real (el prototyping usa Web MIDI)
- [ ] MIDI Map visual con modo de aprendizaje
- [ ] Mapeo de controles a parámetros de plugin

### 4.2 Directo
- [ ] Scenes y sets (más allá del prototipo)
- [ ] Cuantización y fly-in de clips
- [ ] Metrónomo y.count-in
- [ ] Metros y carga/descarga de sets en caliente

### 4.3 Arrangement
- [ ] Arrangement View (línea de tiempo)
- [ ] Automatización
- [ ] Compases y loops

### 4.4 Postproducción
- [ ] Render a disco (offline, más rápido que en tiempo real)
- [ ] Bounce de stems
- [ ] Export de formatos de entrega
- [ ] Normalización y limiting assisted

---

## Fase 5 — Comunidad 🔲 Pendiente

- [ ] Repositorio público
- [ ] Código abierto,issues y documentación
- [ ] Build reproducible
- [ ] Plugins de ejemplo que usen DDD como host
- [ ] Guía de contribución

---

## Riesgos conocidos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Latencia y estabilidad del motor nativo | Alto | La interfaz `DddEngine` permite iterar el motor sin tocar la UI |
| Interfaces de plugins en ventanas embebidas | Alto | Decidir temprano el modelo (webview nativo vs. ventana propia) |
| Aislamiento de plugins que fallan | Medio | `crank` lo resuelve con procesos separados |
| Mantenimiento open source a largo plazo | Alto | AGPL garantiza que las mejoras regresen; hay que mantener el código pequeño y simple |
| Alcance excesivo (fases 4 son enormes) | Alto | Priorizar por uso real del usuario, no por completitud de la lista |

---

## Fase 1.13 y Fase 2 (en código) — 2026-12-13

- [x] Deshacer/rehacer (esquema de proyecto versión 6)
- [x] Automatización, sends/returns y grupos en el modelo de datos
- [x] Motor nativo en Rust (`src-tauri/`) y puente `NativeEngineBridge.ts`
- [x] Instalador de escritorio configurado con Tauri 2 (NSIS)
- [ ] Compilar y probar el motor nativo (requiere Rust) y generar los íconos
- [ ] Publicar un primer instalador estable
