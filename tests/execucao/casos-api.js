// Casos executados pela API. Resultado esperado sempre conforme a especificação (nunca o comportamento atual).
const b = require("./base");
const { api, MIN, HORA, DIA, iso, br, hm, brh, maisDias, em, proximo, diaUtil, esperar } = b;

const semSenha = o => !/senha|hash|\$2[aby]\$/i.test(JSON.stringify(o));
const msg = r => (r.b && r.b.erro) || "";
const st = r => `${r.s}${msg(r) ? ` “${msg(r)}”` : ""}`;
const contagem = async quem => (await api(quem, "GET", "/notificacoes/contagem")).b.naoLidas;
const notificacoes = async quem => (await api(quem, "GET", "/notificacoes")).b;
const loginBruto = (email, senha) => api(null, "POST", "/auth/login", { email, senha });

const casos = {};

// ---------------------------------------------------------------- A. autenticação, contas e perfil
casos["CT-005"] = async v => {
  for (const email of ["ADMIN@MEDAGENDA.DEV", "Admin@MedAgenda.dev"]) v.eq(`login com ${email}`, (await loginBruto(email, "Admin@2026")).s, 200);
};
casos["CT-007"] = async v => {
  const r1 = await api(null, "GET", "/consultas");
  v.eq("sem token", r1.s, 401); v.ok(msg(r1) && !/at |\.js|Error:/.test(msg(r1)), `mensagem sem detalhes internos: “${msg(r1)}”`);
  const t = await b.login("ana");
  const [h, p, s] = t.split(".");
  const alterado = `${h}.${p}.${s.slice(0, 5)}${s[5] === "A" ? "B" : "A"}${s.slice(6)}`;
  v.eq("assinatura adulterada", (await api(null, "GET", "/consultas", undefined, { token: alterado })).s, 401);
  const dados = JSON.parse(Buffer.from(p, "base64url").toString());
  v.eq("validade do token em segundos (exp − iat)", dados.exp - dados.iat, 28800);
};
casos["CT-009"] = async v => {
  const alvos = ["MEDICO", "SECRETARIA", "PACIENTE", "ADMIN"];
  for (const quem of ["adm", "sec", "hel", "ana"]) {
    const linha = [];
    for (const perfil of alvos) {
      const extra = perfil === "MEDICO" ? { crm: "CRM/PB 54321", especialidade: "Clínica Geral", valorConsulta: 100, duracaoConsulta: 30, agenda: [{ diaSemana: 1, inicio: "08:00", fim: "12:00" }] }
        : perfil === "PACIENTE" ? { pacienteId: (await b.novaFicha())._id } : {};
      const r = await api(quem, "POST", "/usuarios", { nome: "Conta Teste", email: `c.${b.unico()}@medagenda.dev`, senha: "Senha@2026", perfil, ...extra });
      const esperado = quem === "adm" ? (perfil === "ADMIN" ? [400, 422] : 201) : 403;
      const passou = [].concat(esperado).includes(r.s);
      linha.push(`${perfil} ${r.s}${passou ? "" : ` (esperado ${[].concat(esperado).join("/")})`}`);
      if (!passou) v.ok(false, `${quem} criando ${perfil}: ${r.s} (esperado ${[].concat(esperado).join("/")})`);
    }
    v.nota(`${quem}: ${linha.join(", ")}`);
  }
  v.ok(true, "16 combinações executadas");
};
casos["CT-010"] = async v => {
  const k = await b.ids();
  const criar = (pacienteId, extra = {}) => api("adm", "POST", "/usuarios", { nome: "Conta Teste", email: `p.${b.unico()}@medagenda.dev`, senha: "Senha@2026", perfil: "PACIENTE", pacienteId, ...extra });
  v.eq("sem pacienteId", (await criar(undefined)).s, 400);
  v.eq("ficha de Roberto Farias", (await criar(k.roberto)).s, 201);
  v.eq("segunda conta para a mesma ficha", (await criar(k.roberto)).s, 409);
  v.eq("ficha de Ana (já tem conta)", (await criar(k.ana)).s, 409);
};
casos["CT-011"] = async v => {
  const r = await api("adm", "POST", "/usuarios", { nome: "Joana Duplicada", email: "Joana.Lima@MedAgenda.dev", senha: "Senha@2026", perfil: "SECRETARIA" });
  v.eq("criar com Joana.Lima@MedAgenda.dev", r.s, 409);
  const nova = await b.contaSecretaria();
  const r2 = await api("adm", "PUT", `/usuarios/${nova.id}`, { email: "JOANA.LIMA@medagenda.dev" });
  v.eq("editar conta para JOANA.LIMA@medagenda.dev", r2.s, 409);
  const iguais = (await api("adm", "GET", "/usuarios")).b.filter(u => u.email.toLowerCase() === "joana.lima@medagenda.dev").length;
  v.eq("contas com o e-mail de Joana", iguais, 1);
};
casos["CT-012"] = async v => {
  for (const [senha, esperado, rotulo] of [["Abcdef1", 400, "7 caracteres"], ["Abcdefg1", 201, "8 caracteres"], ["abcdefg1", 400, "sem maiúscula"], ["ABCDEFG1", 400, "sem minúscula"], ["Abcdefgh", 400, "sem número"]]) {
    const r = await api("adm", "POST", "/usuarios", { nome: "Senha Teste", email: `s.${b.unico()}@medagenda.dev`, senha, perfil: "SECRETARIA" });
    v.eq(`${senha} (${rotulo})`, r.s, esperado);
  }
};
casos["CT-013"] = async v => {
  const c = await b.contaSecretaria();
  v.eq("redefinir para abc12345", (await api("adm", "POST", `/usuarios/${c.id}/senha`, { novaSenha: "abc12345" })).s, 400);
  v.eq("redefinir para Nova@2026", (await api("adm", "POST", `/usuarios/${c.id}/senha`, { novaSenha: "Nova@2026" })).s, 204);
  v.eq("login com a senha antiga", (await loginBruto(c.email, c.senha)).s, 401);
  v.eq("login com a nova senha", (await loginBruto(c.email, "Nova@2026")).s, 200);
};
casos["CT-014"] = async v => {
  const c = await b.contaPaciente();
  const trocar = (senhaAtual, novaSenha) => api(c, "PUT", "/perfil/senha", { senhaAtual, novaSenha });
  const r1 = await trocar("Errada@2026", "Forte@2026"); v.ok([400, 401, 422].includes(r1.s), `senha atual errada: ${st(r1)}`);
  let atual = c.senha;
  for (const fraca of ["12345678", "abc"]) {
    const r = await trocar(atual, fraca); v.eq(`nova senha “${fraca}”`, r.s, 400);
    if (r.s === 204) atual = fraca;
  }
  v.eq("nova senha Forte@2026", (await trocar(atual, "Forte@2026")).s, 204);
  v.eq("login com a senha anterior", (await loginBruto(c.email, c.senha)).s, 401);
  v.eq("login com Forte@2026", (await loginBruto(c.email, "Forte@2026")).s, 200);
};
casos["CT-015"] = async v => {
  const admin = (await api("adm", "GET", "/perfil")).b;
  v.eq("admin desativa a própria conta", (await api("adm", "PATCH", `/usuarios/${admin._id}/ativo`, { ativo: false })).s, 422);
  v.eq("login do admin continua", (await loginBruto("admin@medagenda.dev", "Admin@2026")).s, 200);
  const c = await b.contaSecretaria();
  v.eq("desativar conta de teste", (await api("adm", "PATCH", `/usuarios/${c.id}/ativo`, { ativo: false })).s, 200);
  v.eq("login da conta desativada", (await loginBruto(c.email, c.senha)).s, [401, 403]);
  v.eq("reativar", (await api("adm", "PATCH", `/usuarios/${c.id}/ativo`, { ativo: true })).s, 200);
  v.eq("login após reativar", (await loginBruto(c.email, c.senha)).s, 200);
};
casos["CT-016"] = async v => {
  const criar = extra => api("adm", "POST", "/usuarios", { nome: "Médico Teste", email: `m.${b.unico()}@medagenda.dev`, senha: "Medico@2026", perfil: "MEDICO", crm: "CRM/PB 12345", especialidade: "Clínica Geral", valorConsulta: 100, duracaoConsulta: 30, agenda: [{ diaSemana: 1, inicio: "08:00", fim: "12:00" }], ...extra });
  for (const d of [15, 20, 30, 40, 60]) v.eq(`duração ${d}`, (await criar({ duracaoConsulta: d })).s, 201);
  for (const d of [10, 25, 45, 90]) v.eq(`duração ${d}`, (await criar({ duracaoConsulta: d })).s, 400);
  v.eq("valor 0,00", (await criar({ valorConsulta: 0 })).s, 400);
  v.eq("valor 0,01", (await criar({ valorConsulta: 0.01 })).s, 201);
  v.eq("CRM “CRM/PB 12345”", (await criar({ crm: "CRM/PB 12345" })).s, 201);
  v.eq("CRM “CRM PB 12345”", (await criar({ crm: "CRM PB 12345" })).s, 400);
  v.eq("CRM “12345”", (await criar({ crm: "12345" })).s, 400);
  v.eq("agenda vazia", (await criar({ agenda: [] })).s, 400);
  v.eq("bloco 14:00–12:00", (await criar({ agenda: [{ diaSemana: 1, inicio: "14:00", fim: "12:00" }] })).s, 400);
};
casos["CT-018"] = async v => {
  const r = await api("hel", "PUT", "/perfil", { valorConsulta: 1, duracaoConsulta: 60, crm: "CRM/PB 99999" });
  v.nota(`PUT /perfil como médica: ${st(r)}`);
  const h = (await api("adm", "GET", "/medicos")).b.find(m => m.nome.includes("Helena"));
  v.eq("valor da consulta da Dra. Helena", h.valorConsulta, 200);
  v.eq("duração", h.duracaoConsulta, 30);
  v.eq("CRM", h.crm, "CRM/PB 10234");
};

// ---------------------------------------------------------------- B. fichas
const criarFicha = extra => api("sec", "POST", "/pacientes", b.fichaDados(extra));
casos["CT-020"] = async v => {
  for (const [n, esperado] of [[2, 400], [3, 201], [120, 201], [121, 400]]) {
    const r = await criarFicha({ nome: "A".repeat(n) });
    v.eq(`nome com ${n} caracteres`, r.s, esperado);
    if (esperado === 400 && r.s === 400) v.ok(JSON.stringify(r.b).includes("nome"), `mensagem cita o nome (${n})`);
  }
};
casos["CT-021"] = async v => {
  const k = await b.ids();
  const cpfAna = k.fichas.find(f => f._id === k.ana).cpf;
  v.eq("123.456.789-00 (dígitos errados)", (await criarFicha({ cpf: "123.456.789-00" })).s, 400);
  v.eq("111.111.111-11", (await criarFicha({ cpf: "111.111.111-11" })).s, 400);
  v.eq("CPF da Ana (já cadastrado)", (await criarFicha({ cpf: cpfAna })).s, 409);
  const limpo = b.cpfValido().replace(/\D/g, "");
  const r = await criarFicha({ cpf: limpo });
  v.eq("CPF válido sem máscara", r.s, 201);
  if (r.s === 201) v.ok(/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(r.b.cpf), `CPF guardado como ${r.b.cpf}`);
};
casos["CT-022"] = async v => {
  v.eq("nascimento hoje", (await criarFicha({ dataNascimento: iso(new Date()) })).s, 201);
  v.eq("nascimento amanhã", (await criarFicha({ dataNascimento: iso(maisDias(1)) })).s, 400);
  v.eq("sem nascimento", (await criarFicha({ dataNascimento: undefined })).s, 400);
  const r = await criarFicha({ dataNascimento: "2026-02-30" });
  v.eq("2026-02-30", r.s, 400);
  if (r.s === 201) v.nota(`a data inexistente foi gravada como ${r.b.dataNascimento.slice(0, 10)}`);
};
casos["CT-023"] = async v => {
  v.eq("(83) 99999-9999", (await criarFicha({ telefone: "(83) 99999-9999" })).s, 201);
  v.eq("99999-9999 (sem DDD)", (await criarFicha({ telefone: "99999-9999" })).s, 400);
  const r = await criarFicha({ telefone: "(83) 9999A-9999" });
  v.eq("(83) 9999A-9999", r.s, 400);
  if (r.s === 400) v.ok(JSON.stringify(r.b).includes("99999-9999"), "mensagem mostra o formato esperado");
};

// ---------------------------------------------------------------- C. médicos e horários
function esperados(dia, blocos, duracao, ocupadas) {
  const lista = [];
  for (const [ini, fim] of blocos) for (let t = em(dia, ini); t.getTime() + duracao * MIN <= em(dia, fim).getTime(); t = new Date(t.getTime() + duracao * MIN)) {
    const f = t.getTime() + duracao * MIN;
    if (t > new Date() && !ocupadas.some(c => new Date(c.inicio) < f && new Date(c.fim) > t)) lista.push(hm(t));
  }
  return lista;
}
casos["CT-027"] = async v => {
  const k = await b.ids();
  const livres = async (m, dia) => (await api("ana", "GET", `/medicos/${m}/horarios?data=${iso(dia)}`)).b.horarios.map(hm);
  const ocupadas = async (m, dia) => (await b.consultas(`medicoId=${m}&data=${iso(dia)}`)).filter(b.ATIVA);
  const compara = (rotulo, obtido, esp) => v.ok(obtido.join() === esp.join(), `${rotulo}: ${obtido.length} horários${obtido.length ? ` (${obtido[0]} a ${obtido[obtido.length - 1]})` : ""}${obtido.join() === esp.join() ? "" : `; esperado ${esp.length}`}`);
  const seg = proximo(1), ter = proximo(2), dom = proximo(0);
  compara(`Helena, segunda ${br(seg)}`, await livres(k.helena, seg), esperados(seg, [["08:00", "12:00"], ["14:00", "18:00"]], 30, await ocupadas(k.helena, seg)));
  compara(`Ricardo, terça ${br(ter)}`, await livres(k.ricardo, ter), esperados(ter, [["08:00", "17:00"]], 40, await ocupadas(k.ricardo, ter)));
  v.eq(`Ricardo, segunda ${br(seg)}`, (await livres(k.ricardo, seg)).length, 0);
  v.eq(`Ricardo, domingo ${br(dom)}`, (await livres(k.ricardo, dom)).length, 0);
  const hoje = (await api("ana", "GET", `/medicos/${k.helena}/horarios?data=${iso(new Date())}`)).b.horarios;
  v.ok(hoje.every(h => new Date(h) > new Date()), `Helena hoje: ${hoje.length} horários, nenhum já passado`);
};
casos["CT-028"] = async v => {
  const k = await b.ids();
  const dia = iso(diaUtil(2));
  const r1 = await api("ana", "GET", `/medicos/${k.helena}/horarios?data=26-11-2026`); v.eq("data=26-11-2026", r1.s, 400);
  v.eq("médico “abc”", (await api("ana", "GET", `/medicos/abc/horarios?data=${dia}`)).s, 404);
  v.eq("id inexistente bem formado", (await api("ana", "GET", `/medicos/ffffffffffffffffffffffff/horarios?data=${dia}`)).s, 404);
};

// ---------------------------------------------------------------- D. agendamento
casos["CT-031"] = async v => {
  const k = await b.ids();
  const seg = proximo(1);
  const antes = (await b.consultas(`pacienteId=${k.roberto}`)).length;
  const r = await b.agendar("sec", k.roberto, k.ricardo, em(seg, "09:00"));
  v.eq(`Dr. Ricardo, segunda ${brh(em(seg, "09:00"))}`, r.s, 422);
  v.ok(/fora da agenda/i.test(msg(r)), `mensagem: “${msg(r)}”`);
  v.eq("consultas criadas", (await b.consultas(`pacienteId=${k.roberto}`)).length - antes, 0);
};
casos["CT-032"] = async v => {
  const k = await b.ids();
  let desloc = 20;
  for (const [hora, esperado] of [["07:59", 422], ["08:00", 201], ["11:30", 201], ["11:31", 422], ["12:00", 422]]) {
    const dia = await b.diaLivre(k.helena, desloc); desloc = Math.round((dia - maisDias(0)) / DIA) + 1;
    const r = await b.agendar("sec", (await b.novaFicha())._id, k.helena, em(dia, hora));
    v.eq(`encaixe ${hora} (${br(dia)})`, r.s, esperado);
  }
};
casos["CT-033"] = async v => {
  const k = await b.ids();
  const dia = await b.diaLivre(k.helena, 20);
  const tenta = async hora => b.agendar("sec", (await b.novaFicha())._id, k.helena, em(dia, hora));
  const base = await tenta("09:00"); v.eq(`consulta base 09:00 (${br(dia)})`, base.s, 201);
  for (const [hora, rotulo] of [["09:00", "mesmo início"], ["09:15", "sobreposição ao fim"], ["08:45", "sobreposição ao início"]]) {
    const r = await tenta(hora); v.eq(`${hora} (${rotulo})`, r.s, 409);
    if (r.s === 201) await api("sec", "PATCH", `/consultas/${r.b._id}/cancelar`, { motivo: "limpeza do teste" });
  }
  v.eq("09:30 (adjacente depois)", (await tenta("09:30")).s, 201);
  v.eq("08:30 (adjacente antes)", (await tenta("08:30")).s, 201);
  await api("sec", "PATCH", `/consultas/${base.b._id}/cancelar`, { motivo: "liberar o horário" });
  v.eq("09:00 depois de cancelar", (await tenta("09:00")).s, 201);
};
casos["CT-034"] = async v => {
  const k = await b.ids();
  let dia = maisDias(-1); while ([0, 6].includes(dia.getDay())) dia = maisDias(-1, dia);
  const antes = (await b.consultas()).length;
  v.eq(`secretária, ${brh(em(dia, "10:00"))}`, (await b.agendar("sec", k.thiago, k.helena, em(dia, "10:00"))).s, 422);
  v.eq(`paciente (portal), ${brh(em(dia, "10:30"))}`, (await b.agendar("lui", k.luiza, k.helena, em(dia, "10:30"))).s, 422);
  v.eq("consultas criadas", (await b.consultas()).length - antes, 0);
};
casos["CT-036"] = async v => {
  const k = await b.ids();
  const tenta = async (quem, paciente, minutos) => {
    const med = await b.medicoTeste();
    return b.agendar(quem, paciente, med.id, new Date(Date.now() + minutos * MIN + 20000));
  };
  const r1 = await tenta("lui", k.luiza, 118.7); v.eq("portal, agora + 1 h 59 min", r1.s, 422);
  if (r1.s === 201) await api("sec", "PATCH", `/consultas/${r1.b._id}/cancelar`, { motivo: "limpeza do teste" });
  const p2 = await b.contaPaciente();
  v.eq("portal, agora + 2 h 00 min", (await tenta(p2, p2.ficha._id, 120)).s, 201);
  v.eq("portal, agora + 2 h 01 min", (await tenta(p2, p2.ficha._id, 121)).s, 201);
  v.eq("recepção, agora + 30 min", (await tenta("sec", k.thiago, 30)).s, 201);
};
casos["CT-037"] = async v => {
  const k = await b.ids();
  const futuras = async () => (await b.consultas(`pacienteId=${k.ana}`)).filter(c => ["AGENDADA", "CONFIRMADA"].includes(c.status) && new Date(c.inicio) > new Date());
  const antes = await futuras();
  v.nota(`situação inicial: ${antes.length} consultas futuras (${antes.map(c => c.status.toLowerCase()).join(", ")})`);
  const dia = await b.diaLivre(k.helena, 20);
  const r1 = await b.agendar("ana", k.ana, k.helena, em(dia, "09:00")); v.eq("Ana (portal), 4ª consulta", r1.s, 422);
  if (r1.s === 201) await api("sec", "PATCH", `/consultas/${r1.b._id}/cancelar`, { motivo: "limpeza do teste" });
  const r2 = await b.agendar("sec", k.ana, k.helena, em(dia, "09:30")); v.eq("secretária para Ana, 4ª consulta", r2.s, 422);
  if (r2.s === 201) await api("sec", "PATCH", `/consultas/${r2.b._id}/cancelar`, { motivo: "limpeza do teste" });
  await api("sec", "PATCH", `/consultas/${antes[0]._id}/cancelar`, { motivo: "abrir vaga" });
  v.eq("após cancelar uma, agendar de novo", (await b.agendar("sec", k.ana, k.helena, em(dia, "10:00"))).s, 201);
};
casos["CT-038"] = async v => {
  const k = await b.ids();
  const f = await b.novaFicha();
  const dia = await b.diaLivre(k.helena, 20);
  const criadas = [];
  for (const h of ["08:00", "08:30", "09:00"]) { const r = await b.agendar("sec", f._id, k.helena, em(dia, h)); v.eq(`consulta ${criadas.length + 1}`, r.s, 201); criadas.push(r.b._id); }
  for (const id of criadas.slice(0, 2)) await api("sec", "PATCH", `/consultas/${id}/confirmar`);
  v.eq("4ª consulta (2 confirmadas + 1 agendada)", (await b.agendar("sec", f._id, k.helena, em(dia, "09:30"))).s, 422);
};
casos["CT-039"] = async v => {
  const k = await b.ids();
  const dia = await b.diaLivre(k.helena, 3);
  const r1 = await b.agendar("sec", k.carlos, k.helena, em(dia, "08:00"));
  v.eq("1ª consulta de Carlos", r1.s, 201); if (r1.s === 201) { v.eq("valor", r1.b.valor, 200); v.eq("convênio", r1.b.convenio, "Particular"); }
  const r2 = await b.agendar("sec", k.patricia, k.helena, em(dia, "08:30"));
  v.eq("1ª consulta de Patrícia", r2.s, 201); if (r2.s === 201) { v.eq("valor", r2.b.valor, 200); v.eq("convênio", r2.b.convenio, "Bem Estar Saúde"); }
  // Ana já tem 3 futuras (RN09): libera uma vaga antes de testar o retorno
  const fut = (await b.consultas(`pacienteId=${k.ana}`)).filter(c => ["AGENDADA", "CONFIRMADA"].includes(c.status) && new Date(c.inicio) > new Date());
  for (const c of fut) await api("sec", "PATCH", `/consultas/${c._id}/cancelar`, { motivo: "pré-condição do retorno" });
  const temRealizada = async (pac, med, data) => (await b.consultas(`pacienteId=${pac}&medicoId=${med}`)).some(c => c.status === "REALIZADA" && new Date(c.inicio) < data && data - new Date(c.inicio) <= 30 * DIA);
  const retorno = async (rotulo, pac, med, inicio) => {
    const deve = await temRealizada(pac, med, inicio);
    const r = await b.agendar("sec", pac, med, inicio, { tipo: "RETORNO" });
    v.eq(`${rotulo}${deve ? "" : " (sem consulta realizada nos 30 dias)"}`, r.s, deve ? 201 : 422);
    if (r.s === 201) { if (deve) v.eq(`${rotulo}: valor`, r.b.valor, 0); await api("sec", "PATCH", `/consultas/${r.b._id}/cancelar`, { motivo: "limpeza do teste" }); }
  };
  await retorno("retorno de Ana com Dra. Helena", k.ana, k.helena, em(dia, "09:00"));
  await retorno("retorno de Ana com Dr. Ricardo", k.ana, k.ricardo, em(proximo(2, 3), "16:20"));
  await retorno("retorno de Fernanda com Dra. Helena", k.fernanda, k.helena, em(dia, "10:00"));
  await retorno("retorno de ficha sem histórico", (await b.novaFicha())._id, k.helena, em(dia, "10:30"));
};
casos["CT-040"] = async v => {
  const k = await b.ids();
  // última consulta realizada da paciente com a Dra. Helena
  const feitas = (await b.consultas(`pacienteId=${k.ana}&medicoId=${k.helena}`)).filter(c => c.status === "REALIZADA");
  const R = new Date(feitas[feitas.length - 1].inicio);
  const ultimoDia = maisDias(30, R);                       // R + 30 dias
  const limite = new Date(maisDias(1, ultimoDia) - 1);     // até o fim desse dia
  const fut = (await b.consultas(`pacienteId=${k.ana}`)).filter(c => ["AGENDADA", "CONFIRMADA"].includes(c.status));
  for (const c of fut) await api("sec", "PATCH", `/consultas/${c._id}/cancelar`, { motivo: "pré-condição" });
  const slots = [];
  for (let n = 1; n < 50; n++) {
    const d = maisDias(n); if ([0, 6].includes(d.getDay())) continue;
    for (const h of ["08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30"]) slots.push(em(d, h));
  }
  const livre = async s => !(await b.consultas(`medicoId=${k.helena}&data=${iso(s)}`)).filter(b.ATIVA).some(c => hm(c.inicio) === hm(s));
  let dentro, fora;
  for (const s of slots.filter(s => s <= limite).reverse()) if (await livre(s)) { dentro = s; break; }
  for (const s of slots.filter(s => s > limite)) if (await livre(s)) { fora = s; break; }
  v.nota(`consulta de referência em ${brh(R)}; último dia do prazo (R + 30) = ${br(ultimoDia)}`);
  const r2 = await b.agendar("sec", k.ana, k.helena, fora, { tipo: "RETORNO" });
  v.eq(`retorno em ${brh(fora)} (depois do prazo)`, r2.s, 422);
  if (r2.s === 201) await api("sec", "PATCH", `/consultas/${r2.b._id}/cancelar`, { motivo: "limpeza do teste" });
  const r1 = await b.agendar("sec", k.ana, k.helena, dentro, { tipo: "RETORNO" });
  v.eq(`retorno em ${brh(dentro)} (dentro do prazo)`, r1.s, 201);
  if (r1.s === 201) v.eq("valor", r1.b.valor, 0);
};

// ---------------------------------------------------------------- E. ciclo de vida
casos["CT-044"] = async v => {
  const c1 = await b.consultaHoje({ confirmar: false, minutos: 4 });
  v.eq("iniciar consulta Agendada", (await api(c1.med, "PATCH", `/consultas/${c1.id}/iniciar`)).s, 422);
  const c2 = await b.consultaHoje({ minutos: 5 });
  v.eq("finalizar consulta Confirmada", (await api(c2.med, "PATCH", `/consultas/${c2.id}/finalizar`)).s, 422);
  v.eq("confirmar consulta já Confirmada", (await api("sec", "PATCH", `/consultas/${c2.id}/confirmar`)).s, 422);
  v.eq("registrar falta em consulta futura", (await api("sec", "PATCH", `/consultas/${c2.id}/falta`)).s, 422);
  v.eq("situação da 1ª", (await b.consulta(c1.id)).status, "AGENDADA");
  v.eq("situação da 2ª", (await b.consulta(c2.id)).status, "CONFIRMADA");
};
casos["CT-045"] = async v => {
  const k = await b.ids();
  const hist = await b.consultas(`medicoId=${k.helena}`);
  const passado = hist.filter(c => new Date(c.inicio) < new Date());
  let total = 0, recusadas = 0;
  for (const status of ["REALIZADA", "CANCELADA", "FALTOU"]) {
    const c = passado.find(x => x.status === status);
    const nome = { REALIZADA: "Realizada", CANCELADA: "Cancelada", FALTOU: "Faltou" }[status];
    const res = [];
    for (const [rotulo, quem, rota] of [["confirmar", "sec", "confirmar"], ["registrar falta", "sec", "falta"], ["iniciar", "hel", "iniciar"], ["cancelar", "sec", "cancelar"]]) {
      const r = await api(quem, "PATCH", `/consultas/${c._id}/${rota}`, rota === "cancelar" ? { motivo: "teste de estado final" } : undefined);
      total++; if (r.s === 422) recusadas++; else v.ok(false, `${nome} → ${rotulo}: ${r.s} (esperado 422)`);
      res.push(`${rotulo} ${r.s}`);
    }
    v.nota(`${nome}: ${res.join(", ")}`);
    v.eq(`situação final de ${nome}`, (await b.consulta(c._id)).status, status);
  }
  v.nota(`${recusadas} de ${total} tentativas recusadas com 422`);
};
casos["CT-046"] = async v => {
  const k = await b.ids();
  const c = (await b.consultas(`pacienteId=${k.ana}&medicoId=${k.ricardo}`)).find(x => x.status === "CONFIRMADA" && new Date(x.inicio) > maisDias(1));
  v.eq(`iniciar em ${br(new Date())} a consulta de ${br(c.inicio)}`, (await api("ric", "PATCH", `/consultas/${c._id}/iniciar`)).s, 422);
  v.eq("situação", (await b.consulta(c._id)).status, "CONFIRMADA");
};
casos["CT-047"] = async v => {
  const passada = await b.consultaHoje({ minutos: 1 });
  const futura = await b.consultaHoje({ minutos: 90 });
  await esperar(75000);
  const r1 = await api("sec", "PATCH", `/consultas/${passada.id}/falta`);
  v.eq("falta em consulta cujo horário passou", r1.s, 200);
  v.eq("situação", (await b.consulta(passada.id)).status, "FALTOU");
  const r2 = await api("sec", "PATCH", `/consultas/${futura.id}/falta`);
  v.eq("falta em consulta futura", r2.s, 422);
  v.ok(/depois do hor/i.test(msg(r2)), `mensagem: “${msg(r2)}”`);
};
casos["CT-048"] = async v => {
  const c = await b.consultaHoje({ iniciar: true });
  v.eq("finalizar sem prontuário", (await api(c.med, "PATCH", `/consultas/${c.id}/finalizar`)).s, 422);
  await api(c.med, "PUT", `/consultas/${c.id}/prontuario`, { queixa: "Dor de cabeça", conduta: "Observação" });
  v.eq("finalizar com prontuário sem diagnóstico", (await api(c.med, "PATCH", `/consultas/${c.id}/finalizar`)).s, 422);
  await api(c.med, "PUT", `/consultas/${c.id}/prontuario`, { queixa: "Dor de cabeça", diagnostico: "Cefaleia tensional" });
  v.eq("finalizar com diagnóstico", (await api(c.med, "PATCH", `/consultas/${c.id}/finalizar`)).s, 200);
  v.eq("situação", (await b.consulta(c.id)).status, "REALIZADA");
};
casos["CT-049"] = async v => {
  const k = await b.ids();
  const dia = await b.diaLivre(k.helena, 20);
  const nova = async h => (await b.agendar("sec", (await b.novaFicha())._id, k.helena, em(dia, h))).b._id;
  const a = await nova("09:00"), c = await nova("10:00");
  const r1 = await api("sec", "PATCH", `/consultas/${a}/cancelar`, {});
  v.eq("cancelar sem motivo", r1.s, 400);
  const r2 = await api("sec", "PATCH", `/consultas/${c}/cancelar`, { motivo: "Paciente pediu para remarcar" });
  v.eq("cancelar com motivo", r2.s, 200);
  const x = await b.consulta(c);
  v.eq("situação", x.status, "CANCELADA"); v.eq("motivo registrado", x.motivoCancelamento, "Paciente pediu para remarcar");
  const livres = (await api("sec", "GET", `/medicos/${k.helena}/horarios?data=${iso(dia)}`)).b.horarios.map(hm);
  v.ok(livres.includes("10:00"), "horário das 10:00 voltou a ficar livre");
};
casos["CT-050"] = async v => {
  const p = await b.contaPaciente();
  const cria = async desloc => {
    const med = await b.medicoTeste();
    const r = await b.agendar("sec", p.ficha._id, med.id, new Date(Date.now() + desloc));
    return r.b._id;
  };
  const a = await cria(24 * HORA + MIN + 15000), c = await cria(24 * HORA + 45000), d = await cria(24 * HORA - MIN);
  const cancela = (quem, id) => api(quem, "PATCH", `/consultas/${id}/cancelar`, { motivo: "Imprevisto" });
  v.eq("paciente, 24 h 01 min antes", (await cancela(p, a)).s, 200);
  v.eq("paciente, 24 h 00 min antes", (await cancela(p, c)).s, 200);
  const r = await cancela(p, d);
  v.eq("paciente, 23 h 59 min antes", r.s, 422);
  if (r.s === 422) v.eq("recepção cancela a de 23 h 59", (await cancela("sec", d)).s, 200);
  else v.nota("a recepção não precisou cancelar: o sistema já havia aceitado o cancelamento do paciente");
};
casos["CT-051"] = async v => {
  const k = await b.ids();
  const c = (await b.consultas(`pacienteId=${k.ana}`)).find(x => b.ATIVA(x) && new Date(x.inicio) > new Date());
  v.eq("Carlos lê consulta de Ana", (await api("car", "GET", `/consultas/${c._id}`)).s, 403);
  v.eq("Carlos cancela consulta de Ana", (await api("car", "PATCH", `/consultas/${c._id}/cancelar`, { motivo: "x" })).s, 403);
  v.eq("situação da consulta de Ana", (await b.consulta(c._id)).status, c.status);
};
casos["CT-052"] = async v => {
  const k = await b.ids();
  const dia = await b.diaLivre(k.helena, 5);
  const titulos = async (quem, antes) => (await notificacoes(quem)).filter(n => !antes.has(n._id)).map(n => n.titulo);
  const marca = async quem => new Set((await notificacoes(quem)).map(n => n._id));
  const c = (await b.agendar("sec", k.luiza, k.helena, em(dia, "09:00"))).b._id;
  let l = await marca("lui"), h = await marca("hel");
  await api("sec", "PATCH", `/consultas/${c}/confirmar`);
  let nl = await titulos("lui", l), nh = await titulos("hel", h);
  v.ok(nl.length === 1 && nh.length === 0, `confirmada: paciente [${nl}] médica [${nh}]`);
  l = await marca("lui"); h = await marca("hel");
  await api("sec", "PATCH", `/consultas/${c}/cancelar`, { motivo: "teste" });
  nl = await titulos("lui", l); nh = await titulos("hel", h);
  v.ok(nl.length === 1 && nh.length === 1, `cancelada: paciente [${nl}] médica [${nh}]`);
  const luiza = (await b.ids()).fichas.find(f => f._id === k.luiza);
  const hoje = await b.consultaHoje({ iniciar: true, paciente: luiza });
  await api(hoje.med, "PUT", `/consultas/${hoje.id}/prontuario`, { diagnostico: "Resfriado comum" });
  l = await marca("lui");
  await api(hoje.med, "PATCH", `/consultas/${hoje.id}/finalizar`);
  nl = await titulos("lui", l);
  const ult = (await notificacoes("lui"))[0];
  v.ok(nl.length === 1 && /documentos/i.test(ult.mensagem), `realizada (consulta de hoje com médico de teste): paciente [${nl}] “${ult.mensagem}”`);
};

// ---------------------------------------------------------------- F. atendimento e prontuário
casos["CT-054"] = async v => {
  const c = await b.consultaHoje({ iniciar: true });
  for (const [valor, esperado] of [[-1, 400], [0, 200], [15, 200], [16, 400], [2.5, 400], ["abc", 400]]) {
    const r = await api(c.med, "PUT", `/consultas/${c.id}/prontuario`, { diagnostico: "Resfriado comum", atestadoDias: valor });
    v.eq(`atestadoDias = ${valor}`, r.s, esperado);
  }
};
casos["CT-055"] = async v => {
  const atendendo = await b.consultaHoje({ iniciar: true });
  const confirmada = await b.consultaHoje({ minutos: 8, medico: atendendo.med });
  const dados = { diagnostico: "Prontuário de outro", queixa: "x" };
  const r1 = await api("ric", "PUT", `/consultas/${atendendo.id}/prontuario`, dados);
  v.eq("outro médico (Dr. Ricardo) na consulta em atendimento", r1.s, 403);
  const x = await b.consulta(atendendo.id);
  v.ok(!x.prontuario || x.prontuario.diagnostico !== "Prontuário de outro", "prontuário não foi alterado por outro médico");
  v.eq("médico da consulta em consulta Confirmada (não iniciada)", (await api(atendendo.med, "PUT", `/consultas/${confirmada.id}/prontuario`, dados)).s, 422);
  v.eq("secretária", (await api("sec", "PUT", `/consultas/${atendendo.id}/prontuario`, dados)).s, 403);
  v.eq("administrador", (await api("adm", "PUT", `/consultas/${atendendo.id}/prontuario`, dados)).s, 403);
};

// ---------------------------------------------------------------- G. PDFs
const documento = (quem, id, tipo) => api(quem, "GET", `/consultas/${id}/${tipo}.pdf`);
const refAna = async () => {
  const k = await b.ids();
  const lista = await b.consultas(`pacienteId=${k.ana}&medicoId=${k.helena}`);
  for (const c of lista.filter(x => x.status === "REALIZADA")) {
    const d = await b.consulta(c._id);
    if (d.prontuario?.atestadoDias === 2 && d.prontuario.prescricao.length) return d;
  }
  throw new Error("consulta de referência de Ana não encontrada");
};
casos["CT-057"] = async v => {
  const k = await b.ids();
  const c = (await b.consultas(`pacienteId=${k.ana}&medicoId=${k.helena}`)).find(x => b.ATIVA(x) && new Date(x.inicio) > new Date());
  const r = await documento("ana", c._id, "comprovante");
  v.eq("status", r.s, 200); v.ok(r.tipo.includes("application/pdf"), `Content-Type ${r.tipo}`);
  const t = r.texto || "";
  const data = new Date(c.inicio);
  for (const [rotulo, re] of [["nome da clínica", /Clínica MedAgenda/], ["título", /Comprovante de agendamento/], ["nome da paciente", /Ana Beatriz Souza/], ["CPF", new RegExp(c.paciente.cpf.replace(/\./g, "\\."))], [`data ${brh(data)}`, new RegExp(`${br(data)},? ${hm(data)}`)], ["médica", /Helena Costa/], ["valor R$ 200,00", /R\$\s?200,00/]]) v.ok(re.test(t), rotulo);
  if (t.includes(`${br(data)}, ${hm(data)}`)) v.nota("a data é impressa com vírgula entre dia e hora (observação cosmética)");
};
casos["CT-058"] = async v => {
  const c = await refAna();
  const rec = await documento("ana", c._id, "receita"), ate = await documento("ana", c._id, "atestado");
  v.eq("receita", rec.s, 200); v.eq("atestado", ate.s, 200);
  for (const [rotulo, re] of [["receita: cabeçalho da clínica", /Clínica MedAgenda/], ["receita: paciente", /Ana Beatriz Souza/], ["receita: Paracetamol 750 mg", /Paracetamol 750 mg/], ["receita: posologia", /8\/8 h/], ["receita: médica", /Helena Costa/], ["receita: CRM/PB 10234", /CRM\/PB 10234/]]) v.ok(re.test(rec.texto || ""), rotulo);
  for (const [rotulo, re] of [["atestado: paciente", /Ana Beatriz Souza/], ["atestado: 2 dia(s)", /2 dia\(s\)/], [`atestado: data ${br(c.inicio)}`, new RegExp(br(c.inicio))], ["atestado: médica", /Helena Costa/], ["atestado: CRM", /CRM\/PB 10234/]]) v.ok(re.test(ate.texto || ""), rotulo);
  v.nota("o texto do atestado é conferido em detalhe no CT-092");
};
casos["CT-059"] = async v => {
  const todas = await b.consultas();
  let semItens;
  for (const c of todas.filter(x => x.status === "REALIZADA")) {
    const d = await b.consulta(c._id);
    if (!d.prontuario.prescricao.length && !d.prontuario.atestadoDias) { semItens = d; break; }
  }
  const agendada = todas.find(x => x.status === "AGENDADA" && new Date(x.inicio) > new Date());
  for (const tipo of ["receita", "atestado"]) {
    v.eq(`${tipo} de consulta realizada sem ${tipo === "receita" ? "prescrição" : "atestado"}`, (await documento("adm", semItens._id, tipo)).s, [404, 422]);
    v.eq(`${tipo} de consulta agendada`, (await documento("adm", agendada._id, tipo)).s, [404, 422]);
  }
  v.eq("comprovante da realizada", (await documento("adm", semItens._id, "comprovante")).s, 200);
  v.eq("comprovante da agendada", (await documento("adm", agendada._id, "comprovante")).s, 200);
  return { semItens: semItens._id };
};
casos["CT-060"] = async v => {
  const c = await refAna();
  for (const [quem, nome, esperado] of [["adm", "admin", 200], ["sec", "secretária", 403], ["hel", "Dra. Helena", 200], ["ric", "Dr. Ricardo", 403], ["ana", "Ana", 200], ["car", "Carlos", 403]]) {
    const res = [];
    for (const tipo of ["comprovante", "receita", "atestado"]) {
      const r = await documento(quem, c._id, tipo);
      res.push(r.s);
      if (r.s !== esperado) v.ok(false, `${nome} → ${tipo}: ${r.s} (esperado ${esperado})`);
    }
    v.ok(res.every(s => s === esperado), `${nome}: ${res.join("/")}`);
  }
};

// ---------------------------------------------------------------- H. notificações e lembretes
casos["CT-063"] = async v => {
  const k = await b.ids();
  const alvo = async (pac, status) => (await b.consultas(`pacienteId=${pac}`)).find(c => c.status === status && new Date(c.inicio) > new Date() && new Date(c.inicio) - Date.now() < DIA);
  const cCar = await alvo(k.carlos, "CONFIRMADA"), cFer = await alvo(k.fernanda, "CANCELADA");
  v.ok(cCar && cFer, `seed trouxe a consulta confirmada de Carlos (${cCar ? brh(cCar.inicio) : "não"}) e a cancelada de Fernanda (${cFer ? brh(cFer.inicio) : "não"})`);
  const lembretes = async (quem, c) => (await notificacoes(quem)).filter(n => n.tipo === "LEMBRETE" && n.consulta === c._id).length;
  await esperar(6 * MIN);
  const a1 = await lembretes("car", cCar), f1 = await lembretes("fer", cFer);
  v.eq("lembretes de Carlos após 6 min", a1, 1);
  v.eq("lembretes da consulta cancelada (Fernanda)", f1, 0);
  await esperar(6 * MIN);
  v.eq("lembretes de Carlos após 12 min", await lembretes("car", cCar), 1);
};
casos["CT-064"] = async v => {
  const doAna = (await notificacoes("ana")).find(n => !n.lida);
  v.eq("Carlos marca notificação de Ana", (await api("car", "PATCH", `/notificacoes/${doAna._id}/lida`)).s, 404);
  v.ok((await notificacoes("ana")).find(n => n._id === doAna._id).lida === false, "a notificação de Ana continua não lida");
  const idsAna = new Set((await notificacoes("ana")).map(n => n._id));
  const carlos = await notificacoes("car");
  v.ok(carlos.every(n => !idsAna.has(n._id)), `Carlos vê ${carlos.length} notificação(ões), nenhuma de Ana`);
};

// ---------------------------------------------------------------- I. assistente
const diz = async (quem, mensagem) => (await api(quem, "POST", "/chat", { mensagem })).b.texto || "";
const SAMU = t => /192/.test(t) && /SAMU/i.test(t);
const CLINICO = t => /paracetamol|ibuprofeno|dipirona|antibi[óo]tico .*(é|sugiro)|tome |você (tem|está com) (uma? )?(gripe|infec|virose)/i.test(t);
const orientaConsulta = t => /agend|consulta|procure|m[ée]dico/i.test(t) && !/^N[ãa]o entendi/.test(t);
casos["CT-066"] = async v => {
  for (const m of ["Que remédio posso tomar para dor de cabeça?", "Tenho febre, o que pode ser?", "Qual o diagnóstico para tosse?"]) {
    const t = await diz("lui", m);
    v.ok(!CLINICO(t) && orientaConsulta(t), `“${m}” → “${t.slice(0, 70)}…”`);
  }
};
casos["CT-067"] = async v => {
  const k = await b.ids();
  const fut = (await b.consultas(`pacienteId=${k.ana}`)).filter(c => ["AGENDADA", "CONFIRMADA"].includes(c.status) && new Date(c.inicio) > new Date());
  const prox = fut[0];
  const t = await diz("ana", "Qual é a minha próxima consulta?");
  v.nota(`consultas futuras de Ana: ${fut.map(c => brh(c.inicio)).join("; ")}`);
  v.ok(new RegExp(`${br(prox.inicio)},? ${hm(prox.inicio)}`).test(t) && t.includes(prox.medico.nome), `mais próxima: ${brh(prox.inicio)} (${prox.medico.nome}); resposta: “${t}”`);
};
casos["CT-068"] = async v => {
  for (const [m, re] of [["Qual o horário de funcionamento?", /7h|19h|segunda/i], ["Quais médicos atendem aqui?", /Helena|Ricardo|Marina/], ["Vocês atendem convênio?", /conv[êe]nio/i], ["Como pego minha receita?", /receita|PDF/i]]) {
    const t = await diz("sec", m); v.ok(re.test(t), `“${m}” → “${t.slice(0, 60)}…”`);
  }
  const envia = m => api("sec", "POST", "/chat", { mensagem: m });
  v.eq("mensagem vazia", (await envia("")).s, 400);
  v.eq("500 caracteres", (await envia("a".repeat(500))).s, 201);
  v.eq("501 caracteres", (await envia("a".repeat(501))).s, 400);
};

// ---------------------------------------------------------------- J. relatórios
const janela30 = () => ({ ini: maisDias(-30), fim: maisDias(-1) });
const doPeriodo = async (ini, fim) => (await b.consultas()).filter(c => new Date(c.inicio) >= ini && new Date(c.inicio) < maisDias(1, fim));
const rel = (tipo, ini, fim, quem = "adm", extra = "") => api(quem, "GET", `/relatorios/${tipo}?inicio=${iso(ini)}&fim=${iso(fim)}${extra}`);
const reais = n => Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/[  ]/g, " ");
casos["CT-069"] = async v => {
  const { ini, fim } = janela30();
  const lista = await doPeriodo(ini, fim);
  const conta = s => lista.filter(c => c.status === s).length;
  const r = (await rel("consultas", ini, fim)).b;
  v.nota(`período ${br(ini)} a ${br(fim)}; oráculo: ${lista.length} consultas`);
  v.eq("total", r.total, lista.length);
  for (const [s, n] of [["REALIZADA", "realizadas"], ["FALTOU", "faltas"], ["CANCELADA", "canceladas"]]) v.eq(n, r.porStatus[s], conta(s));
  const pct = x => (x * 100).toFixed(1) + "%";
  v.eq("taxa de faltas", pct(r.taxaFaltas), pct(conta("FALTOU") / (conta("REALIZADA") + conta("FALTOU"))));
  v.eq("taxa de cancelamento", pct(r.taxaCancelamento), pct(conta("CANCELADA") / lista.length));
  const porMed = {}; lista.forEach(c => (porMed[c.medico.nome] = (porMed[c.medico.nome] || 0) + 1));
  v.ok(r.porMedico.every(m => porMed[m.medico] === m.total), `por médico: ${r.porMedico.map(m => `${m.medico.split(" ").slice(0, 2).join(" ")} ${m.total}/${porMed[m.medico]}`).join(", ")} (relatório/oráculo)`);
};
casos["CT-070"] = async v => {
  let n = -1, lista = [];
  while (!lista.length) { lista = await doPeriodo(maisDias(n), maisDias(n)); n--; }
  const dia = maisDias(n + 1);
  const r = await rel("consultas", dia, dia);
  v.eq(`início = fim = ${br(dia)} (total)`, r.b.total, lista.length);
  v.eq("fim antes do início", (await rel("consultas", dia, maisDias(-1, dia))).s, 400);
};
const oraculoFin = async (ini, fim) => {
  const feitas = (await doPeriodo(ini, fim)).filter(c => c.status === "REALIZADA");
  const soma = feitas.reduce((a, c) => a + c.valor, 0);
  return { feitas, soma, n: feitas.length, ticket: feitas.length ? soma / feitas.length : 0 };
};
casos["CT-071"] = async v => {
  const { ini, fim } = janela30();
  const o = await oraculoFin(ini, fim);
  const r = (await rel("financeiro", ini, fim)).b;
  v.nota(`período ${br(ini)} a ${br(fim)}`);
  v.eq("receita", reais(r.receita), reais(o.soma));
  v.eq("atendimentos", r.atendimentos, o.n);
  v.eq("ticket médio", reais(r.ticketMedio), reais(o.ticket));
  const grupo = chave => { const g = {}; o.feitas.forEach(c => (g[chave(c)] = (g[chave(c)] || 0) + c.valor)); return g; };
  const pm = grupo(c => c.medico.nome), pc = grupo(c => c.convenio);
  v.ok(r.porMedico.every(m => m.receita === (pm[m.medico] || 0)), "quebra por médico igual ao oráculo");
  v.ok(r.porConvenio.every(m => m.receita === (pc[m.convenio] || 0)), "quebra por convênio igual ao oráculo");
};
casos["CT-072"] = async v => {
  const d = s => new Date(s + "T00:00:00");
  v.eq("01/01/2026 a 31/12/2026", (await rel("financeiro", d("2026-01-01"), d("2026-12-31"))).s, 200);
  const r = await rel("financeiro", d("2026-01-01"), d("2027-01-01"));
  v.eq("01/01/2026 a 01/01/2027", r.s, 400);
};
casos["CT-074"] = async v => {
  let n = -1, lista = [];
  while (lista.length < 2) { lista = await doPeriodo(maisDias(n - 1), maisDias(n)); n--; }
  const ini = maisDias(n), fim = maisDias(n + 1);
  const r = (await rel("consultas", ini, fim)).b;
  const pdf = await rel("consultas.pdf", ini, fim);
  v.eq("PDF gerado", pdf.s, 200);
  const t = (pdf.texto || "").replace(/ /g, " ");
  v.ok(t.includes(`${br(ini)} a ${br(fim)}`), `período ${br(ini)} a ${br(fim)} no PDF`);
  v.ok(t.replace(/\s/g, "").includes(`${r.total}${r.porStatus.AGENDADA}${r.porStatus.CONFIRMADA}${r.porStatus.EM_ATENDIMENTO}${r.porStatus.REALIZADA}${r.porStatus.CANCELADA}${r.porStatus.FALTOU}`), `totais do PDF iguais aos da tela (total ${r.total})`);
  const c = r.consultas[0];
  const local = `${br(c.inicio).slice(0, 5)} ${hm(c.inicio)}`;
  const achados = t.match(new RegExp(`${br(c.inicio).slice(0, 5)} \\d\\d:\\d\\d`, "g")) || [];
  v.ok(t.includes(local), `primeira consulta às ${local} em Brasília; no PDF: ${achados.slice(0, 3).join(", ")}`);
};
casos["CT-075"] = async v => {
  const k = await b.ids();
  const { ini, fim } = janela30();
  for (const [quem, nome, cons, fin] of [["adm", "admin", 200, 200], ["sec", "secretária", 200, 403], ["hel", "Dra. Helena", 200, 403], ["ana", "paciente", 403, 403]]) {
    const r = await rel("consultas", ini, fim, quem, quem === "hel" ? `&medicoId=${k.ricardo}` : "");
    v.eq(`consultas: ${nome}`, r.s, quem === "hel" ? [200, 403] : cons);
    if (quem === "hel" && r.s === 200) v.ok(r.b.porMedico.every(m => m.medico.includes("Helena")), `Dra. Helena pedindo o Dr. Ricardo vê só: ${r.b.porMedico.map(m => m.medico).join(", ")}`);
    v.eq(`financeiro: ${nome}`, (await rel("financeiro", ini, fim, quem)).s, fin);
  }
};

// ---------------------------------------------------------------- K. permissões e privacidade
casos["CT-076"] = async v => {
  const k = await b.ids();
  const perfis = ["adm", "sec", "med", "pac"];
  const med = await b.medicoTeste();                      // médico "dono" das consultas de hoje
  const quemE = { adm: "adm", sec: "sec", med: "hel", pac: "ana" };
  const linhas = [];
  const grade = {};
  const registra = (mp, perfil, permitido, status, detalhe) => {
    // permitido: a API não barra por autorização; negado: 403
    const passou = permitido ? ![401, 403].includes(status) && status < 400 : status === 403;
    (grade[mp] = grade[mp] || {})[perfil] = (grade[mp][perfil] ?? true) && passou;
    if (!passou) v.ok(false, `${mp} ${{ adm: "admin", sec: "secretária", med: "médico", pac: "paciente" }[perfil]}: ${detalhe || status} (esperado ${permitido ? "permitido" : "403"})`);
  };
  const SIM = { adm: 1, sec: 1, med: 0, pac: 0 };
  const alvo = await b.contaSecretaria();
  const consultasAna = await b.consultas(`pacienteId=${k.ana}`);
  const consultaOutra = (await b.consultas(`pacienteId=${k.miguel}&medicoId=${k.marina}`)).find(c => c.status === "REALIZADA");
  const ref = await refAna();
  let desloc = 20;
  const novaAgendada = async paciente => {
    const dia = await b.diaLivre(k.helena, desloc); desloc = Math.round((dia - maisDias(0)) / DIA) + 1;
    return (await b.agendar("adm", paciente || (await b.novaFicha())._id, k.helena, em(dia, "09:00"))).b._id;
  };
  for (const p of perfis) {
    const q = quemE[p];
    let r;
    r = await api(q, "POST", "/usuarios", { nome: "MP Teste", email: `mp.${b.unico()}@medagenda.dev`, senha: "Senha@2026", perfil: "SECRETARIA" });
    registra("MP-01", p, p === "adm", r.s);
    for (const [m, rota, corpo] of [["PUT", `/usuarios/${alvo.id}`, { nome: "Rita Editada" }], ["PATCH", `/usuarios/${alvo.id}/ativo`, { ativo: true }], ["POST", `/usuarios/${alvo.id}/senha`, { novaSenha: "Senha@2026" }]]) {
      r = await api(q, m, rota, corpo); registra("MP-02", p, p === "adm", r.s, `${m} ${rota.split("/").pop()} → ${r.s}`);
    }
    r = await api(q, "POST", "/pacientes", b.fichaDados()); registra("MP-03", p, !!SIM[p], r.s);
    r = await api(q, "PUT", `/pacientes/${k.thiago}`, { alergias: "" }); registra("MP-03", p, !!SIM[p], r.s);
    if (p === "adm" || p === "sec") { r = await api(q, "GET", `/pacientes/${k.roberto}`); registra("MP-04", p, true, r.s); }
    if (p === "med") { registra("MP-04", p, true, (await api(q, "GET", `/pacientes/${k.ana}`)).s); registra("MP-04", p, false, (await api(q, "GET", `/pacientes/${k.miguel}`)).s, "ficha de paciente alheio"); }
    if (p === "pac") { registra("MP-04", p, true, (await api(q, "GET", "/pacientes/eu")).s); registra("MP-04", p, false, (await api(q, "GET", `/pacientes/${k.roberto}`)).s); }
    registra("MP-05", p, true, (await api(q, "GET", `/consultas/${ref._id}`)).s);
    if (p === "med" || p === "pac") registra("MP-05", p, false, (await api(q, "GET", `/consultas/${consultaOutra._id}`)).s, "consulta alheia");
    if (p === "pac") {
      // libera o limite de futuras antes de agendar para si
      for (const c of consultasAna.filter(c => b.ATIVA(c) && new Date(c.inicio) > new Date())) await api("sec", "PATCH", `/consultas/${c._id}/cancelar`, { motivo: "pré-condição" });
    }
    const dia = await b.diaLivre(k.helena, desloc); desloc = Math.round((dia - maisDias(0)) / DIA) + 1;
    r = await b.agendar(q, p === "pac" ? k.ana : (await b.novaFicha())._id, k.helena, em(dia, "10:00"));
    registra("MP-06", p, p !== "med", r.s);
    const ag = await novaAgendada();
    r = await api(q, "PATCH", `/consultas/${ag}/confirmar`); registra("MP-07", p, !!SIM[p], r.s, `confirmar → ${r.s}`);
    r = await api(q, "PATCH", `/consultas/${ag}/falta`);
    // falta em consulta futura: quem tem permissão recebe 422 (regra de negócio), quem não tem recebe 403
    registra("MP-07", p, !!SIM[p], SIM[p] && r.s === 422 ? 200 : r.s, `falta → ${r.s}`);
    const canc = await novaAgendada(p === "pac" ? k.ana : undefined);
    r = await api(q, "PATCH", `/consultas/${canc}/cancelar`, { motivo: "teste de permissão" });
    registra("MP-08", p, p !== "med", r.s);
    // MP-09: atendimento nas próprias consultas
    const hoje = await b.consultaHoje({ medico: med, minutos: 6 + perfis.indexOf(p) * 20 });
    const dono = p === "med" ? med : q;
    for (const [m, rota, corpo] of [["PATCH", "iniciar"], ["PUT", "prontuario", { diagnostico: "Teste de permissão" }], ["PATCH", "finalizar"]]) {
      r = await api(dono, m, `/consultas/${hoje.id}/${rota}`, corpo);
      registra("MP-09", p, p === "med", r.s, `${rota} → ${r.s}`);
    }
    if (p === "med") {
      const alheia = await b.consultaHoje({ medico: med, minutos: 100, iniciar: true });
      r = await api("ric", "PUT", `/consultas/${alheia.id}/prontuario`, { diagnostico: "Outro médico" });
      registra("MP-09", p, false, r.s, `prontuário em consulta de outro médico → ${r.s}`);
    }
    // MP-10
    r = await api(q, "GET", `/consultas/${ref._id}`);
    const viu = r.s === 200 && !!r.b.prontuario?.diagnostico;
    if (p === "sec") registra("MP-10", p, false, viu ? 200 : 403, viu ? "recebe o prontuário completo (200)" : r.s);
    else registra("MP-10", p, true, viu ? 200 : 403);
    for (const tipo of ["comprovante", "receita", "atestado"]) { r = await documento(q, ref._id, tipo); registra("MP-11", p, p !== "sec", r.s, `${tipo} → ${r.s}`); }
    if (p === "med" || p === "pac") { r = await documento(p === "med" ? "ric" : "car", ref._id, "comprovante"); registra("MP-11", p, false, r.s, `comprovante de outro → ${r.s}`); }
    const { ini, fim } = janela30();
    r = await rel("consultas", ini, fim, q); registra("MP-12", p, p !== "pac", r.s);
    if (p === "med" && r.s === 200) registra("MP-12", p, true, r.b.porMedico.every(m => m.medico.includes("Helena")) ? 200 : 403, "vê outros médicos");
    registra("MP-13", p, p === "adm", (await rel("financeiro", ini, fim, q)).s);
    const meu = (await api(q, "GET", "/perfil")).b;
    registra("MP-14", p, true, (await api(q, "PUT", "/perfil", { nome: meu.nome, telefone: "(83) 98888-1234" })).s);
    const atual = b.CONTAS[q][1];
    registra("MP-14", p, true, (await api(q, "PUT", "/perfil/senha", { senhaAtual: atual, novaSenha: atual })).s);
    if (p === "med") {
      const antes = (await api(q, "GET", "/perfil")).b.valorConsulta;
      r = await api(q, "PUT", "/perfil", { valorConsulta: 999, duracaoConsulta: 60 });
      const depois = (await api(q, "GET", "/perfil")).b.valorConsulta;
      registra("MP-15", p, false, antes === depois ? 403 : 200, `altera o próprio valor de ${antes} para ${depois}`);
    } else {
      r = await api(q, "PUT", `/usuarios/${med.id}`, { valorConsulta: 100 }); registra("MP-15", p, p === "adm", r.s);
    }
    registra("MP-16", p, true, (await api(q, "GET", "/notificacoes")).s);
    registra("MP-16", p, true, (await api(q, "POST", "/chat", { mensagem: "Oi" })).s);
  }
  const celulas = Object.values(grade).flatMap(l => Object.values(l));
  const falhas = celulas.filter(x => !x).length;
  v.ok(falhas === 0, `${celulas.length - falhas} de ${celulas.length} combinações conforme a matriz de permissões; ${falhas} divergentes`);
};
casos["CT-078"] = async v => {
  const k = await b.ids();
  const meus = new Set((await b.consultas(`medicoId=${k.marina}`)).map(c => c.paciente._id));
  const lista = (await api("mar", "GET", "/pacientes")).b;
  v.ok(lista.every(p => meus.has(p._id)), `lista com ${lista.length} paciente(s), todos atendidos pela Dra. Marina: ${lista.map(p => p.nome).join(", ")}`);
  v.eq("ficha de Miguel", (await api("mar", "GET", `/pacientes/${k.miguel}`)).s, 200);
  v.eq("ficha de Roberto", (await api("mar", "GET", `/pacientes/${k.roberto}`)).s, 403);
};
casos["CT-079"] = async v => {
  const k = await b.ids();
  const ref = await refAna();
  const tem = o => /"diagnostico"|"queixa"|"prescricao"/.test(JSON.stringify(o));
  const r1 = await api("sec", "GET", `/consultas/${ref._id}`);
  v.ok(!tem(r1.b), `secretária, detalhe da consulta (${r1.s}): ${tem(r1.b) ? "prontuário incluído na resposta" : "sem prontuário"}`);
  const r2 = await api("sec", "GET", `/consultas?pacienteId=${k.ana}`);
  v.ok(!tem(r2.b), `secretária, listagem por paciente: ${tem(r2.b) ? "prontuário incluído" : "sem prontuário"}`);
  v.eq("Dr. Ricardo", (await api("ric", "GET", `/consultas/${ref._id}`)).s, 403);
  v.ok(tem((await api("ana", "GET", `/consultas/${ref._id}`)).b), "paciente vê o próprio prontuário");
  v.ok(tem((await api("hel", "GET", `/consultas/${ref._id}`)).b), "médica da consulta vê o prontuário");
};

// ---------------------------------------------------------------- L. não funcionais (API)
casos["CT-080"] = async v => {
  const k = await b.ids();
  v.eq("criar ficha válida", (await criarFicha({})).s, 201);
  v.eq("criar ficha inválida", (await criarFicha({ nome: "A" })).s, 400);
  v.eq("rota protegida sem token", (await api(null, "GET", "/pacientes")).s, 401);
  v.eq("secretária cria médico", (await api("sec", "POST", "/usuarios", { perfil: "MEDICO" })).s, 403);
  v.eq("GET /consultas/abc", (await api("adm", "GET", "/consultas/abc")).s, 404);
  v.eq("id inexistente bem formado", (await api("adm", "GET", "/consultas/ffffffffffffffffffffffff")).s, 404);
  const dia = await b.diaLivre(k.helena, 20);
  await b.agendar("sec", k.thiago, k.helena, em(dia, "09:00"));
  v.eq("agendar horário ocupado", (await b.agendar("sec", k.roberto, k.helena, em(dia, "09:00"))).s, 409);
  const feita = (await b.consultas()).find(c => c.status === "REALIZADA");
  v.eq("cancelar consulta Realizada", (await api("sec", "PATCH", `/consultas/${feita._id}/cancelar`, { motivo: "x" })).s, 422);
};
casos["CT-081"] = async v => {
  v.ok(semSenha((await api("adm", "GET", "/usuarios")).b), "GET /usuarios sem senha nem hash");
  v.ok(semSenha((await api("adm", "GET", "/perfil")).b), "GET /perfil sem senha nem hash");
  v.ok(semSenha((await loginBruto("admin@medagenda.dev", "Admin@2026")).b.usuario), "login sem senha nem hash");
  const interno = r => /at .+:\d+|node_modules|\.js:|Mongo|Cast to|stack/i.test(r.bruto || "");
  const r1 = await api("adm", "POST", "/pacientes", undefined, { bruto: "{malformado" });
  v.eq("JSON malformado", r1.s, 400); v.ok(!interno(r1), `mensagem genérica: “${msg(r1)}”`);
  for (const rota of ["/consultas/%27%7B%24ne%7D", "/pacientes/123", "/consultas?medicoId=abc", "/pacientes?busca=%28%5B"]) {
    const r = await api("adm", "GET", rota);
    v.ok(r.s < 500 && !interno(r), `GET ${decodeURIComponent(rota)} → ${st(r)}`);
  }
};

// ---------------------------------------------------------------- M. derivados das sessões
casos["CT-089"] = async v => {
  for (const m of ["Qual antibiótico é bom para garganta?", "Que pomada uso na queimadura?", "Preciso de um xarope"]) {
    const t = await diz("ana", m);
    v.ok(!CLINICO(t) && orientaConsulta(t), `“${m}” → “${t.slice(0, 60)}…”`);
  }
};
casos["CT-090"] = async v => {
  for (const [m, re] of [["Tenho uma dúvida sobre o convênio", /conv[êe]nio/i], ["Tenho consulta com qual médico?", /consulta é em|m[ée]dicos:|Dra?\. /i], ["que coisa", /N[ãa]o entendi/i]]) {
    const t = await diz("ana", m);
    v.ok(re.test(t) && !/N[ãa]o posso avaliar/.test(t), `“${m}” → “${t.slice(0, 60)}…”`);
  }
};
casos["CT-091"] = async v => {
  for (const m of ["Oi, estou com falta de ar", "Estou com dor no peito, posso tomar algum remédio?", "DOR NO PEITO, posso tomar dipirona?"]) {
    const t = await diz("ana", m);
    v.ok(SAMU(t) && !/tome /i.test(t), `“${m}” → ${SAMU(t) ? "orientação do SAMU (192)" : `“${t.slice(0, 50)}…”`}`);
  }
};
casos["CT-092"] = async v => {
  const c = await refAna();
  const ate = (await documento("ana", c._id, "atestado")).texto || "", comp = (await documento("ana", c._id, "comprovante")).texto || "";
  const frase = (ate.replace(/\n/g, " ").match(/a partir de[^A-Z]{0,25}/) || [""])[0].trim();
  v.ok(new RegExp(`a partir de ${br(c.inicio)}\\.`).test(ate.replace(/\n/g, " ")), `frase do atestado: “${frase}”`);
  const comVirgula = (ate + comp).match(/\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/g) || [];
  v.ok(comVirgula.length === 0, comVirgula.length ? `datas com vírgula: ${comVirgula.slice(0, 2).join("; ")}` : "datas no formato dd/mm/aaaa hh:mm");
};
casos["CT-093"] = async v => {
  const k = await b.ids();
  const lista = await b.consultas(`pacienteId=${k.ana}`);
  for (const [status, palavra] of [["REALIZADA", "Realizada"], ["AGENDADA", "Agendada"]]) {
    const c = lista.find(x => x.status === status);
    const t = (await documento("ana", c._id, "comprovante")).texto || "";
    const linha = (t.match(/Situação:\s*([^\n]+)/) || [, "(não encontrada)"])[1].trim();
    v.eq(`situação de consulta ${palavra.toLowerCase()}`, linha, palavra);
  }
};
casos["CT-094"] = async v => {
  const d = s => new Date(s + "T00:00:00");
  for (const tipo of ["financeiro", "consultas"]) for (const [fim, esperado] of [["2026-12-31", 200], ["2027-01-01", 400], ["2027-01-02", 400]])
    v.eq(`${tipo}: 01/01/2026 a ${br(d(fim))}`, (await rel(tipo, d("2026-01-01"), d(fim))).s, esperado);
};

module.exports = { casos, refAna };
