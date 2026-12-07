# Data in this repository

| Folder | Contents |
|---|---|
| `img/overview.jpg` | whole-Earth satellite mosaic |
| `img/night.jpg` | night-lights image |
| `img/sky.jpg` | star background |
| `img/etopo16.part1` to `part3` | elevation image, stored in three parts and joined by the app |
| `img/manifest.json` | index of extra detail imagery tiles |
| `data/*.json` | countries, regions, cities, peaks, volcanoes, airports, ports, earthquakes |
| `data/*.bin.txt` | land, lakes, rivers, urban areas, roads, railways and borders (compressed, text-encoded) |
| `data/roads.bin.txt.part1`, `part2` | roads layer, stored in two parts and joined by the app |

All files are loaded by `js/app.js` when the page opens. Sources are listed in [CREDITS.md](CREDITS.md).
