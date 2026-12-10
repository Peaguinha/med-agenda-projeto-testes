# Execução dos casos de teste

Scripts que executam os casos CT-001 a CT-094 contra o sistema em Docker (interface em `:8080`, API em `:3000`).

## Como rodar

Com o sistema no ar (`docker compose up -d --build` na raiz):

```bash
cd tests
npm install
npx playwright install chromium firefox
cd execucao
node executar.js            # todos os casos
node executar.js CT-004     # um caso
```

O executor **restaura o seed antes de cada caso** e ao final: não use contra um banco com dados que precise manter.

- O CT-063 (lembrete) leva cerca de 12 minutos.
- O CT-082 usa os resultados do JMeter em `docs/entrega-2/execucao/ct-082/`.
- No Windows, se o Firefox do Playwright não abrir, copie a pasta dele para um caminho curto e informe `FIREFOX_EXE`:

```powershell
$env:FIREFOX_EXE = "C:/ferramentas/ffpw/firefox.exe"
```

## Saída

Em `docs/entrega-2/execucao/`: `resultados.json` (situação de cada caso), `registros/` (verificações e requisições) e `telas/` (capturas).
