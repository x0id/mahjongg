# Mahjongg

Mahjong solitaire for the browser, built to be played on iPad (add to Home Screen)
and on the Mac. It uses the board layouts, tile sets and backgrounds from KDE's
[KMahjongg](https://apps.kde.org/kmahjongg/) and
[libkmahjongg](https://invent.kde.org/games/libkmahjongg).

**Play:** https://x0id.github.io/mahjongg/

## Contents

| Path | What it is |
| --- | --- |
| `web/` | The web app (static files, no build step). Published to the `gh-pages` branch. |
| `build-assets.py` | Regenerates `web/data/` from the original KDE files in `kde-assets/`. |
| `kde-assets/` | Original KMahjongg layouts and libkmahjongg tilesets/backgrounds (`.svgz`). |
| `Dockerfile`, `kmahjongg-launch.sh`, `KMahjongg.app` | Runs the real KMahjongg in Docker + XQuartz on macOS, with a clickable launcher. |

## Features

- 72 layouts, 6 tile sets, 6 backgrounds
- Deals are always solvable; shuffle re-deals the remaining tiles solvably
- Hint, undo/redo, restart, game numbers, timer and best time per layout
- Saves the game in progress; works offline once added to the Home Screen
- Keyboard: ⌘Z / ⇧⌘Z undo/redo, H hint, S shuffle, N new game

## Develop

```sh
python3 build-assets.py              # only needed if kde-assets/ changes
cd web && python3 -m http.server 8000
```

Publish the site after committing changes to `web/`:

```sh
git subtree push --prefix web origin gh-pages
```

## License

GPL-2.0-or-later. The layouts and artwork are from KDE's KMahjongg and libkmahjongg
(© their respective authors, GPL-2.0-or-later); see the `.desktop` files in
`kde-assets/` for per-item authorship.
