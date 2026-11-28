(function () {
  var KEY = "foco-regua", body = document.body;
  var btn = document.getElementById("alternar-foco");
  function rotulo(on) {
    if (btn) {
      btn.setAttribute("aria-pressed", on);
      btn.textContent = "Faixa de foco: " + (on ? "ligada" : "desligada");
    }
  }
  var on = true;
  try { on = localStorage.getItem(KEY) !== "off"; } catch (e) {}
  body.classList.toggle("sem-regua", !on); rotulo(on);
  if (btn) {
    btn.addEventListener("click", function () {
      on = !on; body.classList.toggle("sem-regua", !on); rotulo(on);
      try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (e) {}
    });
  }
  document.querySelectorAll(".regua").forEach(function (el) {
    el.style.setProperty("--y", (el.dataset.y || 50) + "%");
    function mover(y) { el.style.setProperty("--y", (y - el.getBoundingClientRect().top) + "px"); }
    el.addEventListener("mousemove", function (e) { mover(e.clientY); });
    el.addEventListener("touchmove", function (e) {
      if (e.touches && e.touches[0]) mover(e.touches[0].clientY);
    }, { passive: true });
  });

  /* Menu Mobile */
  var menuBtn = document.getElementById("menu-toggle");
  var menu = document.getElementById("menu-principal");
  if (menuBtn && menu) {
    menuBtn.addEventListener("click", function () {
      var aberto = menu.classList.toggle("aberto");
      menuBtn.setAttribute("aria-expanded", aberto ? "true" : "false");
      menuBtn.textContent = aberto ? "✕ Fechar" : "☰ Menu";
    });
    menu.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        menu.classList.remove("aberto");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.textContent = "☰ Menu";
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && menu.classList.contains("aberto")) {
        menu.classList.remove("aberto");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.textContent = "☰ Menu";
        menuBtn.focus();
      }
    });
  }
})();
