# Ciudad Santos — mini GTA en el navegador 🌆🚗

Un mundo abierto estilo **GTA** hecho con [Three.js](https://threejs.org/), sin dependencias
externas (Three.js va vendoreado en `vendor/`). Corre directamente en el navegador,
incluso abriendo `index.html` con doble clic.

## Cómo jugar

Abre `index.html` en tu navegador, o sirve la carpeta:

```bash
python3 -m http.server 8000
# → http://localhost:8000
```

## Controles

| Tecla | Acción |
|---|---|
| `W A S D` / flechas | moverte a pie · conducir |
| `Shift` | correr |
| `E` | robar / entrar / salir del auto |
| `Espacio` | puñetazo (a pie) · freno de mano (en auto) |
| `C` | cambiar cámara (cerca / lejos / aérea) |
| `R` | reaparecer |

## Qué hay en la ciudad

- 🏙️ **Ciudad procedural**: manzanas con edificios de ventanas iluminadas, rascacielos, parques con árboles y calles con señalización.
- 🚙 **Tráfico con IA**: los autos circulan por su carril, giran en los cruces y frenan ante obstáculos y peatones.
- 🧍 **Peatones** que pasean por las aceras y huyen cuando conduces como loco.
- 🚓 **Policía y nivel de búsqueda** (estrellas): comete crímenes y te perseguirán, embestirán tu auto y te arrestarán si te alcanzan. Aléjate para que baje el nivel.
- 💰 **Economía**: misiones de entrega (marcador amarillo), dinero que sueltan los peatones, multas al ser arrestado y gastos de hospital.
- 🔥 **Daño de vehículos**: choca demasiado y el motor arderá… sal antes de que explote.
- 🗺️ **Minimapa**, HUD con salud, velocímetro, dinero y estrellas.
- 🔊 **Sonido procedural** (WebAudio): motor, sirenas, choques y caja registradora.

## Estructura

```
index.html      pantalla de título, HUD y estilos
js/main.js      todo el juego (ciudad, físicas, IA, misiones, audio)
vendor/three.min.js   Three.js r128
```
