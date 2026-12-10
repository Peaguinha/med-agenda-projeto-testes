// Casos executados pela interface (Playwright), com captura de tela como evidência.
const fs = require("fs");
const path = require("path");
const pw = require("playwright");
const lerPdf = require("./ler-pdf");
const b = require("./base");
const { api, WEB, EVID, MIN, iso, br, hm, brh, maisDias, em, proximo, diaUtil, esperar } = b;

const TELAS = path.join(EVID, "telas");
const navegadores = {};
let contextos = [];
let idAtual = "";

async function abrir({ largura = 1280, altura = 800, navegador = "chromium" } = {}) {
  if (!navegadores[navegador]) navegadores[navegador] = await pw[navegador].launch(navegador === "chromium" ? { args: ["--lang=pt-BR"] } : { executablePath: process.env.FIREFOX_EXE || undefined });
  const ctx = await navegadores[navegador].newContext({ viewport: { width: largura, height: altura }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", acceptDownloads: true });
  ctx.setDefaultTimeout(12000);
  contextos.push(ctx);
  return ctx.newPage();
}
async function fechar() { for (const c of contextos) await c.close().catch(() => {}); contextos = []; }
async function encerrar() { await fechar(); for (const n of Object.values(navegadores)) await n.close(); }
const definirCaso = id => { idAtual = id; };

const parado = async p => { await p.waitForLoadState("networkidle").catch(() => {}); await p.waitForTimeout(350); };
async function tela(v, p, nome = "tela") {
  fs.mkdirSync(TELAS, { recursive: true });
  const arq = path.join(TELAS, `${idAtual}-${nome}.png`);
  await p.screenshot({ path: arq });
  v.arquivos.push(path.relative(b.RAIZ, arq).replace(/\\/g, "/"));
}
const credenciais = quem => (typeof quem === "string" ? b.CONTAS[quem] : [quem.email, quem.senha]);
async function entrar(quem, opcoes) {
  const p = await abrir(opcoes);
  const [email, senha] = credenciais(quem);
  await p.goto(WEB + "/login");
  await p.fill("#email", email);
  await p.fill("#senha", senha);
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.waitForURL(u => !u.pathname.startsWith("/login"));
  await parado(p);
  return p;
}
const ir = async (p, rota) => { await p.goto(WEB + rota); await parado(p); };
async function escolher(p, seletor, texto) {
  await p.waitForFunction(([s, t]) => [...document.querySelector(s)?.options || []].some(o => o.textContent.includes(t)), [seletor, texto]);
  const valor = await p.$eval(seletor, (s, t) => [...s.options].find(o => o.textContent.includes(t)).value, texto);
  await p.selectOption(seletor, valor);
}
const avisos = async p => (await p.locator(".aviso-erro, .aviso-ok").allInnerTexts()).map(t => t.replace(/\s+/g, " ").trim()).join(" | ");
const resposta = (p, metodo, trecho) => p.waitForResponse(r => r.request().method() === metodo && r.url().includes(trecho));
const semNbsp = t => t.replace(/[  ]/g, " ");
const reais = n => semNbsp(Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

// preenche o formulário de agendamento (sem enviar); devolve o texto do horário escolhido
async function preencherAgendamento(p, { paciente, medico = "Helena", data, encaixe, motivo }) {
  await ir(p, "/consultas/nova");
  if (paciente) { await p.fill("#busca", paciente); await parado(p); await escolher(p, "#paciente", paciente); }
  await escolher(p, "#medico", medico);
  await p.fill("#data", iso(data));
  await parado(p);
  if (motivo) await p.fill("#motivo", motivo);
  if (encaixe) { await p.fill("#encaixe", encaixe); return encaixe; }
  const slot = p.locator(".horarios button").first();
  const texto = await slot.innerText();
  await slot.click();
  return texto;
}
async function enviarAgendamento(p) {
  const espera = resposta(p, "POST", "/api/consultas");
  await p.getByRole("button", { name: "Confirmar agendamento" }).click();
  const r = await espera;
  await parado(p);
  return { s: r.status(), b: await r.json().catch(() => null) };
}

const casos = {};

// ---------------------------------------------------------------- autenticação
casos["CT-001"] = async v => {
  const contas = ["adm", "sec", "hel", "ric", "mar", "ana", "car", "fer", "lui"];
  for (const quem of contas) {
    const p = await entrar(quem);
    const titulo = await p.locator("h1").first().innerText();
    const r = await api(null, "POST", "/auth/login", { email: b.CONTAS[quem][0], senha: b.CONTAS[quem][1] });
    const semSenha = !/"senha|hash|\$2[aby]\$/i.test(JSON.stringify(r.b.usuario));
    v.ok(/Olá/.test(titulo) && r.s === 200 && !!r.b.token && semSenha, `${b.CONTAS[quem][0]}: painel “${titulo}”, API ${r.s}${semSenha ? " sem campo de senha" : " expondo a senha"}`);
    if (["adm", "sec", "hel", "ana"].includes(quem)) await tela(v, p, quem);
    await b.esperar(50);
  }
};
casos["CT-002"] = async v => {
  const msgs = [];
  for (const [email, senha] of [["joana.lima@medagenda.dev", "Errada@2026"], ["naoexiste@medagenda.dev", "Secretaria@2026"]]) {
    const p = await abrir();
    await ir(p, "/login");
    await p.fill("#email", email); await p.fill("#senha", senha);
    const espera = resposta(p, "POST", "/auth/login");
    await p.getByRole("button", { name: "Entrar" }).click();
    const r = await espera; await parado(p);
    const m = await avisos(p); msgs.push(m);
    v.ok(r.status() === 401 && p.url().endsWith("/login") && !(await r.json()).token, `${email}: ${r.status()} “${m}”, permanece no login, sem token`);
    if (msgs.length === 1) await tela(v, p);
  }
  v.ok(msgs[0] === msgs[1], "a mensagem é a mesma nos dois casos");
};
casos["CT-003"] = async v => {
  for (const [email, senha, vazio] of [["", "Secretaria@2026", "#email"], ["joana.lima@medagenda.dev", "", "#senha"]]) {
    const p = await abrir();
    let chamadas = 0; p.on("request", r => r.url().includes("/auth/login") && chamadas++);
    await ir(p, "/login");
    await p.fill("#email", email); await p.fill("#senha", senha);
    await p.getByRole("button", { name: "Entrar" }).click();
    await p.waitForTimeout(500);
    const m = await p.$eval(vazio, e => e.validationMessage);
    v.ok(chamadas === 0 && !!m, `tela, ${vazio.slice(1)} vazio: envio bloqueado pelo navegador com “${m}” junto ao campo`);
    await tela(v, p, vazio.slice(1));
  }
  for (const [rotulo, corpo] of [["corpo vazio", {}], ["e-mail vazio", { email: "", senha: "x" }], ["senha vazia", { email: "joana.lima@medagenda.dev", senha: "" }]]) {
    const r = await api(null, "POST", "/auth/login", corpo);
    v.eq(`API, ${rotulo} (“${r.b?.erro}”)`, r.s, 400);
  }
};
casos["CT-004"] = async v => {
  const p = await abrir();
  await ir(p, "/login");
  await p.fill("#email", "pedro.santos@medagenda.dev"); await p.fill("#senha", "Secretaria@2026");
  const espera = resposta(p, "POST", "/auth/login");
  await p.getByRole("button", { name: "Entrar" }).click();
  const r = await espera; await parado(p);
  await tela(v, p);
  v.ok([401, 403].includes(r.status()) && p.url().endsWith("/login"), `tela com a conta desativada: ${r.status()}, ${p.url().endsWith("/login") ? "permanece no login" : `entra no sistema (${await p.locator("h1").first().innerText()})`}`);
  const a = await api(null, "POST", "/auth/login", { email: "pedro.santos@medagenda.dev", senha: "Secretaria@2026" });
  v.eq(`API (${a.b?.token ? "token emitido" : "sem token"})`, a.s, [401, 403]);
  const u = (await api("adm", "GET", "/usuarios")).b.find(x => x.email === "pedro.santos@medagenda.dev");
  v.eq("conta continua desativada (ativo)", u.ativo, false);
};
casos["CT-006"] = async v => {
  const p = await entrar("sec");
  await ir(p, "/consultas");
  await p.getByRole("button", { name: "Sair" }).click();
  await parado(p);
  v.ok(p.url().endsWith("/login"), "Sair leva à tela de login");
  v.eq("token no navegador depois de sair", await p.evaluate(() => localStorage.getItem("medagenda.token")), [null]);
  await ir(p, "/consultas");
  v.ok(p.url().endsWith("/login"), "URL /consultas digitada volta para o login");
  await p.goBack(); await parado(p);
  const interno = await p.locator(".lateral").count();
  v.eq("telas internas visíveis após o botão Voltar", interno, 0);
  await tela(v, p);
};
casos["CT-008"] = async v => {
  const p = await entrar("adm");
  const email = `rita.teste+${Date.now()}@medagenda.dev`;
  await ir(p, "/usuarios/novo");
  await p.selectOption("#perfil", "SECRETARIA");
  await p.fill("#u-nome", "Rita Teste"); await p.fill("#u-email", email); await p.fill("#u-senha", "Senha@2026");
  const espera = resposta(p, "POST", "/api/usuarios");
  await p.getByRole("button", { name: "Criar conta" }).click();
  const r = await espera; const corpo = await r.text(); await parado(p);
  v.eq("criação pela tela", r.status(), 201);
  v.ok(!/"senha|hash|\$2[aby]\$/i.test(corpo), "resposta não traz a senha");
  v.ok(await p.getByText(email).count() > 0, "conta aparece na lista de usuários");
  await tela(v, p, "lista");
  const n = await entrar({ email, senha: "Senha@2026" });
  v.ok(await n.getByText("Agenda de hoje").count() > 0, "login da nova conta abre o painel da recepção");
  await tela(v, n, "nova-conta");
};
casos["CT-017"] = async v => {
  for (const quem of ["adm", "sec", "hel", "ana"]) {
    const p = await entrar(quem);
    await ir(p, "/perfil");
    const nomeOriginal = await p.inputValue("#p-nome");
    const salvar = async () => {
      const espera = resposta(p, "PUT", "/api/perfil");
      await p.getByRole("button", { name: "Salvar", exact: true }).click();
      const r = await espera; await parado(p);
      return { s: r.status(), m: await avisos(p) };
    };
    await p.fill("#p-tel", "(83) 98888-1234");
    const r1 = await salvar();
    v.ok(r1.s === 200 && (await p.inputValue("#p-tel")) === "(83) 98888-1234", `${quem}, telefone (83) 98888-1234: ${r1.s} “${r1.m}”`);
    await p.fill("#p-tel", "8398888");
    const r2 = await salvar();
    v.ok(r2.s === 400 && /telefone/i.test(r2.m), `${quem}, telefone 8398888: ${r2.s} “${r2.m}”${r2.s === 400 ? "" : " (esperado 400)"}`);
    if (quem === "sec") await tela(v, p, "telefone-invalido");
    await p.fill("#p-tel", "(83) 98888-1234");
    await p.fill("#p-nome", "Al");
    const r3 = await salvar();
    v.ok(r3.s === 400 && /nome/i.test(r3.m), `${quem}, nome “Al”: ${r3.s} “${r3.m}”${r3.s === 400 ? "" : " (esperado 400)"}`);
    if (r3.s === 200) await api(quem, "PUT", "/perfil", { nome: nomeOriginal, telefone: "(83) 98888-1234" });
  }
};

// ---------------------------------------------------------------- fichas e médicos
casos["CT-019"] = async v => {
  const p = await entrar("sec");
  const nome = "Paciente Teste Silva", cpf = b.cpfValido();
  await ir(p, "/pacientes/novo");
  await p.fill("#nome", nome); await p.fill("#cpf", cpf); await p.fill("#nasc", "2000-01-01"); await p.fill("#tel", "(83) 99999-0000");
  const espera = resposta(p, "POST", "/api/pacientes");
  await p.getByRole("button", { name: "Cadastrar paciente" }).click();
  const r = await espera; const ficha = await r.json(); await parado(p);
  v.eq("cadastro pela tela", r.status(), 201);
  v.eq("convênio", ficha.convenio, "Particular");
  const semConv = await api("sec", "POST", "/pacientes", b.fichaDados());
  v.eq("API sem o campo convênio", semConv.b.convenio, "Particular");
  await ir(p, "/pacientes");
  await p.fill("#busca-pac", nome); await parado(p);
  v.ok(await p.getByText(nome).count() > 0, "ficha encontrada na busca por nome");
  await tela(v, p);
};
casos["CT-024"] = async v => {
  const k = await b.ids();
  const cpf = k.fichas.find(f => f._id === k.ana).cpf;
  const p = await entrar("sec");
  await ir(p, "/pacientes");
  for (const [termo, rotulo] of [["souza", "“souza”"], [cpf, "CPF com máscara"], [cpf.replace(/\D/g, ""), "CPF só com dígitos"], ["zzzz", "“zzzz”"]]) {
    await p.fill("#busca-pac", termo); await parado(p);
    const nomes = await p.locator("tbody tr td:first-child strong").allInnerTexts();
    if (termo === "zzzz") {
      const vazio = await p.getByText("Nenhum paciente encontrado.").count();
      v.ok(nomes.length === 0 && vazio > 0, `${rotulo}: lista vazia com aviso`);
    } else v.ok(nomes.includes("Ana Beatriz Souza"), `${rotulo}: ${nomes.join(", ") || "nenhum resultado"}`);
    if (rotulo === "CPF só com dígitos") await tela(v, p, "cpf-digitos");
  }
};
casos["CT-025"] = async v => {
  const k = await b.ids();
  const outroCpf = k.fichas.find(f => f._id === k.ana).cpf;
  const ficha = await b.novaFicha();
  const p = await entrar("sec");
  await ir(p, `/pacientes/${ficha._id}`);
  const salvar = async () => {
    const espera = resposta(p, "PUT", "/api/pacientes/");
    await p.getByRole("button", { name: "Salvar alterações" }).click();
    const r = await espera; await parado(p);
    return { s: r.status(), m: await avisos(p) };
  };
  await p.selectOption("#conv", "Bem Estar Saúde"); await p.fill("#tel", "(83) 98765-4321");
  const r1 = await salvar();
  const f1 = (await api("sec", "GET", `/pacientes/${ficha._id}`)).b;
  v.ok(r1.s === 200 && f1.convenio === "Bem Estar Saúde" && f1.telefone === "(83) 98765-4321", `convênio e telefone: ${r1.s}, gravado ${f1.convenio} / ${f1.telefone}`);
  await p.fill("#cpf", outroCpf);
  const r2 = await salvar();
  v.eq(`CPF de outro paciente (“${r2.m}”)`, r2.s, 409);
  v.eq("CPF gravado", (await api("sec", "GET", `/pacientes/${ficha._id}`)).b.cpf, ficha.cpf);
  await tela(v, p);
};
casos["CT-026"] = async v => {
  const med = await b.medicoTeste({ nome: "Dr. Desativado Teste" });
  await api("adm", "PATCH", `/usuarios/${med.id}/ativo`, { ativo: false });
  const lista = (await api("ana", "GET", "/medicos")).b;
  v.eq("GET /medicos como paciente (quantidade)", lista.length, 3);
  v.ok(lista.every(m => m.especialidade) && !lista.some(m => m._id === med.id), `lista: ${lista.map(m => `${m.nome} (${m.especialidade})`).join(", ")}`);
  const p = await entrar("sec");
  await ir(p, "/consultas/nova");
  await p.waitForFunction(() => document.querySelector("#medico").options.length > 1);
  const opcoes = (await p.locator("#medico option").allInnerTexts()).slice(1);
  v.ok(opcoes.length === 3 && !opcoes.some(o => o.includes("Desativado")), `tela Agendar consulta: ${opcoes.length} médicos, sem o desativado`);
  await p.focus("#medico");
  await tela(v, p);
};

// ---------------------------------------------------------------- agendamento
casos["CT-029"] = async v => {
  const p = await entrar("sec");
  const dia = diaUtil(1);
  const hora = await preencherAgendamento(p, { paciente: "Roberto", data: dia, motivo: "Dor nas costas" });
  const r = await enviarAgendamento(p);
  v.eq(`agendamento em ${br(dia)} ${hora}`, r.s, 201);
  if (r.s !== 201) return v.nota(r.b?.erro);
  v.eq("situação", r.b.status, "AGENDADA");
  v.eq("valor", r.b.valor, 200);
  const texto = semNbsp(await p.locator("main").innerText());
  v.ok(texto.includes("R$ 200,00") && texto.includes("Agendada"), "tela mostra “Agendada” e R$ 200,00");
  const titulo = await p.locator("h1").first().innerText();
  v.ok(new RegExp(`${br(dia)},? ${hora}`).test(titulo), `data exibida: “${titulo}”`);
  await tela(v, p);
  const med = (await b.ids()).helena;
  const livres = (await api("sec", "GET", `/medicos/${med}/horarios?data=${iso(dia)}`)).b.horarios.map(hm);
  v.ok(!livres.includes(hora), `${hora} saiu da lista de horários livres`);
};
casos["CT-030"] = async v => {
  const k = await b.ids();
  const dia = await b.diaLivre(k.helena, 6);
  const p = await entrar("sec");
  await preencherAgendamento(p, { paciente: "Thiago", data: dia, encaixe: "10:15" });
  await tela(v, p, "formulario");
  const r = await enviarAgendamento(p);
  v.eq(`encaixe às 10:15 em ${br(dia)}`, r.s, 201);
  if (r.s === 201) { v.eq("início", hm(r.b.inicio), "10:15"); v.eq("término", hm(r.b.fim), "10:45"); }
  await tela(v, p);
};
casos["CT-035"] = async v => {
  const k = await b.ids();
  const dia = diaUtil(3);
  const p = await entrar("lui");
  const hora = await preencherAgendamento(p, { data: dia });
  const r = await enviarAgendamento(p);
  v.eq(`agendamento pelo portal em ${br(dia)} ${hora}`, r.s, 201);
  if (r.s === 201) v.eq("paciente da consulta", (await b.consulta(r.b._id)).paciente.nome, k.fichas.find(f => f._id === k.luiza).nome);
  else v.nota(r.b?.erro);
  await tela(v, p);
  const antes = (await b.consultas(`pacienteId=${k.carlos}`)).length;
  const r2 = await b.agendar("lui", k.carlos, k.helena, em(await b.diaLivre(k.helena, 8), "09:00"));
  const depois = (await b.consultas(`pacienteId=${k.carlos}`)).length;
  v.eq("consultas novas em nome de Carlos", depois - antes, 0);
  v.nota(`API com pacienteId de Carlos: ${r2.s}${r2.s === 201 ? ` (consulta criada para ${(await b.consulta(r2.b._id)).paciente.nome})` : ""}`);
};
casos["CT-041"] = async v => {
  const k = await b.ids();
  const dia = await b.diaLivre(k.helena, 6);
  const doDia = async () => (await b.consultas(`medicoId=${k.helena}&data=${iso(dia)}`)).filter(b.ATIVA).length;
  const p = await entrar("sec");
  await preencherAgendamento(p, { paciente: "Roberto", data: dia });
  await p.getByRole("button", { name: "Confirmar agendamento" }).dblclick();
  await parado(p); await p.waitForTimeout(800);
  v.eq("consultas criadas com duplo clique", await doDia(), 1);
  await p.reload(); await parado(p);
  v.eq("consultas depois de recarregar a página", await doDia(), 1);
  await tela(v, p);
  const antes = await doDia();
  const f1 = await b.novaFicha();
  const corpo = { pacienteId: f1._id, medicoId: k.helena, inicio: em(dia, "15:00").toISOString() };
  const [a, c] = await Promise.all([api("sec", "POST", "/consultas", corpo), api("sec", "POST", "/consultas", corpo)]);
  v.eq("duas requisições idênticas em paralelo (respostas)", [a.s, c.s].sort().join(" e "), "201 e 409");
  v.eq("consultas criadas em paralelo", (await doDia()) - antes, 1);
};
casos["CT-042"] = async v => {
  const k = await b.ids();
  const cont = async q => (await api(q, "GET", "/notificacoes/contagem")).b.naoLidas;
  const l0 = await cont("lui"), h0 = await cont("hel");
  const dia = await b.diaLivre(k.helena, 6);
  v.eq("agendar para Luíza", (await b.agendar("sec", k.luiza, k.helena, em(dia, "09:00"))).s, 201);
  const l1 = await cont("lui"), h1 = await cont("hel");
  v.eq("contador de Luíza", l1, l0 + 1);
  v.eq("contador da Dra. Helena", h1, h0 + 1);
  const t = async q => (await api(q, "GET", "/notificacoes")).b[0].titulo;
  v.eq("título para a paciente", await t("lui"), "Consulta agendada");
  v.eq("título para a médica", await t("hel"), "Nova consulta na agenda");
  v.eq("paciente sem conta (Roberto)", (await b.agendar("sec", k.roberto, k.helena, em(dia, "09:30"))).s, 201);
  const p = await entrar("lui");
  v.eq("número no sino de Luíza", await p.locator(".sino-contador").innerText(), String(l1));
  await ir(p, "/notificacoes");
  await tela(v, p);
};

// consulta de hoje já confirmada, na agenda de um médico de teste (o seed não tem horário confirmado à noite)
async function hojeParaAtender(v, opcoes) {
  const c = await b.consultaHoje(opcoes);
  v.nota("executado com médico de teste de agenda 24 h, porque no horário da execução o seed não tinha consulta de hoje confirmada para a Dra. Helena");
  return c;
}
casos["CT-043"] = async v => {
  const c = await hojeParaAtender(v);
  const p = await entrar(c.med);
  await ir(p, `/consultas/${c.id}`);
  const passo = async (botao, esperado) => {
    await p.getByRole("button", { name: botao }).click(); await parado(p);
    const s = (await b.consulta(c.id)).status;
    v.ok(s === esperado, `${botao}: ${s}${s === esperado ? "" : ` (esperado ${esperado})`} “${await avisos(p)}”`);
  };
  await passo("Iniciar atendimento", "EM_ATENDIMENTO");
  await p.fill("#diagnostico", "Cefaleia tensional");
  await p.getByRole("button", { name: "Salvar prontuário" }).click(); await parado(p);
  await passo("Finalizar atendimento", "REALIZADA");
  await tela(v, p, "realizada");
  const k = await b.ids();
  const ag = (await b.agendar("sec", (await b.novaFicha())._id, k.helena, em(await b.diaLivre(k.helena, 6), "09:00"))).b._id;
  const s = await entrar("sec");
  await ir(s, `/consultas/${ag}`);
  await s.getByRole("button", { name: "Confirmar", exact: true }).click(); await parado(s);
  v.eq("Agendada → confirmar pela recepção", (await b.consulta(ag)).status, "CONFIRMADA");
  v.ok((await s.locator("main").innerText()).includes("Confirmada"), "tela mostra “Confirmada”");
  await tela(v, s, "confirmada");
};
casos["CT-053"] = async v => {
  const c = await hojeParaAtender(v, { iniciar: true });
  const p = await entrar(c.med);
  await ir(p, `/consultas/${c.id}`);
  const dados = { queixa: "Dor de cabeça há 3 dias", anamnese: "Sem febre; dorme mal", diagnostico: "Cefaleia tensional", conduta: "Hidratação e repouso" };
  for (const [campo, valor] of Object.entries(dados)) await p.fill("#" + campo, valor);
  await p.fill("#atestado", "2");
  const meds = [["Paracetamol 750 mg", "1 comprimido de 8/8 h"], ["Dipirona 500 mg", "se dor, até 4x ao dia"]];
  for (let i = 0; i < meds.length; i++) {
    await p.getByRole("button", { name: "+ Medicamento" }).click();
    await p.getByLabel(`Medicamento ${i + 1}`).fill(meds[i][0]);
    await p.getByLabel(`Posologia ${i + 1}`).fill(meds[i][1]);
  }
  const espera = resposta(p, "PUT", "/prontuario");
  await p.getByRole("button", { name: "Salvar prontuário" }).click();
  v.eq("salvar", (await espera).status(), 200);
  await p.reload(); await parado(p);
  for (const [campo, valor] of Object.entries(dados)) v.eq(`${campo} após reabrir`, await p.inputValue("#" + campo), valor);
  v.eq("dias de atestado", await p.inputValue("#atestado"), "2");
  for (let i = 0; i < meds.length; i++) v.ok((await p.getByLabel(`Medicamento ${i + 1}`).inputValue()) === meds[i][0] && (await p.getByLabel(`Posologia ${i + 1}`).inputValue()) === meds[i][1], `medicamento ${i + 1} com posologia mantido`);
  await p.locator("#queixa").scrollIntoViewIfNeeded();
  await tela(v, p);
};
casos["CT-056"] = async v => {
  const c = await b.consultaHoje({ iniciar: true });
  const salva = prescricao => api(c.med, "PUT", `/consultas/${c.id}/prontuario`, { diagnostico: "Resfriado comum", prescricao });
  v.eq("1 item completo", (await salva([{ medicamento: "Paracetamol 750 mg", posologia: "8/8 h" }])).s, 200);
  v.eq("lista vazia", (await salva([])).s, 200);
  const r = await salva([{ medicamento: "Paracetamol 750 mg", posologia: "" }]);
  const p = await entrar(c.med);
  await ir(p, `/consultas/${c.id}`);
  for (const x of await p.getByRole("button", { name: "Remover" }).all()) await x.click().catch(() => {});
  await p.getByRole("button", { name: "+ Medicamento" }).click();
  await p.getByLabel("Medicamento 1").fill("Paracetamol 750 mg");
  const espera = resposta(p, "PUT", "/prontuario").catch(() => null);
  await p.getByRole("button", { name: "Salvar prontuário" }).click();
  const rt = await espera; await parado(p);
  await tela(v, p);
  v.ok(r.s === 400 || rt === null, `item sem posologia: API ${r.s}; tela ${rt === null ? "bloqueou o envio" : `enviou e recebeu ${rt.status()} “${await avisos(p)}”`}`);
};

// parte de interface do CT-059: os botões dos documentos indisponíveis devem estar ocultos
casos["CT-059"] = async v => {
  const { semItens } = await require("./casos-api").casos["CT-059"](v);
  const p = await entrar("adm");
  await ir(p, `/consultas/${semItens}`);
  for (const nome of ["Receita (PDF)", "Atestado (PDF)"]) {
    const n = await p.getByRole("button", { name: nome }).count();
    v.ok(n === 0, `tela da consulta sem ${nome.startsWith("Receita") ? "prescrição" : "atestado"}: botão “${nome}” ${n ? "exibido" : "oculto"}`);
  }
  await tela(v, p);
};

// ---------------------------------------------------------------- painel, notificações, assistente
casos["CT-061"] = async v => {
  for (const [quem, nome, itens] of [["adm", "admin", ["Usuários", "Pacientes", "Consultas hoje", "Receita do mês"]], ["sec", "secretária", ["Agenda de hoje", "Aguardando confirmação (48 h)"]], ["hel", "médica", ["Meus pacientes de hoje", "Pacientes hoje"]], ["ana", "paciente", ["Próximas consultas", "Últimos atendimentos"]]]) {
    const p = await entrar(quem);
    const t = (await p.locator("main").innerText()).toLowerCase();
    const faltam = itens.filter(i => !t.includes(i.toLowerCase()));
    v.ok(!faltam.length, `${nome}: ${faltam.length ? `faltam ${faltam.join(", ")}` : itens.join(", ")}`);
    await tela(v, p, quem);
  }
};
casos["CT-062"] = async v => {
  const cont = async () => (await api("ana", "GET", "/notificacoes/contagem")).b.naoLidas;
  const n0 = await cont();
  v.nota(`não lidas no início: ${n0}`);
  const p = await entrar("ana");
  const sino = async () => ((await p.locator(".sino-contador").count()) ? await p.locator(".sino-contador").innerText() : "0");
  await ir(p, "/notificacoes");
  v.eq("número no sino ao abrir", await sino(), String(n0));
  await p.getByRole("button", { name: "Marcar como lida" }).first().click();
  await parado(p); await p.waitForTimeout(1500);
  v.eq("contagem na API depois de marcar uma", await cont(), n0 - 1);
  v.eq("número no sino depois de marcar uma", await sino(), String(n0 - 1));
  await tela(v, p, "uma-lida");
  await p.getByRole("button", { name: "Marcar todas como lidas" }).click();
  await parado(p); await p.waitForTimeout(1500);
  v.eq("contagem na API depois de marcar todas", await cont(), 0);
  v.eq("número no sino depois de marcar todas", await sino(), "0");
  v.nota(await avisos(p));
  await tela(v, p, "todas");
};
casos["CT-065"] = async v => {
  const msgs = ["estou com dor no peito", "DOR NO PEITO", "Sinto falta de ar", "tive um desmaio", "está com sangramento", "ele teve uma convulsão", "CONVULSÃO", "convulsao"];
  for (const m of msgs) {
    const t = (await api("ana", "POST", "/chat", { mensagem: m })).b.texto || "";
    const samu = /192/.test(t) && /SAMU/i.test(t);
    v.ok(samu, `“${m}”: ${samu ? "orientação do SAMU (192)" : `“${t.slice(0, 45)}…”`}`);
  }
  const p = await entrar("ana");
  await api("ana", "DELETE", "/chat");
  await ir(p, "/assistente");
  for (const m of ["estou com dor no peito", "DOR NO PEITO"]) {
    await p.getByPlaceholder("Escreva sua pergunta…").fill(m);
    const espera = resposta(p, "POST", "/api/chat");
    await p.getByRole("button", { name: "Enviar" }).click();
    await espera; await parado(p);
  }
  await tela(v, p);
};

// ---------------------------------------------------------------- relatórios e permissões na tela
casos["CT-073"] = async v => {
  const ini = maisDias(-30), fim = maisDias(-1);
  const p = await entrar("adm");
  await ir(p, "/relatorios");
  await p.getByRole("tab", { name: "Financeiro" }).click(); await parado(p);
  await p.fill("#r-ini", iso(ini)); await p.fill("#r-fim", iso(fim));
  const espera = resposta(p, "GET", `/relatorios/financeiro?inicio=${iso(ini)}`);
  await p.getByRole("button", { name: "Aplicar" }).click();
  const dados = await (await espera).json(); await parado(p);
  await tela(v, p, "relatorio");
  const baixa = p.waitForEvent("download");
  await p.getByRole("button", { name: "Exportar PDF" }).click();
  const arq = path.join(EVID, "pdf", "CT-073-financeiro.pdf");
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  await (await baixa).saveAs(arq);
  v.arquivos.push(path.relative(b.RAIZ, arq).replace(/\\/g, "/"));
  const t = semNbsp(await lerPdf(fs.readFileSync(arq)));
  const naTela = semNbsp(await p.locator("main").innerText());
  v.ok(t.includes(reais(dados.receita)) && naTela.includes(reais(dados.receita)), `receita ${reais(dados.receita)} na tela e no PDF`);
  v.ok(t.includes(String(dados.atendimentos)), `atendimentos ${dados.atendimentos} no PDF`);
  v.ok(t.includes(reais(dados.ticketMedio)), `ticket médio ${reais(dados.ticketMedio)} no PDF`);
  const quebras = [...dados.porMedico, ...dados.porConvenio];
  const faltam = quebras.filter(x => !t.includes(reais(x.receita)) || !t.includes(x.medico || x.convenio));
  v.ok(!faltam.length, `${quebras.length - faltam.length} de ${quebras.length} linhas das quebras por médico e convênio iguais`);
};
casos["CT-077"] = async v => {
  const esperado = {
    adm: { nome: "admin", tem: ["Usuários", "Relatórios"], naoTem: [], bloqueadas: [], financeiro: true },
    sec: { nome: "secretária", tem: ["Pacientes", "Agendar consulta", "Relatórios"], naoTem: ["Usuários"], bloqueadas: ["/usuarios"], financeiro: false },
    hel: { nome: "médica", tem: ["Agenda", "Pacientes"], naoTem: ["Usuários", "Agendar consulta"], bloqueadas: ["/usuarios", "/consultas/nova", "/usuarios/novo"], financeiro: false },
    ana: { nome: "paciente", tem: ["Minhas consultas", "Agendar consulta", "Assistente virtual"], naoTem: ["Usuários", "Pacientes", "Relatórios", "Agenda"], bloqueadas: ["/usuarios", "/pacientes", "/relatorios", "/pacientes/novo"], financeiro: null },
  };
  for (const [quem, e] of Object.entries(esperado)) {
    const p = await entrar(quem);
    const menu = (await p.locator("nav a").allInnerTexts()).map(t => t.replace(/^[^A-Za-zÀ-ú]+/, "").trim());
    const faltam = e.tem.filter(i => !menu.includes(i)), sobram = e.naoTem.filter(i => menu.includes(i));
    v.ok(!faltam.length && !sobram.length, `${e.nome}, menu: ${menu.join(", ")}`);
    await tela(v, p, quem);
    for (const rota of e.bloqueadas) {
      await ir(p, rota);
      const atual = new URL(p.url()).pathname;
      v.ok(atual !== rota, `${e.nome} abrindo ${rota}: ${atual !== rota ? "redirecionado" : "tela exibida"}`);
    }
    if (e.financeiro !== null) {
      await ir(p, "/relatorios");
      const aba = (await p.getByRole("tab", { name: "Financeiro" }).count()) > 0;
      v.ok(aba === e.financeiro, `${e.nome}, aba Financeiro: ${aba ? "exibida" : "ausente"}${aba === e.financeiro ? "" : ` (esperado ${e.financeiro ? "exibida" : "ausente"})`}`);
      if (quem === "sec") { await p.getByRole("tab", { name: "Financeiro" }).click().catch(() => {}); await parado(p); await tela(v, p, "sec-financeiro"); }
    }
  }
};

// ---------------------------------------------------------------- não funcionais
casos["CT-082"] = async v => {
  const rotas = ["05 Horários livres (RNF03)", "06 Agenda do dia (RNF03)"];
  for (let i = 1; i <= 3; i++) {
    const arq = path.join(EVID, "ct-082", `execucao-${i}.json`);
    const s = JSON.parse(fs.readFileSync(arq, "utf8"));
    for (const r of rotas) v.ok(s[r].pct2ResTime < 800 && s[r].errorPct < 1, `execução ${i}, ${r.slice(3, -8)}: p95 ${Math.round(s[r].pct2ResTime)} ms, ${s[r].errorPct.toFixed(2)}% de erros, ${s[r].sampleCount} amostras`);
    v.arquivos.push(path.relative(b.RAIZ, arq).replace(/\\/g, "/"));
  }
};
casos["CT-083"] = async v => {
  const axe = require.resolve("axe-core/axe.min.js");
  const achados = {};
  const rodar = async (p, nome) => {
    await p.addScriptTag({ path: axe });
    const r = await p.evaluate(async () => await window.axe.run(document));
    const graves = r.violations.filter(x => ["serious", "critical"].includes(x.impact));
    achados[nome] = r.violations.map(x => ({ id: x.id, impacto: x.impact, ajuda: x.help, elementos: x.nodes.map(n => n.target.join(" ")) }));
    v.ok(!graves.length, `${nome}: ${graves.length ? graves.map(x => `${x.id} (${x.impact}, ${x.nodes.length} elemento(s))`).join(", ") : "nenhuma violação séria ou crítica"}`);
    await tela(v, p, nome.split(" ")[0]);
  };
  const p0 = await abrir(); await ir(p0, "/login"); await rodar(p0, "login");
  const p = await entrar("lui");
  const k = await b.ids();
  await ir(p, "/consultas/nova");
  await escolher(p, "#medico", "Helena"); await p.fill("#data", iso(diaUtil(3))); await parado(p);
  await rodar(p, "agendar consulta");
  await ir(p, "/notificacoes"); await rodar(p, "notificações");
  await ir(p, "/assistente"); await rodar(p, "assistente virtual");
  const arq = path.join(EVID, "axe", "CT-083-violacoes.json");
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq, JSON.stringify(achados, null, 1), "utf8");
  v.arquivos.push(path.relative(b.RAIZ, arq).replace(/\\/g, "/"));
};
casos["CT-084"] = async v => {
  const k = await b.ids();
  const p = await abrir();
  await ir(p, "/login");
  const semFoco = new Set();
  const foco = () => p.evaluate(() => {
    const e = document.activeElement, s = getComputedStyle(e);
    return {
      texto: (e.innerText || e.value || e.getAttribute("aria-label") || e.getAttribute("placeholder") || e.id || e.tagName).trim().slice(0, 40),
      tag: e.tagName, id: e.id, classe: e.className,
      // no botão do calendário de um campo de data o anel de foco é desenhado pelo navegador dentro do campo
      visivel: e.type === "date" || (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none",
    };
  });
  const tabAte = async (condicao, rotulo, max = 60) => {
    for (let i = 0; i < max; i++) {
      await p.keyboard.press("Tab");
      const f = await foco();
      if (f.tag !== "BODY" && !f.visivel) semFoco.add(f.id || f.texto);
      if (condicao(f)) return f;
    }
    throw new Error(`não alcançado por teclado: ${rotulo}`);
  };
  try {
    await tabAte(f => f.id === "email", "campo e-mail"); await p.keyboard.type("luiza.costa@email.dev");
    await tabAte(f => f.id === "senha", "campo senha"); await p.keyboard.type("Paciente@2026");
    await p.keyboard.press("Enter"); await parado(p);
    v.ok(!p.url().endsWith("/login"), "entrar só com o teclado");
    await tabAte(f => f.tag === "A" && f.texto.includes("Agendar consulta"), "link Agendar consulta"); await p.keyboard.press("Enter"); await parado(p);
    await tabAte(f => f.id === "medico", "campo médico");
    await p.waitForFunction(() => document.querySelector("#medico").options.length > 1);
    await p.keyboard.type("Dra. Helena"); await parado(p);
    await tabAte(f => f.id === "data", "campo data");
    const d = diaUtil(3);
    await p.keyboard.type(br(d).replace(/\//g, "")); await parado(p);
    v.eq("data digitada", await p.inputValue("#data"), iso(d));
    await tabAte(f => /horario/.test(f.classe), "botão de horário"); await p.keyboard.press("Space");
    await tela(v, p, "foco-horario");
    await tabAte(f => f.texto === "Confirmar agendamento", "botão Confirmar agendamento");
    const espera = resposta(p, "POST", "/api/consultas");
    await p.keyboard.press("Enter");
    v.eq("agendamento pelo teclado", (await espera).status(), 201); await parado(p);
    await tabAte(f => /sino/.test(f.classe), "sino de notificações"); await p.keyboard.press("Enter"); await parado(p);
    await tabAte(f => f.texto === "Marcar todas como lidas", "Marcar todas como lidas"); await p.keyboard.press("Enter"); await parado(p);
    v.ok(/marcada/.test(await avisos(p)), "abrir e marcar notificações como lidas");
    await tabAte(f => f.tag === "A" && f.texto.includes("Assistente virtual"), "link Assistente virtual"); await p.keyboard.press("Enter"); await parado(p);
    await tabAte(f => f.texto === "Escreva sua pergunta…" || f.tag === "INPUT", "campo da mensagem");
    await p.keyboard.type("Qual o horário de funcionamento?");
    const chat = resposta(p, "POST", "/api/chat");
    await p.keyboard.press("Enter");
    v.eq("mensagem ao assistente pelo teclado", (await chat).status(), 201); await parado(p);
    await tela(v, p, "assistente");
  } catch (e) {
    await tela(v, p, "falha");
    v.ok(false, e.message.split("\n")[0]);
  }
  v.ok(!semFoco.size, semFoco.size ? `sem indicação de foco visível: ${[...semFoco].join(", ")}` : "foco visível em todos os elementos percorridos");
  v.nota("executado por automação enviando apenas teclas (Tab, Enter, Espaço e digitação), sem mouse");
};
casos["CT-085"] = async v => {
  const k = await b.ids();
  let desloc = 6;
  for (const navegador of ["chromium", "firefox"]) for (const largura of [1280, 390]) {
    const nome = `${navegador === "chromium" ? "Chrome (Chromium)" : "Firefox"} ${largura} px`;
    for (const fluxo of ["paciente", "recepção"]) {
      try {
        const conta = fluxo === "paciente" ? await b.contaPaciente() : "sec";
        const ficha = fluxo === "recepção" ? await b.novaFicha() : null;
        const dia = await b.diaLivre(k.helena, desloc); desloc = Math.round((dia - maisDias(0)) / b.DIA) + 1;
        const p = await entrar(conta, { largura, altura: largura === 390 ? 844 : 800, navegador });
        await preencherAgendamento(p, { paciente: ficha?.nome, data: dia });
        const rolagem = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        await p.getByRole("button", { name: "Confirmar agendamento" }).scrollIntoViewIfNeeded();
        await tela(v, p, `${navegador}-${largura}-${fluxo === "paciente" ? "e2e1" : "e2e2"}`);
        const r = await enviarAgendamento(p);
        v.ok(r.s === 201 && rolagem <= 0, `${nome}, ${fluxo}: ${r.s === 201 ? "agendou" : `falhou com ${r.s}`}${rolagem > 0 ? `, rolagem horizontal de ${rolagem} px` : ", sem rolagem horizontal"}`);
      } catch (e) {
        v.ok(false, `${nome}, ${fluxo}: não concluiu (${e.message.split("\n")[0]})`);
      }
      await fechar();
    }
  }
};
casos["CT-086"] = async v => {
  const k = await b.ids();
  const pac = await b.contaPaciente();
  const dia = await b.diaLivre(k.helena, 6);
  const c1 = (await b.agendar("sec", pac.ficha._id, k.helena, em(dia, "09:00"))).b._id;
  const c2 = (await b.agendar("sec", pac.ficha._id, k.helena, em(dia, "10:00"))).b._id;
  const notas = async id => (await api(pac, "GET", "/notificacoes")).b.filter(n => n.consulta === id).map(n => n.titulo);
  const p = await entrar("sec");
  let patches = 0; p.on("request", r => r.method() === "PATCH" && patches++);
  await ir(p, `/consultas/${c1}`);
  await p.getByRole("button", { name: "Confirmar", exact: true }).click(); await parado(p);
  await p.reload(); await parado(p);
  const n1 = await notas(c1);
  v.eq("requisições de alteração após confirmar e recarregar", patches, 1);
  v.eq("notificações de confirmação", n1.filter(t => /confirmad/i.test(t)).length, 1);
  await ir(p, `/consultas/${c2}`);
  await p.getByRole("button", { name: "Cancelar consulta" }).click();
  await p.fill("#motivo-cancel", "Paciente pediu para remarcar");
  await p.getByRole("button", { name: "Confirmar cancelamento" }).click(); await parado(p);
  await p.reload(); await parado(p);
  const n2 = await notas(c2);
  v.eq("requisições de alteração após cancelar e recarregar", patches, 2);
  v.eq("notificações de cancelamento", n2.filter(t => /cancelad/i.test(t)).length, 1);
  await tela(v, p);
};
casos["CT-087"] = async v => {
  const visivel = async p => {
    const a = p.locator(".aviso-erro").first();
    if (!(await a.count())) return { m: "", naTela: false };
    const caixa = await a.boundingBox();
    return { m: (await a.innerText()).replace(/\s+/g, " "), naTela: !!caixa && caixa.y >= 0 && caixa.y < p.viewportSize().height };
  };
  const avalia = async (p, rotulo, nome) => {
    const r = await visivel(p);
    await tela(v, p, nome);
    v.ok(!!r.m && r.naTela, `${rotulo}: ${r.m ? `“${r.m}”${r.naTela ? "" : " fora da área visível no momento do erro"}` : "nenhuma mensagem de erro"}`);
  };
  const s = await entrar("sec");
  await ir(s, "/pacientes/novo");
  await s.fill("#nome", "Paciente Teste CPF"); await s.fill("#cpf", "123.456.789-00"); await s.fill("#nasc", "2000-01-01");
  await s.getByRole("button", { name: "Cadastrar paciente" }).click(); await parado(s);
  await avalia(s, "CPF inválido no cadastro", "cpf");
  const a = await abrir();
  await ir(a, "/login");
  await a.fill("#email", "joana.lima@medagenda.dev"); await a.fill("#senha", "Errada@2026");
  await a.getByRole("button", { name: "Entrar" }).click(); await parado(a);
  await avalia(a, "login errado", "login");
  const l = await entrar("lui");
  await ir(l, "/consultas/nova");
  await escolher(l, "#medico", "Helena"); await l.fill("#data", iso(diaUtil(3))); await parado(l);
  await l.getByRole("button", { name: "Confirmar agendamento" }).click(); await l.waitForTimeout(800);
  await avalia(l, "agendamento sem escolher horário", "sem-horario");
  const k = await b.ids();
  const c = (await b.agendar("sec", (await b.novaFicha())._id, k.helena, em(await b.diaLivre(k.helena, 6), "09:00"))).b._id;
  await ir(s, `/consultas/${c}`);
  await s.getByRole("button", { name: "Cancelar consulta" }).click();
  await s.getByRole("button", { name: "Confirmar cancelamento" }).click(); await parado(s);
  await avalia(s, "cancelamento sem motivo", "sem-motivo");
};
casos["CT-088"] = async v => {
  const k = await b.ids();
  const alvo = (await b.consultas(`pacienteId=${k.ana}`)).find(c => b.ATIVA(c) && new Date(c.inicio) > new Date());
  const s = await entrar("sec");
  await ir(s, "/consultas");
  await s.fill("#f-data", iso(new Date(alvo.inicio))); await parado(s);
  const linha = (await s.locator("tbody tr", { hasText: "Ana Beatriz" }).first().innerText()).split("\t")[0].trim();
  v.ok(linha === brh(alvo.inicio), `agenda: consulta das ${brh(alvo.inicio)} (Brasília) exibida como “${linha}”`);
  await tela(v, s, "agenda");
  const p = await entrar("ana");
  const painel = await p.locator("main").innerText();
  v.ok(new RegExp(`${br(alvo.inicio)},? ${hm(alvo.inicio)}`).test(painel), `painel da paciente mostra ${brh(alvo.inicio)}`);
  v.nota(/\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/.test(painel) ? "o painel usa vírgula entre data e hora (cosmético)" : "painel sem vírgula entre data e hora");
  await ir(p, "/notificacoes");
  const textos = await p.locator(".notificacao-corpo p").allInnerTexts();
  const ruins = textos.filter(t => /\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2}(?!\d)/.test(t));
  v.ok(!ruins.length, `${textos.length} notificações com datas em dd/mm/aaaa${ruins.length ? `; fora do padrão: ${ruins[0]}` : ""}`);
  const daAlvo = (await api("ana", "GET", "/notificacoes")).b.find(n => n.consulta === alvo._id);
  if (daAlvo) v.ok(daAlvo.mensagem.includes(br(alvo.inicio)) && daAlvo.mensagem.includes(hm(alvo.inicio)), `notificação da consulta cita ${brh(alvo.inicio)}: “${daAlvo.mensagem}”`);
  await tela(v, p, "notificacoes");
  await ir(p, "/consultas/nova");
  await escolher(p, "#medico", "Helena");
  const valor = semNbsp(await p.locator(".aviso-info").innerText());
  v.ok(valor.includes("R$ 200,00"), "agendamento mostra R$ 200,00");
  const pdf = semNbsp((await api("ana", "GET", `/consultas/${alvo._id}/comprovante.pdf`)).texto || "");
  v.ok(pdf.includes("R$ 200,00") && new RegExp(`${br(alvo.inicio)},? ${hm(alvo.inicio)}`).test(pdf), `comprovante em PDF com R$ 200,00 e ${brh(alvo.inicio)}`);
};

module.exports = { casos, fechar, encerrar, definirCaso };
