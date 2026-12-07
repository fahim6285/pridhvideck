# Data files PridhviDeck expects

Place these next to `index.html`. Paths are relative to the repository root.

## img/

| File | What it is |
|---|---|
| `manifest.json` | tile index (already in this repository) |
| `overview.jpg` | whole-Earth satellite mosaic |
| `night.jpg` | night-lights image |
| `sky.jpg` | star background |
| `etopo16.png` | elevation image (about 8.5 MB; needed at start-up) |
| `t_*.jpg` | satellite tiles at several zoom levels |
| `p_*.txt` | elevation or detail tiles |

## data/

`airports.json`, `borders.bin.txt`, `countries.json`, `lakes.bin.txt`, `land.bin.txt`, `peaks.json`, `places.json`, `places2.json`, `ports.json`, `quakes.json`, `rail.bin.txt`, `regions.json`, `rivers.bin.txt`, `roads.bin.txt`, `urban.bin.txt`, `volcanoes.json`

## How to add them on GitHub

Open the repository, choose Add file, then Upload files, and drag the folders in. GitHub accepts up to 100 files and 25 MB per file in one commit, so upload `img/` tiles in several batches.

The live copy of the app has all of these files.
