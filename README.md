# Industrial Pulse

Painel de telemetria industrial para acompanhar o estado de uma linha de produção simulada. Operadores e engenheiros podem ver a última leitura de dez sensores, identificar condições de alerta e investigar o histórico por sensor, período e nível de alerta.

## Pré-requisitos

- Git para clonar o repositório.
- Docker em execução com o plugin Docker Compose.
- Navegador e porta local `8080` disponível.

O Docker instala as dependências do frontend e do backend durante a compilação. A configuração padrão funciona diretamente após o clone.

## Instalação

Abra um terminal na pasta onde quer salvar o projeto e execute:

```sh
git clone https://github.com/Mayra-kauane/Industrial-pulse.git
cd Industrial-pulse
```

Se já tiver uma cópia, abra a pasta que contém o arquivo `docker-compose.yml`.

## Execução

No terminal em que o comando `docker` está disponível, rode:

```sh
docker compose up --build
```

Se o Docker estiver instalado no **Ubuntu 24.04 via WSL**, rode este comando no PowerShell, na pasta do projeto:

```powershell
wsl -d Ubuntu-24.04 -- docker compose up --build
```

**Escolha um dos comandos acima.** Ele sobe o frontend React, o backend FastAPI, o banco MongoDB e o simulador. Deixe o terminal aberto. Na primeira execução, aguarde o download e a compilação das imagens.

| O que abrir | Endereço | Resultado esperado |
| --- | --- | --- |
| Frontend | [localhost:8080](http://localhost:8080/) | Painel com os dez sensores e o histórico. |
| Backend | [localhost:8080/api/health](http://localhost:8080/api/health) | `{"api":"ok","mongodb":"ok"}` |
| Swagger | [localhost:8080/docs](http://localhost:8080/docs) | Interface para testar as rotas da API. |

Os cartões são preenchidos quando o simulador grava o primeiro lote. Para parar o projeto, pressione **Ctrl+C** no terminal do Compose. Os dados ficam no volume Docker. Caso a porta padrão esteja ocupada, defina `DASHBOARD_PORT=8081` em um arquivo `.env` na raiz e use `http://localhost:8081`.

## Arquitetura

**Simulador Python → MongoDB → API FastAPI → painel React**

| Pasta | Responsabilidade |
| --- | --- |
| `simulator/` | Gera leituras a cada dois segundos, calcula alertas e grava no banco com PyMongo. |
| `mongodb/` | Usa a imagem oficial do MongoDB. Os dados ficam no volume `mongo-data`. |
| `api/` | Consulta as leituras, valida os parâmetros com Pydantic e oferece a documentação OpenAPI. |
| `frontend/` | Painel em React e TypeScript. Os componentes, o acesso à API e o controle da conexão ficam em módulos separados. O Vite compila o painel, e o Nginx serve a interface e encaminha as chamadas de API. |
| `tests/` | Testa o simulador, a persistência e os endpoints com Pytest. |

O arquivo `docker-compose.yml` conecta os quatro serviços. Dentro da rede Docker, o backend e o simulador acessam o banco pelo nome `mongodb`. No navegador, o frontend e as rotas da API usam a mesma porta.

## Decisões relevantes

- **Um documento por sensor e por ciclo.** A coleção `readings` armazena `sensor_id`, `value`, `unit`, `timestamp` em UTC e `alert_level`. Isso permite filtrar por sensor e período e guardar valores numéricos, textos, booleanos e listas na mesma coleção.
- **Variação gradual e estados válidos.** O simulador usa o valor anterior como ponto de partida, relaciona a rotação à temperatura e à vibração e zera a rotação em falha ou manutenção.
- **Regras de alerta centralizadas.** O simulador classifica a leitura antes de gravá-la. A API consulta essa classificação e o painel a apresenta com cor e texto.
- **Atualização por SSE com polling de contingência.** Cada aba abre uma conexão de eventos com o FastAPI. Um novo lote sinaliza ao painel que deve consultar os cartões, o histórico e a tabela com os filtros atuais. Se o stream cair, a aba volta a consultar a API a cada três segundos enquanto tenta reconectar. Na indisponibilidade do banco, preserva a última resposta bem-sucedida e mostra o aviso.

### Sensores e alertas

| ID | Sensor | Valores | Regra |
| --- | --- | --- | --- |
| S01 | Temperatura | 20 a 1.000 °C | **ATENÇÃO** acima de 850 °C. |
| S02 | Pressão | 0 a 250 bar | **CRÍTICO** acima de 200 bar. |
| S03 | Vibração | Lista de três números em RMS | Informativo. |
| S04 | Status da máquina | OPERANDO, AGUARDANDO, MANUTENÇÃO ou FALHA | **ATENÇÃO** em FALHA. |
| S05 | Contador de peças | Inteiro acumulado por execução do simulador | Informativo. |
| S06 | Barreira de segurança | Booleano | **CRÍTICO** quando desligada. |
| S07 | Consumo elétrico | Potência instantânea de 10 a 150 kW | Informativo. |
| S08 | Umidade | 30% a 90% | Informativo. |
| S09 | Rotação | Inteiro de 0 a 3.600 RPM | **ATENÇÃO** acima de 3.200 RPM. |
| S10 | Nível do reservatório | 0% a 100% | **ATENÇÃO** abaixo de 15%. |

Quando nenhuma regra é acionada, a leitura fica em **NORMAL**. Os limites numéricos são estritos.

O contador começa em zero a cada execução e acumula de uma a três peças por ciclo em operação, conforme a rotação. A potência acompanha a rotação e cai suavemente quando a máquina deixa de operar. A umidade varia em passos pequenos. O reservatório baixa durante a operação e é reabastecido de forma simulada em `AGUARDANDO`.

### API

| Rota | Resultado e filtros |
| --- | --- |
| `GET /api/readings` | Histórico em ordem da leitura mais recente. Aceita `sensor`, `from`, `to`, `level` e `limit`. |
| `GET /api/readings/latest` | Última leitura disponível de cada sensor. |
| `GET /api/readings/stream` | Stream SSE do lote mais recente. Emite `readings` quando há dados novos e `unavailable` se perder a conexão com o MongoDB. |
| `GET /api/readings/aggregate` | Média, mínimo, máximo e contagem por minuto em UTC. Aceita `sensor` (obrigatório), `from`, `to` e `limit` (padrão 60 minutos com leituras). |
| `GET /api/alerts` | Leituras em **ATENÇÃO** ou **CRÍTICO**. Aceita `sensor`, `level`, `from`, `to` e `limit`. |
| `GET /api/health` | Estado da API e da conexão com o MongoDB. |

Use datas em ISO 8601 com fuso horário, como `2026-12-06T00:00:00Z`. O período inclui as duas extremidades. `limit` vai de 1 a 1000, com padrão 100. Filtros inválidos retornam HTTP 422 e indisponibilidade do MongoDB retorna HTTP 503.

Em uma conexão SSE já aberta, a indisponibilidade é comunicada por evento. No terminal, `curl -N http://localhost:8080/api/readings/stream` permite observar os lotes. O backend verifica o MongoDB a cada dois segundos por conexão e o Nginx encaminha cada evento sem acumular a resposta.

A agregação aceita S01, S02, S07, S08, S09 e S10. Ela retorna os minutos mais recentes primeiro. Cada grupo usa somente as leituras dentro do período solicitado. No gráfico de temperatura, alterne entre **Leituras individuais** e **Média por minuto**. A média inclui o minuto em andamento e pode mudar à medida que chegam novas leituras.

## Demonstração

Com os serviços ativos, abra o painel e veja se os cartões e a tabela atualizam. Aplique filtros por sensor, período e nível de alerta. Em outro terminal, na pasta do projeto, `docker compose ps` lista os contêineres. Para consultar o banco, rode `docker compose exec mongodb mongosh industrial_pulse` e depois `db.readings.find().limit(6)`.

**Forçar um alerta.** Execute no terminal com Docker. Pare a simulação contínua para que a leitura de demonstração permaneça nos cartões.

```sh
docker compose stop simulator
docker compose run --rm simulator python -m simulator.simulator --persist --scenario overheat --once
```

O cartão de temperatura deve mostrar **900 °C** e **ATENÇÃO**. O cenário `safety-breach` força a barreira desligada e gera **CRÍTICO**. Use `docker compose start simulator` para retomar a simulação contínua.

**Demonstrar recuperação.** Rode `docker compose stop mongodb` e aguarde o aviso no painel. Depois rode `docker compose start mongodb`. O painel volta a atualizar quando o banco responde, e o simulador retoma a gravação automaticamente.

## Testes automatizados

Para rodar a suíte no PowerShell, com Python 3.12 disponível:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
```

No Linux ou WSL, use `python3 -m venv .venv` e substitua `.\.venv\Scripts\python.exe` por `.venv/bin/python`. A suíte cobre regras de alerta, estados, persistência, filtros da API e tratamento de falhas. Os testes usam dublês do MongoDB. A demonstração com Docker verifica a integração com o banco real.

## Integração contínua

O workflow [CI](.github/workflows/ci.yml) roda a cada push em uma branch e em pull requests. Ele executa os testes com Python 3.12, verifica os tipos do frontend antes de compilá-lo com Node.js 24 e verifica a configuração e a compilação dos serviços Docker. Os resultados ficam na aba **Actions** do GitHub.

Para verificar somente a tipagem no ambiente de desenvolvimento, execute `npm ci` e `npm run typecheck` dentro de `frontend/`.

## Limitações conhecidas

- O sistema tem finalidade demonstrativa e usa dados simulados. O painel é destinado a monitoramento.
- Durante uma queda do MongoDB, os lotes que falharem podem deixar lacunas no histórico. O simulador tenta gravar o ciclo seguinte.
- O SSE transmite o lote mais recente. Os endpoints de histórico permitem consultar as leituras armazenadas durante a desconexão de uma aba.
- A tabela consulta até 100 leituras por filtro. O gráfico mostra até 30 leituras individuais ou 30 médias recentes de temperatura.
