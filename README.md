# PridhviDeck

An interactive 3D Earth globe that zooms from space down to street level, with satellite imagery, night lights, elevation, borders, rivers, roads, railways, cities, airports, ports, volcanoes, peaks and recent earthquakes.

Free and open source (MIT). Made by [Fahimuddin Shaik](https://github.com/fahim6285) for students, teachers and curious minds. A companion to [Orrery](https://github.com/fahim6285/orrery) (the Solar System viewer) and [Earth Atlas](https://github.com/fahim6285/earth-atlas).

## What is in this repository

This repository holds the **application code** only:

```
index.html        the page and its controls
js/app.js         app logic, interface and loading
js/core.js        geometry and projection helpers
js/engine.js      3D engine, tile streaming and layers
js/models.js      3D models and symbols
js/shaders.js     shaders for the globe, atmosphere and night lights
js/three.min.js   three.js (MIT), bundled
img/manifest.json tile index used by the engine
```

## Map data and imagery are not included yet

The full app needs about 45 MB of data (satellite tiles, an elevation image, night lights, and vector layers for borders, rivers, roads, rail, places and more). That is too large to publish in one step, so it is not in this repository yet.

Until the `data/` and `img/` folders are added, the app will not start from GitHub alone. See [DATA.md](DATA.md) for the exact list of files the app expects and how to add them.

## Run it on your computer

After the data folders are in place:

1. Download this repository (Code, then Download ZIP) and unzip it.
2. In that folder run `python3 -m http.server 8000`, then open `http://localhost:8000` in Chrome, Edge or Firefox.

Opening `index.html` by double-click will not work, because browsers block local data files.

## Credits and licence

See [CREDITS.md](CREDITS.md), [LICENSE](LICENSE) (MIT, for the code) and [DISCLAIMER.md](DISCLAIMER.md).
