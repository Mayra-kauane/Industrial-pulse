# Industrial Pulse

Painel web para acompanhar a telemetria simulada de uma linha de produção.

Fluxo de dados: simulador Python, MongoDB, API FastAPI e painel React.

## Executar o simulador

Com Python 3.12, gere um ciclo com seis leituras no terminal:

```sh
python -m simulator.simulator --once
```

Para gravar continuamente no MongoDB, execute os comandos abaixo na raiz do projeto, com um ambiente virtual Python ativo:

```sh
python -m pip install -r simulator/requirements.txt
python -m simulator.simulator --persist
```

O simulador usa `MONGODB_URI` (padrão `mongodb://127.0.0.1:27017`) e `MONGODB_DATABASE` (padrão `industrial_pulse`). Ele grava um documento por sensor na coleção `readings`. O campo `timestamp` é armazenado como data BSON em UTC. Use `--scenario overheat` ou `--scenario safety-breach` para forçar alertas.

Se o banco ficar indisponível, o simulador registra a falha e tenta gravar as leituras do ciclo seguinte. O histórico pode ter lacunas durante a indisponibilidade.

### Inspecionar o banco local

Para criar um MongoDB de desenvolvimento no Docker, use o terminal do Ubuntu (WSL). A porta fica vinculada ao endereço local e o volume preserva os documentos entre reinícios.

```sh
docker run -d --name industrial-pulse-mongodb-local \
  -p 127.0.0.1:27017:27017 \
  -v industrial-pulse-mongodb-data:/data/db mongo:8.0
```

Se o contêiner já existir e estiver parado, use `docker start industrial-pulse-mongodb-local`.

No PowerShell, copie `.env.example` para `.env` na primeira configuração. O arquivo `.env` é ignorado pelo Git. Para carregar as configurações e gravar um ciclo de exemplo:

```powershell
$config = Get-Content .env -Raw | ConvertFrom-StringData
$env:MONGODB_URI = $config.MONGODB_URI
$env:MONGODB_DATABASE = $config.MONGODB_DATABASE
python -m simulator.simulator --persist --once
```

No DBeaver, selecione o driver **MongoDB** e preencha o host `127.0.0.1`, a porta `27017` e o banco `industrial_pulse`. Para este contêiner local, selecione autenticação **None**. Depois de **Test Connection**, abra a coleção `readings`. Também é possível acessar a coleção pelo terminal do Ubuntu:

```sh
docker exec -it industrial-pulse-mongodb-local mongosh industrial_pulse
```

No shell do MongoDB, execute `db.readings.find().limit(6)`.

## Executar a API

Com o MongoDB rodando e as variáveis do `.env` carregadas no PowerShell, execute na raiz do projeto, com o ambiente virtual Python ativo:

```powershell
python -m pip install -r api/requirements.txt
python -m uvicorn api.main:app
```

Abra [o Swagger local](http://127.0.0.1:8000/docs) para testar os endpoints pelo navegador.

| Endpoint | O que retorna |
| --- | --- |
| `GET /api/readings` | Histórico do mais recente para o mais antigo. Aceita `sensor`, `from`, `to`, `level` e `limit`. |
| `GET /api/readings/latest` | Uma leitura por sensor com dados disponíveis. |
| `GET /api/alerts` | Leituras em atenção ou críticas. Aceita `level`, `sensor`, `from`, `to` e `limit`. |
| `GET /api/health` | Status da API e da conexão com o MongoDB. |

Use datas ISO 8601 com fuso horário (por exemplo, `2026-12-06T00:00:00Z`). Os limites do período são inclusivos. `limit` vai de 1 a 1000 e o padrão é 100. A API retorna HTTP 422 para filtros inválidos e HTTP 503 durante uma falha no banco. O Swagger permanece acessível durante a falha.

### Executar os testes

```powershell
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

## Executar o painel React

Mantenha o MongoDB, o simulador com `--persist` e a API em execução. Em outro terminal, a partir da raiz do projeto:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Abra o endereço indicado pelo Vite, normalmente `http://localhost:5173`. O Vite encaminha as chamadas de `/api` para `http://127.0.0.1:8000`. Se a API estiver em outro endereço, defina `API_PROXY_TARGET` antes de iniciar o Vite.

O painel consulta as leituras a cada três segundos. A tabela permite aplicar filtros por sensor, nível e período, e ordenar pelos títulos das colunas. Se houver falha de conexão, o painel mantém a última atualização disponível e indica quando o serviço volta a responder. Em `frontend/`, use `npm.cmd run build` para gerar os arquivos estáticos em `dist/`.
