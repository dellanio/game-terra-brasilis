# Terra Brasilis (Guerra dos Estados)

Jogo de estratégia **4X por turnos em mapa hexagonal 3D** ambientado no Brasil, desenvolvido com **TypeScript estrito**, **Three.js (WebGL 2)**, **Preact** e **Vite**, com núcleo de regras 100% puro e determinístico compartilhado entre o cliente no navegador e o servidor de borda (**Cloudflare Workers + Durable Objects**).

- **27 Tribos Brasileiras** (todos os 26 estados + Distrito Federal), cada uma com bônus próprio, unidade única, construção única, festa regional, falas regionais e herói histórico.
- **6 Biomas Brasileiros ativos** (Amazônia, Mata Atlântica, Cerrado, Caatinga, Pantanal e Pampa — mais 5 biomas da expansão América do Sul prontos em dados desativados).
- **6 Eras e 36 Tecnologias**, 7 Maravilhas Nacionais, distritos com bônus de adjacência, fortificações níveis 1–4, suprimento militar, ciclos econômicos, fenômenos naturais sazonais e vassalagem.
- **Cultura Brasileira**: 8 Encantados do folclore, Vitória Guardião (Floresta em Pé), 27 Festas Regionais, 20 receitas de Cozinha Regional, 4 modos de Jeitinho Brasileiro, rivalidades históricas, Gazeta da Terra Brasilis + cordel de 4 estrofes e replay acelerado exportável.
- **Campanha Histórica**: 10 capítulos históricos (com tutorial guiado no Capítulo 1), 3 estrelas por capítulo (30★), fichas históricas e 10 variantes liberáveis *“E se?”*.
- **Online e Social**: Guerra dos Estados por temporada (placar ponderado por `pontos / √jogadores`), Desafio do Dia (semente diária UTC de 30 turnos com grade hexagonal compartilhável), Partida por Link e modo Assíncrono.
- **Acabamento e Acessibilidade**: PWA offline, salvamento local em IndexedDB, Configurações (áudio, qualidade gráfica, velocidade de animação e 4 modos de daltonismo/alto contraste), atalhos completos de teclado e **Enciclopédia Terra Brasilis** gerada a partir dos dados.

---

## Como Rodar Localmente

Requisitos: **Node.js 20+** e **npm 10+**.

```bash
npm install
npm run dev
```

Outros comandos disponíveis (todos sem passos manuais):

| Comando | Descrição |
| :--- | :--- |
| `npm run dev` | Inicia o servidor de desenvolvimento Vite com HMR |
| `npm test` | Executa toda a suíte Vitest (M0 a M8 — regras, IA, campanha, online, save/replay) |
| `npm run build` | Valida TypeScript (`tsc --noEmit`), gera build de produção e verifica os orçamentos de tamanho |
| `npm run smoke` | Abre o jogo em Chromium real via Playwright (desktop + mobile) e valida FPS e 0 erros no console |
| `npm run balance` | Executa simulação headless de 500 partidas IA vs IA e verifica equilíbrio entre as 27 tribos |
| `npx tsc -p server/tsconfig.json --noEmit` | Valida tipagem do backend de borda em `server/` |

---

## Estrutura do Projeto

```text
├── index.html                  # Entrada web, tela de carregamento e filtros SVG de daltonismo
├── public/
│   ├── assets/manifest.json    # Manifesto de modelos 3D (.glb) e fallback procedural
│   ├── fonts/                  # Tipografia embarcada (CC0)
│   ├── manifest.webmanifest    # Manifesto PWA
│   └── sw.js                   # Service Worker para execução offline
├── src/
│   ├── core/                   # Núcleo de regras 100% puro (zero dependências de DOM/Three.js)
│   │   ├── types.ts            # Tipos de estado, comandos, eventos e definições de dados
│   │   ├── hex.ts              # Geometria axial, distância, anéis e A* com Zona de Controle
│   │   ├── dataLoader.ts       # Carregamento e validação de integridade de todos os JSONs
│   │   ├── mapGen.ts           # Geração procedural + Mapa Histórico do Brasil
│   │   ├── combat.ts           # Prévia/resolução de combate, flanqueamento, defesa, heróis
│   │   ├── engine.ts           # Estado imutável + applyCommand(state, cmd, data) + vitórias
│   │   ├── ai.ts               # IA por pontuação de ações respeitando névoa de guerra
│   │   ├── campaign.ts         # Objetivos, estrelas, eventos datados e tutorial guiado
│   │   ├── chronicle.ts        # Manchete da Gazeta da Terra Brasilis + Cordel de 4 estrofes
│   │   ├── daily.ts            # Desafio do Dia determinístico, grade hexagonal e placar ponderado
│   │   └── save.ts             # Serialização determinística e verificação de replay
│   ├── data/                   # TODO conteúdo balanceável do jogo em JSON puro
│   │   ├── biomes.json         # 6 biomas ativos + 5 da expansão América do Sul (enabled: false)
│   │   ├── resources.json      # Recursos básicos, de luxo e estratégicos
│   │   ├── tribes.json         # 27 estados + DF
│   │   ├── units.json          # 35 unidades genéricas + 27 unidades únicas
│   │   ├── heroes.json         # 27 heróis históricos
│   │   ├── techs.json          # 36 tecnologias (6 eras × 3 ramos)
│   │   ├── buildings.json      # 54 construções, fortificações e obras únicas
│   │   ├── districts.json      # 6 distritos com regras de adjacência
│   │   ├── wonders.json        # 7 Maravilhas Nacionais
│   │   ├── promotions.json     # Promoções militares
│   │   ├── enchanted.json      # 8 Encantados do folclore brasileiro
│   │   ├── festivals.json      # 27 Festas Regionais
│   │   ├── recipes.json        # 20 Receitas de Cozinha Regional
│   │   ├── scenarios.json      # Modos padrão, épico e Mapa Histórico do Brasil
│   │   ├── campaign.json       # 10 capítulos históricos + 10 variantes "E se?"
│   │   └── strings.pt-BR.json  # Catálogo de textos em português do Brasil pronto para tradução
│   ├── render/                 # Three.js WebGL 2 (InstancedMesh, water shader, câmera, minimapa)
│   ├── audio/                  # Web Audio API (trilha dinâmica por região, SFX e legendas)
│   ├── storage/                # IndexedDB (salvamentos), progresso de campanha e opções
│   ├── services/               # Camada desacoplada Online (local/mock padrão + HTTP remoto)
│   └── ui/                     # Interface Preact (HUD, painéis, Enciclopédia, Opções, Online, Replay)
├── server/                     # Backend Cloudflare Workers + Durable Objects usando src/core
├── scripts/                    # Automação: balance-sim.mjs, check-size.mjs, smoke.mjs
├── tests/                      # Testes automatizados Vitest (core-m0.test.ts até core-m8.test.ts)
└── docs/                       # Documentação viva do projeto
    ├── progresso.md            # Histórico e métricas medidas de M0 a M8
    ├── decisoes.md             # Registro de decisões técnicas e de design (D01–D14)
    ├── assets.md               # Inventário completo de modelos 3D e orçamentos de triângulos
    ├── audio.md                # Trilhas regionais, SFX e roteiro de vozes das 27 tribos
    ├── balanceamento.md        # Relatório da simulação de 500 partidas IA vs IA
    └── deploy.md               # Guia de deploy do backend de borda e variáveis de ambiente
```

---

## Como Adicionar Conteúdo Editando Apenas Arquivos JSON

Todo o conteúdo do jogo é carregado e validado em tempo de inicialização por `src/core/dataLoader.ts` e automaticamente refletido na interface, na IA e na **Enciclopédia Terra Brasilis**. Nenhuma recompilação de regras é necessária para expandir o conteúdo abaixo.

### 1. Adicionar uma Nova Tribo

1. Cadastre a unidade única em `src/data/units.json`, a construção única em `src/data/buildings.json`, a festa em `src/data/festivals.json` e o herói em `src/data/heroes.json` (com `"tribeId": "<id_da_tribo>"`).
2. Adicione a nova entrada ao array de `src/data/tribes.json`:

```json
{
  "id": "uruguai_exp",
  "code": "UY",
  "name": "Banda Oriental",
  "region": "sul",
  "capitalName": "Montevidéu",
  "cityNames": ["Montevidéu", "Colônia", "Salto", "Paysandú"],
  "primaryColor": "#1d5fa7",
  "secondaryColor": "#f4c430",
  "emblem": "sol_sul",
  "primaryBiome": "pampa",
  "mvp": false,
  "heroId": "heroi_artigas",
  "uniqueUnitId": "blandengue_uy",
  "uniqueBuildingId": "estancia_platina",
  "festivalId": "festa_candombe",
  "bonus": {
    "kind": "cavalry_strength",
    "value": 0.15,
    "description": "Cavalaria ganha +15% de força em terreno aberto."
  },
  "rivalTribeIds": ["rio_grande_do_sul"],
  "voiceLines": [
    "Pelos campos do Prata!",
    "Nossa cavalaria guarda a fronteira!",
    "Avante pelas coxilhas do sul!"
  ],
  "historicalCapitalNorm": { "x": 0.44, "y": 0.94 }
}
```

### 2. Adicionar uma Nova Unidade

Adicione um objeto ao array de `src/data/units.json` (se for genérica, omita `uniqueToTribe`):

```json
{
  "id": "lanceiro_fluvial",
  "name": "Lanceiro Fluvial",
  "unitClass": "infantaria",
  "era": 2,
  "cost": 45,
  "upkeep": 1,
  "maxHp": 100,
  "strength": 19,
  "rangedStrength": 0,
  "range": 0,
  "movement": 2,
  "vision": 2,
  "ignoresRiverPenalty": true,
  "requiredTech": "navegacao_fluvial",
  "upgradesTo": "fuzileiro",
  "assetId": "unit_lanceiro_fluvial",
  "description": "Infantaria treinada para combater e cruzar rios sem penalidade."
}
```

*(Opcional: adicione `"unit_lanceiro_fluvial"` em `public/assets/manifest.json` para associar um modelo `.glb` customizado; sem entrada, o renderizador usa automaticamente uma miniatura procedural da classe `infantaria`.)*

### 3. Adicionar uma Nova Tecnologia

Adicione um objeto ao array de `src/data/techs.json`:

```json
{
  "id": "cartografia_colonial",
  "name": "Cartografia Colonial",
  "era": 2,
  "branch": "infraestrutura",
  "cost": 75,
  "prerequisites": ["navegacao_fluvial"],
  "impulseId": "explorar_15_hex",
  "impulseDescription": "Explorar 15 hexágonos do mapa (-40% custo).",
  "affinityBiomes": ["mata_atlantica", "amazonia"],
  "unlocks": ["lanceiro_fluvial"],
  "effectDescription": "Aumenta em +1 a visão de unidades navais e batedores."
}
```

### 4. Adicionar um Novo Encantado

Adicione um objeto ao array de `src/data/enchanted.json`:

```json
{
  "id": "mae_do_ouro",
  "name": "Mãe-do-Ouro",
  "biomes": ["mata_atlantica", "cerrado"],
  "isBoss": false,
  "maxHp": 90,
  "strength": 16,
  "assetId": "enc_mae_do_ouro",
  "mechanicDescription": "Espírito luminoso que revela jazidas ocultas; pacto garante +4 Ouro por turno.",
  "folkloreNote": "Narrativa tradicional das regiões mineradoras sobre a guardiã das veias de ouro."
}
```

### 5. Adicionar um Novo Cenário (ou Capítulo)

Adicione um objeto a `src/data/scenarios.json` (para modos livres) ou `src/data/campaign.json` (para capítulos históricos):

```json
{
  "id": "cenario_ciclo_ouro",
  "name": "Corrida do Ouro em Minas",
  "kind": "padrao",
  "description": "Disputa rápida de 60 turnos pelo controle das serras mineradoras.",
  "mapWidth": 20,
  "mapHeight": 18,
  "maxTurns": 60,
  "maxEra": 4,
  "playerCount": 6,
  "fixedTribeIds": ["minas_gerais", "sao_paulo", "rio_de_janeiro", "bahia", "goias", "espirito_santo"],
  "victoryTypes": ["dominacao", "economica", "pontuacao"],
  "objectives": [
    {
      "id": "ouro_500",
      "description": "Acumular 500 de ouro nos cofres",
      "primary": true,
      "kind": "accumulate_gold",
      "targetCount": 500
    }
  ]
}
```

Após editar qualquer JSON, rode `npm test` para validar automaticamente integridade referencial, schema e regras.

---

## Documentação Adicional

- [Progresso por Marco (M0–M8)](docs/progresso.md)
- [Decisões Técnicas e de Design](docs/decisoes.md)
- [Catálogo de Assets 3D e Orçamento de Triângulos](docs/assets.md)
- [Especificação de Áudio e Roteiro das 27 Vozes](docs/audio.md)
- [Relatório de Balanceamento (500 Partidas)](docs/balanceamento.md)
- [Guia de Deploy do Backend de Borda](docs/deploy.md)
