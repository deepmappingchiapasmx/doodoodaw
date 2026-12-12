# Audio de programa — DooDooDaw

Ruta absoluta, la que hay que dar al bot:

`content\audio`

El bot guarda aquí los WAV originales de DDD. No copia grabaciones comerciales
ni packs de samples de terceros. Licencia de lo que entre: AGPL-3.0-or-later,
igual que el programa.

El motor todavía sintetiza las 29 voces, y además tiene el instrumento
Osciladores en el secuenciador. Esta carpeta es el destino de los WAV. Conectar
los ficheros a la biblioteca es un paso posterior (ver `docs/DECISIONS.md`,
AD-010).

El prompt para el bot que debe generar estos WAV es `PROMPT-BOT.md`, en esta
misma carpeta. Se pega entero en el otro chat.

## Formato

- WAV PCM, 44100 Hz, 16 o 24 bits.
- Un disparo (one-shot): mono. El ataque empieza en la muestra 0. Sin silencio
  delante. Cola corta, salvo platos.
- Loop: estéreo permitido. Longitud exacta en 4/4:
  `barras * 4 * (60 / bpm)` segundos. Sin fade que coma el cruce del loop.
- Nombre de fichero en ASCII, minúsculas, guiones. Sin espacios.

## Dónde va cada cosa

Disparos, un sonido por fichero:

| Qué | Carpeta |
|---|---|
| Bombo, caja, charles, palmas, percusión | `one-shots\drums` |
| Bajos | `one-shots\bass` |
| Piano, rhodes, marimba, órgano | `one-shots\keys` |
| Leads, pads, metales, flauta | `one-shots\leads` |
| Efectos cortos | `one-shots\fx` |
| Texturas de voz | `one-shots\voice` |

Ejemplo: `content\audio\one-shots\drums\kick-detroit-01.wav`

Loops, por género. El nombre lleva el tempo y las barras:

`nombre-120bpm-2bars.wav`

| Género | Carpeta |
|---|---|
| House | `loops\house` |
| Acid house | `loops\acid` |
| Detroit house | `loops\detroit` |
| Drum and bass | `loops\dnb` |
| Percusión latina | `loops\latin` |
| Salsa | `loops\salsa` |
| Merengue | `loops\merengue` |
| Bossa nova | `loops\bossa` |
| Jazz | `loops\jazz` |

Ejemplo: `content\audio\loops\acid\bassline-120bpm-2bars.wav`

## Primera tanda

Cuando el bot genere, que empiece por estos y no invente otras carpetas:

1. `one-shots\drums\kick-house-01.wav`
2. `one-shots\drums\kick-detroit-01.wav`
3. `one-shots\drums\snare-house-01.wav`
4. `one-shots\drums\clap-01.wav`
5. `one-shots\drums\hat-closed-01.wav`
6. `one-shots\drums\hat-open-01.wav`
7. `one-shots\drums\shaker-01.wav`
8. `one-shots\drums\cowbell-01.wav`
9. `one-shots\bass\sub-01.wav`
10. `one-shots\bass\acid-01.wav`
11. `loops\acid\bassline-120bpm-2bars.wav`
12. `loops\detroit\chord-122bpm-4bars.wav`
13. `loops\house\hat-pattern-124bpm-1bars.wav`
14. `loops\dnb\hat-pattern-174bpm-1bars.wav`
15. `loops\latin\conga-100bpm-2bars.wav`
16. `loops\bossa\guitar-128bpm-2bars.wav`
17. `loops\salsa\percussion-180bpm-2bars.wav`
18. `loops\merengue\tambora-130bpm-2bars.wav`
19. `loops\jazz\ride-120bpm-4bars.wav`
