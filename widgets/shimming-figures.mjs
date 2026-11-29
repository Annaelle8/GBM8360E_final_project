// Interactive figures for the B0 shimming chapter, embedded with MyST's {anywidget}
// directive. Same design as "5 B0 Mapping/widgets/b0-figures.mjs": the Python runs
// in the browser with Pyodide (numpy only) and the figure is drawn with plotly.js,
// so it works on the static site with no Python server.
//
//   :::{anywidget} ./5 B0 Shimming/widgets/shimming-figures.mjs
//   :css: ./5 B0 Shimming/widgets/shimming-figures.css
//   {"figure": "coil-phantom"}
//   :::
//
//   coil-phantom   manual shimming of a phantom with eight shim coils

const PYODIDE_VERSION = "0.26.4";
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
const PLOTLY_URL = "https://cdn.jsdelivr.net/npm/plotly.js-dist-min@2.35.2/plotly.min.js";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

// One Pyodide per page, shared by every widget.
function getPyodide() {
  if (!globalThis.__moocPyodide) {
    globalThis.__moocPyodide = (async () => {
      const { loadPyodide } = await import(/* @vite-ignore */ PYODIDE_BASE + "pyodide.mjs");
      const pyodide = await loadPyodide({ indexURL: PYODIDE_BASE });
      await pyodide.loadPackage("numpy");
      return pyodide;
    })().catch((err) => {
      globalThis.__moocPyodide = undefined; // allow a retry
      throw err;
    });
  }
  return globalThis.__moocPyodide;
}

// plotly.js ships as a UMD bundle (jsdelivr's "+esm" conversion of it fails to
// parse), so load it with a script tag. Hide any AMD loader while it runs so
// the bundle sets window.Plotly instead of registering an AMD module.
function getPlotly() {
  if (globalThis.Plotly?.newPlot) return Promise.resolve(globalThis.Plotly);
  if (!globalThis.__moocPlotly) {
    globalThis.__moocPlotly = new Promise((resolve, reject) => {
      const amd = globalThis.define;
      globalThis.define = undefined;
      const script = document.createElement("script");
      script.src = PLOTLY_URL;
      script.async = true;
      const restore = () => { if (amd !== undefined) globalThis.define = amd; };
      script.onload = () => {
        restore();
        globalThis.Plotly?.newPlot ? resolve(globalThis.Plotly) : reject(new Error("plotly.js did not load"));
      };
      script.onerror = () => {
        restore();
        globalThis.__moocPlotly = undefined; // allow a retry
        reject(new Error("could not download plotly.js"));
      };
      document.head.appendChild(script);
    });
  }
  return globalThis.__moocPlotly;
}

// MyST renders anywidgets inside a shadow root, but plotly.js writes its CSS
// (layer stacking, legend, hover) into <style id="plotly.js-style-global"> in
// the main document, which does not reach into the shadow root. Copy it in.
function adoptPlotlyStyles(el) {
  const root = el.getRootNode();
  if (root === document || root.querySelector?.("style[data-plotly-copy]")) return;
  const global = document.getElementById("plotly.js-style-global");
  if (!global?.sheet) return;
  const style = document.createElement("style");
  style.dataset.plotlyCopy = "";
  style.textContent = [...global.sheet.cssRules].map((r) => r.cssText).join("\n");
  root.appendChild(style);
}

// Python plotly's default look, so these match the other notebook figures
// (which also stay light when the site is in dark mode).
const THEME = {
  paper_bgcolor: "#ffffff",
  plot_bgcolor: "#E5ECF6",
  font: { color: "#2a3f5f" },
  colorway: ["#636efa", "#EF553B", "#00cc96"],
  autosize: true,
  xaxis: { gridcolor: "white", zeroline: false },
  yaxis: { gridcolor: "white", zeroline: false },
};

function themed(layout) {
  return {
    ...THEME,
    ...layout,
    xaxis: { ...THEME.xaxis, ...layout.xaxis },
    yaxis: { ...THEME.yaxis, ...layout.yaxis },
  };
}

const PLOT_CONFIG = { displayModeBar: false, responsive: true };

function escapeHtml(s) {
  return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

// Builds the shared frame of a figure (stage, status line, controls slot and
// the "Python code" disclosure), then waits until the figure is near the
// screen before downloading Pyodide (~10 MB) and running the Python.
function mountFigure(host, { stageClass, python, label, onReady }) {
  // Append, don't overwrite: MyST has already put the widget's stylesheet in host.
  const el = document.createElement("div");
  el.className = "b0w-root";
  host.appendChild(el);
  el.innerHTML = `
    <div class="b0w-stage ${stageClass}" role="group" aria-label="${label}">
      <p class="b0w-status" role="status">Waiting to load…</p>
    </div>
    <div class="b0w-controls" hidden></div>
    <details class="b0w-code">
      <summary>Python code (runs in your browser with Pyodide)</summary>
      <pre><code>${escapeHtml(python)}</code></pre>
    </details>`;
  const stage = el.querySelector(".b0w-stage");
  const controls = el.querySelector(".b0w-controls");
  const status = el.querySelector(".b0w-status");

  let disposed = false;
  let cleanup = () => {};

  const start = async () => {
    try {
      status.textContent = "Loading Python (Pyodide) and numpy…";
      const [pyodide, Plotly] = await Promise.all([getPyodide(), getPlotly()]);
      status.textContent = "Running Python…";
      const data = JSON.parse(await pyodide.runPythonAsync(python));
      if (disposed) return;
      status.remove();
      cleanup = (await onReady({ el, stage, controls, Plotly, data })) ?? cleanup;
      adoptPlotlyStyles(el);
      controls.hidden = false;
    } catch (err) {
      console.error(`${label}:`, err);
      status.textContent = `Could not load this figure (${err?.message ?? err}). Reload the page to try again.`;
      status.classList.add("b0w-error");
    }
  };

  let io = null;
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        start();
      }
    }, { rootMargin: "600px 0px" });
    io.observe(el);
  } else {
    start();
  }

  return () => {
    disposed = true;
    io?.disconnect();
    cleanup();
    el.remove();
  };
}

// ---------------------------------------------------------------------------
// Figure 5.5: k-space trajectory of an EPI readout, with and without a
// parasitic phase-encoding gradient (from Figure-5-1-5.ipynb).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Manual shimming of a phantom with eight shim coils.
// The Python (run once with Pyodide) computes the field of the phantom and the
// field of each coil for 1 A; the sliders then add sum_i I_i * coil_i in JS.
// ---------------------------------------------------------------------------

const COILS_PYTHON = `import json
import numpy as np

# Cylindrical water phantom (radius 70 mm) lying across the bore, so that B0 (z) is in the displayed x-z plane.
# An air-filled tube (radius 7 mm) runs through it, parallel to the phantom axis (y).
# Eight circular shim coils (radius 25 mm, 5 turns) surround the phantom, centred 100 mm from its axis and facing it.
GAMMA_BAR = 42.577478e6     # [Hz/T]
B0 = 3.0                    # [T]
MU0 = 4e-7 * np.pi
CHI_AIR_MINUS_WATER = 9.4e-6

res = 2.0                                                      # [mm]
x = np.arange(-100, 100 + res / 2, res)
z = np.arange(-100, 100 + res / 2, res)
X, Z = np.meshgrid(x, z)                                       # rows: z, columns: x
R_PHANTOM, R_TUBE, TUBE = 70.0, 7.0, (28.0, 26.0)             # [mm]
phantom = X ** 2 + Z ** 2 <= R_PHANTOM ** 2
tube = (X - TUBE[0]) ** 2 + (Z - TUBE[1]) ** 2 <= R_TUBE ** 2
water = phantom & ~tube

# Field of an infinite cylinder of susceptibility difference dchi perpendicular to B0 (outside of it):
#   dB = B0 * dchi / 2 * a^2 / r^2 * cos(2 theta), theta being the angle from B0. Inside: uniform (absorbed by f0).
dx, dz = X - TUBE[0], Z - TUBE[1]
r2 = np.maximum(dx ** 2 + dz ** 2, R_TUBE ** 2)
cos2t = (dz ** 2 - dx ** 2) / r2
field = GAMMA_BAR * B0 * CHI_AIR_MINUS_WATER / 2 * R_TUBE ** 2 / r2 * cos2t     # [Hz]
field += 90.0 * (X / 70.0) - 60.0 * (Z / 70.0) + 80.0 * ((Z / 70.0) ** 2 - 0.5 * (X / 70.0) ** 2)  # smooth background (e.g. magnet, phantom shape) [Hz]
field -= field[water].mean()


def loop_bz(center, normal, radius=25.0, turns=5, n_seg=72):
    """z-component of the field (Hz per A) of a circular loop, in the plane y = 0 (Biot-Savart)."""
    center, normal = np.asarray(center, float), np.asarray(normal, float) / np.linalg.norm(normal)
    u = np.cross(normal, [0.0, 1.0, 0.0]); u /= np.linalg.norm(u)
    v = np.cross(normal, u)
    phi = np.linspace(0, 2 * np.pi, n_seg, endpoint=False)
    pts = center + radius * (np.cos(phi)[:, None] * u + np.sin(phi)[:, None] * v)       # [mm]
    dl = np.roll(pts, -1, axis=0) - pts
    mid = pts + dl / 2
    obs = np.stack([X.ravel(), np.zeros(X.size), Z.ravel()], axis=1)                    # [mm]
    bz = np.zeros(X.size)
    for m, d in zip(mid, dl):
        rv = obs - m
        rn = np.maximum(np.linalg.norm(rv, axis=1), 1.0)
        bz += (d[0] * rv[:, 1] - d[1] * rv[:, 0]) / rn ** 3                             # (dl x r)_z / |r|^3
    bz *= MU0 * turns / (4 * np.pi) * 1e3                                               # mm^-1 -> m^-1, [T/A]
    return (bz * GAMMA_BAR).reshape(X.shape)                                            # [Hz/A]


angles = np.deg2rad(np.arange(8) * 45 + 22.5)
coils, segments = [], []
for a in angles:
    n = np.array([np.cos(a), 0.0, np.sin(a)])
    c = 100.0 * n
    coils.append(loop_bz(c, -n))
    t = np.array([-np.sin(a), 0.0, np.cos(a)])                                          # in-plane extent of the loop
    segments.append([[c[0] - 25 * t[0], c[0] + 25 * t[0]], [c[2] - 25 * t[2], c[2] + 25 * t[2]]])

# Regions of interest that the reader can choose to shim
rois = {
    "Whole phantom": water,
    "Disc far from the tube (r = 25 mm)": water & ((X + 30) ** 2 + (Z + 25) ** 2 <= 25 ** 2),
    "Disc next to the tube (r = 25 mm)": water & ((X - 30) ** 2 + (Z + 15) ** 2 <= 25 ** 2),
}


def pack(a):
    return np.where(phantom, np.round(a, 1), np.nan).tolist()


out = dict(
    x=x.tolist(), z=z.tolist(), field=pack(np.where(tube, np.nan, field)),
    coils=[pack(np.where(tube, np.nan, c)) for c in coils], segments=segments,
    rois={k: v.astype(int).tolist() for k, v in rois.items()},
    tube=dict(x=TUBE[0], z=TUBE[1], r=R_TUBE), phantom_r=R_PHANTOM,
)
json.dumps(out).replace("NaN", "null")
`;

const N_COILS = 8;
const SLIDER_MAX = 10;    // [A] slider range
const F0_MAX = 300;       // [Hz]
const FIELD_LIM = 150;    // [Hz] colour range
const COIL_LIM = 300;     // [Hz/A] colour range of the coil fields
const DIVERGING = [[0, "#0e3d7e"], [0.25, "#519ced"], [0.5, "#efefef"], [0.75, "#eb6263"], [1, "#8f1d1e"]];

// Least squares (normal equations):
// minimise || field + w0 + sum_i w_i coil_i ||^2 over the ROI (no limit on the currents).
function optimise(data, roi) {
  const cols = [null, ...data.coils];
  const n = cols.length;
  const H = Array.from({ length: n }, () => new Float64Array(n));
  const g = new Float64Array(n);
  const rows = data.field.length, ncol = data.field[0].length;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < ncol; c++) {
      if (!roi[r][c]) continue;
      const f = data.field[r][c];
      if (f === null) continue;
      const a = cols.map((p) => (p === null ? 1 : p[r][c] ?? 0));
      for (let i = 0; i < n; i++) {
        g[i] -= a[i] * f;
        for (let j = i; j < n; j++) H[i][j] += a[i] * a[j];
      }
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) H[i][j] = H[j][i];
  // Solve H w = g (normal equations) by Gaussian elimination with partial pivoting
  const M = H.map((row, i) => [...row, g[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const w = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let k = i + 1; k < n; k++) s -= M[i][k] * w[k];
    w[i] = s / M[i][i];
  }
  return Array.from(w);
}

function renderCoils(host) {
  return mountFigure(host, {
    stageClass: "b0w-stage-coils",
    python: COILS_PYTHON,
    label: "Interactive figure: manual shimming of a phantom with eight shim coils",
    onReady: async ({ stage, controls, Plotly, data }) => {
      const rows = data.field.length, ncol = data.field[0].length;
      const roiNames = Object.keys(data.rois);
      const state = { f0: 0, I: new Array(N_COILS).fill(0), roi: roiNames[0], view: "shimmed" };

      const plot = document.createElement("div");
      plot.className = "b0w-plot b0w-coils-map";
      const bars = document.createElement("div");
      bars.className = "b0w-plot b0w-coils-bars";
      stage.append(plot, bars);

      const total = () => {
        const out = new Array(rows);
        for (let r = 0; r < rows; r++) {
          const row = new Array(ncol);
          for (let c = 0; c < ncol; c++) {
            const f = data.field[r][c];
            if (f === null) { row[c] = null; continue; }
            if (state.view === "unshimmed") { row[c] = f; continue; }
            if (state.view.startsWith("coil")) {
              const k = Number(state.view.slice(4));
              row[c] = data.coils[k][r][c];
              continue;
            }
            let v = f + state.f0;
            for (let k = 0; k < N_COILS; k++) v += state.I[k] * data.coils[k][r][c];
            row[c] = v;
          }
          out[r] = row;
        }
        return out;
      };
      const statsIn = (map, mask) => {
        let n = 0, s = 0, s2 = 0;
        for (let r = 0; r < rows; r++) for (let c = 0; c < ncol; c++) {
          const v = map[r][c];
          if (v === null || (mask && !mask[r][c])) continue;
          n++; s += v; s2 += v * v;
        }
        const m = s / n;
        return { mean: m, sd: Math.sqrt(Math.max(0, s2 / n - m * m)) };
      };

      const t = data.tube;
      const circle = (cx, cz, rad) => {
        const a = Array.from({ length: 73 }, (_, i) => (i / 72) * 2 * Math.PI);
        return { x: a.map((v) => cx + rad * Math.cos(v)), y: a.map((v) => cz + rad * Math.sin(v)) };
      };
      const roiOutline = (name) => ({
        type: "contour", x: data.x, y: data.z, z: data.rois[name], showscale: false, hoverinfo: "skip",
        contours: { start: 0.5, end: 0.5, coloring: "none" }, line: { color: "#191919", width: 2, dash: "dash" },
        name: "ROI", showlegend: false,
      });
      const coilTraces = data.segments.map((s, k) => ({
        type: "scatter", mode: "lines+text", x: s[0], y: s[1], line: { color: "#6b6b6b", width: 6 },
        text: ["", ""], hoverinfo: "text", hovertext: `Coil ${k + 1}`, showlegend: false,
      }));
      const coilLabels = {
        type: "scatter", mode: "text", showlegend: false, hoverinfo: "skip",
        x: data.segments.map((s) => 1.14 * (s[0][0] + s[0][1]) / 2),
        y: data.segments.map((s) => 1.14 * (s[1][0] + s[1][1]) / 2),
        text: data.segments.map((_, k) => String(k + 1)), textfont: { size: 13, color: "#2a3f5f" },
      };
      const tubeTrace = { type: "scatter", mode: "lines", ...circle(t.x, t.z, t.r), line: { color: "#191919", width: 1 },
                          hoverinfo: "skip", showlegend: false };

      const heat = () => ({
        type: "heatmap", x: data.x, y: data.z, z: total(), colorscale: DIVERGING, zmid: 0,
        zmin: state.view.startsWith("coil") ? -COIL_LIM : -FIELD_LIM,
        zmax: state.view.startsWith("coil") ? COIL_LIM : FIELD_LIM,
        colorbar: { title: { text: state.view.startsWith("coil") ? "Hz/A" : "Hz", side: "top" }, thickness: 12, len: 0.8 },
        hovertemplate: "x = %{x} mm, z = %{y} mm<br>%{z:.0f}<extra></extra>",
      });
      const fmt = (v) => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);   // avoid "-0.0"
      const title = () => {
        const map = total();
        if (state.view.startsWith("coil")) return `Field produced by coil ${Number(state.view.slice(4)) + 1} for 1 A`;
        const sRoi = statsIn(map, data.rois[state.roi]);
        const sAll = statsIn(map, data.rois[roiNames[0]]);
        const what = state.view === "unshimmed" ? "Unshimmed" : "Shimmed";
        return `${what} field<br>ROI: SD = ${fmt(sRoi.sd)} Hz, mean = ${fmt(sRoi.mean)} Hz`
          + `<br>Whole phantom: SD = ${fmt(sAll.sd)} Hz, mean = ${fmt(sAll.mean)} Hz`;
      };
      const mapLayout = () => themed({
        title: { text: title(), x: 0.5, y: 0.97, yanchor: "top", font: { size: 13 } },
        margin: { l: 50, r: 10, t: 75, b: 45 },
        xaxis: { title: { text: "x (mm)" }, range: [-115, 115], zeroline: false, showgrid: false, constrain: "domain" },
        yaxis: { title: { text: "z (mm), along B0" }, range: [-115, 115], scaleanchor: "x", zeroline: false,
                 showgrid: false, constrain: "domain" },
        plot_bgcolor: "#ffffff",
      });
      const barData = () => [{
        type: "bar", x: state.I.map((_, k) => `${k + 1}`), y: state.I.slice(),
        marker: { color: "#257de0" },
        hovertemplate: "Coil %{x}: %{y:.2f} A<extra></extra>",
      }];
      const barLayout = () => themed({
        title: { text: `Coil currents (f0 = ${state.f0.toFixed(0)} Hz)`, x: 0.5, font: { size: 13 } },
        margin: { l: 45, r: 10, t: 75, b: 45 },
        xaxis: { title: { text: "Coil" }, type: "category", fixedrange: true },
        yaxis: { title: { text: "Current (A)" }, fixedrange: true,
                 range: (() => { const m = Math.max(1, ...state.I.map(Math.abs)) * 1.08; return [-m, m]; })() },
        plot_bgcolor: "#ffffff",
      });

      await Plotly.newPlot(plot, [heat(), tubeTrace, roiOutline(state.roi), ...coilTraces, coilLabels], mapLayout(), PLOT_CONFIG);
      await Plotly.newPlot(bars, barData(), barLayout(), PLOT_CONFIG);

      // Plotly sizes a plot once, when it is drawn; the page layout (and the widget's stylesheet) may still be
      // settling at that time. Resize both plots whenever their containers change size.
      const ro = "ResizeObserver" in window
        ? new ResizeObserver(() => { Plotly.Plots.resize(plot); Plotly.Plots.resize(bars); })
        : null;
      ro?.observe(plot);
      ro?.observe(bars);

      // ---- controls ----
      const sliderRow = (id, label, min, max, step, unit) => `
        <label class="b0w-slider"><span>${label}</span>
          <input type="range" data-id="${id}" min="${min}" max="${max}" step="${step}" value="0">
          <output data-out="${id}">0 ${unit}</output></label>`;
      controls.classList.add("b0w-controls-coils");
      controls.innerHTML = `
        <div class="b0w-row">
          <label>Region to shim <select data-role="roi">${roiNames.map((r) => `<option>${r}</option>`).join("")}</select></label>
          <label>Display <select data-role="view">
            <option value="shimmed">Shimmed field</option><option value="unshimmed">Unshimmed field</option>
            ${Array.from({ length: N_COILS }, (_, k) => `<option value="coil${k}">Field of coil ${k + 1} (1 A)</option>`).join("")}
          </select></label>
        </div>
        <div class="b0w-sliders">
          ${sliderRow("f0", "f0", -F0_MAX, F0_MAX, 1, "Hz")}
          ${Array.from({ length: N_COILS }, (_, k) => sliderRow(`c${k}`, `Coil ${k + 1}`, -SLIDER_MAX, SLIDER_MAX, 0.01, "A")).join("")}
        </div>
        <div class="b0w-row">
          <button type="button" class="b0w-play" data-role="opt">Optimize</button>
          <button type="button" class="b0w-button" data-role="reset">Reset</button>
        </div>`;
      const inputs = [...controls.querySelectorAll("input[type=range]")];
      const outputs = Object.fromEntries([...controls.querySelectorAll("output")].map((o) => [o.dataset.out, o]));

      let raf = 0;
      const redraw = () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          Plotly.react(plot, [heat(), tubeTrace, roiOutline(state.roi), ...coilTraces, coilLabels], mapLayout(), PLOT_CONFIG);
          Plotly.react(bars, barData(), barLayout(), PLOT_CONFIG);
        });
      };
      const syncInputs = () => {
        for (const inp of inputs) {
          const id = inp.dataset.id;
          const v = id === "f0" ? state.f0 : state.I[Number(id.slice(1))];
          inp.value = String(v);
          outputs[id].textContent = id === "f0" ? `${v.toFixed(0)} Hz` : `${v.toFixed(2)} A`;
        }
      };
      for (const inp of inputs) {
        inp.addEventListener("input", () => {
          const id = inp.dataset.id;
          if (id === "f0") state.f0 = Number(inp.value);
          else state.I[Number(id.slice(1))] = Number(inp.value);
          if (state.view !== "shimmed") { state.view = "shimmed"; controls.querySelector("[data-role=view]").value = "shimmed"; }
          syncInputs();
          redraw();
        });
      }
      controls.querySelector("[data-role=roi]").addEventListener("change", (e) => { state.roi = e.target.value; redraw(); });
      controls.querySelector("[data-role=view]").addEventListener("change", (e) => { state.view = e.target.value; redraw(); });
      controls.querySelector("[data-role=reset]").addEventListener("click", () => {
        state.f0 = 0; state.I.fill(0); state.view = "shimmed";
        controls.querySelector("[data-role=view]").value = "shimmed";
        syncInputs(); redraw();
      });
      controls.querySelector("[data-role=opt]").addEventListener("click", () => {
        const w = optimise(data, data.rois[state.roi]);
        state.f0 = Math.max(-F0_MAX, Math.min(F0_MAX, w[0]));
        state.I = w.slice(1).map((v) => Math.max(-SLIDER_MAX, Math.min(SLIDER_MAX, v)));
        state.view = "shimmed";
        controls.querySelector("[data-role=view]").value = "shimmed";
        syncInputs(); redraw();
      });
      syncInputs();

      return () => {
        cancelAnimationFrame(raf);
        ro?.disconnect();
        Plotly.purge(plot);
        Plotly.purge(bars);
      };
    },
  });
}

// ---------------------------------------------------------------------------

const FIGURES = {
  "coil-phantom": renderCoils,
};

function render({ model, el }) {
  const name = model?.get?.("figure") ?? model?.figure;
  const draw = FIGURES[name];
  if (!draw) {
    el.textContent = `Unknown figure "${name}". Expected one of: ${Object.keys(FIGURES).join(", ")}.`;
    return;
  }
  return draw(el);
}

export default { render };
