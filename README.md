# Marina Guardian

**A weather app for the world's water.** Spin a 3D Earth, tap a red marker on an estuary, sea, lake or river, and see what the water is like right now, which endangered species live there, what you can do to help them, and how to enjoy the water without harming it.

**Live site:** https://ferasalmomani.github.io/marina-guardian/

![Marina Guardian: 3D globe with the Gulf Stream path and a live water-quality card for the Outer Banks](docs/screenshot.png)

## The story

Marina Guardian started at the **2023 NASA International Space Apps Challenge**. **Team Space-Bound** built it at the **Amman, Jordan** local event for the challenge [*What's Up With This Water?*](https://www.spaceappschallenge.org/2023/challenges/whats-up-with-this-water/), and the project was selected as a **Global Nominee**.

The challenge:

> Have you ever been swimming in a natural body of water and felt curious about the microscopic and larger life all around you? Your challenge is to create an app that notifies people of endangered species in the bodies of water around them, explains what they can do to help preserve those species, and informs them how to use the water for recreation in a respectful way.

Our answer was a site that feels like a weather app, but for water. You land on a striking 3D Earth (71% water, 29% land) with red markers on bodies of water. Clicking a marker shows the coordinates, water quality, the endangered species living there, practical steps to protect them, guidance on responsible recreation, and where the water comes from. A swimmer in North Carolina, for example, learns that the water around them arrived in the Gulf Stream.

The original hackathon build (HTML/CSS/JS with a PHP back end on a free host) went offline when the host shut down. This repository is a complete rebuild of the same concept as a fast static site that pulls live data.

## Features

- **Interactive 3D globe** (three.js + globe.gl) with NASA night-lights and Blue Marble textures, an atmosphere glow, ocean specular highlights, auto-rotate, drag to rotate and scroll or pinch to zoom.
- **24 bodies of water** worldwide, including 11 NOAA National Estuarine Research Reserves (Chesapeake Bay, Elkhorn Slough, Apalachicola, North Inlet–Winyah Bay, Padilla Bay, Rookery Bay, Kachemak Bay and more) and global sites such as the Gulf of Aqaba, the Dead Sea, the Great Barrier Reef, the Mediterranean, the Amazon, Lake Baikal and the vaquita's Upper Gulf of California.
- **Weather-style water card:** a big water temperature, a 0–10 **swim index** gauge, and tiles for dissolved oxygen, salinity, pH and turbidity. Every value is labelled **LIVE** or **REFERENCE**.
- **Live USGS data** for 10 US waters, fetched directly from your browser.
- **Endangered and threatened species**, each with IUCN Red List and US ESA status, a Wikimedia Commons photo and a concrete "how to help" action.
- **Responsible recreation tips** for each place, plus NOAA's marine-wildlife viewing distances.
- **"Where your water comes from"**: an animated path on the globe tracing the current or river that feeds each place (Gulf Stream, Susquehanna, Selenga, Bab-el-Mandeb to Aqaba, and others).
- **Near me:** browser geolocation ranks the nearest waters. Your location never leaves your device.
- Search by water or species (for example "sturgeon" or "turtle"), filters (NERRS, Live data, Critically endangered), deep links (`#chesapeake-bay`), dark and light modes, °C/°F, a responsive mobile bottom sheet, keyboard navigation (`/` focuses search, `Esc` closes) and support for reduced motion.

## Live vs reference data

| Badge | Meaning |
| --- | --- |
| **LIVE** | Latest reading from the [USGS Water Services Instantaneous Values API](https://waterservices.usgs.gov/docs/instantaneous-values/) (`parameterCd=00010,00300,00095,00480,00400,63680`), requested by your browser when you open a card. Readings older than 72 hours and USGS no-data sentinels are discarded. When a station reports specific conductance but not salinity, salinity is derived with the PSS-78 equation and labelled as derived. |
| **REFERENCE** | Typical summer surface values compiled from NERRS System-Wide Monitoring Program records and published monitoring programmes. They are used where no public real-time station exists, or for any parameter a station doesn't measure. They are never shown as live. |

USGS stations used for live data (all verified to return current values):

| Water | USGS station | Parameters reporting |
| --- | --- | --- |
| Chesapeake Bay | [01579550](https://waterdata.usgs.gov/monitoring-location/01579550/) Susquehanna River near Darlington, MD | temp, DO, conductance, pH, turbidity |
| Jug Bay, Patuxent River | [01594441](https://waterdata.usgs.gov/monitoring-location/01594441/) Patuxent River at Governor Bridge, MD | temp, DO, conductance, pH, turbidity |
| Albemarle–Pamlico Sound | [0208114150](https://waterdata.usgs.gov/monitoring-location/0208114150/) Roanoke River near Westover, NC | temp, DO, conductance, salinity, pH |
| North Inlet – Winyah Bay | [02110815](https://waterdata.usgs.gov/monitoring-location/02110815/) Waccamaw River near Hagley Landing, SC | temp, DO, conductance, salinity |
| Apalachicola Bay | [02359170](https://waterdata.usgs.gov/monitoring-location/02359170/) Apalachicola River near Sumatra, FL | temp, DO, conductance |
| Rookery Bay | [255432081303900](https://waterdata.usgs.gov/monitoring-location/255432081303900/) Faka-Union River near the mouth, FL | temp, conductance, salinity |
| Tampa Bay | [02301721](https://waterdata.usgs.gov/monitoring-location/02301721/) Alafia River at Gibsonton, FL | temp, conductance |
| San Francisco Bay | [374938122251801](https://waterdata.usgs.gov/monitoring-location/374938122251801/) NE shore of Alcatraz Island, CA | temp, DO, conductance |
| Padilla Bay | [12200500](https://waterdata.usgs.gov/monitoring-location/12200500/) Skagit River near Mount Vernon, WA | temp |
| Kachemak Bay | [15239070](https://waterdata.usgs.gov/monitoring-location/15239070/) Bradley River near Homer, AK | temp |

The **swim index** is a transparent weighted score: temperature comfort 35%, dissolved oxygen 25%, clarity 25% and pH 15%, renormalised over whichever values are available. It does **not** measure bacteria, algal toxins or currents, so always check local advisories.

## Data sources

- NOAA [National Estuarine Research Reserve System](https://coast.noaa.gov/nerrs/): System-Wide Monitoring Program (SWMP)
- NERRS [Centralized Data Management Office (CDMO)](https://cdmo.baruch.sc.edu/)
- [USGS Water Services](https://waterservices.usgs.gov/), Instantaneous Values API
- NOAA Fisheries [Marine Life Viewing Guidelines](https://www.fisheries.noaa.gov/topic/marine-life-viewing-guidelines) ("Watching marine wildlife")
- [IUCN Red List](https://www.iucnredlist.org/) and US Endangered Species Act listings (NOAA Fisheries and USFWS)
- NASA Blue Marble, Black Marble and topography imagery, via [three-globe](https://github.com/vasturiano/three-globe) example textures
- Species photos from [Wikimedia Commons](https://commons.wikimedia.org/). Each photo links to its file page for author and licence.

All content lives in [`public/data/locations.json`](public/data/locations.json), and every location has its own `sources` list. [`public/data/sources.json`](public/data/sources.json) lists the global sources.

## Run locally

```bash
git clone https://github.com/FerasAlmomani/marina-guardian.git
cd marina-guardian
npm install
npm run dev        # http://localhost:5173/marina-guardian/
npm run build      # static output in dist/
npm run preview    # serve the production build
```

`npm run images` refreshes species photo URLs from the Wikipedia REST API. It is only needed after you add a species.

No API keys, accounts or back end. Pushing to `main` deploys to GitHub Pages through [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

### Project layout

```
index.html               app shell
src/main.js              list, search, filters, detail panel, near-me
src/globe.js             3D globe (markers, rings, animated water paths)
src/usgs.js              USGS live data client + PSS-78 salinity
src/swim.js              swim index
src/about.js             about dialog
public/data/*.json       locations, species, sources
public/textures/         globe textures
scripts/resolve-images.mjs
```

## Contributing

Conservation statuses and station availability change. If you spot something outdated, or want to add a body of water, open an issue or a pull request with a source.

## License

[MIT](LICENSE) © Feras Almomani
