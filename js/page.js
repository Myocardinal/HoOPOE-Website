(() => {
  "use strict";

  const SCENES = ["bike", "castle", "deer", "ikea", "tea"].map((id, i) => ({ id, name: `Scene ${i + 1}` }));
  const asset = (path) => (window.hoopoeAsset ? window.hoopoeAsset(path) : path);
  const src = (scene, fps, loss) => asset(`assets/compare/${scene}_${fps}_${loss}.webp`);
  const KNOB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l-6 6 6 6 M15 6l6 6-6 6"/></svg>';

  let fps = document.querySelector("#fps-select input:checked").value;

  function makeSlider(scene, eager) {
    const el = document.createElement("div");
    el.className = "slider";
    el.innerHTML = `
      <img class="before" alt="${scene.name}, trained with the baseline (MSE)" ${eager ? "" : 'loading="lazy"'} decoding="async">
      <img class="after" alt="${scene.name}, trained with HoOPOE" ${eager ? "" : 'loading="lazy"'} decoding="async">
      <div class="divider"></div>
      <span class="tag left">Baseline</span>
      <span class="tag right">HoOPOE</span>
      <input type="range" min="0" max="100" step="0.1" value="50" aria-label="${scene.name}: slide between baseline and HoOPOE">
      <div class="knob">${KNOB}</div>`;
    el.dataset.scene = scene.id;
    const range = el.querySelector("input");
    range.addEventListener("input", () => el.style.setProperty("--pos", `${range.value}%`));
    setImages(el);
    return el;
  }

  function setImages(slider) {
    const id = slider.dataset.scene;
    slider.querySelector("img.before").src = src(id, fps, "mse");
    slider.querySelector("img.after").src = src(id, fps, "hoopoe");
  }

  const grid = document.getElementById("compare-grid");
  const dialog = document.createElement("dialog");
  dialog.className = "compare-dialog";
  document.body.appendChild(dialog);

  function openDialog(scene, pos) {
    dialog.innerHTML = `<div class="dialog-head"><span><span class="dialog-fps">${fps}</span> fps</span>
      <button type="button" class="close">Close</button></div>`;
    const slider = makeSlider(scene, true);
    slider.querySelector("input").value = pos;
    slider.style.setProperty("--pos", `${pos}%`);
    dialog.appendChild(slider);
    dialog.querySelector(".close").addEventListener("click", () => dialog.close());
    dialog.showModal();
  }
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });

  SCENES.forEach((scene, i) => {
    const fig = document.createElement("figure");
    fig.className = "compare-card";
    const slider = makeSlider(scene, i === 0);
    fig.appendChild(slider);
    const cap = document.createElement("figcaption");
    cap.innerHTML = '<button type="button" class="expand">Enlarge</button>';
    cap.querySelector(".expand").addEventListener("click", () => openDialog(scene, slider.querySelector("input").value));
    fig.appendChild(cap);
    grid.appendChild(fig);
  });

  document.querySelectorAll("#fps-select input").forEach((input) => {
    input.addEventListener("change", () => {
      fps = input.value;
      document.querySelectorAll(".slider").forEach(setImages);
      const label = dialog.querySelector(".dialog-fps");
      if (label) label.textContent = fps;
    });
  });

  const copyButton = document.getElementById("copy-bibtex");
  copyButton.addEventListener("click", async () => {
    await navigator.clipboard.writeText(document.getElementById("bibtex-text").textContent);
    copyButton.textContent = "Copied";
    setTimeout(() => { copyButton.textContent = "Copy"; }, 1500);
  });
})();
