// Scroll reveals + typing effect for the landing page.
(() => {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add("in");
          io.unobserve(e.target);
        }
      }
    },
    { threshold: 0.25, rootMargin: "0px 0px -8% 0px" }
  );
  document.querySelectorAll(".reveal, [data-words], .submitted").forEach((el) => io.observe(el));

  // Typewriter in the step-1 mock
  document.querySelectorAll(".typing[data-type]").forEach((el) => {
    const text = el.dataset.type;
    let i = 0, dir = 1;
    const tick = () => {
      i += dir;
      el.textContent = text.slice(0, i) || "\u00a0";
      if (i >= text.length) { dir = -1; return setTimeout(tick, 2200); }
      if (i <= 0) { dir = 1; return setTimeout(tick, 600); }
      setTimeout(tick, dir > 0 ? 90 : 35);
    };
    setTimeout(tick, 800);
  });

  // Duplicate marquee track for a seamless loop
  const track = document.querySelector(".track");
  if (track) track.innerHTML += track.innerHTML;

  const yr = document.getElementById("yr");
  if (yr) yr.textContent = new Date().getFullYear();
})();
