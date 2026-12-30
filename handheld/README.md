# Xiangqi for muOS

Xiangqi runs natively on ARM64 Linux handhelds with muOS, SDL2 and a 640 × 480 screen. The reference device is the Anbernic RG35XX Pro running muOS 2606.0.

## Install

1. Download [Xiangqi-muOS-arm64.zip](releases/Xiangqi-muOS-arm64.zip) and unzip it on your computer.
2. Merge the contents of `MUOS`, `ROMS` and `ports` into the matching folders at the root of your muOS card. Create missing folders. Keep existing files for other games. When updating, preserve `ports/xiangqi/game.json` for your profile, saves and room identity.
3. Open **Explore Content → Xiangqi**. If prompted for a core, choose **External - Ports**. Use the **Modern** control scheme for the button layout below.

The [folder launch file](https://muos.dev/installation/launch-files) at `MUOS/info/launch/Xiangqi.cfg` points to `ROMS/Xiangqi/Xiangqi.sh`. The launcher and `ports/xiangqi` belong on the same card. If you use two cards, put the launch file on the card configured for Folder Launch Files.

## Controls

| Control | Action |
| --- | --- |
| D-pad or left stick | Move the cursor or change a setting |
| B | Select, place, or confirm |
| A | Cancel selection or go back |
| Start or Menu | Settings and exit |
| L2 / R2 or L1 / R1 | Review one move back or forward |
| X or Y | Piece guide or full Tutor lesson. Press right to open Pattern. |
| Select | Preview a Tutor suggestion, or toggle coordinates in other modes |

During review, press B to open a confirmation and B again to restore the selected position. Online, this sends a request that the other player can accept or decline. A backs out of the dialog, then leaves review. Starting a new game opens Online, Local, Computer and Tutor. You can also choose View board at the end of a game.

Set a username on first launch or choose Guest. Change it under Settings. Open Stats and press left or right to filter by game type. Choose your side for Local before making the first move. The handheld stores its own profile and game history. The 3D Battle set is exclusive to the web game.

Computer, Tutor and Local keep independent timelines in `game.json`. Online connects to the existing Xiangqi room service over Wi-Fi, with the same private codes, matchmaking and move requests as the website. Return to Online to resume an active room. Choose Leave room to finish.

The handheld uses the website's rules, offline strategy lessons and six takes of each sound. The realistic board uses an orthographic render of the website's carved set. Camera controls and free-form chat are available on the web. The search routine in `engine.h` mirrors `computer.js` and hands every move back to `rules.js` for validation.

## Build

Use Node.js 22+, Python 3, Zig 0.13.0, the ARM64 SDL2 cross-development files, Chromium and Playwright. The build downloads [QuickJS](https://bellard.org/quickjs/) and checks its SHA-256 digest. The release graphics use Avenir Next and PingFang TC on macOS.

Run `npm ci` and `npm start` in the repository root. In another terminal, run the following from `handheld/`. If you already have the Leaf toolchain, set `LEAF_VENV` to its absolute directory and skip the first block.

```sh
python3 -m venv dist/toolchain
dist/toolchain/bin/pip install ziglang==0.13.0
(
  set -e
  cd dist/toolchain
  for pkg in libsdl2-dev libsdl2-2.0-0; do
    curl -fsSL "https://deb.debian.org/debian/pool/main/libs/libsdl2/${pkg}_2.26.5+dfsg-1_arm64.deb" -o "$pkg.deb"
    ar -p "$pkg.deb" data.tar.xz | tar -xJf -
  done
)
```

To use an existing browser installation, set `PW_MODULE` to the absolute path of Playwright Core’s `index.mjs` and `HEADLESS_SHELL` to the Chromium headless shell. Otherwise set up Playwright under the ignored build directory.

```sh
npm install --prefix dist/browser playwright-core@1.57.0
dist/browser/node_modules/.bin/playwright-core install chromium --only-shell
export PW_MODULE="$PWD/dist/browser/node_modules/playwright-core/index.mjs"
```

```sh
./build.sh all
./build.sh zip
```

The second command updates the release archive at `releases/Xiangqi-muOS-arm64.zip`. The packager only includes the game, assets, QuickJS license and Explore Content launcher. You can override the local game URL with `GAME_URL`, scratch directory with `WORK`, staged files with `OUT` and Zig executable with `ZIG`.

### Offscreen checks on macOS

The preview uses Clang, SDL2 headers and the pygame-ce library. If using a new toolchain, prepare the Mac dependencies first.

```sh
dist/toolchain/bin/pip install pygame-ce==2.5.6
curl -fsSL https://codeload.github.com/libsdl-org/SDL/tar.gz/refs/tags/release-2.26.5 | tar -xz -C dist/toolchain SDL-release-2.26.5/include
```

```sh
./build.sh mac
node check.mjs
```

## Validation

Moved to Explore Content on the RG35XX Pro running muOS 2606.0. Pre- and post-move SHA-256 manifests matched. The new launcher restored the same saved Tutor position in offscreen mode. Offscreen device runs exercised all difficulty levels, five Tutor turns, saved Local play across restarts, undo and redo. A temporary private room exchanged moves with the live website and was closed. The controller database mapped B to confirm and A to back. Mac tests covered both languages and board styles. Native search matched 1,398 JavaScript positions for legal move order, check and evaluation. Physical controls, speaker playback and the visible frontend launch remain untested.
