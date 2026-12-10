// Extrai o texto de um PDF. A versão padrão do leitor falha de vez em quando ("bad XRef entry").
const pdfParse = require("pdf-parse/lib/pdf-parse.js");
module.exports = async buf => {
  for (const version of ["v1.10.100", "v2.0.550", "v1.10.88"]) {
    try { return (await pdfParse(Buffer.from(new Uint8Array(buf)), { version })).text; }
    catch (e) { if (version === "v1.10.88") throw e; }
  }
};
