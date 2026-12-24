// Motion effects for the main area.
(() => {
  const main = document.querySelector("#view");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lastPage;

  new MutationObserver(() => {
    const fresh = location.hash !== lastPage;
    lastPage = location.hash;
    main.classList.toggle("enter", fresh && !still);
    ["item", "spine"].forEach(c => main.querySelectorAll("." + c).forEach((el, i) => el.style.setProperty("--n", Math.min(i, 12))));
    main.querySelectorAll("tbody tr").forEach((el, i) => el.style.setProperty("--n", Math.min(i, 12)));
    if (fresh && !still) main.querySelectorAll("[data-count]").forEach(countUp);
  }).observe(main, { childList: true });

  function countUp(el) {
    const end = +el.dataset.count, start = performance.now();
    const step = now => {
      const p = Math.min((now - start) / 900, 1);
      el.textContent = Math.round(end * (1 - (1 - p) ** 3));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // Cursor glow on the hero and 3D tilt on book covers
  main.addEventListener("pointermove", e => {
    if (still || e.pointerType !== "mouse") return;
    const hero = e.target.closest(".hero"), cover = e.target.closest(".cover");
    if (hero) {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty("--x", e.clientX - r.left + "px");
      hero.style.setProperty("--y", e.clientY - r.top + "px");
    }
    if (cover) {
      const r = cover.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      cover.style.transform = `rotateY(${x * 16}deg) rotateX(${-y * 14}deg) translateY(-6px)`;
    }
  });
  main.addEventListener("pointerout", e => {
    const cover = e.target.closest(".cover");
    if (cover && !cover.contains(e.relatedTarget)) cover.style.transform = "";
  });
})();
