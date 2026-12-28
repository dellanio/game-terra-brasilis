# Decisões de Design e Arquitetura — Terra Brasilis

Este documento registra decisões tomadas onde o GDD é omisso, ambíguo ou permite escolhas de implementação, sempre priorizando a opção mais simples, determinística e fiel ao espírito do projeto.

## D01 — Título e identidade
- Adotado **Terra Brasilis** com subtítulo **Guerra dos Estados**.

## D02 — Motor e stack de interface
- **Three.js sobre WebGL 2** + **TypeScript strict** + **Vite** + **Preact** para interface HTML/CSS por cima do canvas.
- Removido `@dimforge/rapier3d-compat` do scaffold inicial porque o jogo é 4X em grade hexagonal determinística sem física rígida contínua, mantendo o bundle compacto (muito abaixo do teto de 10 MB).
- O núcleo `src/core/` é 100% TypeScript puro, sem importações de Three.js, Preact ou APIs do navegador, permitindo execução direta em Node (Vitest, simulação de 500 partidas e validação no Cloudflare Worker).

## D03 — Fórmula determinística de combate (Seção 7)
- Dano base = `30 * exp(0.04 * (forcaAtacante - forcaDefensor))`, multiplicado pelo fator aleatório determinístico de `0.90` a `1.10` (±10% via PRNG com semente no estado).
- Ataques corpo a corpo geram contra-ataque simultâneo com a força do defensor (reduzida proporcionalmente se a vida cair), enquanto ataques à distância não sofrem contra-ataque.
- Modificadores aplicados antes do cálculo:
  - Terreno defensivo: `+25%` em Amazônia, Mata Atlântica, colina ou serra.
  - Atravessar rio: `-25%` para o atacante (salvo unidades que ignoram penalidade).
  - Flanqueamento: `+10%` por cada unidade aliada adjacente ao alvo (além do atacante).
  - Bônus de cavalaria no Pampa: `+25%`; em Pantanal alagado: perde bônus de carga.
  - Aura de Herói General: `+15%` para unidades aliadas em raio 1.
  - Unidade fortificada: `+20%` defesa.
  - Dano proporcional à vida atual: `0.5 + 0.5 * (hp / maxHp)`.

## D04 — Crescimento de cidade, estabilidade e suprimento (Seções 5 e 7)
- Comida necessária para próximo habitante: `15 + 8 * populacao`.
- Cada habitante trabalha automaticamente os melhores hexágonos do território (raio até 3) por pontuação ponderada; a casa central da cidade sempre é trabalhada gratuitamente.
- Fronteira expande a cada `12 + 4 * territorio.length` pontos de cultura/crescimento acumulados, ou imediatamente via compra por ouro (`30 + 10 * distancia`).
- Estabilidade base = `4 + luxos_unicos * 2 + bonus_construcoes - max(0, numero_cidades - 2) * 2 - penalidade_guerra_longa`. Se estabilidade < 0, rendimentos de produção/ouro sofrem `-15%` por ponto negativo (até `-50%`).
- Limite de suprimento militar = `4 + numero_cidades * 3`. Acima do limite, a manutenção das unidades excedentes dobra.

## D05 — Modos de partida e ritmo (Seções 2 e 12)
- **Modo Padrão** (20 a 30 minutos): mapa médio (24×24 ou 28×28 conforme número de tribos), limite de 80 turnos, custos de tecnologia/produção calibrados para percorrer as eras disponíveis rapidamente.
- **Modo Épico**: limite de 150 turnos (conforme tabela da seção 2), mapa amplo (ou Mapa Histórico do Brasil).
- **Desafio do Dia**: 30 turnos com semente fixa derivada da data UTC (`YYYY-MM-DD`).

## D06 — Construções únicas das 27 tribos (Seção 4)
- O GDD indica "construção única (a definir na fase de balanceamento)" para cada estado. Cada tribo recebe em `src/data/buildings.json` uma construção única temática regional (ex: Maloca Manaó para AM, Engenho Real para PE, Casa de Fundição Mineira para MG, Estância Farroupilha para RS, Curral Sertanejo para PI, Fazenda Pantaneira para MS, etc.), todas data-driven e balanceadas na simulação de 500 partidas no marco M4.

## D07 — Placeholders 3D e manifesto de assets (Instruções técnicas)
- Todos os modelos e sons passam por `public/assets/manifest.json`. Quando o caminho aponta para `"procedural:<tipo>"`, o carregador gera geometria low-poly estilizada em escala de maquete com silhueta distinta por classe e cor primária/secundária da tribo. Para substituir pelo modelo `.glb` ou áudio final, basta alterar a entrada correspondente no manifesto.

## D08 — Cuidados históricos e culturais (Seções 4, 13 e 15)
- A unidade única de São Paulo adota o nome **Monção** (expedição fluvial), seguindo a recomendação de cuidado da seção 4 ("a unidade Bandeira de São Paulo pode ser renomeada para Monção se gerar rejeição").
- Escravidão aparece apenas em contexto histórico nas aberturas, eventos datados (Lei Áurea) e fichas históricas da campanha — nunca como recurso ou mecânica otimizável; no capítulo 4 (Palmares) o jogador comanda a resistência de Zumbi.
- Encantados, expressões regionais e festas são apresentados com respeito cultural, notas folclóricas e sem caricatura.

## D09 — Regras de Maravilhas, Distritos, Promoções e Hegemonia (Marco M3)
- **Maravilhas Nacionais**: cada uma das 7 maravilhas só pode ser concluída uma única vez por partida. Quando outra tribo conclui antes, a produção em andamento é cancelada e 50% do progresso acumulado é reembolsado em ouro.
- **Promoções e Modernização**: unidades acumulam XP em combate e escolhem promoções em 2 ramificações por classe (`combat.ts: UNIT_PROMOTIONS`). A modernização (`UPGRADE_UNIT`) exige estar no próprio território, ter a tecnologia desbloqueada e pagar `max(20, round((custoNovo - custoAtual) * 1.8))` em ouro, preservando XP, nível e promoções.
- **Vitória por Hegemonia Econômica**: exige controlar ≥ 40% do ouro global com pelo menos 5 rotas comerciais ativas por 5 turnos seguidos no Modo Padrão (ou 8 turnos no Modo Épico de 150 turnos).

## D10 — Mapa Histórico do Brasil e Simulação de 500 Partidas (Marco M4)
- O Mapa Histórico do Brasil (`mapType: "brasil_historico"`) usa silhueta poligonal determinística do território brasileiro em coordenadas normalizadas `(0..1, 0..1)`, preservando os 6 biomas em suas regiões reais, relevo serrano (Serra do Mar, Espinhaço, Serra Geral) e 4 bacias fluviais navegáveis (`solimoes`, `sao_francisco`, `parana`, `paraguai`), posicionando a capital de cada estado no hexágono de terra livre mais próximo de sua coordenada histórica (`historicalCapitalNorm`).
- Na simulação de 500 partidas IA vs IA (`scripts/simulate-balance.ts`), cada partida sorteia 6 tribos por rotação balanceada (~111 aparições por estado) em dificuldade Normal, garantindo que nenhuma tribo fique abaixo de 1% ou acima de 12% do total global de vitórias.

## D11 — Regras de Vitória Guardião, Jeitinho e Replay Determinístico (Marco M5)
- **Vitória Guardião (Floresta em Pé)**: ativa a partir da Era 3 (conforme GDD Seção 13.2), exigindo pelo menos 5 hexágonos de floresta nativa preservada (≥ 60% das florestas nativas do território), liderança nacional em área preservada e meta de ouro (450 no modo padrão / 900 no modo épico) mantidas por 3 turnos seguidos. A exigência de Era ≥ 3 também garante que o Guardião não interfira prematuramente na Vitória por Hegemonia Econômica.
- **Jeitinho Brasileiro ("Desfazer")**: o estado anterior ao último comando humano é armazenado em `undoSnapshotJson` (excluindo `replay` e `commandHistory` para manter serialização leve) e, ao ser restaurado, preserva integralmente `commandHistory` incluindo o comando `USE_JEITINHO` para que `replayFromPayload` reproduza 100% do estado final de forma determinística.
- **Exportação de Replay**: o modal `ReplayModal` oferece tanto a gravação acelerada de vídeo `.webm` (via `Canvas.captureStream` + `MediaRecorder`) quanto o download do pacote determinístico `.json` (`DeterministicReplayPayload`), permitindo reprodução exata offline e compartilhamento leve.

## D12 — Campanha Histórica, Estrelas e Tutorial Guiado (Marco M6)
- Todos os 10 capítulos históricos e suas 10 variantes `"E se?"` residem exclusivamente em `src/data/campaign.json` usando o mesmo esquema `ScenarioDef` das partidas livres, acrescido de campos opcionais (`chapterNumber`, `openingCordel`, `objectives`, `datedEvents`, `historicalSheet`, `whatIfVariantId`, `startingEra`, `startingGold`, `startingTechs`, `startingExtraUnits`, `startingHero`, `startingFortLevel`, `startAtWar`, `capitalNameOverride`).
- Concluir o objetivo principal encerra imediatamente a partida com `victoryType: 'cenario'`, concedendo 1 estrela base + 1 estrela por objetivo secundário completado (até 3 ★ por capítulo), desbloqueando o capítulo seguinte (no Cap. 7, concluir qualquer uma das 3 províncias libera o Cap. 8) e a variante `"E se?"` correspondente.
- O Capítulo 1 exibe barra de tutorial guiado de 5 passos verificada em tempo real diretamente do estado do jogo (`evaluateTutorialSteps`), ensinando movimento, pesquisa, fundação de aldeia, aliança com Povo Livre e pacto com Encantado sem travar a liberdade do jogador.

## D13 — Ponderação da Guerra dos Estados e Backend Edge Desacoplado (Marco M7)
- **Ponderação populacional**: a pontuação de temporada de cada estado na Guerra dos Estados usa `pontosBrutos / √max(1, jogadoresAtivos)`. A raiz quadrada equilibra participação de massa com eficiência por jogador, permitindo que estados menos populosos (ex.: Roraima, Acre, Amapá) disputem o 1º lugar contra São Paulo e Minas Gerais sem que um único jogador isolado distorça o placar.
- **Desacoplamento local/remoto**: todas as chamadas online passam pelas interfaces `RankingService`, `DailyService` e `MatchService` (`src/services/`). Sem `VITE_API_BASE_URL`, o jogo opera 100% estático em modo local/mock (incluindo sincronização entre abas via `BroadcastChannel` e troca de rodadas assíncronas via código copiável). Com `VITE_API_BASE_URL`, conecta-se ao Worker em `server/` (Cloudflare Workers + Durable Objects) que valida cada comando diretamente com `src/core/engine.ts`.

## D14 — Acabamento, Daltonismo, Teclado e Enciclopédia Data-Driven (Marco M8)
- **Modos de daltonismo sem custo de renderização extra**: Protanopia, Deuteranopia e Tritanopia são aplicados via matrizes SVG `feColorMatrix` embutidas em `index.html` e ativadas por atributo `data-colorblind` no `:root`, atuando simultaneamente sobre o canvas WebGL 2 e toda a interface HTML/SVG, acrescidos de um modo `Alto Contraste` com bordas reforçadas e fundo de máximo contraste.
- **Enciclopédia viva (Enciclopédia Terra Brasilis)**: toda a enciclopédia (`src/ui/EncyclopediaModal.tsx`) lê diretamente `GameData` em tempo de execução — qualquer tribo, unidade, herói, tecnologia, encantado ou receita adicionada aos arquivos JSON aparece automaticamente na enciclopédia e na busca sem edição de código.
- **Velocidade de animação e redução de movimento**: `SceneManager.setAnimationSpeed(0 | 0.5 | 1 | 2)` escala o `dt` das animações de mapa e entidades mantendo a câmera fluida, oferecendo opção `0×` (estática) para jogadores sensíveis a movimento.

## D15 — Reforma 4X, Fase 3.2: combate (triângulo de classes, trégua e promoções)
- **Triângulo terrestre** (`CLASS_TRIANGLE` em `src/core/combat.ts`): infantaria +30% contra cavalaria; cavalaria +30% contra distância e cerco; distância +25% contra infantaria em terreno aberto (sem floresta em pé, colina, serra nem fortificação); cerco −30% contra unidades. O bônus entra na força de quem ataca e também na de quem contra-ataca.
- **Iniciativa**: o defensor contra-ataca com 80% da força (`COUNTER_ATTACK_FACTOR`). Para isso a prévia passou a devolver uma força separada de contra-ataque (`CombatPreview.defenderCounterStrength`); a força de defesa exibida não mudou.
- **Trégua vale**: `ATTACK_UNIT`, `ATTACK_CITY` e `CITY_BOMBARD` contra jogador em paz com trégua em vigor (`peaceCooldown > 0`) são rejeitados com mensagem, sem alterar o estado. Antes o ataque furava a trégua e declarava guerra sozinho.
- **Oito promoções com efeito próprio** (deixam de somar o +12% genérico de força, que continua valendo para as demais): `guarda_mata` (+25% de defesa em floresta em pé), `saraivada` (40% do dano em 1 inimigo adjacente ao alvo, o de menor vida), `flanco` (flanqueamento de 20% por aliado), `resistencia` (+10 de vida por turno), `artilheiro` (+1 de alcance), `trinchera` (fortificar dá +40%), `batedor_nato` (+1 de visão e floresta custa 1 de movimento), `marcha_rapida` (+1 de movimento).

## D16 — Reforma 4X, Fase 3.1: economia (comida, estabilidade, foco, melhorias e recursos)
- **Comida**: cada habitante consome 1 por turno e a cidade cresce com o saldo. Fome: saldo negativo com estoque zerado por 3 turnos seguidos tira 1 habitante (nunca abaixo de 1). Para ninguém morrer de fome por causa do foco, a cidade redistribui os hexágonos para comida quando o foco escolhido deixaria o saldo negativo.
- **Estabilidade com dois lados**: acima de 4, +3% de produção e ouro por ponto (teto de +24%); com −3 ou menos, a cidade mais distante da capital entra em revolta (produção zero) até a estabilidade voltar a −2. Só uma cidade por jogador fica em revolta de cada vez.
- **Foco de cidade**: comando novo `SET_CITY_FOCUS` (`equilibrado`, `comida`, `producao`, `ouro`, `ciencia`); o rendimento escolhido pesa 2,5 vezes na escolha dos hexágonos trabalhados.
- **Melhorias validadas** (`IMPROVEMENT_RULES` em `src/core/economy.ts`): hexágono do próprio território, tecnologia pesquisada e bioma ou recurso compatível. Tabela: roça (Roça de Mandioca, qualquer bioma de terra); fazenda (Engenho de Açúcar; cerrado, pampa, mata atlântica); curral (sem tecnologia; pampa, cerrado, caatinga, pantanal); engenho (Engenho de Açúcar; recurso açúcar); mina (Mineração; minérios ou colina); garimpo (Mineração; ouro ou diamante); seringal e serraria (Extrativismo; floresta); salina (sem tecnologia; sal ou litoral); poço de petróleo (tecnologia do petróleo; recurso petróleo); forte isolado (Fortificação de Pedra, ou Engenheiro sem tecnologia). Um recurso sempre aceita a melhoria que ele pede.
- **Desmatar tem um caminho só**: a rota duplicada de `DEFOREST` foi removida. Exige Trabalhador com carga, consome 1 carga, rende +20 de produção imediata e o hexágono segue contando como floresta nativa perdida (`nativeForest` continua verdadeiro, `deforested` vira verdadeiro). A cada 3 pontos de Ira da Mata um Encantado age contra o jogador (Curupira desorienta as unidades próximas por 2 turnos ou Boitatá queima a melhoria mais próxima), sorteado pelo PRNG do estado.
- **Recurso estratégico**: os dados não tinham `requiredResource` em nenhuma unidade (só o tipo existia). Passaram a exigir recurso: cavalos (Batedor Montado, Dragão, Lanceiro a Cavalo, Cavalaria Ligeira), salitre (Bombarda, Canhão de Campanha, Artilharia), petróleo (Blindado) e carvão (Couraçado). Vale recurso no território, na cidade parceira de rota comercial ativa ou no território de quem tem acordo comercial ou aliança. Unidades únicas de tribo ficaram isentas, para nenhuma tribo perder a sua identidade por sorte de mapa.
- **Unidade única substitui a base**: a unidade base trocada pela única da tribo sai da lista de produção (`getProductionCost` devolve `null`) assim que a única pode ser treinada, e a produção inicial já usa a única. Enquanto a tecnologia da única não chega, a base continua disponível: dez tribos ficavam sem a classe inteira nesse intervalo (o Paraná sem cavalaria até o Tropeirismo, por exemplo).
- **Manutenção**: o `upkeep` das construções, que existia nos dados e não era cobrado, agora sai do ouro a cada turno.

## D17 — Reforma 4X, Fase 3.3: diplomacia com relação por par
- **Relação de −100 a +100**, simétrica, que parte de 0. Parcelas calculadas na hora: rivalidade histórica −20, fronteira colada −10, aliado do meu inimigo −15. Parcela acumulada em `state.relations`: guerra declarada −40, pacto rompido −20 a mais, +10 a cada 10 turnos de acordo comercial, coalizão −30 e +20.
- **Acréscimos desta implementação** (não estavam no documento do conselho): inimigo em comum +15 e rota comercial ativa entre os dois +5 cada (teto +10). Sem eles nenhuma relação chegaria aos +40 que a aliança exige, porque a única fonte positiva do documento era o acordo comercial. Em paz, o ressentimento acumulado se desfaz 1 ponto por turno.
- **Aceite da IA** (`evaluateProposal`): paz = −20 + cansaço × 8 + (força do proponente ÷ força própria − 1) × 40 + relação ÷ 2 ≥ 0; comércio com relação ≥ −10; fronteiras abertas com relação ≥ 10; aliança com relação ≥ 40 e inimigo em comum. A função devolve os motivos com o valor de cada um, e a recusa volta como erro do comando com o motivo que mais pesou.
- **Cansaço de guerra**: 1 a cada 3 turnos de guerra mais 2 por cidade perdida para aquele inimigo, com teto de 10. A força militar usada na conta da paz é a real dos dois lados (a mesma que a tela de diplomacia mostra ao jogador).
- **A IA também propõe**: proposta de IA para humano fica em `state.pendingProposals` por 3 turnos e é respondida pelo comando novo `RESPOND_PROPOSAL`; entre IAs o aceite é imediato. Guerra continua unilateral, e declarar guerra a quem já está em guerra passou a ser erro.

## D18 — Reforma 4X, Fase 3.5: tensão (coalizão, saqueadores vivos e Invasão Estrangeira)
- **Facção neutra**: unidades com dono `NEUTRAL_OWNER_ID` (`'neutros'`), que não entra em `state.players`. Agem na virada do turno, dentro do `END_TURN` do último jogador, só com o PRNG do estado; o replay determinístico reproduz tudo sem comando extra. Qualquer jogador pode atacá-las sem declarar guerra a ninguém.
- **Coalizão**: a partir de 40% dos turnos, se o líder tem 1,35 vez a pontuação do segundo, as IAs perdem 30 de relação com ele, ganham 20 entre si e fazem as pazes entre si. Desfaz-se quando a vantagem cai abaixo de 1,15 e pode se renovar a cada 12 turnos. A guerra contra o líder não é automática: a relação pior e um bônus de alvo fazem as IAs escolherem o líder pelas regras normais.
- **Saqueadores vivos**: cada acampamento gera 1 infantaria neutra da era do mundo a cada 8 turnos (no máximo 2 vivas), que ataca a unidade mais próxima ou destrói a melhoria mais próxima em até 5 hexágonos, sem se afastar mais de 6 do acampamento. Destruir o acampamento continua rendendo ouro.
- **Invasão Estrangeira**: em 55% dos turnos, com aviso 3 turnos antes, 3 unidades neutras da era do alvo (4 no Difícil) desembarcam junto à cidade costeira mais rica do líder. Como a facção neutra não governa cidades, a queda da cidade vira saque: perde 1 habitante, 25% do ouro mais 20, zera a produção em curso e a esquadra vai embora. Sem cidade costeira no mapa, a invasão é cancelada com aviso.
- **Onde não vale**: Coalizão e Invasão ficam desligadas em partidas com menos de 3 jogadores, com menos de 30 turnos ou com objetivo roteirizado (capítulos da campanha). Save antigo carregado depois da data da invasão não a sofre de forma retroativa.

## D19 — Reforma 4X, Fase 3.4: IA com personalidade
- **Cinco personalidades por região** (`AI_PERSONALITIES` em `src/core/ai.ts`): Caudilho (Sul), Barão (Sudeste), Guardião (Norte), Festeiro (Nordeste) e Desbravador (Centro-Oeste), cada uma com pesos de agressão, expansão, ciência, comércio e preservação.
- **Dificuldade é comportamento**: ruído 10 / 4 / 1 nas escolhas, teto de 3 / 5 / 7 cidades enquanto a estabilidade for 2 ou mais, e 1 / 1 / 2 guerras iniciadas ao mesmo tempo. O multiplicador de rendimento caiu para 0,90 / 1,00 / 1,12.
- **Guerra com alvo**: nota por proximidade, fraqueza, relação e rivalidade, e guerra só acima do limiar. A força do rival é estimada com o que a IA enxerga mais uma suposição para o que a névoa esconde (ver D20); a decisão de paz usa cansaço, guerras demais e força. Com outra IA, a proposta de paz que seria recusada nem é enviada.
- **O resto do jogo**: 1 guarnição por cidade com inimigo visível a até 4 hexágonos (a unidade à distância fica dentro) mais a guarda permanente da capital (ver D20), festa com estabilidade abaixo de 3 (o Festeiro festeja abaixo de 5), receita quando tem os dois ingredientes, foco de cidade conforme a situação, pesquisa conforme a personalidade, pacto com Encantados para quem preserva a mata e desmatamento para quem não preserva.

## D20 — Reforma 4X: balanceamento medido na Partida Padrão (2026-12-12)
- **Medição**: `BALANCE_MATCHES=500 node node_modules/tsx/dist/cli.mjs scripts/simulate-balance.ts`, cenário `m2_mvp` (60 turnos, 6 jogadores), dificuldade Normal, sementes fixas `bal-m4-1` a `bal-m4-500`. A tabela completa está em `docs/balanceamento.md`; o roteiro agora grava data, comando, vitórias por região, capital no turno 12 e partidas travadas, e acusa cada meta descumprida.
- **Antes e depois** (500 partidas cada):

| Medida | Antes da reforma | Depois (2026-12-12) | Meta |
| --- | ---: | ---: | --- |
| Vitória por pontos | 58,6% | 36,6% | ≤ 50% |
| Hegemonia / Guardião / Dominação | 20,6% / 5,6% / 15,2% | 50,4% / 13,0% / 0% | sem meta |
| Tribo com menos vitórias | 0,6% (MT e DF) | 1,6% (PB); a que mais vence tem 6,0% (MS e SP) | 1% a 12% |
| Região com menos e com mais vitórias | Sul 3,6% e Nordeste 39,2% (rodada de 500 partidas com a IA nova, antes dos ajustes desta decisão) | Sul 10,0% e Nordeste 27,6% | 10% a 30% |
| População por cidade no turno 60 | 7,90 | 6,78 (−14,2%) | ±15% |
| População por jogador no turno 60 | 12,95 em 1,64 cidades | 20,48 em 3,02 cidades (+58,1%) | informativo |
| Capital no turno 12 | 3,70 na simulação com a curva anterior (`15 + 10·pop`); 2 habitantes no turno 14 na partida real relatada | 3,83 | perto de 4 |
| Partidas travadas | 0 | 0 | 0 |

- **Margens estreitas**: o Sul fechou com exatamente 50 vitórias em 500 (10,0%) e a população por cidade ficou a 0,8 ponto do limite. Com outra amostra qualquer um dos dois pode cair fora da faixa.
- **Alvo de população por cidade, não por jogador**: a IA nova funda e segura quase o dobro de cidades (1,64 → 3,02 por jogador), então a população por jogador sobe mesmo com cidades um pouco menores. O alvo de ±15% passou a ser a população média por cidade no turno 60 (7,90 antes da reforma).
- **Curva de crescimento**: `10 + 6·pop + 2·pop²` (`getGrowthCost` em `src/core/economy.ts`). O documento do conselho propunha `10 + 6·pop`; a versão linear ou atrasava o começo (`15 + 10·pop` pede 105 de comida para a capital chegar a 4 habitantes) ou soltava o fim (`10 + 6·pop` deixou a população por cidade no turno 60 cerca de 20% acima do alvo). Com o termo quadrático chegar a 4 habitantes custa 94 de comida e a média por cidade no turno 60 fica em 6,78.
- **Hegemonia Econômica**: o domínio de rotas exige pelo menos 3 rotas próprias e metade das rotas ativas (`HEGEMONY_MIN_ROUTES`; antes bastavam 2 rotas no mapa inteiro), e a renda de ouro do líder precisa ser de 30 ou mais (`HEGEMONY_MIN_GOLD_INCOME`; era 15).
- **Vitória Guardião**: a meta de ouro subiu de 450 para 1300 na Partida Padrão (`GUARDIAN_GOLD_GOAL_STANDARD`) e de 900 para 2600 nas partidas de 120 turnos ou mais (`GUARDIAN_GOLD_GOAL_LONG`, mantida a proporção; esta não foi medida). Com a meta antiga e a IA nova a Vitória Guardião respondia por 28% das partidas (5,6% antes da reforma), e mesmo com 700 a IA do Norte vencia entre os turnos 30 e 52 só por não gastar ouro.
- **Doutrinas regionais** (constantes em `src/core/regions.ts`; a regra de cada uma não mudou): Norte, ciência da mata em pé de +1 para +0,5 por hexágono (a cidade arredonda para baixo); Nordeste, de 5% por ponto com teto de 40% para 3,5% com teto de 28%; Sudeste, desconto na compra de 25% para 35%; Sul, contra-ataque de 100% para 150%; Centro-Oeste, sem mudança.
- **IA** (`AI_TUNING` e `AI_PERSONALITIES` em `src/core/ai.ts`):
  - A força do rival soma o que a névoa esconde: todo rival tem ao menos a capital e o exército que a própria IA manteria (2 por cidade + 2). Antes, quem só tinha visto um batedor do vizinho se achava mais forte e quase todas as IAs declaravam guerra no turno 10. A vantagem exigida para declarar guerra subiu para 1,4 vez.
  - Com o exército desejado completo, a nota das unidades militares cai para 45%: no diagnóstico de 20 partidas a IA treinava de 9 a 23 unidades militares por partida e erguia de 0 a 9 construções (o Sul, menos de 2). O traço agressivo pesa pela metade no tamanho do exército.
  - Guarda permanente: a capital sempre e, em guerra, todas as cidades, sem prender mais que metade do exército. A IA que saía para atacar perdia a capital dois turnos depois.
  - Compra de desenvolvimento: ouro acima do custo mais uma reserva de 80 (40 para Barão e Caudilho) compra a construção, o distrito, o colono ou o trabalhador em produção. Quem está poupando para a Vitória Guardião não compra. Fora dela, a IA só passa a poupar com 75% da meta.
  - Personalidades finais (agressão / expansão / ciência / comércio / preservação): Caudilho 1,10 / 1,25 / 1,10 / 1,40 / 0,70 (em paz, cidade com 4 ou mais habitantes foca em ouro); Barão 0,85 / 1,00 / 1,10 / 1,45 / 0,70; Guardião 0,75 / 0,80 / 1,00 / 1,05 / 1,60 (foco equilibrado); Festeiro 0,90 / 0,90 / 1,05 / 1,00 / 1,00; Desbravador 1,00 / 1,45 / 0,95 / 1,00 / 0,80.
- **Desempenho**: `cloneState` deixou de passar por JSON e copia o estado campo a campo (mesmo resultado, 2,7 vezes mais rápido); era 64% do tempo da simulação.
- **Aviso de vitória iminente** (acrescentado depois da medição, sem efeito nas regras): a Hegemonia e a Vitória Guardião agora avisam todos os jogadores durante a contagem (`warnImminentVictory` em `src/core/engine.ts`, evento `VICTORY_WARNING`). Antes, um rival vencia por Hegemonia sem que o jogador visse a contagem.
- **Guerra na simulação** (diagnóstico de 24 partidas, 2026-12-12): 7,25 declarações de guerra por partida, a primeira por volta do turno 12; 2,4 cidades conquistadas e 0,7 jogador eliminado por partida.
- **O que ficou de fora**: a Dominação não aconteceu em nenhuma das 500 partidas (as IAs tomam cidades, mas nenhuma cumpre a condição de Dominação em 60 turnos) e a Hegemonia virou a vitória mais comum (50,4%). No diagnóstico de 30 partidas nenhuma IA construiu Maravilha. A simulação mede só IA contra IA: o que as doutrinas dão a um jogador humano não foi medido.

## Peixe só perto da água (27/12/2026)

Em terra, o peixe só nasce em hexágono com rio navegável, vizinho de rio ou vizinho do mar, e nunca em serra (`canHoldFish` em `src/core/mapgen.ts`). O peixe que cairia longe da água vira outro recurso básico do bioma: mandioca ou madeira na Amazônia, gado no Pantanal. A escolha sai da coordenada, sem gastar sorteio, então a mesma semente gera o mesmo mapa de antes, fora esses hexágonos (conferido em 500 mapas de 5 tipos). Partidas salvas não mudam.

A primeira versão sorteava qualquer recurso do bioma no lugar, o que podia dar guaraná, cacau, borracha ou nióbio à Amazônia. Em 500 partidas de IA o Norte foi de 27,2% para 30,2% das vitórias, acima da meta de 30%, e a troca passou a ser só por básico.

Depois da troca só por básico, as mesmas 500 partidas deram ao Norte 28,2% e todas as metas passaram (`docs/balanceamento.md`).
