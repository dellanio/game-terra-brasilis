# Terra Brasilis — Reforma 4X (Conselho do Estúdio, Fases 1 a 5)

Data: 2026-12-11. Base: branch `ui/tokens-aaa` (commit `fb52d48`), 80 testes passando, tipos limpos.
Premissas assumidas (o dono do projeto não respondeu às perguntas 1 a 5 e deu carta branca):
desktop é o alvo principal e o celular precisa continuar jogável; o produto é a **Partida Padrão de 60 turnos**;
campanha e Desafio do Dia herdam as mudanças.

---

## FASE 1 — Autópsia

### Os 5 maiores bloqueadores de diversão

1. **O jogador não decide a economia.** Hexágonos trabalhados, fronteira e posição de distrito são automáticos;
   a população não come; estabilidade positiva não rende nada. Sobra escolher a fila de produção e a próxima
   tecnologia, e nenhuma tecnologia exclui outra.
2. **Combate sem composição.** Não há contra-classe em terra: quem tem o número maior vence. Oito das promoções
   só dão o +12% genérico. Recurso estratégico não restringe unidade nenhuma.
3. **IA sem intenção.** Declara guerra a todos que avista, nunca faz paz, não guarnece cidade, para em 3 cidades,
   pesquisa sempre o mais barato e ignora festa, receita, jeitinho e encantado. Dificuldade é só multiplicador
   de rendimento (0,85 / 1,0 / 1,22).
4. **Diplomacia de mentira.** Toda ação é unilateral e instantânea: o jogador impõe paz e aliança, e a IA não
   pode recusar. Atacar ignora a trégua.
5. **Nenhuma virada.** Não há crise, coalizão contra o líder nem ameaça neutra (os acampamentos de saqueadores
   ficam parados). Quem sai na frente no turno 20 vence no 60, e 75% das partidas simuladas acabam por pontuação.

### Os 5 maiores defeitos visuais e de UX

1. **Os atores somem no cenário.** Unidades são primitivas com pedestal de raio 0,36 num hexágono de raio 1,0;
   rochas e morros GLB são três vezes maiores. O olho vai para a pedra, não para o guerreiro.
2. **A névoa é a coisa mais clara da tela.** As lajes bege `#e6d4b1` de "nunca visto" cobrem 90% do quadro no
   turno 1 e roubam o contraste da área jogável.
3. **Overlays pesados.** Alcance de movimento são anéis ciano grossos por hexágono; fronteira é um anel por
   hexágono em vez do contorno do território. Viram ruído e escondem o terreno.
4. **O mapa não responde.** Não há rendimento por hexágono, lente de mapa nem prévia de caminho. Os turnos
   da IA não são mostrados. Não existe animação de morte nem reação ao golpe.
5. **Fim de turno sem guarda.** O selo deixa encerrar com cidade sem produção e pesquisa vazia. Não há atalho
   para comandos de unidade.

### Potenciais escondidos

- **Núcleo determinístico e testado**, separado do render: dá para reformar regras com simulação de 500 partidas.
- **O tema é único no mercado**: 27 estados, biomas reais, encantados, festas, cozinha e jeitinho já estão nos dados.
- **Encantados e Floresta em Pé** são o embrião de um pilar inteiro (explorar contra preservar), hoje desligado
  por um `case 'DEFOREST'` duplicado.
- **Ciclo econômico** (pau-brasil, açúcar, ouro, café, borracha, petróleo) existe e é fraco; é a melhor mecânica
  assinatura disponível.
- **Pack KayKit já baixado** tem 30 edifícios em 4 cores, muralhas e props: cidades de verdade custam zero.

---

## FASE 2 — Visão criativa e gancho único

**Fantasia central:** "Faça do seu estado a potência que escreve a história do Brasil, sem destruir a terra
que o sustenta."

**Identidade visual:** maquete de mesa ensolarada. Terreno saturado e quente, atores grandes e legíveis com a
cor do estado, névoa como papel de mapa antigo escuro (o desconhecido é sépia, o conhecido é cor).

**Três mecânicas assinatura**

1. **Ciclos do Brasil (boom e ressaca).** Cada era tem um ciclo anunciado com 5 turnos de antecedência. Durante
   o auge, o recurso do ciclo rende o triplo de ouro; na ressaca, rende metade por 8 turnos e as cidades que
   dependiam dele perdem 2 de estabilidade. Quem antecipa enriquece; quem se especializa demais quebra.
2. **A Mata Responde.** Desmatar dá produção imediata e sobe a "Ira da Mata" do jogador. A cada 3 pontos um
   Encantado age contra ele (Curupira desorienta, Boitatá queima melhoria). Preservar abre pactos e a vitória
   Guardião. É o eixo explorar contra exaurir.
3. **Coalizão e Invasão.** O líder isolado sofre coalizão das IAs e, no meio da partida, uma Invasão Estrangeira
   desembarca no litoral do jogador mais rico. É o anti-snowball com cara de história do Brasil.

O **Jeitinho** fica como tempero (2 cargas), não como pilar.

---

## FASE 3 — Reforma de sistemas (regras e números)

### 3.1 Economia

| Regra | Antes | Depois |
| --- | --- | --- |
| Consumo de comida | nenhum | 1 por habitante por turno |
| Custo de crescimento | `15 + 8·pop` | `10 + 6·pop` (recalibrar para manter a população do turno 60 dentro de ±15%) |
| Fome | não existe | saldo negativo com estoque 0 por 3 turnos seguidos: −1 habitante |
| Estabilidade positiva | nada | +3% de produção e ouro por ponto acima de 4 (teto +24%) |
| Estabilidade ≤ −3 | só multa de rendimento | a cidade mais distante da capital entra em revolta: produção 0 até a estabilidade voltar a ≥ −2 |
| Foco da cidade | não existe | comando `SET_CITY_FOCUS` (`equilibrado`, `comida`, `producao`, `ouro`, `ciencia`): peso ×2,5 do rendimento escolhido na escolha dos hexágonos |
| Melhorias | sem validação | exigem hexágono próprio, tecnologia e bioma ou recurso compatível |
| Recurso estratégico | decorativo | unidade com `requiredResource` só entra em produção com o recurso no território, por rota ou por acordo comercial |

### 3.2 Combate

- **Triângulo terrestre** (multiplicador de força do atacante e do defensor no contra-ataque):
  infantaria +30% contra cavalaria; cavalaria +30% contra distância e cerco; distância +25% contra infantaria
  em terreno aberto (sem floresta, colina ou fortificação); cerco −30% contra unidades.
- **Iniciativa:** o contra-ataque do defensor usa 80% da força.
- **Trégua vale:** `ATTACK_*` contra jogador em trégua é rejeitado.
- **Promoções com efeito próprio** para as 8 hoje genéricas:
  `guarda_mata` +25% de defesa em floresta; `saraivada` ataque atinge também 1 inimigo adjacente ao alvo com 40%;
  `flanco` bônus de flanqueamento dobrado; `resistencia` cura +10 por turno; `artilheiro` +1 de alcance;
  `trinchera` fortificar dá +40% em vez de +20%; `batedor_nato` +1 de visão e ignora custo de floresta;
  `marcha_rapida` +1 de movimento.

### 3.3 Diplomacia

- Relação por par, de −100 a +100. Parte de 0; rivalidade histórica −20; fronteira colada −10; guerra declarada
  −40; cada 10 turnos de acordo comercial +10; aliado do meu inimigo −15.
- Propostas para IA passam por `evaluateProposal` e devolvem **aceite ou recusa com os motivos**:
  paz = `−20 + cansaço de guerra·8 + (forçaDoProponente/forçaPrópria − 1)·40 + relação/2 ≥ 0`;
  comércio = `relação ≥ −10`; fronteiras abertas = `relação ≥ 10`; aliança = `relação ≥ 40` e inimigo em comum.
- A IA também propõe (paz quando está perdendo; comércio com quem tem relação ≥ 20).

### 3.4 IA

- **Cinco personalidades por região**, com pesos próprios de agressão, expansão, ciência, comércio e preservação:
  Sul = Caudilho (guerra de cavalaria), Sudeste = Barão (ouro e hegemonia), Norte = Guardião (floresta e
  defesa), Nordeste = Festeiro (festas, estabilidade, pontuação), Centro-Oeste = Desbravador (expansão).
- **Guerra com alvo:** no máximo 1 guerra iniciada por vez (2 no Difícil); alvo por proximidade, fraqueza,
  relação e rivalidade. Faz paz ao perder.
- **Defesa:** 1 guarnição por cidade quando há inimigo visível a até 4 hexágonos; unidade à distância prefere
  ficar dentro da cidade.
- **Expansão:** teto de 3, 5 e 7 cidades (Fácil, Normal, Difícil) enquanto a estabilidade for ≥ 2.
- **Usa o jogo:** festa quando a estabilidade cai abaixo de 3, receita quando tem os ingredientes, foco de
  cidade conforme a situação, tecnologia conforme a personalidade.
- **Dificuldade:** multiplicador de rendimento reduzido para 0,90 / 1,00 / 1,12; a diferença passa a ser
  comportamento (ruído 10 / 4 / 1, tetos acima).

### 3.5 Tensão e anti-snowball

- **Coalizão:** a partir de 40% dos turnos, se a pontuação do líder for ≥ 1,35× a do segundo, todas as IAs
  perdem 30 de relação com ele, ganham 20 entre si e fazem paz entre si. Evento na Gazeta.
- **Saqueadores vivos:** cada acampamento gera 1 unidade neutra a cada 8 turnos (máximo 2 vivas), que ataca a
  unidade ou melhoria mais próxima. Destruir o acampamento continua valendo ouro.
- **Invasão Estrangeira:** em 55% dos turnos, 3 unidades neutras da era atual (4 no Difícil) desembarcam junto
  à cidade litorânea mais rica do líder. Aviso 3 turnos antes.
- **Meta da simulação** (cenário real de 60 turnos, 6 IAs): vitória por pontuação ≤ 50% das partidas; nenhuma
  tribo fora de 1% a 12%.

### 3.6 Ciclos do Brasil (implementado em 2026-12-12)

| Regra | Valor |
| --- | --- |
| Aviso | 5 turnos antes da virada, na Gazeta e na HUD, já dizendo o que entra em ressaca |
| Auge | o recurso do ciclo rende o triplo do bônus de ouro (mínimo +2 por hexágono) |
| Ressaca | dura 8 turnos; o recurso do ciclo anterior perde metade do bônus de ouro (mínimo −1 por hexágono) |
| Dependência | cidade que trabalha 2 ou mais hexágonos do recurso em ressaca perde 2 de estabilidade |

Código: `src/core/economy.ts` (constantes `CYCLE_*`, `getHangoverResources`, `countCityHangoverTiles`) e a virada em
`src/core/engine.ts`. Testes: `tests/reforma-ciclos.test.ts`.

### 3.7 Doutrinas regionais (implementado em 2026-12-12)

Cada região muda uma regra para todos os seus estados; o bônus individual do estado continua valendo.

| Região | Doutrina | Regra |
| --- | --- | --- |
| Norte | Mata em Pé | floresta nativa em pé rende +1 comida e +0,5 ciência (a cidade arredonda para baixo); cada desmatamento conta 2 na Ira da Mata |
| Nordeste | Festa e Resistência | estabilidade acima de 4 rende +3,5% de produção e ouro por ponto (teto +28%), em vez de +3% (teto +24%) |
| Centro-Oeste | Marcha para o Oeste | a expansão só pesa na estabilidade a partir da 5ª cidade (o normal é a 3ª) |
| Sudeste | Praça Financeira | comprar produção com ouro custa 35% menos |
| Sul | Fronteira Armada | o contra-ataque usa 150% da força do defensor (o normal é 80%) |

Código: `src/core/regions.ts`. Testes: `tests/reforma-regioes.test.ts`. A doutrina aparece na escolha da facção e na
dica do brasão na HUD. Os números acima são os finais, depois da simulação de 500 partidas (decisão D20 em
`docs/decisoes.md`): as regiões ficaram entre 10,0% (Sul) e 27,6% (Nordeste) das vitórias.

### 3.8 Aviso de vitória iminente (implementado em 2026-12-12)

Nenhuma vitória acontece mais sem aviso. Quando alguém entra na contagem da Hegemonia Econômica (no 2º turno de
domínio e de novo no penúltimo) ou da Vitória Guardião (a cada turno da contagem de 3), todos os jogadores recebem
um aviso com o nome do líder, os turnos que faltam e o que fazer para impedir. Código: `warnImminentVictory` em
`src/core/engine.ts`, evento `VICTORY_WARNING`. Teste: `tests/reforma-aviso-vitoria.test.ts`.

---

## FASE 4 — Direção de arte, UI e game feel

### 4.1 Hierarquia do mapa (do mais forte para o mais fraco)

1. Unidades e cidades. 2. Seleção e alcance. 3. Fronteiras. 4. Recursos. 5. Relevo e vegetação. 6. Névoa.

### 4.2 Especificação

| Elemento | Antes | Depois |
| --- | --- | --- |
| Escala das unidades | pedestal 0,36 R | modelos ×1,6; disco de base 0,58 R na cor do estado com aro `#F4E9D2` |
| Névoa "nunca visto" | laje `#e6d4b1` / `#dcc8a4` | papel de mapa escuro `#7d6b4e` / `#6f5e44`, linhas de grade a 12% |
| Névoa "já visto" | 35% de sépia | dessaturar 60% e escurecer 25% |
| Alcance de movimento | anel ciano grosso por hexágono | preenchimento `#42e0c8` a 16% + contorno fino só no perímetro da região; instanciado |
| Alvo atacável | anel vermelho | contorno `#ff4d5a` de 0,06 R pulsando 1,2 Hz |
| Fronteira | anel por hexágono | contorno só nas arestas de borda do território, 0,07 R, cor do estado + faixa interna a 22% |
| Cidades | primitivas | edifícios KayKit por faixa de população (1–3 casas e poço; 4–6 mercado e taverna; 7+ igreja e torre); capital com castelo; muralha conforme o nível do forte |
| Golpe | só o atacante anima | antecipação 120 ms, estocada, hitstop 60 ms, recuo e flash vermelho de 120 ms no defensor, número de dano dos dois lados |
| Morte | some | tomba, afunda e esmaece em 500 ms |
| Movimento | lerp direto | segue o caminho hexágono a hexágono |
| Câmera | lerp `dt·8` | foco com easing cúbico de 450 ms; zoom com inércia |

### 4.3 HUD

- **Lentes de mapa** (tecla `Y` rendimentos, `R` recursos, `P` político): pips por hexágono (comida `#5BC486`,
  produção `#C98A4B`, ouro `#ECC468`, ciência `#5BA4DA`).
- **Prévia de caminho**: pontos ao longo da rota e custo em turnos junto ao cursor.
- **Selo de fim de turno com pendências**: se houver cidade sem produção ou pesquisa vazia, o selo vira
  "Escolher produção" ou "Escolher pesquisa" e leva até ela. `Shift+Enter` continua forçando.
- **Foco da cidade**: cinco botões no painel da cidade.
- **Diplomacia**: cada proposta mostra a resposta da IA com os motivos e o valor de cada um.
- **Turno da IA visível**: eventos em hexágonos visíveis são reproduzidos em sequência com foco de câmera
  (no máximo 6 por turno, 700 ms cada, pulável com `Espaço`).
- **Atalhos de unidade**: `F` fortificar, `B` fundar cidade, `U` evoluir, `X` pular unidade.

---

## FASE 5 — Roadmap

| Sprint | Entrega | Critério de pronto | Situação em 2026-12-12 |
| --- | --- | --- | --- |
| 1 | Núcleo: seções 3.1 a 3.5 | testes novos e antigos passam; simulação de 60 turnos dentro da meta | Feito. 25 arquivos de teste passam; 500 partidas dentro das metas (D20), com o Sul no limite (10,0%) |
| 2 | Render: seção 4.2 | ≥ 60 fps no Alto em 1280×720; capturas antes e depois | Feito, com capturas. O fps no Alto não foi medido em máquina de referência |
| 3 | HUD: seção 4.3 | fluxo completo de um turno conferido no navegador | Feito e conferido em partida automatizada sem erros no console |
| 4 | Unidades com modelo real (Meshy ou pack CC0), 8 classes | silhueta legível no zoom padrão; pacote inicial < 10 MB | Feito. 12 modelos no jogo (8 classes + 4 das eras 3 a 6), todos comprimidos (1,03 MB); o pacote mede 6,05 MB |
| 5 | Áudio real (música por região, ambiente, SFX) e Ciclos do Brasil com ressaca | sem síntese de uma nota; ciclo anunciado na Gazeta | Ciclos com ressaca: feito. Áudio: parcial. 10 dos 20 efeitos tocam arquivos reais (31 OGG dos packs CC0 da Kenney: clique, página, carimbo, movimento, ataque, golpe, morte, cidade, moedas e alerta). Os outros 10 efeitos, a música por região e o ambiente por bioma continuam sintetizados (sem chave do ElevenLabs) |
| 6 | Assimetria: cada região muda uma regra | 5 regras regionais testadas | Feito (seção 3.7) |

Pontos em aberto medidos na simulação: a Hegemonia Econômica decide 50,4% das partidas de IA e a Dominação não
acontece em 60 turnos (as IAs declaram em média 7 guerras e tomam 2,4 cidades por partida, mas ninguém junta todas
as capitais); a capital chega a 3,83 habitantes no turno 12 (a meta era 4).

Cortes recomendados (não executados sem conferir o impacto na campanha): unificar as 27 festas em 5 festas
regionais com efeitos diferentes; remover os 5 biomas `enabled: false` do pacote; remover o modo assíncrono por
código copiável se o backend não for publicado.
