// Gera o site estático em dist/. Uso: node build.mjs
// Lê os produtos publicados no Firestore. Sem nenhum, usa data/exemplos.json.
import { mkdir, rm, cp, writeFile, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { desenho, CORES } from "./src/assets/desenho.js";

const cfg = JSON.parse(await readFile("site.config.json", "utf8"));
const URL_SITE = (process.env.SITE_URL || cfg.url).replace(/\/?$/, "/");
const BASE = new URL(URL_SITE).pathname;
const CATEGORIAS = { empresas: "Para empresas", moveis: "Para móveis", organizacao: "Organização" };
const DISP = {
  disponivel: ["Pronta para comprar", "InStock"],
  "sob-encomenda": ["Sob encomenda", "MadeToOrder"],
  esgotado: ["Esgotado", "OutOfStock"],
};

/* ---------- utilidades ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const brl = (n) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
const num = (n) => String(n).replace(".", ",");
const https = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
const linkML = (u) => {
  const h = https(u);
  return h && /(^|\.)(mercadolivre\.com(\.br)?|mercadolibre\.com|meli\.la)$/.test(new URL(h).hostname) ? h : "";
};
// Pede à Cloudinary a versão certa de cada foto. Outros endereços passam sem mudança.
const midia = (u, t) => u.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload\/)/, `$1${t}/`);
const foto = (u, w) => midia(u, `f_auto,q_auto,c_fill,g_auto,ar_1:1,w_${w}`);
const slugar = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const jsonld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

/* ---------- dados ---------- */
const valor = (v) => {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(valor);
  if ("mapValue" in v) return campos(v.mapValue.fields);
  return null;
};
const campos = (o = {}) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, valor(v)]));

async function carregar() {
  if (process.env.DADOS) return JSON.parse(await readFile(process.env.DADOS, "utf8")); // teste local
  if (process.env.SO_EXEMPLOS) return { produtos: [], site: {} };
  const api = `https://firestore.googleapis.com/v1/projects/${cfg.firebase.projectId}/databases/(default)/documents`;
  const pede = async (caminho, opc) => {
    const r = await fetch(`${api}${caminho}?key=${cfg.firebase.apiKey}`, opc);
    if (r.status === 404) return null;
    // Falhar aqui é proposital: o site no ar continua como está, em vez de perder os produtos.
    if (!r.ok) throw new Error(`Firestore respondeu ${r.status}: ${await r.text()}`);
    return r.json();
  };
  const lista = await pede(":runQuery", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "produtos" }], where: { fieldFilter: { field: { fieldPath: "publicado" }, op: "EQUAL", value: { booleanValue: true } } } } }),
  });
  const site = await pede("/config/site");
  return {
    produtos: (lista || []).filter((x) => x.document).map((x) => ({ ...campos(x.document.fields), atualizado: x.document.updateTime })),
    site: site ? campos(site.fields) : {},
  };
}

let { produtos, site } = await carregar();
const reais = produtos.filter((p) => !p.exemplo);
const DEMO = reais.length === 0;
if (!DEMO) produtos = reais;
else if (!produtos.length) produtos = JSON.parse(await readFile("data/exemplos.json", "utf8")).map((p, i) => ({ ...p, ordem: i + 1 }));

const usados = new Set();
produtos = produtos
  .filter((p) => p.nome)
  .sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || a.nome.localeCompare(b.nome, "pt-BR"))
  .map((p) => {
    let slug = slugar(p.slug || p.nome) || "produto";
    for (let i = 2, b = slug; usados.has(slug); i++) slug = `${b}-${i}`;
    usados.add(slug);
    return {
      ...p, slug,
      categoria: CATEGORIAS[p.categoria] ? p.categoria : "empresas",
      disponibilidade: DISP[p.disponibilidade] ? p.disponibilidade : "disponivel",
      fotos: (p.fotos || []).map((x) => ({ url: https(x?.url), alt: x?.alt || "" })).filter((x) => x.url),
      video: https(p.video),
      ml: linkML(p.linkML),
      preco: p.preco > 0 ? p.preco : null,
    };
  });

const zap = String(site.whatsapp || "").replace(/\D/g, "");
const ZAP = zap.length >= 10 ? (zap.length <= 11 ? "55" + zap : zap) : "";
const linkZap = (msg) => `https://wa.me/${ZAP}?text=${encodeURIComponent(msg)}`;
const loja = linkML(site.linkLoja);
// O painel tem prioridade; sem valor lá, vale o site.config.json.
const insta = https(site.instagram || cfg.redes?.instagram);
const tiktok = https(site.tiktok || cfg.redes?.tiktok);
const perfil = insta && /(^|\.)instagram\.com$/.test(new URL(insta).hostname) ? new URL(insta).pathname.split("/")[1] : "";
const direct = perfil ? `https://ig.me/m/${encodeURIComponent(perfil)}` : "";

/* ---------- peças de página ---------- */
const v = {};
for (const a of ["site.css", "site.js", "logo.svg", "icone.svg"]) v[a] = createHash("sha1").update(await readFile(`src/assets/${a}`)).digest("hex").slice(0, 8);

const medidas = (p) => (p.largura > 0 && p.altura > 0 && p.profundidade > 0 ? `${num(p.largura)} × ${num(p.altura)} × ${num(p.profundidade)} mm` : "");
const preco = (p) => (p.preco ? `<p class="preco">${brl(p.preco)}</p>` : `<p class="preco preco-vazio">Consulte o preço</p>`);
const comprar = (p, extra = "") => {
  if (p.disponibilidade === "esgotado") return `<span class="botao botao-inativo ${extra}">Esgotado</span>`;
  return p.ml
    ? `<a class="botao botao-comprar ${extra}" href="${esc(p.ml)}" target="_blank" rel="noopener"><span>Comprar<span class="so-leitor"> ${esc(p.nome)}</span> no Mercado Livre</span></a>`
    : `<span class="botao botao-inativo ${extra}">Venda em breve</span>`;
};
const imagem = (p, w, sizes, prioridade) =>
  p.fotos[0]
    ? `<img src="${esc(foto(p.fotos[0].url, w))}" srcset="${esc(foto(p.fotos[0].url, w / 2))} ${w / 2}w, ${esc(foto(p.fotos[0].url, w))} ${w}w" sizes="${sizes}" width="${w}" height="${w}" alt="${esc(p.fotos[0].alt || p.nome)}" ${prioridade ? 'fetchpriority="high"' : 'loading="lazy"'}>`
    : `${desenho(p)}<span class="aviso-foto">Foto em breve</span>`;

const card = (p, i) => `<li class="card" data-categoria="${p.categoria}">
<a class="card-foto" style="--fundo:${CORES[p.categoria][3]}" href="${BASE}produtos/${p.slug}/" tabindex="-1" aria-hidden="true">${imagem(p, 640, "(max-width:640px) 92vw, (max-width:1000px) 46vw, 380px", i < 2)}</a>
<h3><a href="${BASE}produtos/${p.slug}/">${esc(p.nome)}</a></h3>
${p.beneficio ? `<p class="beneficio">${esc(p.beneficio)}</p>` : ""}
${[medidas(p), p.material].some(Boolean) ? `<dl class="resumo">${medidas(p) ? `<div><dt>Medidas</dt><dd>${medidas(p)}</dd></div>` : ""}${p.material ? `<div><dt>Material</dt><dd>${esc(p.material)}</dd></div>` : ""}</dl>` : ""}
<div class="card-compra">${preco(p)}${comprar(p)}</div>
</li>`;

const org = { "@type": "Organization", "@id": URL_SITE + "#robour", name: cfg.marca, url: URL_SITE, logo: URL_SITE + "assets/compartilhar.png", slogan: "Peças funcionais sob medida em impressão 3D", description: "Peças funcionais sob medida em impressão 3D.", ...([loja, insta, tiktok].some(Boolean) && { sameAs: [loja, insta, tiktok].filter(Boolean) }) };

function pagina({ caminho, titulo, desc, corpo, dados = [], ogImg }) {
  const url = URL_SITE + caminho;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="${DEMO ? "noindex,nofollow" : "index,follow,max-image-preview:large"}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:locale" content="pt_BR"><meta property="og:site_name" content="${cfg.marca}">
<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(ogImg || URL_SITE + "assets/compartilhar.png")}"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#c8cacb">
<link rel="icon" href="${BASE}assets/icone.svg?v=${v["icone.svg"]}" type="image/svg+xml">
<link rel="preload" href="${BASE}assets/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${BASE}assets/site.css?v=${v["site.css"]}">
${dados.length ? jsonld({ "@context": "https://schema.org", "@graph": dados }) : ""}
</head>
<body>
<a class="pular" href="#conteudo">Ir para o conteúdo</a>
${DEMO ? `<p class="faixa-demo">Site em montagem. Os produtos, preços e medidas são exemplos e ainda não estão à venda.</p>` : ""}
<header class="topo"><div class="larg">
<a class="marca" href="${BASE}"><img src="${BASE}assets/logo.svg?v=${v["logo.svg"]}" width="888" height="169" alt="Robour, página inicial"></a>
<nav aria-label="Principal"><a href="${BASE}#produtos">Produtos</a><a href="${BASE}#sob-medida">Sob medida</a><a href="${BASE}materiais/">Materiais</a><a href="${BASE}#duvidas">Dúvidas</a></nav>
</div></header>
<main id="conteudo">
${corpo}
</main>
<footer class="rodape"><div class="larg">
<div><p class="marca"><img src="${BASE}assets/logo.svg?v=${v["logo.svg"]}" width="888" height="169" alt="Robour" loading="lazy"></p><p>Peças funcionais sob medida em impressão 3D.</p></div>
<ul>${loja ? `<li><a href="${esc(loja)}" target="_blank" rel="noopener">Loja no Mercado Livre</a></li>` : ""}${ZAP ? `<li><a href="${esc(linkZap("Olá! Vim pelo site da Robour."))}" target="_blank" rel="noopener">WhatsApp</a></li>` : ""}${insta ? `<li><a href="${esc(insta)}" target="_blank" rel="noopener">Instagram</a></li>` : ""}${tiktok ? `<li><a href="${esc(tiktok)}" target="_blank" rel="noopener">TikTok</a></li>` : ""}<li><a href="${BASE}materiais/">Guia de materiais</a></li></ul>
</div></footer>
${ZAP ? `<a class="zap" href="${esc(linkZap("Olá! Vim pelo site da Robour."))}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
<script src="${BASE}assets/site.js?v=${v["site.js"]}" defer></script>
</body>
</html>`;
}

const IMPRESSORA = await readFile("src/assets/impressora.svg", "utf8");

const FAQ = [
  ["Como compro uma peça da Robour?", "Escolha o produto e toque em “Comprar no Mercado Livre”. O pagamento, o frete e o prazo de entrega aparecem no anúncio oficial da nossa loja."],
  ["A Robour faz peças sob medida?", "Sim. Envie a medida, uma foto ou uma amostra da peça, a quantidade e onde ela será usada. Com isso avaliamos se a impressão 3D serve para o caso e passamos o orçamento."],
  ["Peça impressa em 3D aguenta uso diário?", "Aguenta, quando o material combina com o uso. PLA serve para itens internos e decorativos, PETG para suportes e peças com esforço, e TPU para partes flexíveis. Cada produto informa o material e os limites de uso."],
  ["Posso deixar a peça no sol ou perto de calor?", "Depende do material. O PLA começa a amolecer perto de 60 °C, e o PETG perto de 80 °C. Dentro de um carro fechado no sol, por exemplo, o PLA pode deformar."],
];

const zapEmpresa = ZAP
  ? `<a class="botao botao-claro" href="${esc(linkZap("Olá! Quero o orçamento de uma peça sob medida.\nPeça:\nQuantidade:\nUso:"))}" target="_blank" rel="noopener">Pedir orçamento no WhatsApp</a>`
  : `<div class="acoes">${direct ? `<a class="botao botao-claro" href="${esc(direct)}" target="_blank" rel="noopener">Pedir orçamento no Instagram</a>` : ""}<span class="botao botao-espera">WhatsApp em breve</span></div>`;

const saida = {};
saida["index.html"] = pagina({
  caminho: "", titulo: "Robour | Peças funcionais sob medida em impressão 3D",
  desc: "Peças funcionais em impressão 3D, prontas ou sob medida: suportes, gabaritos, organizadores e reposição. Medidas, material e limites de uso informados.",
  dados: [org, { "@type": "WebSite", "@id": URL_SITE + "#site", name: cfg.marca, url: URL_SITE, inLanguage: "pt-BR", publisher: { "@id": org["@id"] } },
    ...(DEMO ? [] : [{ "@type": "ItemList", name: "Produtos da Robour", itemListElement: produtos.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${URL_SITE}produtos/${p.slug}/`, name: p.nome })) }]),
    { "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }],
  corpo: `<section class="abertura">
<div class="abertura-texto"><h1>Peças funcionais sob medida em impressão 3D</h1>
<p>A Robour produz a peça na medida que você precisa: para repor o que saiu de linha, fixar, adaptar ou organizar. Cada produto informa medidas, material e limite de uso.</p>
<div class="acoes"><a class="botao botao-escuro" href="#produtos">Ver produtos</a><a class="botao botao-contorno" href="#sob-medida">Pedir peça sob medida</a></div></div>
<div class="abertura-peca">${IMPRESSORA}<button type="button" id="imp-pausa" aria-label="Pausar animação" hidden></button></div>
</section>
<section class="larg produtos" id="produtos" aria-labelledby="t-produtos">
<div class="cabeca"><h2 id="t-produtos">Produtos</h2>
<div class="filtros" role="group" aria-label="Filtrar por categoria"><button type="button" data-filtro="" aria-pressed="true">Todos</button>${Object.entries(CATEGORIAS).filter(([k]) => produtos.some((p) => p.categoria === k)).map(([k, n]) => `<button type="button" data-filtro="${k}" aria-pressed="false">${n}</button>`).join("")}</div></div>
<ul class="grade">${produtos.map(card).join("\n")}</ul>
</section>
<section class="empresas" id="sob-medida"><div class="larg">
<div><h2>Precisa de uma peça sob medida?</h2>
<p>Produzimos a partir de medida, foto ou amostra, em unidade ou em lote. Também refazemos peças que saíram de linha.</p>${zapEmpresa}</div>
<div><h3>O que enviar para receber o orçamento</h3><ul><li>Foto ou desenho da peça, com as medidas principais</li><li>Quantidade</li><li>Onde será usada: peso, calor, sol ou umidade</li><li>Prazo desejado</li></ul></div>
</div></section>
<section class="larg duvidas" id="duvidas"><h2>Dúvidas frequentes</h2><div>${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div></section>`,
});

for (const p of produtos) {
  const med = medidas(p);
  const fatos = [med && `mede ${med} (largura × altura × profundidade)`, p.material && `é feito em ${p.material}`, p.carga > 0 && `suporta até ${num(p.carga)} kg`].filter(Boolean);
  const frase = fatos.length ? `${fatos.length > 1 ? fatos.slice(0, -1).join(", ") + " e " + fatos.at(-1) : fatos[0]}.` : "";
  const resumo = [p.beneficio && p.beneficio.replace(/\.?$/, "."), frase && frase[0].toUpperCase() + frase.slice(1)].filter(Boolean).join(" ");
  const linhas = [["Medidas (L × A × P)", med], ["Material", p.material], ["Carga máxima", p.carga > 0 && `${num(p.carga)} kg`], ["Peso", p.peso > 0 && `${num(p.peso)} g`], ["Cores", p.cores], ["Produção", p.prazo], ["Indicado para", p.uso], ["Limites de uso", p.limites]].filter(([, x]) => x);
  const url = `${URL_SITE}produtos/${p.slug}/`;
  const medida = (n) => ({ "@type": "QuantitativeValue", value: n, unitCode: "MMT" });
  const ld = {
    "@type": "Product", "@id": url + "#produto", name: p.nome, description: [resumo, p.descricao].filter(Boolean).join(" "), url, category: CATEGORIAS[p.categoria], brand: { "@type": "Brand", name: cfg.marca },
    ...(p.fotos.length && { image: p.fotos.map((x) => foto(x.url, 1200)) }), ...(p.material && { material: p.material }), ...(p.cores && { color: p.cores }),
    ...(med && { width: medida(p.largura), height: medida(p.altura), depth: medida(p.profundidade) }), ...(p.peso > 0 && { weight: { "@type": "QuantitativeValue", value: p.peso, unitCode: "GRM" } }),
    additionalProperty: linhas.filter(([k]) => /Carga|Produção|Indicado|Limites/.test(k)).map(([name, value]) => ({ "@type": "PropertyValue", name, value })),
    ...(p.preco && p.ml && { offers: { "@type": "Offer", url: p.ml, price: p.preco.toFixed(2), priceCurrency: "BRL", itemCondition: "https://schema.org/NewCondition", availability: "https://schema.org/" + DISP[p.disponibilidade][1], seller: { "@id": org["@id"] } } }),
  };
  const outros = [...produtos.filter((o) => o !== p && o.categoria === p.categoria), ...produtos.filter((o) => o.categoria !== p.categoria)].slice(0, 3);
  saida[`produtos/${p.slug}/index.html`] = pagina({
    caminho: `produtos/${p.slug}/`, titulo: `${p.nome} em impressão 3D | Robour`, desc: (resumo || p.descricao || p.nome).slice(0, 180), ogImg: p.fotos[0] && foto(p.fotos[0].url, 1200),
    dados: DEMO ? [] : [org, ld, { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Produtos", item: URL_SITE + "#produtos" }, { "@type": "ListItem", position: 2, name: p.nome, item: url }] }],
    corpo: `<article class="larg produto">
<nav class="trilha" aria-label="Você está em"><a href="${BASE}#produtos">Voltar para produtos</a></nav>
<div class="produto-grade">
<div class="galeria"><div class="principal" style="--fundo:${CORES[p.categoria][3]}">${imagem(p, 1200, "(max-width:860px) 92vw, 600px", true)}</div>
${p.fotos.length > 1 ? `<div class="miniaturas">${p.fotos.map((x, i) => `<button type="button" data-foto="${esc(foto(x.url, 1200))}" data-alt="${esc(x.alt || `${p.nome}, foto ${i + 1}`)}" aria-label="Ver foto ${i + 1}" aria-pressed="${i === 0}"><img src="${esc(foto(x.url, 160))}" width="80" height="80" alt="" loading="lazy"></button>`).join("")}</div>` : ""}
${p.video ? `<video src="${esc(midia(p.video, "f_auto:video,q_auto,w_900"))}" muted loop playsinline controls preload="none" ${/res\.cloudinary\.com/.test(p.video) ? `poster="${esc(midia(p.video, "so_0,w_900").replace(/\.\w+$/, ".jpg"))}"` : ""} aria-label="Vídeo: ${esc(p.nome)}"></video>` : ""}</div>
<div class="info"><h1>${esc(p.nome)}</h1>
${resumo ? `<p class="resposta">${esc(resumo)}</p>` : ""}
${preco(p)}<p class="disp">${DISP[p.disponibilidade][0]}</p>
<div class="acoes">${comprar(p, "grande")}${ZAP ? `<a class="botao botao-contorno grande" href="${esc(linkZap(`Olá! Quero um orçamento por quantidade.\nProduto: ${p.nome}\nQuantidade: `))}" target="_blank" rel="noopener">Orçamento por quantidade</a>` : direct && !DEMO ? `<a class="botao botao-contorno grande" href="${esc(direct)}" target="_blank" rel="noopener">Orçamento pelo Instagram</a>` : ""}</div>
${p.ml ? `<p class="nota">O preço final, o frete e o prazo são os do anúncio no Mercado Livre.</p>` : ""}
${linhas.length ? `<h2>Ficha técnica</h2><table><tbody>${linhas.map(([k, x]) => `<tr><th scope="row">${k}</th><td>${esc(x)}</td></tr>`).join("")}</tbody></table>` : ""}
${p.descricao ? `<h2>Sobre a peça</h2>${String(p.descricao).split(/\n+/).map((t) => `<p>${esc(t)}</p>`).join("")}` : ""}
${p.atualizado && !DEMO ? `<p class="nota">Informações atualizadas em <time datetime="${p.atualizado}">${new Date(p.atualizado).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</time>.</p>` : ""}
</div></div></article>
${outros.length ? `<section class="larg produtos"><h2>Veja também</h2><ul class="grade">${outros.map((o) => card(o, 9)).join("")}</ul></section>` : ""}`,
  });
}

const MAT = [
  ["PLA", "Rígido", "Perto de 60 °C", "Organizadores, passa-fios, identificação e itens internos", "Sol forte, carro fechado, esforço contínuo"],
  ["PETG", "Rígido, com leve flexão", "Perto de 80 °C", "Suportes, ganchos, pés de móvel e gabaritos", "Contato com fogo ou superfícies muito quentes"],
  ["ABS", "Rígido, resiste a impacto", "Perto de 100 °C", "Peças próximas de calor moderado e carcaças", "Sol direto por longos períodos sem proteção"],
  ["TPU", "Flexível, como borracha", "Varia com o tipo", "Batentes, proteções e pés antiderrapantes", "Peças que precisam ficar rígidas"],
];
saida["materiais/index.html"] = pagina({
  caminho: "materiais/", titulo: "PLA, PETG, ABS ou TPU: qual material usar na peça 3D? | Robour",
  desc: "Use PLA para itens internos, PETG para suportes e peças com esforço, ABS para calor moderado e TPU para partes flexíveis. Compare os quatro materiais.",
  dados: [org, { "@type": "Article", headline: "PLA, PETG, ABS ou TPU: qual material usar na peça 3D?", inLanguage: "pt-BR", author: { "@id": org["@id"] }, publisher: { "@id": org["@id"] }, mainEntityOfPage: URL_SITE + "materiais/" }],
  corpo: `<article class="larg texto"><h1>PLA, PETG, ABS ou TPU: qual material usar?</h1>
<p class="resposta">Use PLA para itens internos sem calor, PETG para suportes e peças que sofrem esforço, ABS para calor moderado e TPU para partes flexíveis.</p>
<div class="rolar"><table><thead><tr><th>Material</th><th>Comportamento</th><th>Começa a amolecer</th><th>Bom para</th><th>Evite</th></tr></thead><tbody>${MAT.map((l) => `<tr><th scope="row">${l[0]}</th>${l.slice(1).map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
<p class="nota">As temperaturas são aproximadas e mudam conforme o fabricante do filamento.</p>
<h2>Como escolher em três perguntas</h2>
<ol><li>A peça fica no sol, no carro ou perto de calor? Evite PLA.</li><li>Ela segura peso o tempo todo? Prefira PETG.</li><li>Ela precisa dobrar, amortecer ou não escorregar? Use TPU.</li></ol>
<h2>O que mais influencia a resistência</h2>
<p>A direção das camadas pesa tanto quanto o material. Uma peça impressa em 3D é mais fraca quando a força tende a separar uma camada da outra, por isso a posição na impressora é definida pelo tipo de esforço. A espessura das paredes e o preenchimento interno também contam.</p>
<p><a class="botao botao-comprar" href="${BASE}#produtos">Ver produtos</a></p></article>`,
});
saida["404.html"] = pagina({ caminho: "", titulo: "Página não encontrada | Robour", desc: "Esta página não existe ou mudou de endereço.", corpo: `<section class="larg texto"><h1>Esta página não existe</h1><p>O produto pode ter saído do catálogo ou mudado de endereço.</p><p><a class="botao botao-comprar" href="${BASE}#produtos">Ver produtos</a></p></section>` });

/* ---------- arquivos para buscadores e IAs ---------- */
saida["robots.txt"] = `User-agent: *\nAllow: /\nDisallow: ${BASE}admin/\n${DEMO ? "" : `\nSitemap: ${URL_SITE}sitemap.xml\n`}`;
if (!DEMO) {
  const urls = [["", ""], ["materiais/", ""], ...produtos.map((p) => [`produtos/${p.slug}/`, p.atualizado])];
  saida["sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(([u, d]) => `<url><loc>${esc(URL_SITE + u)}</loc>${d ? `<lastmod>${d.slice(0, 10)}</lastmod>` : ""}</url>`).join("")}</urlset>`;
  saida["llms.txt"] = `# Robour\n\n> Peças funcionais sob medida em impressão 3D. Venda pela loja oficial no Mercado Livre.\n\n## Produtos\n\n${produtos.map((p) => `- [${p.nome}](${URL_SITE}produtos/${p.slug}/): ${[p.beneficio, medidas(p), p.material, p.preco && brl(p.preco)].filter(Boolean).join("; ")}`).join("\n")}\n\n## Guias\n\n- [Qual material usar](${URL_SITE}materiais/)\n`;
}

await rm("dist", { recursive: true, force: true });
await cp("src/assets", "dist/assets", { recursive: true });
await cp("src/admin", "dist/admin", { recursive: true });
await writeFile("dist/admin/config.js", `export default ${JSON.stringify({ firebase: cfg.firebase, redes: cfg.redes, repositorio: cfg.repositorio, site: URL_SITE })};\n`);
await cp("data/exemplos.json", "dist/admin/exemplos.json");
await writeFile("dist/.nojekyll", "");
for (const [arq, html] of Object.entries(saida)) {
  await mkdir(dirname(join("dist", arq)), { recursive: true });
  await writeFile(join("dist", arq), html);
}
console.log(`${produtos.length} produtos, ${Object.keys(saida).length} arquivos, modo ${DEMO ? "exemplo (fora dos buscadores)" : "público"}`);
