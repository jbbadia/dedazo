# Rociobable 🐶🍻 — ¿Quién es más probable que…?

Juego multijugador en tiempo real para jugar con amigos desde el móvil: sala privada con código y contraseña, preguntas escritas por los propios jugadores, votación secreta, resumen final y modo bebida (bebe quien salga elegido; se puede desactivar). Con Rocío al mando: olfatea al culpable y cada 5 rondas hay brindis en su honor.

**Poderes secretos** (de 2 a 5 por jugador según las preguntas de la partida, o los que fije el administrador; un solo uso cada uno y se activan antes de votar): 🚨 botón de emergencia, 👉 la orden, 🛡️ escudo, ✖️2 ronda doble, 🪤 trampa, 🎤 interrogatorio, 💰 robo, 🪞 espejo, 🤝 alma gemela, 🔮 vidente, 🎯 doble o nada y 🥔 patata caliente.

**Eventos sorpresa** (en cualquier momento de una ronda): 🐶 favorita de Rocío, 🌪️ caos absoluto, 💣 bomba, 🙃 mundo al revés, 🦴 el hueso, 🚿 hora del baño, 🎁 premio de Rocío, ⚔️ duelo, 🥂 brindis general y ⏱️ reloj ciego.

## Jugar fuera de casa

[![Publicar en Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/jbbadia/dedazo)

La web se publica en https://jbbadia.github.io/dedazo/ y el servidor en Render, porque GitHub Pages no puede ejecutarlo.

1. Pulsa el botón, entra con tu cuenta de GitHub y confirma. Render te da una dirección `https://….onrender.com`.
2. Guárdala como variable del repositorio `SERVER_URL` y lanza el flujo «Web (GitHub Pages)»:

```bash
gh variable set SERVER_URL --body https://TU-SERVICIO.onrender.com
gh workflow run pages.yml
```

Con el plan gratuito, tras 15 minutos sin uso el servidor se duerme: la primera visita tarda cerca de un minuto y las salas anteriores se borran.

## Jugar en casa

Necesitas [Node.js](https://nodejs.org) 24 o superior.

```bash
npm install
npm run build
npm start
```

Al arrancar se muestran las direcciones. Para jugar en casa, abre en todos los móviles (mismo Wi-Fi) la dirección `http://192.168.x.x:3000` que aparece en la consola; el enlace y el código QR de la sala usan la dirección desde la que entre el administrador. Si Windows pregunta por el cortafuegos, permite el acceso en redes privadas.

Hacen falta **2 jugadores** como mínimo. Entre dos se puede votar a uno mismo (si no, siempre habría empate).

## Desarrollo

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor (puerto 3000) y web con recarga en caliente (http://localhost:5173) |
| `npm test` | Reglas y partidas completas por WebSocket contra el servidor real |
| `npm run test:e2e` | Partida en tres navegadores (requiere `npm run build` y Edge; `BROWSER_CHANNEL=chrome` para Chrome) |
| `npm run typecheck` | Comprobación de tipos |

Si el puerto 3000 está ocupado, define `PORT` (en PowerShell: `$env:PORT=3456; npm start`). Vale para `npm start` y `npm run dev`.

Para probar varios jugadores en un mismo ordenador basta con abrir varias pestañas.

## Arquitectura

```
shared/              Contrato común: tipos, eventos, límites y validaciones
server/src/
  game/service.ts    Comandos del juego: permisos y estados (la autoridad)
  game/rules.ts      Reglas puras: barajar, recuento, estadísticas
  game/snapshot.ts   Qué ve cada jugador (frontera de privacidad)
  realtime/          Socket.IO y presencia de jugadores
  db/                SQLite: migraciones y repositorio (único sitio con SQL)
client/src/          React: screens/, components/, net/useGame.ts
```

El cliente solo envía intenciones (`vote:cast`, `round:next`…). El servidor las valida contra la base de datos, las aplica en una transacción y envía a cada jugador su propia vista del estado.

**Añadir una función:** evento en `shared/types.ts` → comando en `service.ts` → registro en `gateway.ts` → datos en `snapshot.ts` → pantalla. Para cambiar la base de datos, añade una migración nueva en `db/database.ts`; no edites las existentes.

## Cómo se comporta en los casos límite

- **Recargar o bloquear el móvil** recupera la sesión y el voto. También sobrevive a un reinicio del servidor.
- **Alguien sin conexión** deja de bloquear la votación a los 30 s. El administrador puede además cerrarla a mano.
- **Administrador ausente** más de 2 minutos, o que sale: el control pasa a otro jugador.
- **Entrar de nuevo con el mismo nombre** (otro móvil): posible si está activado «Salir y volver a entrar» y ese jugador salió o lleva 30 s desconectado. Al administrador desconectado no se le puede suplantar así.
- **Expulsar** bloquea ese nombre; «Cambiar contraseña» impide que vuelva con otro. Los votos que tenía recibidos en la ronda abierta se devuelven.
- **Salas sin actividad** se borran a las 24 h.
- Al volver al lobby se vacían las preguntas para escribir otras nuevas.

## Publicarlo

```bash
docker build -t dedazo .
docker run -p 3000:3000 -v dedazo-data:/app/data dedazo
```

Sirve cualquier hosting que admita un proceso Node persistente con WebSockets y disco (Railway, Render, Fly.io, un VPS). No sirve el alojamiento estático ni *serverless*. Ponlo detrás de HTTPS y define `TRUST_PROXY=1` si hay un proxy delante, que además debe conservar la cabecera `Host`. Está pensado para una sola instancia; para varias habría que compartir la presencia y la base de datos.

| Variable | Por defecto |
| --- | --- |
| `PORT` | 3000 |
| `DATABASE_FILE` | `data/dedazo.db` |
| `VOTE_GRACE_MS` | 30000 |
| `HOST_TRANSFER_MS` | 120000 |
| `ROOM_TTL_HOURS` | 24 |
| `ACCESS_PER_MINUTE` (crear/entrar por IP) | 60 |
| `ACTIONS_PER_5S` (por conexión) | 40 |
| `TRUST_PROXY` | desactivado |
| `ALLOWED_ORIGINS` (webs externas que pueden conectarse) | ninguna |

La contraseña de sala se guarda legible en la base de datos porque el administrador necesita consultarla; los tokens de sesión se guardan solo como hash.
