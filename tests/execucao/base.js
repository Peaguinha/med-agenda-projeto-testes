// Apoio à execução dos casos de teste: cliente da API, datas, dados de teste, verificações e evidências.
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const RAIZ = path.resolve(__dirname, "../..");
const EVID = path.join(RAIZ, "docs/entrega-2/execucao");
const API = "http://localhost:3000/api";
const WEB = "http://localhost:8080";
const MIN = 60000, HORA = 60 * MIN, DIA = 24 * HORA;

const CONTAS = {
  adm: ["admin@medagenda.dev", "Admin@2026"],
  sec: ["joana.lima@medagenda.dev", "Secretaria@2026"],
  off: ["pedro.santos@medagenda.dev", "Secretaria@2026"],
  hel: ["helena.costa@medagenda.dev", "Medico@2026"],
  ric: ["ricardo.alves@medagenda.dev", "Medico@2026"],
  mar: ["marina.duarte@medagenda.dev", "Medico@2026"],
  ana: ["ana.souza@email.dev", "Paciente@2026"],
  car: ["carlos.lima@email.dev", "Paciente@2026"],
  fer: ["fernanda.rocha@email.dev", "Paciente@2026"],
  lui: ["luiza.costa@email.dev", "Paciente@2026"],
};

// ---------- estado do caso em execução ----------
let log = [];
let tokens = {};
let sequencia = 0;

const lerPdf = require("./ler-pdf");

async function http(token, metodo, rota, corpo, bruto) {
  const headers = {};
  if (token) headers.authorization = "Bearer " + token;
  if (corpo !== undefined || bruto !== undefined) headers["content-type"] = "application/json";
  const r = await fetch(API + rota, { method: metodo, headers, body: bruto !== undefined ? bruto : corpo !== undefined ? JSON.stringify(corpo) : undefined });
  const tipo = r.headers.get("content-type") || "";
  if (tipo.includes("pdf")) {
    const buf = Buffer.from(await r.arrayBuffer());
    return { s: r.status, b: { pdf: true }, buf, texto: await lerPdf(buf), tipo };
  }
  const t = await r.text();
  let b = null;
  try { b = t ? JSON.parse(t) : null; } catch { b = t; }
  return { s: r.status, b, tipo, bruto: t };
}

// perfil: chave de CONTAS, objeto {email, senha} ou null (anônimo)
async function login(quem) {
  const [email, senha] = typeof quem === "string" ? CONTAS[quem] : [quem.email, quem.senha];
  const chave = email + "|" + senha;
  if (!tokens[chave]) {
    const r = await http(null, "POST", "/auth/login", { email, senha });
    if (r.s !== 200) throw new Error(`login ${email} → ${r.s}`);
    tokens[chave] = r.b.token;
  }
  return tokens[chave];
}

async function api(quem, metodo, rota, corpo, opts = {}) {
  const token = quem ? await login(quem) : opts.token || null;
  const r = await http(token, metodo, rota, corpo, opts.bruto);
  const resumo = r.texto !== undefined ? { pdf: r.texto.slice(0, 1500) } : r.b;
  const texto = JSON.stringify(resumo, (k, v) => (k === "token" ? "(token omitido)" : v)) || "";
  log.push({
    quando: new Date().toLocaleString("pt-BR"), perfil: quem ? (typeof quem === "string" ? quem : quem.email) : "anônimo",
    metodo, rota, corpo: corpo === undefined ? opts.bruto : corpo, status: r.s,
    resposta: texto.length > 2000 ? texto.slice(0, 2000) + "…(cortado)" : JSON.parse(texto || "null"),
  });
  return r;
}

// ---------- ambiente ----------
function seed() {
  execSync("docker compose exec -T api npm run seed", { cwd: RAIZ, stdio: "pipe" });
  tokens = {};
}
const novoCaso = () => { log = []; };
const logAtual = () => log;

// ---------- datas ----------
const p2 = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const br = d => { const x = new Date(d); return `${p2(x.getDate())}/${p2(x.getMonth() + 1)}/${x.getFullYear()}`; };
const hm = d => { const x = new Date(d); return `${p2(x.getHours())}:${p2(x.getMinutes())}`; };
const brh = d => `${br(d)} ${hm(d)}`;
const maisDias = (n, base = new Date()) => { const d = new Date(base); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const em = (dia, hhmm) => { const [h, m] = hhmm.split(":").map(Number); const d = new Date(dia); d.setHours(h, m, 0, 0); return d; };
const proximo = (diaSemana, aPartir = 1) => { let n = aPartir; while (maisDias(n).getDay() !== diaSemana) n++; return maisDias(n); };
const diaUtil = (n = 1) => { let d = maisDias(0), q = 0; while (q < n) { d = maisDias(1, d); if (![0, 6].includes(d.getDay())) q++; } return d; };
const esperar = ms => new Promise(r => setTimeout(r, ms));

// ---------- dados de teste ----------
function cpfValido() {
  const base = String(Date.now() % 1000000 * 100 + (++sequencia % 100) + 200000000).slice(0, 9);
  const d = base.split("").map(Number);
  const dv = n => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  d.push(dv(9)); d.push(dv(10));
  const s = d.join("");
  return `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}`;
}
const unico = () => `${Date.now().toString(36)}${++sequencia}`;
const fichaDados = (extra = {}) => ({ nome: "Paciente Teste " + unico(), cpf: cpfValido(), dataNascimento: "2000-01-01", telefone: "(83) 99999-0000", ...extra });

async function novaFicha(extra) {
  const r = await api("adm", "POST", "/pacientes", fichaDados(extra));
  if (r.s !== 201) throw new Error("não criou a ficha de teste: " + r.s);
  return r.b;
}
async function contaPaciente(extra) {
  const ficha = await novaFicha(extra);
  const email = `pac.teste.${unico()}@medagenda.dev`, senha = "Senha@2026";
  const r = await api("adm", "POST", "/usuarios", { nome: ficha.nome, email, senha, perfil: "PACIENTE", pacienteId: ficha._id });
  if (r.s !== 201) throw new Error("não criou a conta de teste: " + r.s);
  return { email, senha, ficha, id: r.b._id };
}
async function contaSecretaria() {
  const email = `sec.teste.${unico()}@medagenda.dev`, senha = "Senha@2026";
  const r = await api("adm", "POST", "/usuarios", { nome: "Rita Teste", email, senha, perfil: "SECRETARIA" });
  if (r.s !== 201) throw new Error("não criou a conta de teste: " + r.s);
  return { email, senha, id: r.b._id };
}
const AGENDA24 = [0, 1, 2, 3, 4, 5, 6].map(diaSemana => ({ diaSemana, inicio: "00:00", fim: "23:59" }));
// médico de teste com agenda 24 h: permite exercitar regras que dependem do relógio em qualquer horário
async function medicoTeste(extra = {}) {
  const email = `med.teste.${unico()}@medagenda.dev`, senha = "Medico@2026";
  const r = await api("adm", "POST", "/usuarios", { nome: "Dr. Teste " + unico(), email, senha, perfil: "MEDICO", crm: "CRM/PB 55555", especialidade: "Clínica Geral", valorConsulta: 100, duracaoConsulta: 15, agenda: AGENDA24, ...extra });
  if (r.s !== 201) throw new Error("não criou o médico de teste: " + r.s);
  return { email, senha, id: r.b._id, nome: r.b.nome };
}
async function ids() {
  const medicos = (await api("adm", "GET", "/medicos")).b;
  const fichas = (await api("adm", "GET", "/pacientes")).b;
  const m = nome => medicos.find(x => x.nome.includes(nome))._id;
  const f = nome => fichas.find(x => x.nome.includes(nome))._id;
  return {
    helena: m("Helena"), ricardo: m("Ricardo"), marina: m("Marina"),
    ana: f("Ana Beatriz"), carlos: f("Carlos"), fernanda: f("Fernanda"), luiza: f("Luíza"), miguel: f("Miguel"),
    roberto: f("Roberto"), patricia: f("Patrícia"), thiago: f("Thiago"), fichas,
  };
}
const consultas = async (filtro = "", quem = "adm") => (await api(quem, "GET", "/consultas" + (filtro ? "?" + filtro : ""))).b;
const consulta = async (id, quem = "adm") => (await api(quem, "GET", "/consultas/" + id)).b;
const ATIVA = c => ["AGENDADA", "CONFIRMADA", "EM_ATENDIMENTO"].includes(c.status);

async function diaLivre(medicoId, aPartir = 20, diasSemana = [1, 2, 3, 4, 5]) {
  for (let n = aPartir; n < aPartir + 60; n++) {
    const d = maisDias(n);
    if (!diasSemana.includes(d.getDay())) continue;
    if ((await consultas(`medicoId=${medicoId}&data=${iso(d)}`)).length === 0) return d;
  }
  throw new Error("sem dia livre");
}
async function agendar(quem, pacienteId, medicoId, inicio, extra = {}) {
  return api(quem, "POST", "/consultas", { pacienteId, medicoId, inicio: new Date(inicio).toISOString(), ...extra });
}
// consulta de hoje (daqui a poucos minutos) com médico de teste, já confirmada e opcionalmente iniciada
async function consultaHoje({ iniciar = false, confirmar = true, minutos = 3, medico, paciente } = {}) {
  const med = medico || (await medicoTeste());
  const ficha = paciente || (await novaFicha());
  const r = await agendar("sec", ficha._id, med.id, new Date(Date.now() + minutos * MIN));
  if (r.s !== 201) throw new Error("não agendou a consulta de hoje: " + r.s + " " + JSON.stringify(r.b));
  if (confirmar) await api("sec", "PATCH", `/consultas/${r.b._id}/confirmar`);
  if (iniciar) await api(med, "PATCH", `/consultas/${r.b._id}/iniciar`);
  return { id: r.b._id, med, ficha };
}

// ---------- verificações ----------
class Verificador {
  constructor() { this.itens = []; this.notas = []; this.arquivos = []; }
  ok(condicao, texto) { this.itens.push({ passou: !!condicao, texto }); return !!condicao; }
  eq(rotulo, obtido, esperado) {
    const aceitos = Array.isArray(esperado) ? esperado : [esperado];
    const passou = aceitos.includes(obtido);
    return this.ok(passou, `${rotulo}: ${obtido}${passou ? "" : ` (esperado ${aceitos.join(" ou ")})`}`);
  }
  nota(t) { this.notas.push(t); }
  get situacao() { return this.itens.every(i => i.passou) ? "Passou" : "Falhou"; }
}

function salvarEvidencia(id, v) {
  const dir = path.join(EVID, "registros");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, verificacoes: v.itens, notas: v.notas, requisicoes: log }, null, 1), "utf8");
}

module.exports = {
  RAIZ, EVID, API, WEB, MIN, HORA, DIA, CONTAS,
  api, http, login, seed, novoCaso, logAtual,
  iso, br, hm, brh, maisDias, em, proximo, diaUtil, esperar,
  cpfValido, unico, fichaDados, novaFicha, contaPaciente, contaSecretaria, medicoTeste, ids,
  consultas, consulta, ATIVA, diaLivre, agendar, consultaHoje,
  Verificador, salvarEvidencia,
};
