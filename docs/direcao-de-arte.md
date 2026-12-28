# Direção de Arte da Interface — Terra Brasilis

## 1. Diagnóstico da Interface Anterior

A revisão crítica das capturas em `docs/ui/antes/` (`1920x1080` e `1280x720`) evidenciou seis problemas estruturais que afastavam a interface do padrão de jogos 4X de estúdio (*Civilization VI*, *Old World*, *Humankind*):

1. **Barra superior sem hierarquia**: botões idênticos em caixa alta (`DIPLOMACIA`, `CULTURA`, `SALVAR`, `ENCICL.`, `CONFIG.`, `SOM`) competindo pelo mesmo peso visual que a pesquisa e a passagem de turno.
2. **Painéis escuros genéricos**: superfícies de aplicativo web com raio uniforme e múltiplos cards empilhados dentro de cards.
3. **Botão "Encerrar turno" genérico**: degradê laranja de botão web posicionado na fileira superior em vez de atuar como a peça escultórica central da tela.
4. **Notificações com cara de toast de SaaS**: retângulos isolados no canto superior direito sem agrupamento por turno nem linguagem de crônica histórica.
5. **Tipografia sem caráter brasileiro**: caixa alta generalizada e números de recursos sem destaque tabular nem hierarquia de leitura em 1 segundo.
6. **Ausência de assinatura material brasileira**: nenhum elemento evocava madeira de lei, azulejaria colonial, cartografia imperial, ouro barroco ou festas regionais.

---

## 2. Propostas Avaliadas e Direção Escolhida

### Proposta A — Cartografia Colonial em Pergaminho Integral
Painéis claros de papel velino envelhecido com bico de pena sépia, margens rasgadas, linhas loxodrômicas e carimbos em lacre vermelho.
- **Força**: remete imediatamente a mapas quinhentistas e seiscentistas.
- **Limitação em tela de jogo**: como o mapa 3D de *Terra Brasilis* usa nuvens brancas densas na névoa de guerra, grandes painéis claros nas bordas se fundem às nuvens e reduzem a separação figura/fundo nas áreas não exploradas.

### Proposta B — Azulejo & Madeira de Lei (Jacarandá, Ouro Barroco & Azulejo Colonial) — **ESCOLHIDA**
Estrutura principal em **madeira de lei Jacarandá** escurecida e polida, emoldurada por **filetes duplos de Ouro de Minas (latão barroco)** e **cantoneiras de azulejo colonial azul e branco**, contrastando com **pergaminho velino** reservado exclusivamente aos elementos editoriais (a *Gazeta do Turno*, o *Cartão de Festa Regional* e as crônicas históricas) e **lacre vermelho Pau-Brasil** no selo de encerrar turno e alertas de combate.
- **Por que vence**:
  - Garante separação imediata e contraste superior tanto sobre o oceano azul quanto sobre as nuvens brancas da névoa de guerra.
  - Entrega identidade brasileira inconfundível sem uma única palavra escrita: madeira de jacarandá, ouro barroco mineiro, azulejaria azul-e-branco de Olinda/Salvador/São Luís, lacre pau-brasil e folha da Mata Atlântica.
  - Sustenta leitura em menos de 1 segundo para recursos, Era/Turno e o grande Selo/Moeda de Encerrar Turno no estilo *Civilization VI* / *Old World*.

---

## 3. Paleta Oficial (6 Cores Temáticas + Neutros Quentes)

Nenhum cinza puro (`#808080`, `#333333`, `#999999`) é permitido em toda a interface. Todos os neutros carregam temperatura de madeira ou pergaminho.

| Papel | Nome Temático | Hex Principal | Variante Clara / Realce | Uso Principal |
| :--- | :--- | :--- | :--- | :--- |
| **Cor 1** | Jacarandá Profundo | `#1D130D` | `#2C1D14` | Corpo dos painéis, barra superior, fundo do painel da cidade |
| **Cor 2** | Pergaminho Velino | `#F4E9D2` | `#E6D4B1` | Gazeta do Turno, cartões editoriais de festa, texto principal sobre madeira |
| **Cor 3** | Ouro de Minas (Latão) | `#C99532` | `#ECC468` | Filetes duplos, molduras barrocas, barra de produção, moedas e destaques ativos |
| **Cor 4** | Azul Azulejo | `#1E5687` | `#5BA4DA` | Cantoneiras em azulejo, ciência, estabilidade, estado "unidades aguardando ordens" |
| **Cor 5** | Lacre Pau-Brasil | `#9E2A24` | `#C73E36` | Selo de Encerrar Turno (pronto), combate, perigo, botão fechar |
| **Cor 6** | Verde Mata Atlântica | `#1F5C38` (hover `#247448`) | `#5BC486` | Comida, crescimento populacional, botão Campanha, alianças, floresta preservada |
| **Neutro Escuro** | Tinta Sépia | `#140C07` | `#3D281B` | Bordas internas, sombras de madeira entalhada, texto principal sobre pergaminho |
| **Neutro Claro** | Sépia Suave / Marfim | `#CDB99B` | `#5B4230` (sobre papel) | Textos secundários e metadados (contraste verificado ≥ 7:1) |

### Verificação de Contraste (WCAG AA ≥ 4.5:1)
- `#F4E9D2` sobre `#1D130D`: **14.8 : 1**
- `#CDB99B` sobre `#1D130D`: **9.4 : 1**
- `#ECC468` sobre `#1D130D`: **10.7 : 1**
- `#140C07` sobre `#F4E9D2`: **15.6 : 1**
- `#5B4230` sobre `#F4E9D2`: **7.5 : 1**
- `#F4E9D2` sobre `#9E2A24` (Lacre Pau-Brasil): **5.9 : 1**
- `#F4E9D2` sobre `#1E5687` (Azul Azulejo): **6.4 : 1**
- `#F4E9D2` sobre `#1F5C38` (Verde Mata Atlântica): **6.59 : 1** (hover `#247448`: **4.75 : 1**)

---

## 4. Tipografia (2 Fontes Livres — SIL OFL)

Ambas as famílias são embutidas localmente em `public/fonts/` (formato WOFF2, licença SIL Open Font License, suporte completo aos acentos do português brasileiro) para garantir funcionamento 100% offline e zero fallback para fonte de sistema.

1. **Fonte Display — `Fraunces`** (pesos 600, 700 e itálico 600)
   - **Caráter**: serifa óptica expressiva com curvas entalhadas que remetem à cartografia barroca luso-brasileira e à estatura editorial de *Old World* / *Humankind*.
   - **Regra de uso**: títulos de tela, nome do estado/cidade, indicador de Era e Turno, cabeçalho da *Gazeta do Turno*, nome de heróis e rótulo do Selo Encerrar Turno. **Usada em Title Case / capitalização natural** — nunca forçada em caixa alta.

2. **Fonte de UI e Números — `Alegreya Sans`** (pesos 400, 500, 700, 800)
   - **Caráter**: sans-serif humanista com leve modulação caligráfica, altamente legível a partir de 14 px e com algarismos tabulares alinhados (`font-variant-numeric: tabular-nums`).
   - **Regra de uso**: todos os números de recursos (17–19 px em peso 700/800), taxas por turno (`+6/t`), listas de produção, descrições, tooltips e entradas da Gazeta. Tamanho mínimo de **14 px (`0.875rem`)** em todo o HUD.

---

## 5. Arquitetura e Hierarquia de Cada Componente

### 5.1 Barra Superior e Hierarquia do HUD
- **Esquerda (Recursos e Brasão)**: moldura de jacarandá com filete de latão, bandeira do estado em brasão embutido e os 5 recursos (**Comida**, **Produção**, **Ouro**, **Ciência**, **Cultura/Pontos**) com ícones SVG desenhados em traço de gravura/latão, números grandes tabulares animados na variação e tooltips explicativos detalhando `+N por turno` e saldo total.
- **Centro-Esquerda (Crônica do Tempo — Turno e Era)**: placa estática de astrolábio/rosa dos ventos (não clicável como botão) exibindo **Era I · Pindorama** e **Turno 3 / 60** em `Fraunces`, acompanhada do medalhão discreto de Pesquisa atual com barra de progresso em azul azulejo.
- **Direita (Menu Secundário Discreto)**: medalhões circulares/quadrados de **44×44 px** com ícones SVG próprios para *Diplomacia*, *Cultura* e *Enciclopédia* (rótulo revelado no hover/foco), separados por filete de latão das utilidades de sistema (*Salvar*, *Som*, *Configurações*) recolhidas no extremo direito.

### 5.2 Peça Central da Tela — Selo "Encerrar Turno"
- Posicionado no canto inferior direito ao lado do minimapa emoldurado em jacarandá e azulejo, no estilo de peça escultórica de *Civilization VI*.
- **Formato**: medalhão circular/octagonal de **92×92 px** com anel duplo em ouro barroco, pontas de rosa dos ventos gravadas e centro em selo de cera/esmalte.
- **Dois estados claros**:
  1. **Unidades aguardando ordens** (`idleUnits > 0`): esmalte **Azul Azulejo** com ponteiro de bússola em ouro, contador explícito (`2 unid. aguardando`) e alça lateral de 44 px para saltar imediatamente à próxima unidade (`Próx. unidade`), mantendo o clique principal funcional para encerrar o turno quando desejado.
  2. **Pronto para encerrar turno** (`idleUnits === 0`): **Lacre Vermelho Pau-Brasil** em relevo com anel dourado iluminado e legenda clara `"Encerrar Turno"`.

### 5.3 Painel da Cidade (Fólio de Jacarandá sem Card Dentro de Card)
- Estrutura plana em **um único fólio** com cantoneiras de azulejo azul-e-branco e divisórias em fio de latão (`1px solid rgba(201,149,50,0.32)`), eliminando caixas aninhadas.
- **Cabeçalho**: bandeira/brasão do estado, nome da cidade em `Fraunces` (22 px), medalhão de População e integridade (HP / Muralha).
- **Três barras temáticas**: Comida (Verde Mata Atlântica com turnos para crescer), Produção (Ouro de Minas com andamento `X/Y`, percentual e turnos restantes) e Estabilidade (escala em Azul Azulejo).
- **Evento Especial Regional (ex.: Carnaval de Olinda e Recife)**: cartão editorial em **pergaminho velino** com ilustração SVG temática (sombrinha de frevo, bandeirolas e ornamento de azulejo), benefícios claros e selo de convocação em lacre — jamais um botão laranja genérico.
- **Fila e Lista de Produção**: cada unidade, construção, distrito e maravilha traz uma **miniatura SVG dedicada** (infantaria, batedor, colono, trabalhador, cavalaria, navio, obra, distrito, maravilha), custo em produção, turnos estimados e destaque dourado + barra de andamento inline no item atualmente em construção.

### 5.4 Feed de Eventos — "Gazeta do Turno"
- Substitui os toasts genéricos por um **diário de crônica em pergaminho velino** no canto superior direito, com cabeçalho de jornal de época (*Gazeta do Turno*), entradas agrupadas por número do turno, ícones SVG por categoria (**Combate**, **Cidade**, **Pesquisa**, **Terreno/Mundo**) e esmaecimento progressivo dos turnos anteriores.

---

## 6. Acabamento de Estúdio, Microanimações e Áudio

- **Microanimações**:
  - Hover em botões/medalhões: elevação suave `translateY(-2px)` em `150ms cubic-bezier(0.2, 0.8, 0.2, 1)`.
  - Clique: afundamento tátil `translateY(1px) scale(0.985)` em `120ms`.
  - Números de recursos: interpolação contínua de `220ms` ao mudar de valor.
  - Abertura de painéis/modais: deslizamento suave de `180ms ease-out`.
  - **Proibido**: easing elástico/bounce.
- **Áudio procedural (`AudioManager.ts`)**:
  - Clique seco em madeira/latão (`click`) para ações cotidianas;
  - Som de virar página em pergaminho (`page`, ruído filtrado suave) ao abrir a cidade, enciclopédia, cultura ou trocar abas;
  - Carimbo/lacre encorpado (`stamp`) ao pressionar o selo de Encerrar Turno.
- **Acessibilidade**:
  - Contraste mínimo **4.5:1** em todos os textos e ícones ativos;
  - Tamanho mínimo de fonte **14 px** no HUD;
  - Área mínima clicável de **44×44 px** em todos os controles principais do HUD.

---

## Revisão da interface (24/12/2026)

Esta revisão substitui as seções acima onde houver diferença. Comparação em `docs/ui/hud-2026-12/antes-depois.jpg`.

- **Superfície única**: painel escuro liso com um fio de contorno. Saíram os cantos de azulejo, a textura de madeira, as molduras duplas, as etiquetas coloridas e os cartões dentro de cartões.
- **Ouro só para a próxima ação**: um botão dourado por tela. No jogo, "Encerrar turno" só fica dourado quando não falta nada ou quando há decisão pendente.
- **Cada dado aparece uma vez**: recursos na barra superior, pesquisa no canto esquerdo, minimapa e turno juntos no canto inferior direito.
- **Ícones**: um conjunto só, em `src/ui/glyphs.ts`. Unidades usam retratos dos próprios modelos do jogo (`public/assets/units/portraits/`).
- **Tamanho**: a interface cresce em monitores a partir de 1800 px e se reorganiza abaixo de 960 px e 720 px.
- **Estilos**: `main.css` (tokens e controles), `hud.css` (jogo) e `menus.css` (telas e janelas).
- **Daltonismo**: os filtros de `index.html` simulavam a deficiência; agora corrigem a cor para quem a tem.

---

## Terreno (25/12/2026)

Comparação na mesma partida em `docs/ui/terreno-2026-12/antes-depois.jpg`.

- **Serras** (`src/render/MountainModels.ts`): três formas brasileiras no lugar dos blocos. Pão de açúcar na Mata Atlântica; chapada no Cerrado e na Caatinga; crista com mata na Amazônia, no Pantanal e no Pampa.
- **Colinas**: morros redondos com o mesmo material do hexágono. Morro com construção ou rio vira terraço.
- **Nunca visto** (`src/render/UnknownMap.ts`): uma folha única de mapa antigo, rasgada em volta do que já foi explorado. O desenho é o mesmo em qualquer partida e não depende do terreno escondido.
- **Rios navegáveis** (`src/render/RiverModels.ts`): leito contínuo com margem, no lugar de uma ficha azul por hexágono.
- **Espuma**: só a terra já vista faz praia.

---

## Marcas sobre o mapa (27/12/2026)

- **Recursos** (`src/render/ResourceMarkers.ts`): selo redondo com o ícone do próprio recurso; o aro diz a categoria (verde básico, ouro luxo, terracota estratégico). A lente de recursos aumenta os selos. Recurso novo precisa de ícone em `src/render/resourceIcons.ts` (um teste cobra).
- **Barra de vida** (`createHpBar` em `src/render/EntityRenderer.ts`): peça única, fina e de pontas redondas, nas cores da interface.
- **Presentes**: selo dourado cheio, sem cristal nem aro no chão.
- **Fortificação**: escudo ao lado da barra de vida.
- **Povos livres, saqueadores e presentes** (`src/render/kit/SiteModels.ts`): maquetes na linguagem das cidades, uma geometria por lugar. Aldeia, quilombo e missão têm formas próprias.
- **Encantados**: aro fino no chão e olhar que vagueia; não giram mais no próprio eixo.
