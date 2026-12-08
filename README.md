# Last Light Home

An original first-person zombie survival shooter (3D, built with Three.js) that runs in any modern browser.
One night, one city, one ferry at dawn: fight through three chapters and a finale
to reach the Morning Star before it leaves the harbor.

Everything (models, textures, maps, sound) is generated in code, so the whole game is just four files:

| File | What it is |
|---|---|
| `index.html` | The page and menus |
| `game.js` | The game |
| `three.min.js` | The Three.js 3D engine (MIT license), bundled so it works offline |
| `config.js` | **Your personal message.** Edit this one. |

## 1. Personalize it

Open `config.js` in any text editor (Notepad, TextEdit, VS Code). Everything personal lives there, and it's already
filled in for Em Em. Edit any line between the quotes:

| Field | Where she sees it |
|---|---|
| `to`, `from`, `message` | The opening dedication screen, and again after the finale |
| `heroName` | The survivor she plays as |
| `keepsakes` | 8 short lines hidden in side rooms, about two per chapter. A Keepsakes page in the menu keeps the ones she's found |
| `safeNotes` | 4 notes pinned at the start of each chapter. She walks over one in the first few steps |
| `secretCodes`, `secretHint` | A keypad door near the warehouses in the finale (Harbor Light). Any listed code opens it |
| `secretLetter` | The letter waiting in the candle-lit room behind that door. She can reread it from the Keepsakes page |
| `afterCredits` | The last line that fades in at the very end |

Rules for editing: keep the quotes, end every list line with a comma, and write `\n` for a line break.
The letter sits between backticks (`` ` ``), so it can span many lines and use normal quotes.
The story itself (Theo, Captain Varga, the ferry) is unchanged.

Testing tip: keepsakes and the letter are remembered in the browser. If you test it yourself, open the game in a
private window so her copy starts fresh.

## 2. Test it on your computer

Double-click `index.html`. It opens in your browser and plays offline
(fonts fall back to system fonts without internet).

## 3. Put it online (free)

### Easiest: Netlify Drop (no account needed to try, about 1 minute)
1. Go to https://app.netlify.com/drop
2. Drag the whole `last-light-home` folder onto the page.
3. You get a link like `https://something-random.netlify.app`. Sign up (free) to keep it
   permanently and to rename it under Site settings → Change site name,
   e.g. `https://for-her-name.netlify.app`.

### GitHub Pages
1. Create a new public repository on GitHub (e.g. `last-light-home`).
2. Click **Add file → Upload files** and upload `index.html`, `game.js`, `config.js`, `three.min.js`.
3. Go to **Settings → Pages**, set Source to **Deploy from a branch**, branch `main`, folder `/ (root)`, and Save.
4. After a minute the game is live at `https://YOUR-USERNAME.github.io/last-light-home/`.

To change the message later, edit `config.js` and upload it again (Netlify: drag the folder again
onto your site's Deploys page; GitHub: upload the new `config.js`).

## How to play

| Key | Action |
|---|---|
| Click | Capture the mouse to look around |
| W A S D / arrows | Move |
| Shift | Sprint |
| Mouse | Look and aim (headshots do triple damage) |
| Left click | Shoot (hold for automatic fire), or slash with the katana |
| Right click / V | Shove zombies back |
| R | Reload |
| 1 / 2 / 3 | Pistol / main gun / katana (mouse wheel or Tab cycles) |
| F | Flashlight on or off (sleeping zombies spot you less in the dark) |
| H | Show or hide the on-screen control list |
| Q | Use a med kit |
| X | Adrenaline shot (+20 health, faster for 10 seconds) |
| G | Throw a firebomb (look up to throw further) |
| E | Pick up guns, use switches, seal the safe house door |
| Space | Mash to kick off a Leaper |
| M / Esc | Mute / Pause (frees the mouse) |

**The infected:** Rotters (the common horde), Runners (fast and fragile), Crawlers (aim low),
Riot zombies (armored, go for the head), Firebugs (burst into flames when they die), Leapers (pounce and pin you), Sporebacks
(burst into toxic clouds), Howlers (scream to summon a horde), and the Juggernaut (charges).

**Story:** Theo, the hero's kid brother, has been missing for three nights. A radio voice, Captain Varga of the
ferry Morning Star, says the boat leaves at dawn. Follow Theo's trail of notes across the city
(9 to find) and find out if he made it.

**Chapters and bosses:**
1. Ashfall Avenue · boss: The Foreman
2. The Long Drain · boss: The Mother (spits spore clouds, births zombies)
3. Midnight Carnival · generator crescendo, then boss: The Ringmaster (summons hordes)
4. Harbor Light · light the beacon, hold the pier, then boss: The Alpha blocks the ferry

**Weapons:** a katana (key 3, always with you: a wide, nearly silent slash that cuts through riot armor), service pistol and revolver (sidearms), pump shotgun, combat shotgun, carbine,
machine pistol, hunting rifle (shoots through several zombies) and the flare launcher (explosive).
Each gun has its own model with working parts: slides lock back, pumps and bolts cycle, magazines drop on reload and shells fly out.

**Coins and the armory:** zombies drop coins, specials and bosses drop more, and every note is worth 25.
At each safe house you can spend them on guns, ammo, med kits, adrenaline, firebombs and upgrades
(extended mags, hollow points, a Kevlar vest).

**Healing:** med kits (Q), adrenaline shots (X) and bandages you pick up off the ground.

**Every run is different:** the streets are laid out fresh each time you start a chapter, with side rooms to loot.
Each chapter also throws two surprise jobs at you from this list: find a fuse to power a door, hold a room while a
shutter grinds open, burn out a flesh nest that keeps spawning the dead, survive a room that locks you in, or cross a
stretch where the lights die. Some zombies are asleep or busy feeding, so you can sneak past or get the first shot.

Each chapter's safe house stays locked until its boss is dead.
**Checkpoints and saving:** every new area you reach is a checkpoint and saves automatically. If you die, choose Revive at checkpoint to get back up there with the gear you had. Save and quit (in the pause menu) keeps your spot, and Continue in the main menu picks up from the last checkpoint, on the same map. Progress and difficulty are saved in the browser.

**Difficulties:**

- **Story:** gentle hits. Zombies never come back: once you put one down it stays down, even after a revive or Continue.
- **Survivor:** the intended challenge. Nothing new wanders in while you play, but reviving or continuing at a checkpoint brings back the zombies ahead of that checkpoint.
- **Nightmare:** harder hits, and the city keeps sending more: stragglers, hordes and specials never stop. Checkpoints also restock the zombies ahead.

On every difficulty, scripted fights (boss roars, alarms, the timed holdouts and the finale) still send their waves.

**Graphics:** High (default) adds detailed surfaces, wet reflective floors, film grain, glow and color grading. If it runs slowly, pick Low in the main menu.

Needs a keyboard and mouse (desktop or laptop). Mouse sensitivity is in the menu and the pause screen.
