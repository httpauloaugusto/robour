// Desenha uma peça "impressa em camadas" com as medidas do produto.
// Usado no lugar da foto (no site e no painel) enquanto ela não existe.
const circulo = (cx, cy, r, n = 40) =>
  Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]);
const ret = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

// Cada forma: contornos em planta, num quadrado de 100 x 100. O primeiro é o externo; os demais são furos.
// "fundo" = fração da altura em que os furos ainda são fechados (caixas e cavidades).
const FORMAS = {
  suporte: { c: [[[0, 0], [100, 0], [100, 18], [44, 18], [18, 44], [18, 100], [0, 100]], circulo(72, 9, 4, 20), circulo(9, 72, 4, 20)] },
  anel: { c: [circulo(50, 50, 50), circulo(50, 50, 30)] },
  pe: { c: [circulo(50, 50, 50)], topo: [circulo(50, 50, 24)], corte: 0.45 },
  placa: { c: [ret(0, 0, 100, 100), circulo(18, 50, 5, 20), circulo(39, 50, 5, 20), circulo(61, 50, 5, 20), circulo(82, 50, 5, 20)] },
  trilho: { c: [ret(0, 0, 100, 100)], topo: [ret(0, 60, 100, 40)], corte: 0.3 },
  caixa: { c: [ret(0, 0, 100, 100), ret(5, 7, 42, 86), ret(53, 7, 42, 38), ret(53, 52, 42, 41)], fundo: 0.15 },
  gancho: { c: [[[0, 0], [100, 0], [100, 18], [62, 18], [62, 62], [66, 72], [76, 74], [84, 66], [84, 48], [100, 48], [100, 72], [88, 92], [66, 96], [46, 84], [40, 66], [40, 18], [0, 18]], circulo(16, 9, 5, 20), circulo(84, 9, 5, 20)] },
};
export const NOMES_FORMAS = { caixa: "Caixa", suporte: "Suporte em L", anel: "Anel", pe: "Pé", placa: "Placa com furos", trilho: "Trilho", gancho: "Gancho" };
export const CORES = {
  empresas: ["#54585b", "#8d9295", "#2f3234", "#d3d5d6"],
  moveis: ["#b27c47", "#dbb07c", "#7b4f27", "#d3d5d6"],
  organizacao: ["#7a4a2b", "#ab7a54", "#4b2a15", "#d3d5d6"],
};

const C30 = Math.cos(Math.PI / 6);
const iso = (x, y, z) => [(x - y) * C30, (x + y) * 0.5 - z];
const f = (n) => Math.round(n * 10) / 10;
const mm = (n) => String(n).replace(".", ",") + " mm";

export function desenho(p, { animar = false, cores, texto = "#242628" } = {}) {
  const forma = FORMAS[p.forma] || FORMAS.caixa;
  const [lado, topo, linha] = cores || CORES[p.categoria] || CORES.empresas;
  const temMedida = p.largura > 0 && p.altura > 0 && p.profundidade > 0;
  let [L, A, P] = temMedida ? [p.largura, p.altura, p.profundidade] : [90, 34, 90];
  const maior = Math.max(L, A, P);
  // Evita que peças muito finas sumam: nenhuma dimensão fica abaixo de 16% da maior.
  [L, A, P] = [L, A, P].map((v) => (Math.max(v, maior * 0.16) / maior) * 100);
  const n = Math.max(5, Math.min(20, Math.round(A / 3.2)));
  const passo = A / n;
  const caminho = (cs, z) =>
    cs.map((c) => "M" + c.map(([x, y]) => iso((x * L) / 100, (y * P) / 100, z).map(f).join(" ")).join("L") + "Z").join("");

  let camadas = "";
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let cs = forma.c;
    if (forma.topo && t > forma.corte) cs = forma.topo;
    if (forma.fundo && t < forma.fundo) cs = [forma.c[0]];
    const degrau = forma.topo && t <= forma.corte && (i + 1) / n > forma.corte;
    const cor = i === n || degrau ? topo : lado;
    camadas += `<path d="${caminho(cs, i * passo)}" fill="${cor}" fill-rule="evenodd" stroke="${linha}" stroke-width=".7" stroke-linejoin="round"${animar ? ` class="camada" style="--i:${i}"` : ""}/>`;
  }

  // Cotas: três linhas fora da peça, paralelas às arestas.
  const g = 11;
  const cota = (a, b, rot, dx, dy, anc) => {
    const [x1, y1] = iso(...a), [x2, y2] = iso(...b);
    return `<path d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}" stroke="${texto}" stroke-width=".8"/><circle cx="${f(x1)}" cy="${f(y1)}" r="1.5" fill="${texto}"/><circle cx="${f(x2)}" cy="${f(y2)}" r="1.5" fill="${texto}"/><text x="${f((x1 + x2) / 2 + dx)}" y="${f((y1 + y2) / 2 + dy)}" text-anchor="${anc}" fill="${texto}">${rot}</text>`;
  };
  const cotas = temMedida
    ? `<g class="cotas" font-size="8.5" font-weight="600" font-family="Archivo,Arial,sans-serif">${cota([0, P + g, 0], [L, P + g, 0], mm(p.largura), -5, 10, "end")}${cota([L + g, 0, 0], [L + g, P, 0], mm(p.profundidade), 5, 10, "start")}${cota([L + g, 0, 0], [L + g, 0, A], mm(p.altura), 5, 2, "start")}</g>`
    : "";

  const xs = [iso(0, P + g, 0)[0], iso(L + g, 0, 0)[0]];
  const ys = [Math.min(iso(0, 0, A)[1], iso(L + g, 0, A)[1]), iso(L, P + g, 0)[1]];
  const cx = (xs[0] + xs[1]) / 2, cy = (ys[0] + ys[1]) / 2;
  const lado2 = Math.max(xs[1] - xs[0] + 76, ys[1] - ys[0] + 46);
  const nome = String(p.nome || "peça").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  return `<svg class="desenho" viewBox="${f(cx - lado2 / 2)} ${f(cy - lado2 / 2)} ${f(lado2)} ${f(lado2)}" role="img" aria-label="Desenho ilustrativo: ${nome}">${camadas}${cotas}</svg>`;
}
