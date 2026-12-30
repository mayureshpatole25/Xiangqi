# Xiangqi

Chinese chess for the web and ARM64 handhelds running muOS. Play across the same board, invite a friend with a room code, challenge the computer or learn from the built-in tutor.

[Website](https://mayureshpatole.com/xiangqi) · [Play in a browser](https://mayureshpatole.com/xiangqi/play) · [Download for muOS](https://mayureshpatole.com/xiangqi/Xiangqi-muOS-arm64.zip) · [Installation and controls](handheld/README.md)

<img src="public/board.webp" width="480" alt="The opening Xiangqi position on a wooden board">

The website opens on **Realistic** with pictorial pieces. Switch to **Minimalist** for a flat board or **Battle** for animated captures. **Chinese** uses traditional characters in every style. **English** shows figures or icons. Play against the Medium computer on the practice board. You move first and can switch styles or languages without losing your position. **How to play** explains how to win and how each piece moves, with a video tutorial. Choosing **Play on the Web** carries your selections into the game without changing your saved defaults.

The handheld release is a native Linux ARM64 port for muOS at 640 × 480, tested on the Anbernic RG35XX Pro. It includes the shared rules, offline tutor and online rooms. The browser game adds a rotatable 3D board, Battle set and optional tutor chat.

## Files

- `public/site.html`, `site.css` and `demo.js` run the website and its independent practice board.
- `public/index.html` and `app.js` run the full game. The pieces, board, animation, rules, tutor and audio live alongside them.
- `rooms.js` validates online moves. `api/` serves the hosted game and `server.js` runs it locally.
- [`handheld/`](handheld/) contains the native port, asset generation scripts and the installable [ZIP](handheld/releases/Xiangqi-muOS-arm64.zip).

## Run

Requires Node.js 22 or later. From this folder, run `npm ci` once, then `npm start` and open [localhost:4173](http://localhost:4173). Open [localhost:4173/xiangqi](http://localhost:4173/xiangqi) for the website. The server listens on all local interfaces so phones on the same network can connect using the host computer's LAN address and port 4173. Set `HOST=127.0.0.1` for a computer-only preview. Set `PORT` to override the default port.

## Game modes and settings

The settings button opens the game menu.

- **Local** lets two people take turns on the same device.
- **Computer** offers Easy, Medium and Hard. You play White. The computer searches in a background worker.
- **Tutor** plays Black at the selected computer difficulty. Each turn explains the point of Black’s move, a legal response for White and one principle illustrated by those pieces. Examples include developing with tempo, defending a key square in advance and uncovering a cannon check. The first suggested move matches that defense. Move suggestions preview the piece and destination without playing the move. Pattern explores a second line or a counter when available. On phones, the latest message sits below the board and expands to show the conversation. Each turn has its own notes, so undo and redo restore the corresponding chat.
- **Online** offers instant matchmaking and private games by link or five-character room code. Both players need access to the same running server. The interface keeps your seat when reloading the same tab.
- **New game** opens Online, Local, Computer and Tutor. At the end of a game you can view the board or start a new one. Replacing an unfinished timeline requires confirmation.
- **Move review** steps one move at a time with the arrows, bracket keys or standard gamepad triggers. Cancel returns to the live board. The checkmark opens a confirmation before restoring a position or requesting it online. The other player can accept or decline.
- **Stats** in Settings shows wins, losses, win rate, streaks and dated results for all or one mode. Choose a username or Guest on first launch. Renaming keeps your record. Set your Local side before the first move. Computer and Tutor count from White’s side. Online results follow your seat. Browser data stays in local storage. The handheld keeps its own profile in game.json.
- **Board** switches between Realistic wood, Flat and the experimental [Battle set](https://mayureshpatole.com/xiangqi/play?set=battle). The direct link leaves your default preference intact. The web-only set uses silver and bronze figures on stone, seven close-up attacks, and a quiet metallic impact. Without WebGL the page uses Flat.
- **Coordinates** shows files a–i and ranks 1–10. The labels follow the viewing side in online games. Tutor shows them by default. Other modes start with them hidden. The first manual choice applies across all modes and persists on this device.
- **Appearance** starts in dark mode. The sun or moon in Settings switches the board surroundings and all menus between dark and light. This preference is saved locally.
- **Settings** offers English pieces or Traditional Chinese characters, four finishes, optional move dots and sound. The book shows the piece guide. The cube switches between overhead and perspective and restores the default zoom.
- **Realistic camera** supports dragging the background to orbit, wheel zoom at the pointer and two-finger pinch zoom.
- **Realistic captures** use one continuous motion. The captured piece glides upright into a pull-out tray as the attacker arrives. The trays sit on either side in landscape and above and below the board in portrait. They expand after eight captures per side. Reduced motion skips the animation. The computer searches during your move and waits at least 200 ms after it settles before playing.
- **Audio** uses four original ElevenLabs recordings served locally. The browser blends and filters them into six variations for each slide, placement, impact and landing. The sound switch persists on this device. No API credentials are required to play.

The local server validates moves and keeps rooms in memory. Restarting it clears local rooms. The winning side appears between the bottom controls after checkmate, stalemate or an online resignation. Confirmed takebacks remove a terminal result. Returning to that ending restores its original timestamp. Tournament adjudication for repetition and perpetual chase is outside v1.

## Tutor configuration

The engine plays independently of chat. The server uses the OpenAI Responses API with `gpt-5.4-mini` and `store: false`. Keep `OPENAI_API_KEY` in the server environment or the local ignored `.env.local`. The browser sends the move list, language, question and up to four recent chat messages to the game server. The server replays the moves and sends the position, recent play and ranked suggestions along with the conversation. Chat history stays in the current tab's memory. When OpenAI is unavailable, move explanations and pattern tips use the local rules engine. The question field appears when the game server has an OpenAI key.

The public endpoint limits requests to 15 per minute per IP on each running instance. Hosted games also share a daily ceiling of 250 API requests, configurable with `TUTOR_DAILY_LIMIT`. The private Blob usage counter stores only a UTC day and total. Deploy the server key only to the standalone game project.

## Hosting

The site lives at [mayureshpatole.com/xiangqi](https://mayureshpatole.com/xiangqi). New games and invites use `/xiangqi/play`. Existing `/xiangqi?room=…` and `/xiangqi?set=battle` links still go directly to the game. Keep `/xiangqi/api/` stable for installed handhelds.

The portfolio proxies the Xiangqi paths to a separate Vercel project. The routing marker in `vercel.json` distinguishes those requests from direct visits to the deployment. For a standalone deployment, adjust the hostname check in `api/tutor.js` and the proxy rule in `vercel.json`. The build needs `package*.json`, `build.js`, `rooms.js`, `vercel.json`, `public/`, `api/` and the ZIP in `handheld/releases/`. Only browser assets and the installable ZIP go into the static bundle.

Hosted rooms use a private Vercel Blob store with a server-only token. Mutations check the last read version before saving. Rooms expire after 12 hours of inactivity. The service supports 96 rooms and up to 512 individual moves of undo per game.

## Validation

Run `node --test tests/*.test.js` to check the site routes, download, room protocol, scoring, rig poses and contact points. Run `npm run build` for the static bundle.

Board rules reference: [World Xiangqi Federation rules](https://www.wxf-xiangqi.org/images/wxf-rules/2018_World_XiangQi_Rules_English2018.pdf).
