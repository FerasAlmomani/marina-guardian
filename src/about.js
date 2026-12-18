const BASE = import.meta.env.BASE_URL;

export async function renderAbout(el, locations) {
  let sources = [];
  try {
    sources = (await (await fetch(`${BASE}data/sources.json`)).json()).sources;
  } catch {
    /* the about box still works without the list */
  }
  const live = locations.filter((l) => l.usgs);
  const nerrs = locations.filter((l) => l.nerrs);

  el.innerHTML = `
    <p class="eyebrow">NASA Space Apps Challenge 2023 · Team Space-Bound · Amman · Global Nominee</p>
    <h2 id="about-title">About Marina Guardian</h2>
    <p class="lead">Have you ever swum in a lake or the sea and wondered what was living around you? Marina Guardian works like a weather app for water. Pick a body of water to see its conditions, the endangered species that live there, what you can do to protect them, and how to enjoy the water without harming it.</p>

    <h3>The story</h3>
    <p>Marina Guardian started at the <strong>2023 NASA International Space Apps Challenge</strong>, built by <strong>Team Space-Bound</strong> at the Amman, Jordan local event for the challenge <em>“What's Up With This Water?”</em>. The project was selected as a <strong>Global Nominee</strong>. The original hackathon build (HTML/CSS/JS with a PHP back end) went offline along with its free host, so this is a ground-up rebuild of the same idea: a striking 3D Earth (71% water, 29% land) with red markers on the water, and a details card for each place.</p>

    <h3>Live vs reference data</h3>
    <ul class="about-list">
      <li><span class="badge badge-live">LIVE</span> For ${live.length} US waters, the app asks the <a href="https://waterservices.usgs.gov/docs/instantaneous-values/" target="_blank" rel="noopener">USGS Instantaneous Values API</a> directly from your browser for the latest temperature, dissolved oxygen, conductance or salinity, pH and turbidity. Readings older than 72 hours are discarded. Salinity is derived from specific conductance with the PSS-78 equation when a station doesn't report it directly.</li>
      <li><span class="badge badge-ref">REFERENCE</span> Everywhere else, and for any parameter a station doesn't measure, the card shows typical summer surface values compiled from NERRS System-Wide Monitoring Program records and published monitoring programmes. Reference values are never presented as live.</li>
      <li>The <strong>swim index</strong> (0–10) is a simple weighted score of temperature comfort, oxygen, clarity and pH. It does <em>not</em> measure bacteria, algal toxins or currents, so always check local beach advisories.</li>
    </ul>

    <h3>Featured research reserves</h3>
    <p>${nerrs.length} of the ${locations.length} waters are part of NOAA's <a href="https://coast.noaa.gov/nerrs/" target="_blank" rel="noopener">National Estuarine Research Reserve System</a>: ${nerrs.map((l) => l.name).join(', ')}.</p>

    <h3>Data sources</h3>
    <ul class="about-sources">
      ${sources.map((s) => `<li><a href="${s.url}" target="_blank" rel="noopener">${s.name}</a><span>${s.use}</span></li>`).join('')}
    </ul>

    <h3>Open source</h3>
    <p>Static site with no tracking, no accounts and no API keys. Code and data are on <a href="https://github.com/FerasAlmomani/marina-guardian" target="_blank" rel="noopener">GitHub</a> under the MIT licence. Conservation statuses change, so if you spot an outdated entry please open an issue.</p>
  `;
}
