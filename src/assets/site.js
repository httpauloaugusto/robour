// Filtro de categorias e troca de fotos. Sem isto, o site continua legível.
const botoes = [...document.querySelectorAll("[data-filtro]")];
botoes.forEach((b) => b.addEventListener("click", () => {
  botoes.forEach((x) => x.setAttribute("aria-pressed", x === b));
  document.querySelectorAll("#produtos .card").forEach((c) => { c.hidden = !!b.dataset.filtro && c.dataset.categoria !== b.dataset.filtro; });
}));
const minis = [...document.querySelectorAll("[data-foto]")];
minis.forEach((m) => m.addEventListener("click", () => {
  const img = document.querySelector(".principal img");
  img.removeAttribute("srcset");
  img.src = m.dataset.foto;
  img.alt = m.dataset.alt;
  minis.forEach((x) => x.setAttribute("aria-pressed", x === m));
}));
