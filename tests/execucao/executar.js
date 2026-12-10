// Executa os casos de teste contra o MedAgenda local.
// Uso: node executar.js            (todos)
//      node executar.js CT-001 CT-031
// Os dados são restaurados com o seed antes de cada caso.
const fs = require("fs");
const path = require("path");
const b = require("./base");
const daApi = require("./casos-api");
const daTela = require("./casos-ui");

const todos = { ...daApi.casos, ...daTela.casos };
const SAIDA = path.join(b.EVID, "resultados.json");

(async () => {
  const pedidos = process.argv.slice(2);
  const ids = (pedidos.length ? pedidos : Object.keys(todos)).sort();
  fs.mkdirSync(b.EVID, { recursive: true });
  for (const id of ids) {
    const v = new b.Verificador();
    let erro = null;
    const inicio = new Date();
    try {
      if (!todos[id]) throw new Error("caso sem implementação");
      b.seed();
      b.novoCaso();
      daTela.definirCaso(id);
      await todos[id](v);
    } catch (e) {
      erro = e.message.split("\n").slice(0, 3).join(" ");
    } finally {
      await daTela.fechar();
    }
    b.salvarEvidencia(id, v);
    const falhas = v.itens.filter(i => !i.passou);
    const registro = {
      situacao: erro ? "ERRO" : v.situacao,
      erro,
      quando: inicio.toLocaleString("pt-BR"),
      falhas: falhas.map(i => i.texto),
      acertos: v.itens.filter(i => i.passou).map(i => i.texto),
      notas: v.notas,
      arquivos: [`docs/entrega-2/execucao/registros/${id}.json`, ...v.arquivos],
    };
    const atual = fs.existsSync(SAIDA) ? JSON.parse(fs.readFileSync(SAIDA, "utf8")) : {};
    atual[id] = registro;
    fs.writeFileSync(SAIDA, JSON.stringify(atual, null, 1), "utf8");
    console.log(`${id} ${registro.situacao}${erro ? ` :: ${erro}` : falhas.length ? ` :: ${falhas.map(i => i.texto).join("; ").slice(0, 300)}` : ""}`);
  }
  await daTela.encerrar();
  b.seed();
})();
