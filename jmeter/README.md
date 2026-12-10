# Testes de carga e de stress (JMeter)

Testes de desempenho da API do MedAgenda (RNF03). Rodar **somente contra o sistema local**.

## Arquivos

| Item | O que é |
|---|---|
| `carga.jmx` | 50 usuários, 60 s de subida, 5 minutos |
| `stress.jmx` | Degraus de 50, 100, 200, 400, 600 e 800 usuários a cada 2 minutos, depois 3 minutos com 50 |
| `usuarios.csv` | Contas fictícias do seed usadas no login |
| `resultados/` | Arquivos `.jtl` das execuções |
| `relatorios/` | Relatórios HTML (`index.html`) de carga e de stress |
| `evidencias/` | Console, `docker stats`, uso da máquina e capturas usadas no documento |

## Como executar

Pré-requisitos: Java 17 ou superior, Apache JMeter 5.6.3 e Docker.

Na raiz do repositório, suba o sistema e restaure os dados (antes de **cada** execução):

```bash
docker compose up -d --build
docker compose exec api npm run seed
```

Nesta pasta (`jmeter/`), rode um teste de cada vez, sem a interface gráfica. As pastas de saída precisam estar vazias.

```bash
jmeter -n -t carga.jmx -l resultados/carga.jtl -e -o relatorios/carga
```

```bash
jmeter -n -t stress.jmx -l resultados/stress.jtl -e -o relatorios/stress
```

No Windows, use o caminho do `jmeter.bat` se o JMeter não estiver no PATH, por exemplo `C:\ferramentas\apache-jmeter-5.6.3\bin\jmeter.bat`.

Durante o stress, acompanhe o consumo dos contêineres em outro terminal:

```bash
docker stats
```

## Resultado de 09/12/2026

Computador: Intel i5-1135G7, 8 GB de RAM, Windows 11; JMeter na mesma máquina.

| Teste | Resultado |
|---|---|
| Carga (50 usuários) | RNF03 atendido: p95 de 24 ms (horários livres) e 25 ms (agenda do dia), 0% de erros |
| Capacidade | 200 usuários |
| Ruptura | 600 usuários (18,9% de erros, p95 de 14,5 s) |
| Recuperação | Cerca de 30 s depois de voltar a 50 usuários |
| Gargalo | Login (`bcryptjs` na thread única do Node) |

Os números por degrau e a análise estão em `evidencias/stress/analise-por-degrau.txt`.
