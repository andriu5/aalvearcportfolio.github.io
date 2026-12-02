// 3D orbit viewer for the Satellite Orbit Explorer. Data: data/soe/orbits_web.js (window.ORBIT_DATA),
// exported from the notebook's Earth-fixed positions by tools/export_web_data.py.
'use strict';
(function () {
  const D = window.ORBIT_DATA;
  const status = document.getElementById('viewer-status');
  if (!window.Cesium || !D) {
    status.textContent = 'The 3D viewer could not load. Check your connection and reload the page.';
    status.hidden = false;
    return;
  }

  // Cesium builds the globe and the orbit lines in Web Workers loaded from the CDN, and browsers
  // block those for pages opened as files. Say so instead of showing a half-drawn scene.
  if (location.protocol === 'file:') {
    status.innerHTML = 'This 3D viewer needs a web server: opened as a file, the browser blocks the ' +
      'workers that draw the globe and the orbits. From the portfolio folder run ' +
      '<code>python -m http.server 8000</code> and open ' +
      '<a href="http://localhost:8000/orbits-3d.html">localhost:8000/orbits-3d.html</a>, ' +
      'or use the published site.';
    status.hidden = false;
  }

  const R_KM = D.r_earth_km;
  const start = Cesium.JulianDate.fromIso8601(D.start);
  const stop = Cesium.JulianDate.addSeconds(start, (D.n - 1) * D.step_s, new Cesium.JulianDate());

  const viewer = new Cesium.Viewer('globe', {
    baseLayer: Cesium.ImageryLayer.fromProviderAsync(
      Cesium.TileMapServiceImageryProvider.fromUrl(Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII'))),
    baseLayerPicker: false,
    geocoder: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    homeButton: false,
    animation: true,
    timeline: true,
    shouldAnimate: true,
  });
  viewer.scene.globe.enableLighting = false;
  viewer.scene.globe.showGroundAtmosphere = true;
  viewer.clock.startTime = start.clone();
  viewer.clock.stopTime = stop.clone();
  viewer.clock.currentTime = start.clone();
  viewer.clock.clockRange = Cesium.ClockRange.LOOP_STOP;
  viewer.clock.multiplier = 300;
  viewer.timeline.zoomTo(start, stop);

  const HOME = Cesium.Cartesian3.fromDegrees(-30, 20, 1.0e8);
  const goHome = () => {
    viewer.trackedEntity = undefined;
    viewer.camera.flyTo({ destination: HOME, duration: 1.2 });
  };
  viewer.camera.setView({ destination: HOME });

  const entities = [];
  D.sats.forEach((s) => {
    const color = Cesium.Color.fromCssColorString(s.color);
    const pos = new Cesium.SampledPositionProperty();
    const path = [];
    const ground = [];
    for (let i = 0; i < D.n; i++) {
      const p = new Cesium.Cartesian3(s.xyz[3 * i] * 1000, s.xyz[3 * i + 1] * 1000, s.xyz[3 * i + 2] * 1000);
      pos.addSample(Cesium.JulianDate.addSeconds(start, i * D.step_s, new Cesium.JulianDate()), p);
      path.push(p);
      const c = Cesium.Cartographic.fromCartesian(p);
      if (c) ground.push(Cesium.Cartesian3.fromRadians(c.longitude, c.latitude, 2000));
    }
    pos.setInterpolationOptions({ interpolationDegree: 5, interpolationAlgorithm: Cesium.LagrangePolynomialApproximation });

    const sat = viewer.entities.add({
      name: s.name,
      position: pos,
      point: { pixelSize: 10, color, outlineColor: Cesium.Color.WHITE, outlineWidth: 1.5 },
      label: {
        text: s.name.replace(/\s*\(.*\)/, ''),
        font: '500 13px "IBM Plex Sans", sans-serif',
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString('rgba(11,16,22,0.75)'),
        pixelOffset: new Cesium.Cartesian2(12, -10),
        horizontalOrigin: Cesium.HorizontalOrigin.LEFT,
      },
    });
    const orbit = viewer.entities.add({
      polyline: { positions: path, width: 2, arcType: Cesium.ArcType.NONE, material: color.withAlpha(0.8) },
    });
    const track = viewer.entities.add({
      show: false,
      polyline: { positions: ground, width: 2, arcType: Cesium.ArcType.NONE, material: color.withAlpha(0.9) },
    });
    entities.push({ s, sat, orbit, track, pos });
  });

  // ---------- side panel ----------
  if (window.matchMedia('(max-width: 640px)').matches) document.querySelector('.viewer-panel').open = false;
  const list = document.getElementById('sat-list');
  const rows = entities.map((e) => {
    const li = document.createElement('li');
    li.innerHTML =
      `<button type="button" class="sat-btn" aria-pressed="false">` +
      `<span class="dot" style="background:${e.s.color}"></span>` +
      `<span class="sat-name">${e.s.name}</span><span class="sat-regime">${e.s.regime}</span>` +
      `</button>` +
      `<dl class="sat-live"><dt>Altitude</dt><dd data-k="alt">–</dd><dt>Speed</dt><dd data-k="v">–</dd>` +
      `<dt>Sub-point</dt><dd data-k="sub">–</dd><dt>Period</dt><dd>${fmtPeriod(e.s.period_h)}</dd></dl>`;
    li.querySelector('.sat-btn').addEventListener('click', () => {
      const on = viewer.trackedEntity !== e.sat;
      viewer.trackedEntity = on ? e.sat : undefined;
      if (!on) goHome();
      syncPressed();
    });
    list.appendChild(li);
    return { e, li };
  });

  function syncPressed() {
    rows.forEach(({ e, li }) => li.querySelector('.sat-btn').setAttribute('aria-pressed', String(viewer.trackedEntity === e.sat)));
  }

  function fmtPeriod(h) {
    const m = Math.round(h * 60);
    return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
  }

  const clockEl = document.getElementById('utc');
  let last = 0;
  viewer.clock.onTick.addEventListener((clock) => {
    const now = performance.now();
    if (now - last < 200) return;
    last = now;
    const t = clock.currentTime;
    const iso = Cesium.JulianDate.toIso8601(t, 0).replace('T', ' ').replace('Z', ' UTC');
    clockEl.textContent = iso;
    const k = Cesium.JulianDate.secondsDifference(t, start) / D.step_s;
    rows.forEach(({ e, li }) => {
      const p = e.pos.getValue(t);
      if (!p) return;
      const c = Cesium.Cartographic.fromCartesian(p);
      const alt = Cesium.Cartesian3.magnitude(p) / 1000 - R_KM;
      const i = Math.max(0, Math.min(D.n - 2, Math.floor(k)));
      const v = e.s.v[i] + (e.s.v[i + 1] - e.s.v[i]) * (k - i);
      const lat = Cesium.Math.toDegrees(c.latitude);
      const lon = Cesium.Math.toDegrees(c.longitude);
      li.querySelector('[data-k="alt"]').textContent = `${Math.round(alt).toLocaleString('en-US')} km`;
      li.querySelector('[data-k="v"]').textContent = `${v.toFixed(2)} km/s`;
      li.querySelector('[data-k="sub"]').textContent =
        `${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}° ${lon >= 0 ? 'E' : 'W'}`;
    });
  });

  // ---------- controls ----------
  const speed = document.getElementById('speed');
  speed.addEventListener('change', () => { viewer.clock.multiplier = Number(speed.value); });
  const play = document.getElementById('play');
  play.addEventListener('click', () => {
    viewer.clock.shouldAnimate = !viewer.clock.shouldAnimate;
    play.textContent = viewer.clock.shouldAnimate ? 'Pause' : 'Play';
  });
  document.getElementById('home').addEventListener('click', () => { goHome(); syncPressed(); });
  document.getElementById('show-orbits').addEventListener('change', (ev) => entities.forEach((e) => { e.orbit.show = ev.target.checked; }));
  document.getElementById('show-tracks').addEventListener('change', (ev) => entities.forEach((e) => { e.track.show = ev.target.checked; }));
  document.getElementById('show-light').addEventListener('change', (ev) => { viewer.scene.globe.enableLighting = ev.target.checked; });
  viewer.trackedEntityChanged.addEventListener(syncPressed);
})();
