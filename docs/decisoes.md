# Decisões de Design e Arquitetura — Pindorama (Terra Brasilis)

Este documento registra decisões tomadas onde o GDD é omisso, ambíguo ou permite escolhas de implementação, sempre priorizando a opção mais simples, determinística e fiel ao espírito do projeto.

## D01 — Título e identidade
- Adotado **Pindorama — Terra Brasilis** com subtítulo **Guerra dos Estados** (recomendação da seção 14 do GDD).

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
- **Enciclopédia viva (Pindorama-pédia)**: toda a enciclopédia (`src/ui/EncyclopediaModal.tsx`) lê diretamente `GameData` em tempo de execução — qualquer tribo, unidade, herói, tecnologia, encantado ou receita adicionada aos arquivos JSON aparece automaticamente na enciclopédia e na busca sem edição de código.
- **Velocidade de animação e redução de movimento**: `SceneManager.setAnimationSpeed(0 | 0.5 | 1 | 2)` escala o `dt` das animações de mapa e entidades mantendo a câmera fluida, oferecendo opção `0×` (estática) para jogadores sensíveis a movimento.
