# 🎲 Games with Friends

Real-time party games you play in the browser with friends. Create a room, share the link (or the 4-letter code), and play together. No accounts needed.

## Games

| Game | Players | How it works |
|---|---|---|
| ✏️ **Scribble** | 2–12 | One player draws a word, everyone else races to guess it in chat. Faster guesses score more; letter hints appear over time. 3 rounds. |
| 🕵️ **Imposter** | 3–12 | Everyone gets the secret word except the imposter, who only knows the category. Two rounds of one-word clues, then vote. If caught, the imposter can still win by guessing the word. |
| ❌ **Tic-Tac-Toe** | 2+ | Classic 1v1. With more players it's "winner stays on": the loser rotates to the back of the queue. |
| 🔴 **Connect Four** | 2+ | Drop discs, connect four. Same winner-stays-on rotation. |
| ✊ **RPS Showdown** | 2–12 | Everyone throws rock/paper/scissors at once and scores a point for each player they beat. 5 rounds. |

Also included: room chat, a live scoreboard, host controls, and reconnects. If you refresh the page you keep your seat and score.

## Run it locally

```bash
npm install
npm start
```

Open http://localhost:3000. To play with friends on the same Wi-Fi, share `http://<your-computer's-LAN-IP>:3000`.

## Play online with friends anywhere

> ⚠️ This needs a **running Node.js server**: it keeps the rooms and relays moves in real time.
> Opening `public/index.html` directly, or hosting the `public/` folder on GitHub Pages, Netlify or Vercel,
> shows the landing page, but **Create/Join won't work**. The page will tell you it can't reach the game server.

**Easiest: Render (free).** Push this repo to GitHub, then go to [dashboard.render.com](https://dashboard.render.com) → **New → Blueprint** → pick this repo. It reads `render.yaml` and deploys automatically. Share the `https://….onrender.com` URL with friends. (Free instances sleep when idle; the first visit can take ~30s to wake up.)

Other options:
- **Railway / Fly.io / Heroku**: deploy as-is (`npm install`, `npm start`). The app reads `PORT` from the environment.
- **Quick share from your own computer**: run `npm start`, then in a second terminal `npx localtunnel --port 3000` (or `cloudflared tunnel --url http://localhost:3000`) and send friends the URL it prints.

Rooms live in memory, so restarting the server clears them.

## Development

```bash
npm run dev   # restart on file changes
npm test      # end-to-end smoke test: plays every game with 3 simulated players
```

### Project layout

```
server/
  index.js          Express + Socket.IO bootstrap
  rooms.js          rooms, players, host, chat, reconnects
  games/            one module per game (server-authoritative rules & timers)
    scribble.js imposter.js duel.js tictactoe.js connect4.js rps.js words.js
public/
  index.html style.css
  js/app.js         client core: lobby, players, chat
  js/games/*.js     one UI module per game
test/smoke.js
```

### Adding a game

1. Create `server/games/<name>.js` exporting `{ title, minPlayers, create(room), start?, action(room, g, pid, data), view(room, g, pid), join?, leave?, chat? }` and register it in `server/games/index.js`.
2. Create `public/js/games/<name>.js` calling `App.registerGame('<name>', { mount(el, app), update(gameView) })`, add its `<script>` tag to `index.html`, and add it to the `GAMES` list in `public/js/app.js`.

`view()` returns per-player state, so secret info (the Scribble word, the Imposter's identity) never reaches clients that shouldn't see it.
