# Arquitectura

## Principio rector

**La interfaz no sabe qué la hace sonar.** Esa frase es la arquitectura entera
del proyecto.

---

## Diagrama general

```
┌─────────────────────────────────────────────────────────────┐
│  CAPA DE PRESENTACIÓN          src/ui/                      │
│                                                             │
│  TransportBar   SessionView   TrackHeader   ClipSlot       │
│                    │            │            │             │
│                    └────────────┴────────────┘             │
│                                 │                           │
│                    despacha acciones,                      │
│                    recibe eventos                           │
└─────────────────────────────┬───┘───────────────────────────┘
                              │
                    ╔═════════▼══════════╗
                    ║   DddEngine        ║   ← LA FRONTERA
                    ║   (interfaz)       ║
                    ║  src/core/engine/  ║
                    ║   Engine.ts        ║
                    ╚═════════╤══════════╝
              ┌───────────────┴───────────────┐
              │                               │
    ╔═════════▼══════════╗         ╔═════════▼══════════╗
    ║  WebAudioEngine    ║         ║  NativeEngine      ║
    ║  (TypeScript)      ║         ║  (Rust, Fase 2+)  ║
    ║                    ║         ║                    ║
    ║  Web Audio API     ║         ║  cpal (audio)      ║
    ║  prototype / demo  ║         ║  crank (VST3)      ║
    ║  Fase 1            ║         ║  CLAP / LV2        ║
    ╚════════════════════╝         ╚════════════════════╝
              │                               │
              └───────────┬───────────────────┘
                          │
                 fase 2: Tauri IPC
              (WebView  ◀──invoke──▶  proceso Rust)
```

---

## El contrato `DddEngine`

Es lo más importante del proyecto. Está en `src/core/engine/Engine.ts`.

**Reglas del contrato:**

1. **Los comandos son intencionadamente simples y síncronos.** La complejidad
   se resuelve en el motor, no en la interfaz.
2. **Los eventos se emiten hacia fuera.** El motor publica cambios de estado;
   la UI se suscribe. Nunca se sondea (`poll`).
3. **El motor es dueñodel reloj.** El transporte, los medidores y la posición
   los determina el motor. La UI solo los refleja.
4. **Métodos estables.** Cada método que la UI use debe estar en la interfaz.
   Si falta, se **añade** a la interfaz; no se importa el motor en la UI.

```ts
interface DddEngine {
  // ciclo de vida
  init(): Promise<void>
  loadProject(project: Project): Promise<void>
  dispose(): Promise<void>

  // transporte
  play(sceneIndex?: number): Promise<void>
  stop(): void
  getTransportSnapshot(): TransportSnapshot

  // clips
  launchClip(trackId: TrackId, slotIndex: number): void
  stopClip(trackId: TrackId, slotIndex: number): void
  setArmedClip(trackId: TrackId, slotIndex: number): void

  // mixer
  setTrackParam(trackId: TrackId, param: TrackParam, value: number): void

  // suscripción
  on<K extends keyof EngineEvents>(event: K, handler: EngineEvents[K]): () => void
}
```

---

## Flujo de datos

### Al hacer clic en un clip

```
ClipSlot
  └─▶ onLaunch(trackId, slot)
        └─▶ App dispatch launchClip
              └─▶ engine.launchClip(trackId, slot)      ◀── comando
                    └─▶ [WebAudio] crea oscilador y gain
                    └─▶ engine emite 'clipStateChange'
                          └─▶ App actualiza estado
                                └─▶ ClipSlot se repinta
```

El componente React **no sabe** qué suena. Solo despacha y se repinta.

### El reloj

En la Fase 1 el reloj viene de `AudioContext.currentTime`, que es la referencia
correcta (no `Date.now()`). Cuando llegue el motor nativo, el reloj pasará a ser
el del hilo de audio. La UI no se enterará: leerá `TransportSnapshot`.

---

## Modelo de datos

Fuente de verdad: `src/core/types.ts`.

```
Project
  ├── name, bpm, timeSignature, schemaVersion
  ├── tracks: Track[]           ordenados como el usuario los ve
  │     ├── id (UUID v4)
  │     ├── name, type, color
  │     └── mixer { volume, pan, muted, solo, armed }
  ├── scenes: Scene[]           una por fila
  └── slots: Record<TrackId, (Clip | null)[]>   clips por pista
        └── Clip { id, name, color, lengthBeats, content }
              └── content: { kind: 'synth', ... } | { kind: 'audio', assetId }
```

**Reglas:**

- **Los IDs son UUID v4**, nunca índices de array. El orden visual es del
  usuario y cambia; la identidad no.
- **El modelo habla en beats y samples**, nunca en segundos. El BPM es del
  proyecto; el sample rate es del host.
- `schemaVersion` existe para poder migrar proyectos al evolucionar el modelo.

---

## Por qué esta forma y no otra

**¿Por qué no Electron?**
Porque el binario pasa de ~150 MB a ~5 MB y el audio va en un proceso nativo
igual. En un DAW, el tamaño del binario importa menos que la latencia.

**¿Por qué React y no Svelte/Vue?**
Decisión personal documentada en AD-002. Cualquiera de las tres valdría. Lo que
no vale un framework de componentes UI completo, porque el aspecto de DDD es propio.

**¿Por qué no Web Audio también en producción?**
Porque tiene jitter de varios milisegundos y depende del hilo principal. Para
un DAW de directo, no es suficiente. Ver AD-004.

**¿Por qué `crank` y no implementar el protocolo VST3 a mano?**
Porque `crank` aísla cada plugin en su propio proceso. Un plugin que se cuelga
o revienta no se lleva por delante el DAW. Eso es una decisión de robustez
tanto como de velocidad.