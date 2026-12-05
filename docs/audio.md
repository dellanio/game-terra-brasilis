# Especificação de Áudio — Pindorama (Terra Brasilis)

Este documento descreve a arquitetura sonora, a trilha dinâmica por região do Brasil, o catálogo de efeitos sonoros (SFX), a integração de áudio externo e o roteiro integral das falas regionais das 27 tribos (com legendas em `pt-BR`).

---

## 1. Arquitetura de Áudio

O sistema de áudio vive em `src/audio/AudioManager.ts` sobre a **Web Audio API** (zero dependências externas pesadas, compatível com modo offline/PWA e controle independente de volume de música, volume de SFX e silenciamento no modal de **Opções**).

- **Síntese procedural ativa por padrão**: permite jogar imediatamente sem depender do download de dezenas de megabytes de arquivos de áudio, mantendo o pacote inicial muito abaixo do teto de 10 MB.
- **Legendas obrigatórias**: toda fala tribal dispara o callback `onSubtitle` e exibe legenda legível na barra inferior (`role="status"`), atendendo acessibilidade e uso sem som.
- **Troca para gravações finais (`.ogg` / `.mp3`)**: basta adicionar as faixas em `public/assets/audio/` e registrar seus caminhos em `public/assets/manifest.json` (`audio.music.<regiao>` e `audio.sfx.<evento>`). O cliente mantém o fallback procedural caso algum arquivo não exista.

---

## 2. Trilha Dinâmica por Região (5 Regiões)

Conforme o jogador move a câmera pelo mapa (`SceneManager.onCameraRegionChange`) ou comanda a sua tribo, o `AudioManager` transiciona entre os temas das cinco macrorregiões do Brasil (GDD seção 9):

| Região (`RegionId`) | Ritmos e Instrumentação de Referência | Escala / Modo Atual (Síntese) | Arquivo Alvo (Produção) |
| :--- | :--- | :--- | :--- |
| `norte` | Carimbó e Toada amazônica (curimbó, maracá, flauta de bambu, viola de cocho) | Pentatônica maior brilhante (`C4–C5`) | `audio/music/norte_carimbo.ogg` |
| `nordeste` | Baião, Xote e Maracatu (sanfona, zabumba, triângulo, alfaia, rabeca) | Mixolídio / Lídio-mixolídio nordestino (`D4–C5`) | `audio/music/nordeste_baiao.ogg` |
| `centro_oeste` | Viola caipira, Cururu e Siriri (viola de 10 cordas, ganzá, mocho) | Pentatônica rural quente (`A3–A4`) | `audio/music/centro_oeste_viola.ogg` |
| `sudeste` | Viola caipira, Choro e Congado (violão 7 cordas, cavaquinho, pandeiro, tambor) | Modo menor lírico / modinha (`B3–B4`) | `audio/music/sudeste_viola.ogg` |
| `sul` | Milonga, Vanera e Chamamé (acordeão/gaita-ponto, violão campeiro, bombo leguero) | Pentatônica campeira grave (`G3–A4`) | `audio/music/sul_milonga.ogg` |

**Diretriz de mixagem:** volume nominal de música em `-14 LUFS`, loops contínuos de 60–90 s com crossfade suave de 2,0 s entre regiões, sem percussão excessivamente agressiva durante a leitura de painéis.

---

## 3. Catálogo de Efeitos Sonoros (SFX)

Todos os eventos abaixo estão mapeados no tipo `SfxKind` em `src/audio/AudioManager.ts`:

| ID (`SfxKind`) | Quando Toca | Perfil Sonoro (Procedural / Produção) | Arquivo Alvo |
| :--- | :--- | :--- | :--- |
| `click` | Clique em hexágono, botão ou aba | Estalo seco de madeira (jacarandá) — 50 ms | `audio/sfx/click.ogg` |
| `move` | Movimento de unidade no mapa | Passos sobre terra/folhagem ou remada leve — 150 ms | `audio/sfx/move.ogg` |
| `attack` | Combate corpo a corpo, à distância ou bombardeio | Impacto percussivo / disparo curto — 280 ms | `audio/sfx/attack.ogg` |
| `city` | Fundação ou captura de cidade, obra concluída | Tríade cálida de cordas e sino de bronze — 450 ms | `audio/sfx/city.ogg` |
| `tech` | Descoberta de tecnologia ou mudança de era | Arpejo ascendente luminoso (viola/flauta) — 420 ms | `audio/sfx/tech.ogg` |
| `turn` | Encerrar turno / início da nova rodada | Dois toques breves de madeira e metal — 220 ms | `audio/sfx/turn.ogg` |
| `enchanted` | Encontro, pacto ou bênção de Encantado | Harmônicos etéreos com flauta e sino — 500 ms | `audio/sfx/enchanted.ogg` |
| `festival` | Convocação de festa regional | Fanfarra curta de metais/percussão festiva — 600 ms | `audio/sfx/festival.ogg` |
| `victory` | Vitória da partida ou conclusão de capítulo | Acorde festivo completo com resolução maior — 900 ms | `audio/sfx/victory.ogg` |

---

## 4. Diretrizes Culturais para Vozes Regionais

Seguindo os cuidados do GDD (seções 4, 13 e 15):

1. **Zero caricatura**: sotaques e expressões regionais devem ser gravados por atores e atrizes naturais de cada estado/região, em tom digno, expressivo e orgulhoso — jamais cômico ou estereotipado.
2. **Legendas sempre sincronizadas**: todas as falas vivem em `src/data/tribes.json` (`voiceLines`) e aparecem imediatamente na tela ao selecionar unidades ou iniciar turnos.
3. **Narração da Campanha**: as aberturas em cordel dos 10 capítulos podem ser ouvidas em voz sintetizada (`pt-BR` via Web Speech API) ou substituídas por gravações de cordelistas em `audio/campaign/cap_01.ogg` … `cap_10.ogg`.

---

## 5. Roteiro Completo de Falas das 27 Tribos

Todas as 81 falas abaixo (3 por estado) estão carregadas diretamente de `src/data/tribes.json`:

| UF | Estado | Região | Festa Associada | Falas (Seleção / Ordem / Avanço) |
| :--- | :--- | :--- | :--- | :--- |
| **AC** | Acre | Norte | `festa_seringueiro` | 1. “Pelo Acre brasileiro!” · 2. “Na floresta, o seringueiro não recua!” · 3. “Avante pelos seringais!” |
| **AP** | Amapá | Norte | `marabaixo` | 1. “Do Oiapoque à foz do Amazonas!” · 2. “Macapá permanece inexpugnável!” · 3. “Firmes na linha do Equador!” |
| **AM** | Amazonas | Norte | `parintins` | 1. “Pela floresta e pelos rios!” · 2. “Mano, seguimos correnteza acima!” · 3. “A mata protege quem a conhece.” |
| **PA** | Pará | Norte | `cirio_belem` | 1. “Égua, os rios do Pará são nossas estradas!” · 2. “Pelo Grão-Pará e por Belém!” · 3. “Avante com força cabana!” |
| **RO** | Rondônia | Norte | `arraial_flor_maracuja` | 1. “Trilhos abertos pela floresta!” · 2. “Pelo vale do Guaporé e do Madeira!” · 3. “Avante, fronteira do Oeste!” |
| **RR** | Roraima | Norte | `festa_lavrado` | 1. “Sob o olhar do Monte Roraima!” · 2. “Nos campos do lavrado, seguimos firmes!” · 3. “Pelo vale do Rio Branco!” |
| **TO** | Tocantins | Norte | `festa_divino_natividade` | 1. “Entre o Araguaia e o Tocantins!” · 2. “O sol do Cerrado guia nossas cidades!” · 3. “Crescemos rápido no coração do país!” |
| **AL** | Alagoas | Nordeste | `folguedos_alagoas` | 1. “Pela liberdade da Serra da Barriga!” · 2. “Das lagoas ao alto da serra, resistimos!” · 3. “Alagoas ergue sua bandeira!” |
| **BA** | Bahia | Nordeste | `carnaval_salvador` | 1. “Pela Baía de Todos-os-Santos!” · 2. “Avante, dois de julho na memória!” · 3. “O Recôncavo e o Sertão marcham juntos!” |
| **CE** | Ceará | Nordeste | `festa_jangada` | 1. “Terra da Luz e das jangadas!” · 2. “Com vento a favor, dominamos o mar!” · 3. “Da serra do Araripe às praias!” |
| **MA** | Maranhão | Nordeste | `bumba_meu_boi` | 1. “Pelos azulejos de São Luís e pelos cocais!” · 2. “A força do povo maranhense avança!” · 3. “Do litoral aos sertões de Caxias!” |
| **PB** | Paraíba | Nordeste | `sao_joao_campina` | 1. “Onde o sol nasce primeiro nas Américas!” · 2. “Nossa tropa entra pronta para vencer!” · 3. “Firmeza do litoral ao Cariri!” |
| **PE** | Pernambuco | Nordeste | `frevo_olinda` | 1. “Pelo Leão do Norte, oxente!” · 2. “Nossa liberdade não se dobra!” · 3. “Avante de Olinda ao Sertão!” |
| **PI** | Piauí | Nordeste | `sao_joao_nordeste` | 1. “No sol do sertão nós resistimos!” · 2. “Pela coragem do Jenipapo!” · 3. “Firmes na caatinga e nos vales!” |
| **RN** | Rio Grande do Norte | Nordeste | `carnatal_potiguar` | 1. “Do Forte dos Reis Magos às salinas!” · 2. “Flechas potiguares jamais falham!” · 3. “Pela bravura do Rio Grande do Norte!” |
| **SE** | Sergipe | Nordeste | `forro_caju` | 1. “Pequeno no mapa, gigante na defesa!” · 2. “Pelo povo de Serigy e de São Cristóvão!” · 3. “Ninguém toma nosso chão!” |
| **DF** | Distrito Federal | Centro-Oeste | `festa_estados` | 1. “Do Planalto Central para todo o Brasil!” · 2. “Erguemos o futuro em ritmo acelerado!” · 3. “Asas abertas sobre o Cerrado!” |
| **GO** | Goiás | Centro-Oeste | `cavalhadas_pirenopolis` | 1. “No coração do Cerrado brasileiro!” · 2. “Pelas chapadas e lavouras de Goiás!” · 3. “Firmes na estrada dos tropeiros!” |
| **MT** | Mato Grosso | Centro-Oeste | `siriri_cururu` | 1. “Onde a floresta encontra o Cerrado e o Pantanal!” · 2. “Olhos atentos sobre todo o horizonte!” · 3. “Pela diplomacia e grandeza de Mato Grosso!” |
| **MS** | Mato Grosso do Sul | Centro-Oeste | `festa_pantanal` | 1. “Pela fronteira e pelas águas do Pantanal!” · 2. “Cavalaria pronta nas planícies!” · 3. “A guarda de Dourados não recua!” |
| **ES** | Espírito Santo | Sudeste | `congo_capixaba` | 1. “Trabalha e confia, povo capixaba!” · 2. “Nossa costa é fortaleza viva!” · 3. “Da baía de Vitória às montanhas!” |
| **MG** | Minas Gerais | Sudeste | `congado_minas` | 1. “Uai, liberdade ainda que tardia!” · 2. “Das serras de ouro para o Brasil!” · 3. “Segura o passo, trem bom!” |
| **RJ** | Rio de Janeiro | Sudeste | `carnaval_rio` | 1. “Da Guanabara para os mares do sul!” · 2. “Mermão, nosso porto comanda o comércio!” · 3. “Firmeza entre o mar e a serra!” |
| **SP** | São Paulo | Sudeste | `virada_paulista` | 1. “Do planalto de Piratininga ao mar!” · 2. “Ciência, café e trabalho constroem nosso império!” · 3. “Seguimos adiante pelos rios e trilhos!” |
| **PR** | Paraná | Sul | `festa_pinhao_pr` | 1. “Dos pinheirais às cataratas!” · 2. “Pela rota dos tropeiros e do mate!” · 3. “Paraná segue firme e próspero!” |
| **RS** | Rio Grande do Sul | Sul | `semana_farroupilha` | 1. “Bah, tchê! Avante pelas coxilhas!” · 2. “Firmes na fronteira do Sul!” · 3. “Nenhum passo atrás no Pampa!” |
| **SC** | Santa Catarina | Sul | `oktoberfest_blumenau` | 1. “De Laguna à Ilha do Desterro!” · 2. “Terra e mar não detêm nosso avanço!” · 3. “Com a coragem de Anita Garibaldi!” |
