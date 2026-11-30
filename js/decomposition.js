(() => {
  "use strict";

  const asset = (path) => (window.hoopoeAsset ? window.hoopoeAsset(path) : path);
  const ANIM = "assets/video/anim";
  const EXPLORER = "assets/video/explorer";

  const INK = "#2b241c";
  const ARROW = "#c4712b";
  const FONT = '"Old Standard TT", Georgia, serif';

  const W = 1920, H = 1080, S = 280, GAP_Y = 48, GAP_X = 260;
  const ROW_Y = [-1, 0, 1].map((k) => (H - S) / 2 + k * (S + GAP_Y));
  const GRID_W = 3 * S + 2 * GAP_X;
  const COL_X = [0, 1, 2].map((k) => (W - GRID_W) / 2 + k * (S + GAP_X));
  const BIG = 760;
  const BIG_XY = [(W - BIG) / 2, (H - BIG) / 2];
  const PAD = 14;
  const VIEW_X0 = 180, VIEW_W = 1560;

  const T = {
    shrink: [0.0, 1.4], rg: [1.6, 3.0], yv: [3.2, 4.6], rowLabels: [4.7, 5.4],
    chromaArrowsOff: [5.4, 5.8], sp1: [5.9, 7.3], sp2: [7.5, 8.9], colLabels: [9.0, 9.7],
    spArrowsOff: [9.7, 10.1], fade: [10.1, 11.0], tp1: [11.2, 12.6], tp2: [12.8, 14.2], tLabels: [14.3, 15.0],
  };
  const CHAPTER_END = [0, 5.4, 9.7, 15.0];
  const CAPTIONS = [
    "The input: a reference or test video.",
    "We first convert the input video into a perceptually uniform color space (CIELAB). " +
      "This conversion naturally decomposes the video into three color channels: achromatic, red/green, and yellow/violet. " +
      "Perceptually uniform color spaces are more accurate predictors of color difference perception.",
    "We then further decompose each color channel into a set of spatial frequency bands through a Laplacian pyramid. " +
      "Each pyramid level represents a different range of spatial frequencies. " +
      "The visibility of a visual signal is dependent on its spatial frequency.",
    "For each spatial-chromatic bin, we further decompose its contents into a set of temporal-frequency bins through a Laplacian pyramid as well. " +
      "Human visual perception is also strongly dependent on temporal frequency.",
  ];
  const AUTOPLAY_PAUSE = 1.6;

  const ease = (u) => {
    u = Math.min(Math.max(u, 0), 1);
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  };
  const ramp = (t, [a, b]) => ease((t - a) / (b - a));

  // Videos are attached to the DOM (tiny, nearly transparent, pinned in the viewport) rather than
  // left detached: Firefox for Android decodes into a GPU surface that is only refreshed for
  // videos in the document, so drawImage() on a detached video can copy a blank frame.
  const videoHost = document.createElement("div");
  videoHost.setAttribute("aria-hidden", "true");
  Object.assign(videoHost.style, {
    position: "fixed", right: "0", bottom: "0", width: "2px", height: "2px",
    overflow: "hidden", opacity: "0.01", pointerEvents: "none", zIndex: "-1",
  });
  document.body.appendChild(videoHost);

  function makeVideo() {
    const v = document.createElement("video");
    Object.assign(v, { muted: true, loop: true, playsInline: true, preload: "auto" });
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    Object.assign(v.style, { width: "2px", height: "2px" });
    videoHost.appendChild(v);
    return v;
  }
  const video = makeVideo();
  const exVideo = makeVideo();

  let atlas = null, exAtlas = null;
  const playable = (v) => v.readyState >= 2;

  function drawTile(ctx, name, x, y, size, alpha = 1) {
    if (alpha <= 0) return;
    const useBig = name === "orig" && size > 1.2 * atlas.tile;
    const [sx, sy] = useBig ? atlas.big.xy : atlas.tiles[name];
    const sw = useBig ? atlas.big.size : atlas.tile;
    ctx.globalAlpha = alpha;
    ctx.drawImage(video, sx, sy, sw, sw, x, y, size, size);
    ctx.globalAlpha = 1;
  }

  function blendTiles(ctx, a, b, u, x, y, size, alpha = 1) {
    drawTile(ctx, a, x, y, size, alpha);
    if (u > 0) drawTile(ctx, b, x, y, size, alpha * u);
  }

  const stage = document.getElementById("decomp-stage");
  const stageCtx = stage.getContext("2d");
  const caption = document.getElementById("decomp-caption");
  const stepButtons = [...document.querySelectorAll(".steps button")];
  let t = 0;
  let queue = [];
  let lastFrame = null;
  let holdUntil = 0;
  let scale = 1;

  function resizeStage() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(stage.clientWidth * dpr);
    stage.width = w;
    stage.height = Math.round(w * H / VIEW_W);
    scale = stage.width / VIEW_W;
  }

  function arrow(ctx, p0, p1, alpha, dir) {
    const along = (p1[0] - p0[0]) * dir[0] + (p1[1] - p0[1]) * dir[1];
    if (alpha <= 0 || along <= 26) return;
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const d = [(p1[0] - p0[0]) / len, (p1[1] - p0[1]) / len];
    const n = [-d[1], d[0]];
    const headLen = 20, headW = 9;
    const base = [p1[0] - d[0] * headLen, p1[1] - d[1] * headLen];
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = ARROW;
    ctx.fillStyle = ARROW;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(base[0], base[1]);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(base[0] + n[0] * headW, base[1] + n[1] * headW);
    ctx.lineTo(base[0] - n[0] * headW, base[1] - n[1] * headW);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function label(ctx, text, cx, cy, px, alpha, rotate = false) {
    if (alpha <= 0) return;
    const size = Math.max(px, (12 * (window.devicePixelRatio || 1)) / scale);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = INK;
    ctx.font = `${size}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.translate(cx, cy);
    if (rotate) ctx.rotate(-Math.PI / 2);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function drawStage(time) {
    const ctx = stageCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, stage.width, stage.height);
    ctx.setTransform(scale, 0, 0, scale, -VIEW_X0 * scale, 0);
    ctx.imageSmoothingQuality = "high";
    const midX = COL_X[0], midY = ROW_Y[1];

    if (time < T.shrink[1]) {
      const u = ramp(time, T.shrink);
      const size = BIG + (S - BIG) * u;
      drawTile(ctx, "orig", BIG_XY[0] + (midX - BIG_XY[0]) * u, BIG_XY[1] + (midY - BIG_XY[1]) * u, size);
      return;
    }

    const others = 1 - ramp(time, T.fade);
    if (time < T.sp1[0]) {
      const uRG = ramp(time, T.rg), uYV = ramp(time, T.yv);
      const arrowAlpha = 1 - ramp(time, T.chromaArrowsOff);
      if (uRG > 0) {
        const y = midY + (ROW_Y[0] - midY) * uRG;
        drawTile(ctx, "A_all_all", midX, y, S);
        arrow(ctx, [midX + S / 2, midY - PAD], [midX + S / 2, y + S + PAD], arrowAlpha, [0, -1]);
      }
      if (uYV > 0) {
        const y = midY + (ROW_Y[2] - midY) * uYV;
        drawTile(ctx, "B_all_all", midX, y, S);
        arrow(ctx, [midX + S / 2, midY + S + PAD], [midX + S / 2, y - PAD], arrowAlpha, [0, 1]);
      }
      drawTile(ctx, "orig", midX, midY, S);
      if (uRG > 0) drawTile(ctx, "Lb", midX, midY, S, uRG);
      if (uYV > 0) drawTile(ctx, "L_all_all", midX, midY, S, uYV);
    } else {
      const u1 = ramp(time, T.sp1), u2 = ramp(time, T.sp2);
      const arrowAlpha = 1 - ramp(time, T.spArrowsOff);
      const temporal = time >= T.tp1[0];
      [["A", 0], ["L", 1], ["B", 2]].forEach(([ch, r]) => {
        const y = ROW_Y[r];
        const keep = r === 1;
        if (keep && temporal) return;
        if (others > 0 && u2 > 0) {
          const x = COL_X[1] + (COL_X[2] - COL_X[1]) * u2;
          drawTile(ctx, `${ch}_high_all`, x, y, S, others);
          arrow(ctx, [COL_X[1] + S + PAD, y + S / 2], [x - PAD, y + S / 2], arrowAlpha, [1, 0]);
        }
        if (others > 0 && u1 > 0) {
          const x = COL_X[0] + (COL_X[1] - COL_X[0]) * u1;
          blendTiles(ctx, `${ch}_mh`, `${ch}_mid_all`, u2, x, y, S, others);
          arrow(ctx, [COL_X[0] + S + PAD, y + S / 2], [x - PAD, y + S / 2], arrowAlpha, [1, 0]);
        }
        blendTiles(ctx, `${ch}_all_all`, `${ch}_low_all`, u1, COL_X[0], y, S, keep ? 1 : others);
      });

      if (temporal) {
        const y = ROW_Y[1];
        const v1 = ramp(time, T.tp1), v2 = ramp(time, T.tp2);
        if (v2 > 0) {
          const x = COL_X[1] + (COL_X[2] - COL_X[1]) * v2;
          drawTile(ctx, "L_low_high", x, y, S);
          arrow(ctx, [COL_X[1] + S + PAD, y + S / 2], [x - PAD, y + S / 2], 1, [1, 0]);
        }
        if (v1 > 0) {
          const x = COL_X[0] + (COL_X[1] - COL_X[0]) * v1;
          blendTiles(ctx, "L_low_tmh", "L_low_mid", v2, x, y, S);
          arrow(ctx, [COL_X[0] + S + PAD, y + S / 2], [x - PAD, y + S / 2], 1, [1, 0]);
        }
        blendTiles(ctx, "L_low_all", "L_low_low", v1, COL_X[0], y, S);
      }
    }

    const rowA = ramp(time, T.rowLabels) * others;
    ["Red/Green", "Achromatic", "Yellow/Violet"].forEach((s, r) => label(ctx, s, COL_X[0] - 38, ROW_Y[r] + S / 2, 34, rowA, true));
    const narrow = stage.clientWidth < 640;
    const colA = ramp(time, T.colLabels) * others;
    ["Low", "Mid", "High"].forEach((s, c) => label(ctx, narrow ? s : `${s} Spatial Frequency`, COL_X[c] + S / 2, ROW_Y[0] - 28, 28, colA));
    const tA = ramp(time, T.tLabels);
    ["Low", "Mid", "High"].forEach((s, c) => label(ctx, narrow ? s : `${s} Temporal Frequency`, COL_X[c] + S / 2, ROW_Y[1] - 28, 28, tA));
  }

  function chapterAt(time) {
    let k = 0;
    while (k < CHAPTER_END.length - 1 && time > CHAPTER_END[k] + 1e-6) k++;
    return k;
  }

  function updateChrome() {
    const target = queue.length ? queue[0].to : t;
    const k = chapterAt(target);
    stepButtons.forEach((b, i) => b.setAttribute("aria-selected", String(i === k)));
    caption.innerHTML = CAPTIONS[k];
  }

  function goTo(k) {
    queue = [];
    holdUntil = 0;
    if (k === 0) {
      t = CHAPTER_END[k];
    } else {
      t = CHAPTER_END[k - 1];
      queue.push({ to: CHAPTER_END[k], pause: 0 });
    }
    updateChrome();
  }

  function replay() {
    const k = chapterAt(queue.length ? queue[0].to : t);
    if (k === 0) playAll();
    else goTo(k);
  }

  function playAll() {
    t = 0;
    holdUntil = 0;
    queue = CHAPTER_END.slice(1).map((to) => ({ to, pause: AUTOPLAY_PAUSE }));
    updateChrome();
  }

  function advance(now) {
    const dt = lastFrame === null ? 0 : Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    if (!queue.length || now < holdUntil) return;
    const seg = queue[0];
    t = Math.min(t + dt, seg.to);
    if (t >= seg.to) {
      queue.shift();
      if (seg.pause && queue.length) holdUntil = now + seg.pause * 1000;
      updateChrome();
    }
  }

  stepButtons.forEach((b) => b.addEventListener("click", () => goTo(Number(b.dataset.step))));
  document.getElementById("decomp-replay").addEventListener("click", replay);

  const exPanes = ["ref", "test", "diff"].map((kind) => {
    const canvas = document.getElementById(`explorer-${kind}`);
    return { kind, canvas, ctx: canvas.getContext("2d") };
  });
  const sel = { channel: "L", spatial: "low", temporal: "low" };

  document.querySelectorAll(".explorer .seg input").forEach((input) => {
    input.addEventListener("change", () => { sel[input.name] = input.value; });
  });

  function drawExplorer() {
    if (!exAtlas || !playable(exVideo)) return;
    const bin = `${sel.channel}_${sel.spatial}_${sel.temporal}`;
    for (const { kind, canvas, ctx } of exPanes) {
      const [sx, sy] = exAtlas.tiles[`${kind}:${bin}`];
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(exVideo, sx, sy, exAtlas.tile, exAtlas.tile, 0, 0, canvas.width, canvas.height);
    }
  }

  const exTarget = exPanes[0].canvas;
  const visible = new Set();
  let autoplayed = false;
  const observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) visible.add(e.target);
      else visible.delete(e.target);
      if (e.target === stage && e.isIntersecting && !autoplayed) {
        autoplayed = true;
        playAll();
      }
    }
    syncPlayback();
  }, { threshold: 0.35 });

  function setPlaying(v, on) {
    if (on && v.src) v.play().catch(() => {});
    else if (!on) v.pause();
  }

  function syncPlayback() {
    setPlaying(video, visible.has(stage));
    setPlaying(exVideo, visible.has(exTarget));
  }

  function frame(now) {
    if (atlas && playable(video)) advance(now);
    else lastFrame = null;
    if (atlas && playable(video) && visible.has(stage)) drawStage(t);
    if (visible.has(exTarget)) drawExplorer();
    requestAnimationFrame(frame);
  }

  async function load(base, v) {
    const manifest = await (await fetch(asset(`${base}.json`))).json();
    v.src = asset(`${base}.mp4`);
    syncPlayback();
    return manifest;
  }

  async function init() {
    resizeStage();
    window.addEventListener("resize", resizeStage);
    updateChrome();
    await document.fonts.load(`34px ${FONT}`);
    load(ANIM, video).then((m) => { atlas = m; });
    observer.observe(stage);
    const nearExplorer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      nearExplorer.disconnect();
      load(EXPLORER, exVideo).then((m) => { exAtlas = m; });
      observer.observe(exTarget);
    }, { rootMargin: "800px 0px" });
    nearExplorer.observe(exTarget);
    document.addEventListener("pointerdown", syncPlayback);
    requestAnimationFrame(frame);
  }

  // Diagnostics: open the page with ?debug to show video state and a pixel probe of what
  // drawImage() actually copies out of each video.
  function startDebugOverlay() {
    const box = document.createElement("pre");
    Object.assign(box.style, {
      position: "fixed", left: "0", bottom: "0", zIndex: "9999", margin: "0", padding: "6px",
      font: "11px/1.3 monospace", background: "rgba(0,0,0,0.8)", color: "#0f0", maxWidth: "100vw",
      whiteSpace: "pre-wrap", pointerEvents: "none",
    });
    document.body.appendChild(box);
    const probe = document.createElement("canvas");
    probe.width = probe.height = 16;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    const errors = [];
    for (const [name, v] of [["anim", video], ["explorer", exVideo]]) {
      ["error", "stalled", "suspend", "waiting"].forEach((ev) =>
        v.addEventListener(ev, () => errors.push(`${name}:${ev}${v.error ? `(${v.error.code})` : ""}`)));
    }
    function sample(v) {
      if (v.readyState < 2) return "n/a";
      try {
        pctx.clearRect(0, 0, 16, 16);
        pctx.drawImage(v, 0, 0, 16, 16);
        const d = pctx.getImageData(0, 0, 16, 16).data;
        let sum = 0, alpha = 0;
        for (let i = 0; i < d.length; i += 4) { sum += d[i] + d[i + 1] + d[i + 2]; alpha += d[i + 3]; }
        return `mean=${(sum / (d.length / 4) / 3).toFixed(1)} alpha=${(alpha / (d.length / 4)).toFixed(0)}`;
      } catch (e) { return `ERR ${e.name}`; }
    }
    const line = (name, v) =>
      `${name}: rs=${v.readyState} ns=${v.networkState} paused=${v.paused} t=${v.currentTime.toFixed(2)} ` +
      `${v.videoWidth}x${v.videoHeight} err=${v.error ? v.error.code : "-"} px[${sample(v)}]`;
    setInterval(() => {
      box.textContent = [
        navigator.userAgent,
        `atlas=${!!atlas} stageVisible=${visible.has(stage)} t=${t.toFixed(2)} stage=${stage.width}x${stage.height}`,
        line("anim", video), line("explorer", exVideo),
        `events: ${errors.slice(-6).join(" ") || "-"}`,
      ].join("\n");
    }, 500);
  }
  if (new URLSearchParams(location.search).has("debug")) startDebugOverlay();

  init();
})();
