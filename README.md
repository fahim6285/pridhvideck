# PridhviDeck

![PridhviDeck preview](docs/preview.jpg)

An interactive 3D Earth globe that zooms from space down to street level, with satellite imagery, night lights, elevation, borders, rivers, roads, railways, cities, airports, ports, volcanoes, peaks and recent earthquakes.

**Live app: [fahim6285.github.io/pridhvideck](https://fahim6285.github.io/pridhvideck/)** (opens in any modern browser, nothing to install)

Free and open source (MIT). Made by [Fahimuddin Shaik](https://github.com/fahim6285) for students, teachers and curious minds. A companion to [Orrery](https://github.com/fahim6285/orrery) (the Solar System viewer) and [Earth Atlas](https://github.com/fahim6285/earth-atlas).

## Controls

Scroll to zoom, drag to move, right-drag (or Ctrl-drag) to tilt and rotate, double-click to dive in. Use the search box to find places, peaks, landmarks or a latitude and longitude, and the layers button to switch map layers on and off.

## Run it on your computer

1. Download this repository (Code, then Download ZIP) and unzip it.
2. In that folder run `python3 -m http.server 8000`, then open `http://localhost:8000` in Chrome, Edge or Firefox.

Opening `index.html` by double-click will not work, because browsers block local data files.

## What is inside

```
index.html        the page and its controls
js/               app logic, 3D engine, shaders, models and three.js (MIT)
data/             map layers and place lists
img/              Earth imagery, night lights, elevation and star background
```

Larger files are stored in parts (`*.part1`, `*.part2`, ...) and joined by the app when it loads. See [DATA.md](DATA.md).

## Credits and licence

See [CREDITS.md](CREDITS.md), [LICENSE](LICENSE) (MIT, for the code) and [DISCLAIMER.md](DISCLAIMER.md).
