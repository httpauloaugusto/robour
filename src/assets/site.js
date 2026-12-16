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

// Impressora da abertura: imprime a logo camada por camada e recomeça.
// Sem JavaScript, ou com "reduzir movimento" ligado, a cena mostra a logo pronta.
const cena = document.getElementById("impressora");
if (cena) {
  const g = (id) => document.getElementById("imp-" + id);
  const [feito, peca, eixo, bico, brilho, tubos, barra, texto, pausa] = ["feito", "peca", "eixo", "bico", "brilho", "tubos", "barra", "texto", "pausa"].map(g);
  const rodas = cena.querySelectorAll(".imp-c1,.imp-c2"), vento = cena.querySelector(".imp-vento");
  const X0 = 144, X1 = 656, BASE = 398, N = 14, H = 95.5 / N, ALTO = 262;
  const IMPRIME = N * 750, SOBE = 900, MOSTRA = 3600, SAI = 600, DESCE = 900, TOTAL = IMPRIME + SOBE + MOSTRA + SAI + DESCE;
  const suave = (t) => t * t * (3 - 2 * t), mistura = (a, b, t) => a + (b - a) * suave(Math.min(1, Math.max(0, t)));
  const fimX = N % 2 ? X1 : X0;
  let rotulo = "";

  const pinta = (t) => {
    let x, y, p = 1, opaco = 1, quente = 0;
    if (t < IMPRIME) {
      const c = Math.floor((t / IMPRIME) * N), f = (t / IMPRIME) * N - c, vai = c % 2 === 0;
      x = vai ? X0 + (X1 - X0) * f : X1 - (X1 - X0) * f;
      y = BASE - (c + 1) * H; p = (c + f) / N; quente = 1;
      const a = vai ? X0 - 4 : x, b = vai ? x : X1 + 4;
      feito.setAttribute("d", `M140 ${y + H}H660V402H140ZM${a} ${y}H${b}V${y + H + 0.5}H${a}Z`);
    } else {
      feito.setAttribute("d", "M140 290H660V402H140Z");
      const s = t - IMPRIME, topo = BASE - N * H;
      if (s < SOBE + MOSTRA + SAI) { x = mistura(fimX, 200, s / SOBE); y = mistura(topo, ALTO, s / SOBE); opaco = 1 - Math.min(1, Math.max(0, (s - SOBE - MOSTRA) / SAI)); }
      else { const d = (s - SOBE - MOSTRA - SAI) / DESCE; x = mistura(200, X0, d); y = mistura(ALTO, BASE - H, d); opaco = 0; p = 0; }
    }
    peca.setAttribute("opacity", opaco);
    eixo.setAttribute("transform", `translate(0 ${y.toFixed(1)})`);
    bico.setAttribute("transform", `translate(${x.toFixed(1)} 0)`);
    brilho.setAttribute("opacity", quente * (0.65 + 0.25 * Math.sin(t / 70)));
    tubos.setAttribute("d", `M300 150Q${(300 + x) / 2 - 20} ${y - 118} ${x - 12} ${y - 92}M500 150Q${(500 + x) / 2 + 20} ${y - 118} ${x + 12} ${y - 92}`);
    barra.setAttribute("width", (92 * p).toFixed(1));
    const r = t >= IMPRIME && opaco ? "Pronto" : Math.round(p * 100) + "%";
    if (r !== rotulo) texto.textContent = rotulo = r;
    const giro = Math.min(t, IMPRIME) / 28;
    rodas.forEach((e, i) => e.setAttribute("transform", `rotate(${(i ? -giro : giro).toFixed(1)})`));
    vento.setAttribute("transform", `translate(0 -64) rotate(${((t * 0.9) % 360).toFixed(0)})`);
  };

  const calmo = matchMedia("(prefers-reduced-motion:reduce)");
  let tempo = calmo.matches ? IMPRIME + SOBE : IMPRIME * 0.3, antes = 0, visivel = true, parado = calmo.matches, quadro = 0;
  const passo = (agora) => {
    tempo = (tempo + Math.min(60, agora - antes)) % TOTAL; antes = agora;
    pinta(tempo); quadro = requestAnimationFrame(passo);
  };
  const decide = () => {
    cancelAnimationFrame(quadro);
    if (visivel && !parado) { antes = performance.now(); quadro = requestAnimationFrame(passo); }
    pausa.ariaLabel = pausa.title = parado ? "Ver animação" : "Pausar animação";
    pausa.toggleAttribute("data-parado", parado);
  };
  pausa.hidden = false;
  pausa.onclick = () => { parado = !parado; decide(); };
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; decide(); }).observe(cena);
  cena.pinta = pinta; // usado nos testes
  pinta(tempo);
}
