<p align="center">
  <img src="docs/marca/praticien-logo.svg" alt="Praticien" width="560">
</p>

<p align="center">
  <img alt="Em produção" src="https://img.shields.io/badge/status-em%20produ%C3%A7%C3%A3o-47745f?style=flat-square">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers%20%C2%B7%20Agents%20SDK-345a49?style=flat-square">
  <img alt="DoctorAgent" src="https://img.shields.io/badge/agente-DoctorAgent-47745f?style=flat-square">
  <img alt="A2A e RPC" src="https://img.shields.io/badge/integra%C3%A7%C3%A3o-A2A%20%C2%B7%20RPC%20%C2%B7%20MCP-345a49?style=flat-square">
</p>

<p align="center">
  <a href="https://doctor.exemplo.com">doctor.exemplo.com</a>
</p>

---

O **Praticien** é a mesa de trabalho do médico. Numa página só ficam a conversa com o agente, os pacientes com as suas pastas, a agenda do dia com os pagamentos e a consulta em andamento. O médico pede em linguagem comum ("remarca a Ana para quinta", "o que mudou com o João desde a última consulta?", "faz a receita") e o **DoctorAgent** executa usando os serviços do consultório.

A ideia que organiza o projeto é simples: o médico não deveria precisar lembrar em qual sistema cada coisa mora. O DoctorAgent conhece todos, fala com cada um pelo canal certo e devolve a resposta num lugar só. Nada é apagado de vez por ele; o que sai de uma pasta vai para a lixeira dela.

Este repositório é o worker `dr-doctor` (Cloudflare Workers, TypeScript). Ele não tem banco próprio de pacientes: lê o cadastro, a agenda e a pasta de cada paciente onde elas já vivem, e guarda só o que é dele, que são as conversas do médico e a memória do agente.

## Sumário

- [O que o Praticien faz](#o-que-o-praticien-faz)
- [Arquitetura](#arquitetura)
- [Como uma mensagem é respondida](#como-uma-mensagem-é-respondida)
- [Modelos da conversa](#modelos-da-conversa)
- [Ferramentas do DoctorAgent](#ferramentas-do-doctoragent)
- [Memória](#memória)
- [A consulta, pelo agente](#a-consulta-pelo-agente)
- [Receitas e documentos assinados](#receitas-e-documentos-assinados)
- [A página](#a-página)
- [Tela de entrada](#tela-de-entrada)
- [Conversar com o agente do paciente](#conversar-com-o-agente-do-paciente)
- [Arquivos](#arquivos)
- [Pontos de acesso](#pontos-de-acesso)
- [Ligações com a plataforma](#ligações-com-a-plataforma)
- [Segurança e privacidade](#segurança-e-privacidade)
- [Identidade visual](#identidade-visual)
- [Tecnologia](#tecnologia)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Testes](#testes)
- [Autoria](#autoria)

## O que o Praticien faz

- **Conversa com contexto do consultório.** Cada mensagem chega ao agente acompanhada do estado do dia (horários, pagamentos pendentes, paciente aberto na coluna) e da memória do agente. O médico pode enviar arquivos, editar uma mensagem já enviada, pedir a resposta de novo e parar uma resposta no meio.
- **Pasta do paciente.** Transcrições, notas, documentos da consulta, receitas, exames e o que o paciente enviou, organizados por consulta e por tipo.
- **Agenda e pagamentos.** Marcar, remarcar, confirmar, cancelar, gerar link de pagamento, criar a sala e mandar o convite, pela conversa ou pela janela de marcar horário.
- **Consulta.** Liberar e encerrar a consulta pelo agente; o Ambiance aparece ao lado da conversa.
- **Leituras clínicas.** Transcrição integral, documentação da consulta, painel linguístico e leitura do caso, trazidos dos serviços que os produzem.
- **Receitas e documentos assinados.** O pedido vai ao Apotheca, que monta, confere e pede o ok do DoctorAgent antes de emitir.
- **Memória em camadas.** A do próprio agente, a de cada paciente em cada serviço e um grafo de fatos por paciente, com história.
- **Briefing e encerramento do dia.** Textos guardados por dia, mostrados na tela de entrada.

## Arquitetura

O worker tem três partes: a **página** (HTML, estilos e scripts servidos pelo próprio worker), o **DoctorAgent** (um Durable Object com SQLite, instância única `dr-gustavo`) e o **DoctorRPC** (a porta para outros workers). Tudo o mais é ligação com serviços vizinhos.

```mermaid
flowchart LR
  medico([Médico]) --> pagina[Página<br/>doctor.exemplo.com]
  pagina -->|/entrar, /sair| uae[UAE<br/>entrada e sessão]
  pagina -->|/area/mensagem · SSE| agente

  subgraph worker[worker dr-doctor]
    pagina
    agente[DoctorAgent<br/>Durable Object · SQLite]
    rpc[DoctorRPC]
    agente --- ferramentas[Ferramentas]
  end

  mcp[StageMCP] -->|RPC| rpc
  apotheca[Apotheca] -->|conferirPrescricao| rpc
  ambi[Ambiance] -->|leituras| rpc
  rpc --> agente

  ferramentas --> agenda[Agenda]
  ferramentas --> usager[Usager<br/>ClienteAgent]
  ferramentas --> wsk[WSK<br/>PatientAgent]
  ferramentas -->|A2A| ambiance[Ambiance<br/>AmbiAgent]
  ferramentas --> wtm[WTM]
  ferramentas --> wsm[WSM]
  ferramentas --> wls[Semiolex]
  ferramentas --> wmm[WMM]
  ferramentas --> lcc[LCC]
  ferramentas --> apo[Apotheca]
  ferramentas --> tnt[TNT]

  agente --> modelos{{Modelos<br/>Vertex · Anthropic · Workers AI}}
  ferramentas --> dados[(wai-bucket · D1 · Agent Memory<br/>Vectorize · AI Search)]
```

| Recurso | Uso |
|---|---|
| Durable Object `DoctorAgent` (SQLite) | conversas, mensagens, arquivos enviados e o texto lido deles, resumos, conferências do Apotheca, curadoria da tela de entrada |
| D1 `dr-clientes` e `dr-agenda` | cadastro, horários e pagamentos, somente leitura; toda alteração passa pelo serviço dono |
| R2 `wai-bucket` | pastas `patients/{slug}/`, arquivos do médico em `medico/uploads/`, briefings e encerramentos |
| Agent Memory | memória do agente (`dr-doctor`) e leitura da memória de cada paciente nos outros serviços |
| Vectorize `pacientes-grafo` | índice do grafo de fatos de cada paciente, um namespace por paciente |
| AI Search | busca por significado no conteúdo do bucket |
| Workers AI | conversão de PDF, Word, planilha e imagem para texto; modelos abertos da conversa; curadoria da tela de entrada |
| Browser Rendering | leitura de páginas públicas e geração de PDF |
| Service bindings | UAE, Agenda, Usager, Teleconsulta, Ambiance, WTM, WSM, Semiolex, WSK, WMM, LCC, Apotheca, TNT |

## Como uma mensagem é respondida

A resposta sai em fluxo (Server-Sent Events), para o texto aparecer enquanto é escrito e a página mostrar qual ferramenta está em uso.

```mermaid
sequenceDiagram
  autonumber
  participant P as Página
  participant W as Worker
  participant A as DoctorAgent
  participant M as Modelo
  participant F as Ferramentas
  participant AM as Agent Memory

  P->>W: POST /area/mensagem (texto, arquivo, paciente aberto)
  W->>W: confere a sessão no UAE e guarda o arquivo no wai-bucket
  W->>A: conversar(conversaId, texto, arquivo, dados do dia)
  A->>A: grava a mensagem no SQLite
  A-->>P: {conversaId, eu}
  A->>AM: o que a memória lembra sobre este texto
  A->>M: instruções + dados do dia + memória + conversa + ferramentas
  loop até 8 passos
    M-->>A: pedido de ferramenta
    A-->>P: {usando: nome}
    A->>F: executa
    F-->>A: resultado (até 120 mil caracteres)
    A->>M: resultado
  end
  M-->>A: texto em pedaços
  A-->>P: {t}, {imagem}, {fontes}
  A->>A: grava a resposta
  A-->>P: {fim: id, título, modelo, parado}
  A-)AM: guarda pergunta e resposta (em segundo plano)
  A-)A: lê arquivos pendentes e resume conversas antigas
```

Alguns detalhes de como isso foi desenhado:

- **Uma resposta por conversa.** Uma mensagem nova na mesma conversa interrompe a resposta anterior. `POST /area/parar` faz o mesmo a pedido; o que já foi escrito fica guardado.
- **Editar e refazer.** Editar uma mensagem remove ela e o que veio depois e coloca o texto novo. Refazer responde de novo à última mensagem.
- **Arquivos.** Imagem, PDF, áudio, vídeo e texto vão ao modelo como estão. Word, Excel, PowerPoint e OpenDocument têm o texto extraído. O que não dá para ler fica guardado e o modelo é avisado. O texto lido de cada arquivo é guardado para as próximas conversas, um arquivo por vez, depois da resposta.
- **Memória entre conversas.** A conversa atual vai inteira. Das outras conversas vão o resumo de cada uma e o texto dos arquivos.
- **Rastreamento.** Cada turno, chamada de modelo e ferramenta gera um span no padrão `gen_ai` do OpenTelemetry (`src/tracing.ts`).

## Modelos da conversa

O médico escolhe o modelo na página. Todos recebem as mesmas instruções, a mesma conversa e as mesmas ferramentas, e devolvem pedaços no mesmo formato. Modelos com janela menor recebem a conversa e a memória cortadas para caber.

| Modelo | Onde roda | Observação |
|---|---|---|
| Gemini 4 Hydrogen | Vertex AI | padrão, uso diário, busca na web nativa |
| Gemini 4 Argon | Vertex AI | análise e código |
| Gemini 4 Carbon | Vertex AI | o mais forte da família |
| Claude Opus 5.5 e Sonnet 5.5 | API da Anthropic pelo AI Gateway | a chave fica guardada no gateway |
| Gemma 4 26B | Vertex AI, modelo aberto gerenciado | janela de 262 mil tokens |
| DeepSeek V4.1 Flash, GLM-5.3, Inkling 2 Small | Workers AI | chamada de ferramentas no formato da Cloudflare |

```mermaid
flowchart TD
  escolha[Modelo escolhido na página] --> janela[Corta instruções e conversa<br/>para a janela do modelo]
  janela --> prov{Provedor}
  prov -->|gemini| g[src/gemini.ts<br/>Vertex AI]
  prov -->|claude| c[src/claude.ts<br/>AI Gateway]
  prov -->|workersai| w[binding AI]
  prov -->|vertexaberto| v[Vertex, API compatível com OpenAI]
  g --> laco[Laço de ferramentas<br/>até 8 passos]
  c --> laco
  w --> laco
  v --> laco
  laco --> pedacos[Pedaços: texto, ferramenta em uso, fontes]
```

## Ferramentas do DoctorAgent

As ferramentas ficam em `src/ferramentas.ts`. São as mesmas para todos os modelos e também para quem chega de fora pelo [StageMCP](https://github.com/myselfgus/StageMCP).

| Grupo | Ferramenta | O que faz |
|---|---|---|
| Pacientes | `pacientes` | busca no cadastro, com a situação de cada um |
| | `cadastro` | lê e grava a ficha (nome, documento, contato, endereço) no Usager |
| | `pasta_paciente` | lê e escreve na pasta `patients/{slug}/`, incluindo as notas do `MEMORY.md` |
| | `arquivos_paciente` | lista, traz, move e recebe arquivos em `arquivos/<tipo>/`; gera link de envio válido por 30 minutos |
| Agenda | `agenda` | horários e pagamentos de todos os pacientes |
| | `agenda_alterar` | cria, remarca, confirma e cancela horário; cria a sala e manda o convite |
| | `pagamento` | link de pagamento, conferência e baixa |
| Consulta | `ambiance` | consultas do dia e gravações no Ambiance |
| | `liberar_consulta` | o paciente entra e a gravação começa |
| | `encerrar_consulta` | a gravação segue para a transcrição |
| | `transcricao` | transcrições do WTM |
| | `documentacao` | nota e documentos da consulta do WSM |
| | `painel_linguistico` | painel ASL, VDLP e GEM e a leitura do caso, do Semiolex |
| Agentes | `patient_agent` | manda um pedido ao PatientAgent do paciente e espera a resposta |
| | `cliente_agent` | lê a conversa do paciente na página dele e fala com o ClienteAgent |
| Memória | `minha_memoria` | memória do próprio agente |
| | `memoria_paciente` | memórias do paciente em todos os serviços |
| | `memoria_central` | grafo de fatos do paciente: consultar, ver, registrar |
| Documentos | `prescrever` | receitas, atestados, pedidos de exame, encaminhamentos, relatórios e laudos assinados, pelo Apotheca |
| | `lcc` | CID, medicamentos, posologia, interações, normas e protocolos |
| Arquivos | `bucket` | lista e lê arquivos do wai-bucket; converte PDF, Word, planilha e imagem em texto |
| | `busca_bucket` | busca por significado no conteúdo do bucket |
| Mídia | `gerar_imagem` | gera uma imagem e mostra na conversa |
| | `wmm` | fala, vídeo, apresentação, diagrama e documento |
| Dia | `briefing` | lê, lista e guarda o briefing e o encerramento do dia |
| Geral | `pagina_web` | abre uma página pública num navegador e devolve o texto |
| | `modelos` | lista e testa os modelos da conversa |
| | `worker_rpc` | chama uma função pública de outro serviço quando nenhuma ferramenta cobre o pedido |

Regras que valem para todas: o resultado que volta ao modelo é cortado em 120 mil caracteres; erro de ferramenta volta como texto para o modelo decidir o que fazer; nenhuma ferramenta apaga de vez, o que sai de uma pasta vai para `.trash/`.

## Memória

Há três camadas, cada uma com um papel diferente.

```mermaid
flowchart TB
  subgraph curto[Dentro do DoctorAgent]
    conv[Conversa atual, inteira]
    resumos[Resumos das outras conversas]
    arqs[Texto dos arquivos enviados]
  end
  subgraph longo[Agent Memory]
    minha[dr-doctor<br/>memória do agente]
    outras[wsk-patients · wtm · wsm-patients<br/>wls-patients · dr-clientes<br/>memória de cada paciente por serviço]
  end
  subgraph central[Memória central do paciente]
    grafo[patients/slug/.agents/grafo.json<br/>fonte da verdade]
    vec[Vectorize pacientes-grafo<br/>índice derivado]
    grafo --> vec
  end
  curto --> instrucoes[Instruções de cada resposta]
  minha --> instrucoes
  outras -->|memoria_paciente| instrucoes
  central -->|memoria_central| instrucoes
```

**Memória central.** Cada paciente tem um grafo de conhecimento num arquivo só, legível e portátil. Ele guarda **nós** (pessoa, lugar, organização, evento, documento, tema, objetivo, atividade, item), **fatos** que ligam os nós e **episódios**, que são o que alimentou o grafo (conversa, registro do médico, consulta, documento).

Um fato que deixa de valer não é apagado. Ele recebe a data em que deixou de valer e o fato novo aponta para ele. Assim dá para responder tanto "o que vale hoje" quanto "o que mudou e quando".

```mermaid
stateDiagram-v2
  [*] --> Vigente: registrar (texto ou arquivo)
  Vigente --> Encerrado: fato novo o substitui
  Encerrado --> [*]: continua no arquivo, com até e encerrado
  Vigente --> Vigente: consultar e ver
```

O índice no Vectorize é derivado do arquivo e pode ser refeito a qualquer momento. A consulta combina busca por significado, palavras e vizinhos no grafo.

## A consulta, pelo agente

Liberar e encerrar uma consulta são ferramentas do agente, sem botão próprio. O DoctorAgent fala com o AmbiAgent do [Ambiance](https://github.com/myselfgus/StageAmbiance) pelo protocolo A2A (versão 0.3, JSON-RPC 2.0). Se o A2A falhar por transporte, o pedido cai no RPC direto. Os dois caminhos chegam ao mesmo comando, que pode ser repetido sem efeito duplicado.

```mermaid
sequenceDiagram
  participant D as DoctorAgent
  participant R as AmbianceRPC
  participant A as AmbiAgent
  D->>R: a2a (parte data: acao, consultaId, pacienteId)
  alt A2A respondeu
    R->>A: comando liberar ou encerrar
    A-->>D: tarefa concluída e estado da consulta
  else erro de transporte
    D->>R: liberarConsulta ou encerrarConsulta (RPC)
    R->>A: mesmo comando
    A-->>D: estado da consulta
  end
```

Erro de regra (consulta que não existe, por exemplo) não aciona o segundo caminho: volta ao modelo como está.

## Receitas e documentos assinados

O pedido sai como o médico disse. O [Apotheca](https://github.com/myselfgus/apotheca) completa apresentação, posologia, quantidade e dados do cadastro, confere pelas regras e, antes de emitir, pede o ok do DoctorAgent. O ok só é dado a pedidos deste médico; os que saíram desta página precisam estar registrados aqui.

```mermaid
sequenceDiagram
  participant M as Médico
  participant D as DoctorAgent
  participant P as Apotheca (PrescriberAgent)
  M->>D: "faz a receita de ..."
  D->>D: registra o pedido (chave, paciente)
  D->>P: prescrever(pedido, slug)
  P->>P: monta e confere os documentos
  P->>D: conferirPrescricao(documentos)
  D->>D: confere médico e chave, guarda a conferência
  D-->>P: ok
  P-->>D: documentos com link e código de acesso
  D-->>M: resultado, ou exatamente o que falta
```

## A página

A página é servida pelo próprio worker. No computador (1080 px ou mais) ela tem três áreas abaixo de um topo de ícones; no celular, a conversa ocupa a tela e as outras áreas viram painéis.

```mermaid
flowchart LR
  subgraph topo[Topo]
    t1[Arquivos] --- t2[Conversas] --- t3[Nova conversa] --- t4[Perfil]
  end
  subgraph esq[Coluna do paciente]
    busca[Busca · hoje · 7 dias · todos]
    abas[Arquivos · Receitas · Recibos · Ficha]
  end
  subgraph meio[Conversa]
    entrada[Tela de entrada]
    msgs[Mensagens e caixa de texto]
  end
  subgraph dir[Lado direito]
    ag[Agenda: agora, mês, dia, pagamentos]
    am[Ambiance ao lado da conversa]
  end
  esq -->|paciente aberto vai com cada mensagem| meio
  dir -->|Abrir consulta| am
```

- **Coluna do paciente.** Ao abrir um paciente, a conversa passa a falar dele. A aba Arquivos organiza por consulta (transcrição, nota, atestado, documentos, áudio) e por tipo. A Ficha grava no Usager; o CPF já gravado não muda por aqui.
- **Agenda.** Horário de agora, mês com pontos, lista do dia com a linha de agora e pagamentos (recebido no mês e pendentes). "Marcar horário" abre uma janela pequena que grava na Agenda, a mesma criação que o agente faz por ferramenta.
- **Sala.** Um horário que começou e não foi usado pode ter a sala fechada (e reaberta). A sala fixa do paciente continua existindo para os próximos horários.
- **Ambiance.** Abre ao lado da conversa no mesmo endereço, e o paciente da consulta abre na coluna. No Chrome e no Edge pode flutuar numa janela por cima de tudo.
- **Perfil.** Memória do agente (com opção de apagar um item), briefings e encerramentos, conexões ligadas e ferramentas disponíveis.

As duas bordas internas se arrastam para mudar a largura das áreas.

## Tela de entrada

Ao abrir uma conversa nova, a página mostra até quatro cartões sobre o dia. O worker junta o estado (horários de hoje, briefing gravado, transcrições do dia, gravações paradas, conversas dos pacientes de hoje) e monta os cartões candidatos. Um modelo rápido no Workers AI decide, numa chamada só, quais aparecem, com que título, detalhe, importância e cor, além da frase de abertura e das sugestões. Os botões de cada cartão continuam definidos pelo código.

```mermaid
flowchart LR
  estado[Estado do dia] --> cand[Cartões candidatos]
  cand --> hash{Mesma entrada<br/>já curada?}
  hash -->|sim| guardado[Resposta guardada no DoctorAgent]
  hash -->|não| modelo[Curadoria no Workers AI]
  modelo -->|ok em até 15 s| guardado
  modelo -->|falha ou JSON inválido| fixo[Ordem fixa e textos padrão]
  guardado --> tela[Tela de entrada]
  fixo --> tela
```

A resposta é guardada pelo resumo (SHA-256) da entrada, com o horário arredondado em meia hora, para a mesma situação não chamar o modelo de novo.

## Conversar com o agente do paciente

Cada paciente tem um PatientAgent no [WSK](https://github.com/myselfgus/WorkerPatientAgent). O médico pode falar com ele aqui, na mesma conversa que ele tem lá. O worker repassa `/area/agente/<slug>` direto ao Durable Object do paciente, e a página usa o cliente do Agents SDK: histórico ao conectar, resposta em pedaços, parar, aprovação de ferramenta e retomada depois de queda.

Na página isso aparece na aba Agentes do painel Conversas e numa janela flutuante, para falar com um segundo PatientAgent sem sair da conversa atual. Um anexo enviado ali vai para a pasta do paciente.

## Arquivos

```
wai-bucket
├── patients/{slug}/
│   ├── MEMORY.md                    notas do paciente
│   ├── .agents/grafo.json           memória central
│   ├── AAAA-MM-DD_n/                uma pasta por consulta (transcrição, nota, documentos, áudio)
│   ├── arquivos/<tipo>/             receitas, exames, atestados, recibos, outros, enviados
│   └── .trash/                      o que saiu da pasta
└── medico/
    ├── uploads/AAAA-MM-DD/          o que o médico enviou na conversa
    ├── briefings/AAAA-MM-DD.md      briefing da manhã
    └── encerramentos/AAAA-MM-DD.md  encerramento do dia
```

**Envio de fora.** `arquivos_paciente` com `acao=receber` devolve um endereço assinado (HMAC-SHA256), válido por 30 minutos, que aceita um único `PUT` de até 100 MB. Quem grava o arquivo é o PatientAgent do paciente, dono da pasta `arquivos/`.

## Pontos de acesso

### Página

| Rota | O que faz |
|---|---|
| `GET /` | leva a `/area` (com sessão) ou a `/entrar` |
| `/entrar*`, `POST /sair` | repassadas ao UAE |
| `GET /area` | a página |
| `POST /area/mensagem` | mensagem do médico; resposta em SSE |
| `POST /area/parar` | para a resposta em andamento |
| `GET /area/conversas`, `/area/dados` | conversas e mensagens |
| `GET /area/inicio` | cartões da tela de entrada |
| `/area/modelos`, `/area/modelo` | lista e escolha do modelo |
| `GET /area/ferramentas`, `/area/conexoes` | o que o agente alcança |
| `/area/memorias`, `/area/memoria` | memória do agente |
| `GET /area/pacientes` | pacientes da coluna |
| `GET /area/bucket`, `/area/arquivo`, `/area/imagem` | pastas e arquivos do bucket |
| `/area/agenda*`, `/area/ficha*` | agenda, marcar horário e ficha |
| `/area/ambiance*` | Ambiance ao lado da conversa |
| `/area/agente/<slug>*` | conversa com o PatientAgent |
| `PUT /envio/<token>` | envio assinado de um arquivo para a pasta do paciente |
| `GET /health` | verificação de funcionamento |

### RPC para outros workers (`DoctorRPC`)

| Método | Quem usa | O que devolve |
|---|---|---|
| `conversas()`, `conversa(limite)` | StageMCP | conversas da página do médico |
| `ferramentas()` | StageMCP | nome, descrição e parâmetros de cada ferramenta |
| `ferramenta(nome, args)` | StageMCP, Ambiance | executa uma ferramenta do DoctorAgent sem passar pelo modelo |
| `conferirPrescricao(c)` | Apotheca | o ok do DoctorAgent antes de emitir |
| `guardarBriefing(dia, texto, assunto, pasta)` | StageMCP | grava o briefing ou o encerramento do dia |

`ferramentas()` e `ferramenta()` existem para que outro modelo, por exemplo um assistente conectado pelo StageMCP, use exatamente as mesmas ferramentas, com o mesmo código, as mesmas ligações e as mesmas regras.

## Ligações com a plataforma

| Serviço | O que o Praticien pede a ele |
|---|---|
| [UAE](https://github.com/myselfgus/UsersAccessEntrance) | entrada e sessão do médico |
| [Agenda](https://github.com/myselfgus/StageSchedular) | horários, pagamentos, salas e convites |
| [Usager](https://github.com/myselfgus/StageUsager) | cadastro e conversa do paciente na página dele (ClienteAgent) |
| [Teleconsulta](https://github.com/myselfgus/StageRTT) | salas de teleconsulta |
| [Ambiance](https://github.com/myselfgus/StageAmbiance) | liberar e encerrar consulta (A2A), consultas e gravações |
| [WTM](https://github.com/myselfgus/WorkerTranscribeMeeting) | transcrições |
| [WSM](https://github.com/myselfgus/WorkerScribeMeetings) | nota e documentos da consulta |
| [Semiolex](https://github.com/myselfgus/StageSemiolex) | painel linguístico e leitura do caso |
| [WSK](https://github.com/myselfgus/WorkerPatientAgent) | PatientAgent de cada paciente e a pasta `arquivos/` |
| [WMM](https://github.com/myselfgus/WorkerMultimodalMedia) | imagem, fala, vídeo, apresentação, diagrama e documento |
| [LCC](https://github.com/myselfgus/LinguisticClinicalCorpus) | terminologia oficial: CID, medicamentos, posologia, interações |
| [Apotheca](https://github.com/myselfgus/apotheca) | receitas e documentos assinados |
| [TNT](https://github.com/myselfgus/TrainingNewTrainees) | agentes da fábrica associados a este worker |

Quem chama o Praticien: o [StageMCP](https://github.com/myselfgus/StageMCP) (ferramentas `doctor_*`), o Ambiance (leituras do consultório para o AmbiAgent) e o Apotheca (conferência antes de emitir).

## Segurança e privacidade

- **Entrada.** Toda rota `/area*` confere a sessão no UAE a cada pedido. Sem sessão, a página leva a `/entrar` e as rotas de dados respondem 401.
- **Dados de terceiros, somente leitura.** Os bancos da Agenda e do Usager são lidos direto, mas toda escrita passa pelo serviço dono.
- **Nada é apagado de vez.** O que sai de uma pasta vai para `.trash/`; uma conversa apagada continua guardada, marcada como apagada.
- **Caminhos.** Chaves do bucket e slugs de paciente são validados (sem `..`, sem barra inicial, tamanho limitado).
- **Envio assinado.** O link de envio é de uso único, expira em 30 minutos e é recusado se o segredo não estiver configurado.
- **Páginas de fora.** `pagina_web` só abre endereços `http(s)` públicos; `localhost`, IP privado, IPv6 literal e domínio interno são recusados.
- **Prescrição.** O ok do DoctorAgent só vale para o médico configurado e para pedidos registrados.
- **Indexação.** `robots.txt` bloqueia todos os buscadores.

Este repositório não contém dados de pacientes. Nomes e exemplos em testes são fictícios.

## Identidade visual

O Praticien usa a cor **esmeralda** (`#47745f`), contraparte do índigo da página do paciente, com a mesma luminosidade. O sistema de componentes é o SettlerUI (`src/settlerui.css`), com as fontes DM Serif Display, Urbanist, Nunito Sans e Roboto Mono. Os arquivos da marca ficam em `docs/marca/`.

<p align="center"><img src="docs/marca/praticien.svg" alt="Símbolo do Praticien" width="72"></p>

## Tecnologia

| Camada | Escolha |
|---|---|
| Execução | Cloudflare Workers, TypeScript |
| Agente | Agents SDK (`agents`), Durable Object com SQLite |
| Modelos | Vertex AI (Gemini, Gemma), Anthropic pelo AI Gateway, Workers AI |
| Dados | R2, D1 (leitura), Agent Memory, Vectorize, AI Search |
| Navegador | Browser Rendering (`@cloudflare/puppeteer`) |
| Página | HTML, CSS e JavaScript servidos pelo worker, sem framework; animações com GSAP |
| Observabilidade | logs e traces da Cloudflare, spans `gen_ai` |

Para conferir o projeto: `npm run check` roda a checagem de tipos, os testes e um `wrangler deploy --dry-run`.

## Estrutura do repositório

```
src/
  index.ts          rotas, DoctorRPC e sessão
  agent.ts          DoctorAgent: conversar, memória, conferência do Apotheca
  conversa.ts       conversas, mensagens e arquivos no SQLite
  ferramentas.ts    ferramentas do agente
  modelos.ts        modelos e laço de ferramentas por provedor
  gemini.ts         Vertex AI (Gemini)
  claude.ts         Anthropic pelo AI Gateway
  grafo.ts          memória central do paciente
  pasta.ts          pasta do paciente no wai-bucket
  arquivos.ts       leitura de arquivos enviados
  envio.ts          link assinado de envio
  agenda.ts         leitura de horários e pagamentos
  agendarotas.ts    rotas de agenda e ficha
  ambiance-a2a.ts   A2A com o AmbiAgent
  ambiancerotas.ts  Ambiance dentro da página
  agentes.ts        conversa com o PatientAgent na página
  agenterotas.ts    repasse ao Durable Object do paciente
  inicio.ts         tela de entrada e curadoria
  web.ts            Browser Rendering
  tracing.ts        spans de agente
  uae.ts            entrada pelo UAE
  app.ts, mesa.ts, janelas.ts, coluna.ts, ficha.ts, marcar.ts, sala.ts
                    a página: conversa, três áreas, janelas, coluna, ficha, marcar horário, sala
  settler.ts, *.css design system e estilos
test/               testes
docs/marca/         identidade visual
```

## Testes

`npm test` roda os testes com o executor nativo do Node. Eles cobrem a agenda, o A2A com o Ambiance e a ferramenta de consulta, a leitura de arquivos, a coluna do paciente, as conversas, o envio assinado, as novas tentativas do modelo, o grafo de memória, a pasta do paciente e o fechamento de sala. As regras ficam em funções puras, sem rede, para serem testadas direto.

## Autoria

Criado e mantido por **Gustavo Mendes e Silva** (IREAJE). Contato: doctor@drgustavomendes.com.

<p align="center"><img src="docs/marca/praticien.svg" alt="" width="28"><br><sub>Praticien</sub></p>
