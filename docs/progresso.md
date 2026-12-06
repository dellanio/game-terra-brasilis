# Progresso de Desenvolvimento — Terra Brasilis

Registro contínuo de entregas, medições reais e pendências por marco, conforme o roteiro M0–M8.

Projeto: **Terra Brasilis — Guerra dos Estados**

---

## Marco M0 — Núcleo (`m0`) — Concluído

O núcleo determinístico puro (`src/core/`) foi implementado em TypeScript estrito rodando em Node sem dependências de Three.js ou DOM, com PRNG Mulberry32 serializado no estado, grade hexagonal pointy-top com A\* e Dijkstra, tabelas JSON validadas em runtime (incluindo os 5 biomas da expansão América do Sul como `enabled: false`), renderização Three.js WebGL 2 com `InstancedMesh` e shader GLSL de água, UI HTML/CSS com Preact e testes automatizados.

| Métrica (M0) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0`) | 6/6 passaram (677 ms) | 100% |
| Build de produção (`tsc` + `vite`) | 319 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,16 MB / 1,00 MB / 1,16 MB | < 10 MB |
| Primeira tela jogável (desktop) | 409 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~165 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |

---

## Marco M1 — Partida mínima completa (`m1`) — Concluído

A partida mínima completa de Era 1 com 2 tribos (`Amazonas` e `Rio Grande do Sul`) foi entregue de ponta a ponta. A IA tática (`src/core/ai.ts`) opera estritamente pela mesma interface `Command` via `applyCommand`, respeita a névoa de guerra (`player.fog`) sem trapaça de visão e suporta três níveis de dificuldade (`facil`, `normal`, `dificil`) ajustando pesos de decisão e bônus de rendimento. A interface foi expandida com diorama 3D ao vivo atrás da tela de título, tela de configuração de nova partida, ícones SVG nítidos no HUD, minimapa SVG interativo, modal de diplomacia, tooltips de terreno/combate, tela de vitória/derrota completa, persistência local em IndexedDB (`src/storage/saveDb.ts`) com autosave por turno e slots nomeados, manifesto/Service Worker para PWA instalável offline (`manifest.webmanifest` + `sw.js`) e áudio procedural regional com falas legendadas das tribos (`src/audio/AudioManager.ts`).

| Métrica (M1) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0` + `core-m1`) | 10/10 passaram (2,27 s) | 100% |
| Partida completa IA vs IA até vitória | Concluída em 1,28 s (`phase: ended`) | Obrigatório |
| Salvamento e carregamento IndexedDB | Estado JSON idêntico (Node e Chromium) | Exato |
| Build de produção (`tsc` + `vite`) | 363 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,17 MB / 1,00 MB / 1,17 MB | < 10 MB |
| Primeira tela jogável (desktop) | 1.048 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~126 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta aberta | Checar por marco |

---

## Marco M2 — MVP (`m2`) — Concluído

O jogo foi expandido para o MVP jogável completo de 20–30 minutos (`m2_mvp`, 60 turnos): todos os 6 biomas brasileiros ativos (`Amazônia`, `Mata Atlântica`, `Cerrado`, `Caatinga`, `Pantanal` e `Pampa`) com variação sazonal (seca/chuva na Caatinga e alagamento no Pantanal), relevo, rios navegáveis e catálogo completo de recursos básicos, de luxo e estratégicos; as 6 tribos do MVP (`AM`, `PE`, `PI`, `MG`, `MS` e `RS`), cada uma com bônus passivo próprio, unidade única, construção única e herói jogável (`Ajuricaba`, `Frei Caneca`, `Mandu Ladino`, `Tiradentes`, `Antônio João Ribeiro` e `Bento Gonçalves`) com progressão de nível 1–5, habilidade ativa no nível 3 e retorno à capital em 8 turnos; árvore tecnológica das Eras 1 a 3 (18 tecnologias com impulsos de -40% e afinidade de bioma); fortificações níveis 1 e 2 (`Paliçada` e `Muralha de Taipa` com bombardeio de alcance 2); rotas comerciais terrestres e fluviais/marítimas (`Tropa de Mulas` e `Barcaça`) com bloqueio em guerra; melhorias de terreno completas (`roça`, `fazenda`, `curral`, `engenho`, `mina`, `garimpo`, `seringal`, `serraria`, `salina`) renderizadas no mapa 3D; e Povos Livres (`Aldeias Indígenas`, `Quilombos` e `Missões`) com comércio, aliança (visão raio 3, ciência ou guarnição) e combate.

| Métrica (M2) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0` + `core-m1` + `core-m2`) | 15/15 passaram (2,76 s) | 100% |
| Partida completa MVP 6 tribos / 6 IAs até vitória | Concluída em 2,06 s (`phase: ended`) | Obrigatório |
| Build de produção (`tsc` + `vite`) | 311 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,18 MB / 1,00 MB / 1,18 MB | < 10 MB |
| Primeira tela jogável (desktop, 6 tribos / 6 biomas) | 1.089 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~130 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta aberta | Checar por marco |

---

## Marco M3 — Sistemas completos do jogo base (`m3`) — Concluído

Todos os sistemas estruturais do jogo base foram entregues e integrados ao motor determinístico, à IA, ao renderizador 3D e à interface: árvore completa das **6 Eras / 36 tecnologias** com pré-requisitos, afinidade de bioma (-15%) e impulsos (-40%); catálogo completo de unidades e construções das Eras 1 a 6 com cadeias de **promoções de combate** e **modernização** (`UPGRADE_UNIT`); **distritos especializados** com cálculo e exibição de bônus de adjacência (`Centro`, `Engenho`, `Porto`, `Quartel`, `Oficina`, `Liceu`); **fortificações níveis 3 e 4** (`Forte de Pedra` +20 def/120 HP muralha/cura 2× e `Fortaleza Abaluartada` +30 def/160 HP muralha/imunidade sem cerco) + **Forte Isolado** construível no mapa; **7 Maravilhas Nacionais** brasileiras (`Estrada Real`, `Porto de Santos`, `Elevador Lacerda`, `Teatro Amazonas`, `Madeira-Mamoré`, `Usina de Itaipu` e `Plano Piloto`) com unicidade global, efeitos passivos e reembolso de 50% em ouro em disputas perdidas; **vassalagem/anexação** de cidades conquistadas; **diplomacia completa da seção 6** (guerra, paz com trégua bloqueada, fronteiras abertas, acordo comercial +2 ouro/t e aliança defensiva com chamada automática à guerra); **suprimento militar** com `Trem de Suprimentos` (+2 limite e cura adjacente); **monopólios de luxo** (+5 ouro/t); **aviso antecipado de 5 turnos** para viradas de Ciclo Econômico; **fenômenos naturais anunciados com 3 turnos de antecedência** (`seca_caatinga`, `cheia_pantanal`, `cheia_amazonia`, `geada_sul`); **acampamentos de saqueadores** na névoa; **Vitória por Hegemonia Econômica** e cenário **Modo Épico (`m3_epico`, 150 turnos, 6 Eras)**.

| Métrica (M3) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0` a `core-m3`) | 23/23 passaram (3,67 s) | 100% |
| Tecnologias validadas | 36 techs em 6 Eras (6/era) | 36 / 6 Eras |
| Maravilhas Nacionais validadas | 7 maravilhas únicas com reembolso | 7 maravilhas |
| Build de produção (`tsc` + `vite`) | 301 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,19 MB / 1,00 MB / 1,19 MB | < 10 MB |
| Primeira tela jogável (desktop) | 1.187 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~134 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta aberta | Checar por marco |

---

## Marco M4 — Todas as 27 tribos e Mapa Histórico do Brasil (`m4`) — Concluído

Todas as **27 tribos brasileiras** (26 estados + Distrito Federal) foram implementadas e integradas ao núcleo determinístico, aos dados JSON validados e à interface de seleção: 27 bônus passivos exclusivos, 27 unidades únicas (com São Paulo usando **Monção** conforme decisão D08), 27 construções únicas temáticas, 27 heróis históricos jogáveis (níveis 1–5, 27 habilidades ativas de nível 3 e retorno à capital em 8 turnos) e 27 festas regionais cadastradas. Foi construído o **Mapa Histórico do Brasil** artesanal (`mapType: "brasil_historico"`) com silhueta costeira poligonal do Brasil, os 6 biomas em suas faixas geográficas, cadeias de relevo (Serra do Mar, Espinhaço e Serra Geral), 4 grandes bacias hidrográficas navegáveis (`Solimões/Amazonas`, `São Francisco`, `Paraná` e `Paraguai`) e posicionamento geográfico das capitais históricas (`m4_brasil_historico` 30×34 e `m4_brasil_epico_27` 42×46 com todas as 27 tribos simultâneas). A simulação automatizada de **500 partidas IA vs IA** em 12 workers paralelos (`scripts/simulate-balance.ts`) gerou [`docs/balanceamento.md`](balanceamento.md) com **0 alertas**: todas as 27 tribos ficaram dentro da faixa de 1% a 12% de participação global (mínimo 1,20% e máximo 9,20%).

| Métrica (M4) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0` a `core-m4`) | 27/27 passaram (3,27 s) | 100% |
| Tribos / Heróis / Unidades / Construções / Festas | 27 / 27 / 27 únicas / 27 únicas / 27 | 27 estados + DF |
| Simulação de balanceamento (`docs/balanceamento.md`) | 500 partidas IA vs IA (179,50 s, 12 workers) | 500 partidas |
| Taxa global de vitória por tribo (mín. – máx.) | 1,20% (MG/CE) – 9,20% (MS) · 0 alertas | 1,0% – 12,0% |
| Build de produção (`tsc` + `vite`) | 364 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,20 MB / 1,00 MB / 1,20 MB | < 10 MB |
| Primeira tela jogável (desktop, Mapa Histórico do Brasil) | 1.132 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~165 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta aberta | Checar por marco |

---

## Marco M5 — Inovações culturais offline da Seção 13 (`m5`) — Concluído

Todas as inovações culturais offline da Seção 13 do GDD foram entregues no núcleo puro (`src/core/`), nos arquivos de dados JSON validados, no renderizador 3D, no áudio e na interface:
- **8 Encantados do folclore brasileiro** (`src/data/enchanted.json`, com notas folclóricas respeitosas): `Curupira` (desorienta desmatadores / pacto +25% defesa em florestas), `Saci-Pererê` (furto e atraso / captura na peneira como espião revelando mapa e rendendo +5 ouro/t), `Iara` (imobiliza navios / pacto defensivo naval), `Boitatá` (protege campos contra queimada e desmatamento / pacto protetor), `Mapinguari` (chefe lendário protegendo recurso raro com grande recompensa), `Boto Cor-de-Rosa` (pacto fluvial / conversão em rios), `Cuca` (evento noturno global a cada 18 turnos ameaçando cidades sem guarnição) e `Caipora` (tributo dobrando rendimento de caça), com modelos 3D estilizados distintos em `EntityRenderer.ts`.
- **Vitória Guardião (Floresta em Pé)**: comando `DEFOREST` (+20 produção imediata com reação do Curupira/Boitatá) e rota alternativa de preservação a partir da Era 3 (≥ 5 hexágonos de floresta nativa intactos, ≥ 60% preservado, liderança nacional em preservação e meta de ouro por 3 turnos seguidos).
- **Festas Regionais** (`START_FESTIVAL`): todas as 27 festas estaduais invocáveis na cidade (1× por Era) com luzes e bandeirinhas 3D, SFX dedicado, atração populacional de cidades vizinhas, +ouro e +estabilidade.
- **Cozinha Regional Brasileira** (`src/data/recipes.json`): **20 receitas típicas** combinando pares de recursos disponíveis no território ou em rotas comerciais (`COOK_RECIPE`), com descoberta por experimentação e efeitos ativos por 6 turnos (cura em floresta, força de cavalaria, crescimento, ouro de portos/rotas, ciência, produção, defesa, movimento e estabilidade).
- **Jeitinho Brasileiro** (`USE_JEITINHO`): recarga por Era e por feitos (batalhas, conquistas, pactos, receitas e festas) com os 4 modos: mover após atacar, concluir obra na hora, atravessar fronteiras fechadas e desfazer a última jogada com preservação do histórico determinístico.
- **Rivalidades Históricas e Narração Esportiva**: 2× XP simétrico entre rivais estaduais e transmissão ao vivo estilo locutor de futebol em batalhas decisivas, capturas de capitais, festas e encontros com Encantados.
- **Primeira Página de Jornal + Cordel de 4 Estrofes + Replay Exportável** (`src/core/chronicle.ts`, `src/ui/ReplayModal.tsx`): tela de fim de partida exibindo a edição especial da **Gazeta da Terra Brasilis** e um folheto de cordel rimado de 4 estrofes gerado dos eventos reais da partida, além de replay acelerado em Canvas com exportação de vídeo `.webm` e replay determinístico `.json` (`exportReplayPayload` / `replayFromPayload`).

| Métrica (M5) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0` a `core-m5`) | 33/33 passaram (6,87 s) | 100% |
| Encantados / Receitas Regionais / Festas | 8 / 20 / 27 | 8 / ~20 / 27 |
| Replay determinístico (`replayFromPayload`) | 100% estado final idêntico (`rngState`, pontos, ouro, cidades, unidades) | Exato |
| Build de produção (`tsc` + `vite`) | 390 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,22 MB / 1,00 MB / 1,22 MB | < 10 MB |
| Primeira tela jogável (desktop) | 1.323 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~162 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta aberta | Checar por marco |

---

## Marco M6 — Campanha Histórica (`m6`) — Concluído

Todos os **10 capítulos históricos da Seção 15 do GDD** e suas **10 variantes `"E se?"`** foram entregues usando o mesmo sistema unificado de cenários (`src/data/campaign.json`, `src/core/campaign.ts`, `src/storage/campaignProgress.ts` e `src/ui/CampaignModal.tsx`):
- **10 capítulos em ordem histórica**: Cap. 1 *Terras Originárias* (tutorial guiado passo a passo com 5 metas interativas), Cap. 2 *O Encontro* (Pernambuco), Cap. 3 *Os Sertanistas* (São Paulo), Cap. 4 *Palmares* (Alagoas / Zumbi), Cap. 5 *Ouro das Gerais* (Minas Gerais / Tiradentes), Cap. 6 *Sete de Setembro* (Rio de Janeiro), Cap. 7 *Províncias em Revolta* (escolha entre 3 caminhos: Pará/Cabanagem, Rio Grande do Sul/Farroupilha ou Maranhão/Balaiada), Cap. 8 *Guerra do Paraguai* (Mato Grosso do Sul), Cap. 9 *Ciclo da Borracha e República* (Acre / Plácido de Castro) e Cap. 10 *Marcha para o Oeste* (Distrito Federal ou Mato Grosso / construção do Plano Piloto).
- **Narrativa e estrutura por capítulo**: abertura em cordel (com narração opcional em pt-BR), 3 objetivos avaliados em tempo real no HUD (1 principal + 2 secundários valendo de 1 a 3 estrelas, até 30 estrelas no total), eventos históricos datados disparando automaticamente nos turnos marcados, ficha histórica sóbria ao concluir (o que aconteceu, por que importa, fontes) e desbloqueio imediato da variante `"E se?"` correspondente.
- **Progressão e Guerra dos Estados**: estrelas, desbloqueio sequencial (concluir qualquer um dos 3 caminhos do Cap. 7 libera o Cap. 8) e pontos de campanha acumulados localmente (`src/storage/campaignProgress.ts`).
- **Prova automatizada de alcançabilidade**: `tests/core-m6.test.ts` executa cada um dos 10 capítulos no motor real (`applyCommand`), provando que cada objetivo principal conclui com `phase: 'ended'`, `winnerId: 'p0'` e `victoryType: 'cenario'`, além de validar os 3 caminhos do Cap. 7, o tutorial guiado do Cap. 1 e os eventos datados.

| Métrica (M6) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0` a `core-m6`) | 37/37 passaram (6,80 s) | 100% |
| Capítulos históricos / Variantes `"E se?"` | 10 / 10 (todos provados concluíveis em teste) | 10 / 10 |
| Build de produção (`tsc` + `vite`) | 696 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,23 MB / 1,00 MB / 1,23 MB | < 10 MB |
| Primeira tela jogável (desktop) | 1.391 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~165 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta aberta | Checar por marco |

---

## Marco M7 — Online (`m7`) — Concluído

Todos os sistemas online e de integração social foram implementados atrás de interfaces desacopladas (`RankingService`, `DailyService` e `MatchService` em `src/services/`), com modo local/mock 100% funcional por padrão (sem usar credenciais pessoais e mantendo o site estático jogável offline) e clientes remotos ativáveis via `VITE_API_BASE_URL`:
- **Desafio do Dia (`src/core/daily.ts`)**: semente UTC determinística por data (`YYYY-MM-DD`), 30 turnos, mesma tribo e mesmo mapa para todos no mesmo dia, ranking diário e **grade hexagonal colorida 6×6 compartilhável** (botões Copiar e WhatsApp na tela de fim de partida, sem revelar a estratégia).
- **Perfil com Estado de Coração e Guerra dos Estados (`src/ui/BrazilWarMap.tsx`, `src/ui/OnlineModal.tsx`)**: apelido sanitizado, escolha de qualquer um dos 27 estados como Estado de Coração, **mapa SVG do Brasil ao vivo na tela inicial e no placar** colorido pela posição da temporada de 4 semanas, pontuação ponderada (`pontos / √jogadores ativos`, permitindo que Roraima supere São Paulo), bônus de +50% por rivalidade histórica e destaque de Campeão, Vice e Lanterna.
- **Partida por Link e Modo Assíncrono por Turnos**: criação de sala (2–6 humanos + IAs opcionais, modo Ao Vivo ou Assíncrono), entrada sem cadastro via link `?sala=PIN-XXXX` ou código da sala, envio direto no WhatsApp, indicador **"SUA VEZ!"** nas salas ativas e troca assíncrona offline via **Código da Rodada** copiável.
- **Backend Edge (`server/` + [`docs/deploy.md`](deploy.md))**: Cloudflare Workers + Durable Objects (`MatchRoomDO` e `SeasonBoardDO`) importando `src/core` (`createGameFromScenario`, `applyCommand`, `runAllPendingAiTurns`) diretamente para validar cada comando no servidor, acompanhados de `server/wrangler.toml`, typecheck estrito com 0 erros e guia completo de deploy e variáveis de ambiente em `docs/deploy.md`.

| Métrica (M7) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0` a `core-m7`, incl. Durable Objects) | 42/42 passaram (8,92 s) | 100% |
| Typecheck do backend edge (`server/tsconfig.json`) | 0 erros | 0 erros |
| Build de produção frontend (`tsc` + `vite`) | 570 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,24 MB / 1,00 MB / 1,24 MB | < 10 MB |
| Primeira tela jogável (desktop) | 1.684 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~159 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta aberta | Checar por marco |

### Próximo passo (Marco M8 — Acabamento)
Entregar configurações completas (volume de música/SFX, qualidade gráfica, velocidade de animação e modos de daltonismo), acessibilidade de teclado (navegação da câmera, atalhos e ARIA), enciclopédia do jogo gerada diretamente dos dados JSON ("Enciclopédia Terra Brasilis"), tela de carregamento e ErrorBoundary com fallback WebGL, revisão de textos em `strings.pt-BR.json`, documentação final (`docs/assets.md`, `docs/audio.md`, `README.md`) e verificação de todos os critérios de aceite finais (incluindo partida completa contra 5 IAs em cada modo sem erros no console e sem travar).

---

## Marco M8 — Acabamento (`m8`) — Concluído (Entrega Final v1.0)

Todos os itens de acabamento, acessibilidade, documentação obrigatória e critérios de aceite finais foram concluídos e verificados:
- **Opções persistidas (`src/storage/settings.ts`, `src/ui/OptionsModal.tsx`)**: controle independente de volume de música regional e SFX, botão de silenciar, qualidade gráfica (`baixa` / `media` / `alta` ajustando DPR e shadow map em tempo real), velocidade de animação (`0×` reduzida / `0,5×` / `1×` / `2×`), alternância de dicas de terreno e **5 modos visuais de acessibilidade/daltonismo** (`Padrão`, `Protanopia`, `Deuteranopia`, `Tritanopia` via filtros SVG `feColorMatrix` e `Alto Contraste`).
- **Acessibilidade de teclado completa (`src/render/SceneManager.ts`, `src/ui/App.tsx`, `src/styles/main.css`)**: câmera (`WASD`/Setas pan, `Q`/`E` órbita, `+`/`-` zoom), fluxo de turno (`Enter`/`Espaço` encerrar turno, `Tab`/`N` próxima unidade livre, `C` capital), atalhos de painéis (`T` tecnologias, `D` diplomacia, `K` cultura, `H`/`F1` enciclopédia, `O` opções, `Esc` fechar/limpar), anéis de foco `:focus-visible` nítidos e papéis ARIA em diálogos e status.
- **Enciclopédia Terra Brasilis (`src/ui/EncyclopediaModal.tsx`)**: 100% gerada a partir das tabelas JSON (`GameData`), com busca em tempo real e 8 abas (27 Tribos, 12 Biomas com indicação da expansão desativada, 67 Unidades incluindo frota naval completa, 27 Heróis, 36 Tecnologias, 7 Maravilhas + 54 Construções, 8 Encantados com notas folclóricas + 20 Receitas Regionais e Guia de Atalhos de Teclado).
- **Tela de carregamento e tratamento de erros (`index.html`, `src/main.ts`, `src/ui/ErrorBoundary.tsx`)**: overlay inicial temático de pergaminho removido suavemente ao montar a cena 3D, checagem amigável de WebGL 2 antes da inicialização e `ErrorBoundary` Preact preservando o autosave do IndexedDB.
- **Documentação completa entregue**: [`README.md`](../README.md) (estrutura + guia passo a passo para adicionar tribo, unidade, tecnologia, encantado e cenário editando apenas JSON), [`docs/assets.md`](assets.md) (inventário completo dos 254 slots 3D com orçamentos de triângulos da seção 11 do GDD), [`docs/audio.md`](audio.md) (5 trilhas regionais, 9 SFX e roteiro completo das 81 falas regionais das 27 tribos), [`docs/balanceamento.md`](balanceamento.md) (500 partidas IA vs IA), [`docs/deploy.md`](deploy.md) (backend de borda Cloudflare Workers + Durable Objects) e [`docs/decisoes.md`](decisoes.md) (D01–D14).
- **Critérios de aceite finais comprovados (`tests/core-m8.test.ts` + `scripts/smoke.mjs`)**: partida completa contra 5 IAs em **todos os 6 modos** (`padrao`, `epico`, `campanha`, `e_se`, `desafio_dia`, `link_async`) concluída sem erros e sem travar; salvamento/carregamento em IndexedDB bit-exato; replay determinístico reproduzindo exatamente o mesmo estado final; 0 erros no console em desktop e celular.

| Métrica Final (M8 — v1.0) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários e de integração (`core-m0` a `core-m8`) | **47/47 passaram** (16,77 s) | 100% |
| Partidas completas contra 5 IAs em todos os 6 modos | 6/6 modos concluídos sem erros | 100% |
| Simulação de balanceamento (`docs/balanceamento.md`) | 500 partidas · 1,20%–9,20% · 0 alertas | 1%–12% |
| Campanha histórica (10 capítulos + 10 `"E se?"`) | 10/10 objetivos principais provados no motor | 100% |
| Typecheck cliente + testes (`tsc --noEmit`) | 0 erros | 0 erros |
| Typecheck backend edge (`server/tsconfig.json`) | 0 erros | 0 erros |
| Build de produção (`vite build`) | 434 ms, 0 erros | 0 erros |
| Pacote gzip inicial (JS / Fontes / Transferência total) | **0,25 MB / 1,00 MB / 1,25 MB** | < 10 MB |
| Primeira tela jogável (desktop) | **1.713 ms (1,71 s)** | < 5.000 ms |
| FPS desktop (1366×768, Playwright) | **~154 fps** | ≥ 60 fps |
| FPS mobile (390×844 touch, Playwright) | **~165 fps** | ≥ 30 fps |
| Smoke E2E (título, HUD, IA, save/load, Enciclopédia, Opções/daltonismo, teclado) | OK, **0 erros no console** | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta pendente | Checar por marco |

### Estado Final do Projeto
Todos os 9 marcos (**M0 a M8**) concluídos, testados, tagueados (`m0` a `m8`) e publicados no link jogável sem pendências técnicas. Os itens explicitamente fora de escopo (monetização/loja, modo plateia de streaming e expansão ativa América do Sul) permanecem fora conforme a especificação, com os 5 biomas sul-americanos preservados como dados desativados em `src/data/biomes.json`.
