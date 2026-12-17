import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, deleteDoc, writeBatch, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import cfg from "./config.js";
import { desenho, NOMES_FORMAS, CORES } from "../assets/desenho.js";

const app = initializeApp(cfg.firebase);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = (s) => document.querySelector(s);
const NUMEROS = ["preco", "largura", "altura", "profundidade", "peso", "carga", "ordem"];
const TEXTOS = ["nome", "beneficio", "descricao", "disponibilidade", "linkML", "categoria", "forma", "material", "cores", "prazo", "uso", "limites"];
const form = $("#form"), formConfig = $("#form-config");
let produtos = [], atual = null, fotos = [], video = "", envio = {}, mudou = false;

const el = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; };
const ehML = (u) => { try { const x = new URL(u); return x.protocol === "https:" && /(^|\.)(mercadolivre\.com(\.br)?|mercadolibre\.com|meli\.la)$/.test(x.hostname); } catch { return false; } };
// Transforma "@nome" ou o link do perfil em um endereço único. Retorna null se não for válido.
const rede = (s, dominio) => {
  if (!s) return "";
  const m = s.match(/^@?([\w.]{2,30})$/) || s.match(new RegExp(`^(?:https?://)?(?:[a-z]+\\.)?${dominio.replace(".", "\\.")}/@?([\\w.]{2,30})(?:[/?#].*)?$`, "i"));
  return m && m[1].toLowerCase() !== dominio ? `https://www.${dominio}/${dominio === "tiktok.com" ? "@" : ""}${m[1]}${dominio === "tiktok.com" ? "" : "/"}` : null;
};
// Aceita 1.234,56 e 1234.56. Retorna null se vazio e NaN se inválido.
const numero = (s) => { s = String(s).trim().replace(/^R\$\s*/, ""); if (!s) return null; if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; };
const slugar = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
const mini = (u, w) => u.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)/, `$1f_auto,q_auto,c_fill,ar_1:1,w_${w}/`);

let relogio;
function avisar(msg, erro = false) {
  const a = $("#aviso");
  a.textContent = msg; a.className = erro ? "erro" : ""; a.hidden = false;
  clearTimeout(relogio);
  if (!erro) relogio = setTimeout(() => (a.hidden = true), 6000);
}
const explicar = (e) => e?.code === "permission-denied" ? "Esta conta não tem permissão para salvar." : e?.code === "unavailable" ? "Sem conexão com o banco. Confira a internet e tente de novo." : e?.message || "Algo deu errado.";
const tentar = (fn) => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); avisar(explicar(e), true); } };

function tela(nome) {
  for (const t of ["produtos", "editar", "config"]) $(`#tela-${t}`).hidden = t !== nome;
  document.querySelectorAll("[data-tela]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tela === (nome === "editar" ? "produtos" : nome)));
  scrollTo(0, 0);
}
const podeSair = () => !mudou || confirmarSaida();
function confirmarSaida() { avisar("Há mudanças não salvas. Salve o produto ou clique de novo para descartar.", true); mudou = false; return false; }

/* ---------- acesso ---------- */
$("#btn-entrar").onclick = async () => {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) {
    if (/popup-closed|cancelled-popup/.test(e.code)) return;
    $("#entrar-msg").textContent = e.code === "auth/popup-blocked" ? "O navegador bloqueou a janela do Google. Libere os pop-ups deste site e tente de novo."
      : e.code === "auth/unauthorized-domain" ? "Este endereço ainda não está autorizado no Firebase." : `Não foi possível entrar (${e.code}).`;
  }
};
$("#sair").onclick = () => signOut(auth);
onAuthStateChanged(auth, async (u) => {
  $("#carregando").hidden = true;
  if (!u) { $("#menu").hidden = true; tela(""); $("#entrar").hidden = false; return; }
  try {
    // Quem decide é a regra do banco: só o administrador consegue ler "privado".
    const p = await getDoc(doc(db, "privado", "envio"));
    envio = p.exists() ? p.data() : {};
  } catch (e) {
    if (e.code === "permission-denied") { $("#entrar-msg").textContent = `${u.email} não tem acesso a este painel. Entre com a conta autorizada.`; await signOut(auth); }
    else { $("#entrar").hidden = false; $("#entrar-msg").textContent = explicar(e); }
    return;
  }
  $("#entrar").hidden = true; $("#menu").hidden = false;
  tela("produtos");
  await tentar(async () => { await carregar(); await carregarConfig(); })();
});

/* ---------- lista ---------- */
async function carregar() {
  const r = await getDocs(collection(db, "produtos"));
  produtos = r.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || a.nome.localeCompare(b.nome, "pt-BR"));
  $("#vazio").hidden = produtos.length > 0;
  $("#lista").replaceChildren(...produtos.map((p) => {
    const capa = el("div", { className: "capa" });
    capa.style.background = (CORES[p.categoria] || CORES.empresas)[3];
    if (p.fotos?.[0]) capa.append(el("img", { src: mini(p.fotos[0].url, 160), alt: "" })); else capa.innerHTML = desenho({ ...p, largura: null });
    const falta = [!p.fotos?.length && "foto", !p.preco && "preço", !ehML(p.linkML) && "link do Mercado Livre", !p.material && "material", !p.largura && "medidas"].filter(Boolean);
    const b = el("button", { type: "button" }, capa, el("span", { className: "nome" }, p.nome, el("small", {}, falta.length ? `Falta: ${falta.join(", ")}` : "Completo")), el("span", { className: "estado" }, !p.publicado ? "Oculto" : p.exemplo ? "Exemplo" : "No site"));
    b.onclick = () => editar(p);
    return el("li", {}, b);
  }));
}
$("#atualizar").href = `${cfg.repositorio}/actions/workflows/publicar.yml`;
$("#importar").onclick = tentar(async () => {
  const ex = await (await fetch("exemplos.json")).json();
  const lote = writeBatch(db);
  ex.forEach((p, i) => lote.set(doc(db, "produtos", p.slug), { ...p, fotos: [], video: "", linkML: "", ordem: i + 1, publicado: true, exemplo: true, atualizadoEm: serverTimestamp() }));
  await lote.commit();
  await carregar();
  avisar("Exemplos adicionados. Abra um deles para editar.");
});
document.querySelectorAll("[data-tela]").forEach((b) => (b.onclick = () => podeSair() && tela(b.dataset.tela)));
$("#voltar").onclick = () => podeSair() && tela("produtos");
$("#novo").onclick = () => editar(null);

/* ---------- edição ---------- */
form.elements.forma.append(...Object.entries(NOMES_FORMAS).map(([value, t]) => el("option", { value }, t)));
function editar(p) {
  atual = p; form.reset();
  const d = p || { publicado: true, categoria: "empresas", disponibilidade: "disponivel", forma: "caixa" };
  for (const c of [...TEXTOS, ...NUMEROS]) if (d[c] != null) form.elements[c].value = typeof d[c] === "number" ? String(d[c]).replace(".", ",") : d[c];
  if (p?.preco) form.elements.preco.value = p.preco.toFixed(2).replace(".", ",");
  form.elements.publicado.checked = !!d.publicado; form.elements.exemplo.checked = !!d.exemplo;
  fotos = (d.fotos || []).map((x) => ({ ...x })); video = d.video || "";
  $("#titulo-editar").textContent = p ? p.nome : "Novo produto";
  $("#excluir").hidden = !p;
  mudou = false;
  desenharMidia(); previa(); tela("editar");
}
function ler() {
  const d = Object.fromEntries(TEXTOS.map((c) => [c, form.elements[c].value.trim()]));
  for (const c of NUMEROS) d[c] = numero(form.elements[c].value);
  return { ...d, publicado: form.elements.publicado.checked, exemplo: form.elements.exemplo.checked, fotos, video };
}
const previa = () => { const d = ler(); $("#previa").hidden = fotos.length > 0; $("#previa").style.background = CORES[d.categoria][3]; $("#previa").innerHTML = desenho(d); };
form.oninput = () => { mudou = true; previa(); };

function desenharMidia() {
  $("#fotos").replaceChildren(...fotos.map((f, i) => {
    const alt = el("input", { value: f.alt || "", placeholder: "Descreva a foto", ariaLabel: `Descrição da foto ${i + 1}` });
    alt.oninput = () => { f.alt = alt.value; };
    const acoes = el("div", { className: "foto-acoes" });
    if (i) { const c = el("button", { type: "button", className: "link" }, "Usar como capa"); c.onclick = () => { fotos.unshift(...fotos.splice(i, 1)); mudou = true; desenharMidia(); }; acoes.append(c); } else acoes.append(el("span", {}, "Capa"));
    const r = el("button", { type: "button", className: "link" }, "Remover"); r.onclick = () => { fotos.splice(i, 1); mudou = true; desenharMidia(); previa(); }; acoes.append(r);
    return el("div", { className: "foto" }, el("img", { src: mini(f.url, 200), alt: "" }), el("div", {}, alt, acoes));
  }));
  $("#video").replaceChildren();
  if (video) {
    const r = el("button", { type: "button", className: "link" }, "Remover vídeo"); r.onclick = () => { video = ""; mudou = true; desenharMidia(); };
    $("#video").append(el("video", { src: video, muted: true, loop: true, controls: true, playsInline: true }), r);
  }
}
async function enviar(arquivo, tipo, limiteMB) {
  if (!envio.nuvem || !envio.preset) throw new Error("Preencha os dados da Cloudinary em Configurações antes de enviar.");
  if (arquivo.size > limiteMB * 1048576) throw new Error(`${arquivo.name} passa de ${limiteMB} MB. Envie um arquivo menor.`);
  const corpo = new FormData();
  corpo.append("file", arquivo); corpo.append("upload_preset", envio.preset);
  const r = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(envio.nuvem)}/${tipo}/upload`, { method: "POST", body: corpo });
  const j = await r.json();
  if (!r.ok) throw new Error(`A Cloudinary recusou ${arquivo.name}: ${j.error?.message || r.status}`);
  return j.secure_url;
}
const aoEnviar = (input, fn) => (input.onchange = async () => {
  const arqs = [...input.files]; input.value = "";
  if (!arqs.length) return;
  const b = $("#salvar"); b.disabled = true;
  try { avisar("Enviando…"); for (const a of arqs) await fn(a); avisar("Envio concluído. Salve o produto para guardar."); }
  catch (e) { avisar(explicar(e), true); }
  b.disabled = false; mudou = true; desenharMidia(); previa();
});
aoEnviar($("#arq-fotos"), async (a) => { const url = await enviar(a, "image", 10); fotos.push({ url, alt: form.elements.nome.value.trim() }); });
aoEnviar($("#arq-video"), async (a) => { video = await enviar(a, "video", 50); });

form.onsubmit = tentar(async (ev) => {
  ev.preventDefault();
  const d = ler();
  const parar = (campo, msg) => { avisar(msg, true); form.elements[campo].focus(); };
  if (!d.nome) return parar("nome", "Dê um nome ao produto.");
  for (const c of NUMEROS) if (Number.isNaN(d[c])) return parar(c, `Use só números em “${form.elements[c].closest("label").firstChild.textContent}”. Exemplo: 39,90`);
  if (d.linkML && !ehML(d.linkML)) return parar("linkML", "O link precisa ser do Mercado Livre e começar com https://");
  // O endereço da página é definido uma vez, para links antigos não quebrarem.
  let slug = atual?.slug || slugar(d.nome) || "produto";
  if (!atual) for (let i = 2, b = slug; produtos.some((p) => p.id === slug); i++) slug = `${b}-${i}`;
  $("#salvar").disabled = true;
  try { await setDoc(doc(db, "produtos", atual?.id || slug), { ...d, slug, atualizadoEm: serverTimestamp() }); } finally { $("#salvar").disabled = false; }
  mudou = false;
  await carregar(); tela("produtos");
  avisar("Produto salvo. Ele aparece no site na próxima atualização.");
});
$("#excluir").onclick = () => { $("#confirma-nome").textContent = atual.nome; $("#confirma").returnValue = ""; $("#confirma").showModal(); };
$("#confirma").onclose = tentar(async () => {
  if ($("#confirma").returnValue !== "sim") return;
  await deleteDoc(doc(db, "produtos", atual.id));
  mudou = false; await carregar(); tela("produtos"); avisar("Produto excluído.");
});
addEventListener("beforeunload", (e) => mudou && e.preventDefault());

/* ---------- configurações ---------- */
async function carregarConfig() {
  const s = await getDoc(doc(db, "config", "site"));
  const d = s.exists() ? s.data() : {};
  for (const r of ["instagram", "tiktok"]) d[r] ||= cfg.redes?.[r] || "";
  for (const [k, v] of Object.entries({ ...d, ...envio })) if (formConfig.elements[k]) formConfig.elements[k].value = v;
}
formConfig.onsubmit = tentar(async (ev) => {
  ev.preventDefault();
  const v = (c) => formConfig.elements[c].value.trim();
  const zap = v("whatsapp").replace(/\D/g, "");
  if (zap && (zap.length < 10 || zap.length > 13)) return avisar("Confira o WhatsApp: use DDD e número, como 16 99999-9999.", true);
  if (v("linkLoja") && !ehML(v("linkLoja"))) return avisar("O link da loja precisa ser do Mercado Livre e começar com https://", true);
  const instagram = rede(v("instagram"), "instagram.com"), tiktok = rede(v("tiktok"), "tiktok.com");
  if (instagram === null) return avisar("Confira o Instagram: use o @ ou o link do perfil.", true);
  if (tiktok === null) return avisar("Confira o TikTok: use o @ ou o link do perfil.", true);
  await setDoc(doc(db, "config", "site"), { whatsapp: v("whatsapp"), linkLoja: v("linkLoja"), instagram, tiktok });
  formConfig.elements.instagram.value = instagram; formConfig.elements.tiktok.value = tiktok;
  envio = { nuvem: v("nuvem"), preset: v("preset") };
  await setDoc(doc(db, "privado", "envio"), envio);
  avisar("Configurações salvas.");
});
