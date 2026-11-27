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

## Deploy on Vercel (recommended, free)

1. In [vercel.com](https://vercel.com) → **Add New → Project** → import this GitHub repo.
2. Leave the settings as they are. `vercel.json` already sets the build (`npm run build`) and output folder (`public`).
3. Deploy, then share your `https://<project>.vercel.app` link.

**How it works on Vercel:** Vercel can't run an always-on game server, so the site runs in **peer-to-peer mode**.
Whoever clicks **Create a room** hosts the game inside their own browser tab, and friends connect to that tab directly
(WebRTC via [PeerJS](https://peerjs.com); its free public service only introduces the browsers to each other).
No accounts or API keys are needed.

Things to know in peer-to-peer mode:
- **The host must keep their tab open.** Closing or refreshing it ends the room (you'll get a warning first). Guests can refresh freely and keep their score.
- On a few strict networks (some offices, schools or mobile carriers), direct connections can be blocked. If a friend can't join, try another network such as Wi-Fi instead of mobile data, or let someone else host.

## Other ways to run it

The same app also runs as a classic server (Express + Socket.IO), where rooms live on the server and nobody has to stay "host":

```bash
npm install
npm start          # http://localhost:3000
```

- **Render**: dashboard.render.com → New → Blueprint → pick this repo (uses `render.yaml`).
- **Railway / Fly.io / Heroku**: deploy as-is (`npm install`, `npm start`; reads `PORT`).
- **Share from your own computer**: `npm start`, then `npx localtunnel --port 3000` and send friends the URL.

The page picks the mode automatically: Socket.IO when the Node server is present, peer-to-peer otherwise.

## Development

```bash
npm run dev   # restart on file changes
npm test      # end-to-end smoke test: plays every game with 3 simulated players
npm run build # rebuild public/js/p2p.bundle.js (peer-to-peer layer) after changing server/ or client-net/
```

### Project layout

```
server/
  index.js          Express + Socket.IO bootstrap (server mode)
  rooms.js          rooms, players, host, chat, reconnects
  games/            one module per game (server-authoritative rules & timers)
    scribble.js imposter.js duel.js tictactoe.js connect4.js rps.js words.js
client-net/index.js  peer-to-peer mode: runs server/rooms.js in the host's browser over WebRTC
public/
  index.html style.css
  js/p2p.bundle.js  built from client-net/ (committed, and rebuilt by Vercel)
  js/app.js         client core: lobby, players, chat
  js/games/*.js     one UI module per game
test/smoke.js
```

### Adding a game

1. Create `server/games/<name>.js` exporting `{ title, minPlayers, create(room), start?, action(room, g, pid, data), view(room, g, pid), join?, leave?, chat? }` and register it in `server/games/index.js`.
2. Create `public/js/games/<name>.js` calling `App.registerGame('<name>', { mount(el, app), update(gameView) })`, add its `<script>` tag to `index.html`, and add it to the `GAMES` list in `public/js/app.js`.

`view()` returns per-player state, so secret info (the Scribble word, the Imposter's identity) never reaches clients that shouldn't see it.
