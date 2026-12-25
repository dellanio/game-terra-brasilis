# Catálogo de Assets 3D e Orçamentos Técnicos — Terra Brasilis

Este documento lista todos os modelos 3D necessários para substituir os placeholders procedurais por malhas `.glb` definitivas (GDD seção 11), incluindo IDs exatos em `public/assets/manifest.json`, orçamentos de triângulos, tamanho de textura, animações e fluxo de integração.

---

## 1. Direção Visual e Bloco de Estilo Fixo (Meshy / Blender)

Estilo: **low-poly estilizado em formato de maquete (diorama de tabuleiro)** com cores saturadas, silhuetas legíveis à distância da câmera estratégica e luz tropical.

Bloco de estilo fixo (colar em todo prompt de conceito / imagem-para-3D):

> `Stylized low-poly game asset, hand-painted flat colors, chunky proportions, clean silhouette, tabletop miniature look, soft matte materials, no text, neutral background.`

### Como substituir um placeholder procedural por `.glb`

1. Exporte o modelo em `.glb` com compressão Meshopt/Draco e pivô na base central `(0, 0, 0)`, altura normalizada entre `0.7` e `1.4` unidades.
2. Coloque o arquivo em `public/assets/models/<assetId>.glb`.
3. Registre a entrada em `public/assets/manifest.json`: `<assetId>: ./assets/models/<assetId>.glb`.
4. O `EntityRenderer` (`src/render/EntityRenderer.ts`) detecta e carrega o `.glb` sob demanda, aplicando automaticamente a cor primária/secundária da tribo e mantendo fallback procedural para itens ainda não exportados.

---

## 2. Orçamento Técnico por Categoria (GDD Seção 11)

| Categoria | Triângulos | Textura | Animações | Quantidade no Jogo |
| :--- | :--- | :--- | :--- | ---: |
| Unidade genérica | 1.500 – 3.000 | 1024 px | parado, andar, atacar, sofrer dano, morrer | 35 |
| Unidade única (27 tribos) | 1.500 – 3.000 | 1024 px | parado, andar, atacar, sofrer dano, morrer | 27 |
| Herói histórico (27 tribos) | 5.000 – 8.000 | 2048 px | 5 básicas + habilidade + vitória | 27 |
| Encantados do folclore | 3.000 – 6.000 | 1024 px | parado, mover/flutuar, agir/ataque | 8 |
| Centros de cidade, distritos e construções | 2.000 – 6.000 | 1024 px | Nenhuma (fumaça/bandeira via shader) | 70 |
| Vegetação, fauna e objetos de cenário | 200 – 800 | Atlas compartilhado (1024 px) | Balanço de copa via shader | 80 |
| Maravilhas Nacionais | 10.000 – 15.000 | 2048 px | Nenhuma | 7 |
| **Total de slots previstos** | — | — | — | **254** |

---

## 3. Unidades Genéricas (35 modelos · 1.500–3.000 tri · 1024 px)

| `assetId` | Nome | Era | Classe |
| :--- | :--- | :--- | :--- |
| `unit_infantaria_1` | Guerreiro de Borduna | Era 1 | infantaria |
| `unit_distancia_1` | Arqueiro | Era 1 | distancia |
| `unit_batedor` | Batedor | Era 1 | apoio |
| `unit_colono` | Colono | Era 1 | apoio |
| `unit_trabalhador` | Trabalhador | Era 1 | apoio |
| `unit_naval_1` | Canoa (Ubá) | Era 1 | naval |
| `unit_infantaria_2` | Lanceiro | Era 2 | infantaria |
| `unit_distancia_2` | Besteiro | Era 2 | distancia |
| `unit_cavalaria_2` | Batedor Montado | Era 2 | cavalaria |
| `unit_cerco_2` | Aríete | Era 2 | cerco |
| `unit_naval_2` | Caravela | Era 2 | naval |
| `unit_comercio_terra` | Tropa de Mulas | Era 2 | apoio |
| `unit_infantaria_3` | Terço de Ordenanças | Era 3 | infantaria |
| `unit_distancia_3` | Arcabuzeiro | Era 3 | distancia |
| `unit_cavalaria_3` | Dragão | Era 3 | cavalaria |
| `unit_cerco_3` | Bombarda | Era 3 | cerco |
| `unit_naval_3` | Nau | Era 3 | naval |
| `unit_comercio_agua` | Barcaça | Era 3 | apoio |
| `unit_infantaria_3` | Fuzileiro | Era 4 | infantaria |
| `unit_distancia_3` | Caçador | Era 4 | distancia |
| `unit_cavalaria_3` | Lanceiro a Cavalo | Era 4 | cavalaria |
| `unit_cerco_3` | Canhão de Campanha | Era 4 | cerco |
| `unit_naval_3` | Fragata | Era 4 | naval |
| `unit_trabalhador` | Engenheiro | Era 4 | apoio |
| `unit_infantaria_3` | Voluntário da Pátria | Era 5 | infantaria |
| `unit_distancia_3` | Atirador | Era 5 | distancia |
| `unit_cavalaria_3` | Cavalaria Ligeira | Era 5 | cavalaria |
| `unit_cerco_3` | Artilharia | Era 5 | cerco |
| `unit_naval_3` | Canhoneira Fluvial | Era 5 | naval |
| `unit_comercio_terra` | Trem de Suprimentos | Era 5 | apoio |
| `unit_infantaria_3` | Infantaria de Selva | Era 6 | infantaria |
| `unit_distancia_3` | Morteiro | Era 6 | distancia |
| `unit_cavalaria_3` | Blindado | Era 6 | cavalaria |
| `unit_cerco_3` | Artilharia Pesada | Era 6 | cerco |
| `unit_naval_3` | Corveta | Era 6 | naval |

## 4. Unidades Únicas das 27 Tribos (27 modelos · 1.500–3.000 tri · 1024 px)

| `assetId` | Nome | Tribo | Era |
| :--- | :--- | :--- | :--- |
| `unit_am_canoa` | Canoa de Guerra Manaó | amazonas | Era 1 |
| `unit_pe_henriques` | Terço dos Henriques | pernambuco | Era 2 |
| `unit_pi_vaqueiro` | Vaqueiro do Jenipapo | piaui | Era 2 |
| `unit_mg_dragoes` | Dragões de Minas | minas_gerais | Era 3 |
| `unit_ms_guaicuru` | Cavaleiro Guaicuru | mato_grosso_do_sul | Era 2 |
| `unit_rs_lanceiro` | Lanceiro Negro | rio_grande_do_sul | Era 3 |
| `unit_distancia_2` | Seringueiro Armado | acre | Era 2 |
| `unit_infantaria_2` | Guarnição de Macapá | amapa | Era 2 |
| `unit_infantaria_2` | Cabano | para | Era 2 |
| `unit_infantaria_3` | Guarda Territorial | rondonia | Era 3 |
| `unit_cavalaria_2` | Vaqueiro do Lavrado | roraima | Era 2 |
| `unit_naval_1` | Canoeiro do Araguaia | tocantins | Era 1 |
| `unit_infantaria_2` | Guerreiro de Palmares | alagoas | Era 2 |
| `unit_infantaria_3` | Batalhão dos Periquitos | bahia | Era 3 |
| `unit_naval_1` | Jangadeiro | ceara | Era 1 |
| `unit_infantaria_2` | Balaio | maranhao | Era 2 |
| `unit_infantaria_2` | Terço da Insurreição | paraiba | Era 2 |
| `unit_distancia_1` | Arqueiro Potiguar | rio_grande_do_norte | Era 1 |
| `unit_infantaria_1` | Guerreiro de Serigy | sergipe | Era 1 |
| `unit_trabalhador` | Candango | distrito_federal | Era 1 |
| `unit_cavalaria_2` | Tropeiro Goiano | goias | Era 2 |
| `unit_batedor` | Comissão Rondon | mato_grosso | Era 2 |
| `unit_distancia_2` | Miliciano Capixaba | espirito_santo | Era 2 |
| `unit_infantaria_3` | Fuzileiro Naval | rio_de_janeiro | Era 3 |
| `unit_infantaria_2` | Monção | sao_paulo | Era 2 |
| `unit_cavalaria_2` | Tropeiro dos Pinhais | parana | Era 2 |
| `unit_naval_2` | Lanchão Juliano | santa_catarina | Era 2 |

## 5. Heróis Históricos (27 modelos · 5.000–8.000 tri · 2048 px)

*Nota GDD: retratos estilizados baseados em iconografia histórica, nunca fotorrealismo.*

| `assetId` | Herói | Tribo | Classe |
| :--- | :--- | :--- | :--- |
| `hero_general` | Plácido de Castro | acre | general |
| `hero_general` | Cabralzinho | amapa | general |
| `hero_general` | Ajuricaba | amazonas | general |
| `hero_general` | Eduardo Angelim | para | general |
| `hero_governador` | Aluízio Ferreira | rondonia | governador |
| `hero_governador` | Lobo d'Almada | roraima | governador |
| `hero_governador` | Teotônio Segurado | tocantins | governador |
| `hero_general` | Zumbi dos Palmares | alagoas | general |
| `hero_general` | Maria Quitéria | bahia | general |
| `hero_desbravador` | Dragão do Mar | ceara | desbravador |
| `hero_general` | Negro Cosme | maranhao | general |
| `hero_general` | André Vidal de Negreiros | paraiba | general |
| `hero_governador` | Frei Caneca | pernambuco | governador |
| `hero_general` | Mandu Ladino | piaui | general |
| `hero_general` | Felipe Camarão (Poti) | rio_grande_do_norte | general |
| `hero_general` | Serigy | sergipe | general |
| `hero_governador` | Juscelino Kubitschek | distrito_federal | governador |
| `hero_governador` | Pedro Ludovico Teixeira | goias | governador |
| `hero_desbravador` | Marechal Cândido Rondon | mato_grosso | desbravador |
| `hero_general` | Antônio João Ribeiro | mato_grosso_do_sul | general |
| `hero_general` | Maria Ortiz | espirito_santo | general |
| `hero_general` | Tiradentes | minas_gerais | general |
| `hero_general` | Arariboia | rio_de_janeiro | general |
| `hero_governador` | José Bonifácio | sao_paulo | governador |
| `hero_governador` | Barão do Serro Azul | parana | governador |
| `hero_general` | Bento Gonçalves | rio_grande_do_sul | general |
| `hero_general` | Anita Garibaldi | santa_catarina | general |

## 6. Encantados do Folclore (8 modelos · 3.000–6.000 tri · 1024 px)

| `assetId` | Encantado | Biomas |
| :--- | :--- | :--- |
| `enc_curupira` | Curupira | amazonia/mata_atlantica |
| `enc_saci` | Saci-Pererê | cerrado/mata_atlantica |
| `enc_iara` | Iara | amazonia/pantanal/agua |
| `enc_boitata` | Boitatá | pampa/cerrado |
| `enc_mapinguari` | Mapinguari | amazonia |
| `enc_boto` | Boto Encantado | amazonia/pantanal |
| `enc_cuca` | Cuca | amazonia/mata_atlantica/cerrado/caatinga/pantanal/pampa |
| `enc_caipora` | Caipora | caatinga/cerrado |

## 7. Maravilhas Nacionais (7 modelos · 10.000–15.000 tri · 2048 px)

| `assetId` | Maravilha | Era |
| :--- | :--- | :--- |
| `wonder_estrada_real` | Estrada Real | Era 3 |
| `wonder_porto_santos` | Porto de Santos | Era 4 |
| `wonder_lacerda` | Elevador Lacerda | Era 4 |
| `wonder_teatro_amazonas` | Teatro Amazonas | Era 5 |
| `wonder_madeira_mamore` | Estrada de Ferro Madeira-Mamoré | Era 5 |
| `wonder_itaipu` | Usina de Itaipu | Era 6 |
| `wonder_plano_piloto` | Plano Piloto | Era 6 |

## 8. Centros de Cidade, Distritos e Construções (70 modelos · 2.000–6.000 tri · 1024 px)

### Arquitetura de Centros de Cidade por Era e Bioma (10 variações)
- `city_maloca` (Era 1 Amazônia) · `city_taipa` (Era 1–2 Cerrado/Caatinga) · `city_palafita` (Pantanal/Rios) · `city_estancia` (Pampa) · `city_colonial_azulejo` (Era 2–3 Litoral/Mata Atlântica) · `city_sobrado_imperial` (Era 4) · `city_art_deco` (Era 5) · `city_modernista` (Era 6) · `city_aldeia_livre` (Povos Livres) · `city_quilombo` (Quilombo).

### Distritos (6 modelos)
| `assetId` | Distrito |
| :--- | :--- |
| `dist_centro` | Centro |
| `dist_engenho` | Engenho / Fazenda |
| `dist_porto` | Porto |
| `dist_quartel` | Quartel |
| `dist_oficina` | Oficina |
| `dist_liceu` | Liceu |

### Construções, Fortificações e Obras Únicas (54 modelos)
| `assetId` | Nome | Escopo | Era |
| :--- | :--- | :--- | :--- |
| `bld_casa_camara` | Casa de Câmara | generico | Era 1 |
| `bld_celeiro` | Celeiro | generico | Era 1 |
| `bld_casa_farinha` | Casa de Farinha | generico | Era 1 |
| `fort_palicada` | Paliçada | generico | Era 1 |
| `fort_taipa` | Muralha de Taipa | generico | Era 2 |
| `fort_pedra` | Forte de Pedra | generico | Era 3 |
| `fort_fortaleza` | Fortaleza Abaluartada | generico | Era 4 |
| `bld_ferraria` | Ferraria | generico | Era 2 |
| `bld_engenho` | Engenho Colonial | generico | Era 2 |
| `bld_trapiche` | Trapiche | generico | Era 2 |
| `bld_escola` | Escola | generico | Era 2 |
| `bld_mercado` | Mercado Municipal | generico | Era 3 |
| `bld_alfandega` | Alfândega | generico | Era 3 |
| `bld_paco_armas` | Paço de Armas | generico | Era 3 |
| `bld_ferraria` | Fundição | generico | Era 3 |
| `bld_casa_camara` | Prefeitura | generico | Era 4 |
| `bld_engenho` | Terreiro de Café | generico | Era 4 |
| `bld_trapiche` | Estaleiro | generico | Era 4 |
| `bld_paco_armas` | Arsenal | generico | Era 4 |
| `bld_escola` | Jardim Botânico | generico | Era 4 |
| `bld_escola` | Universidade | generico | Era 4 |
| `bld_celeiro` | Silo | generico | Era 5 |
| `bld_ferraria` | Fábrica | generico | Era 5 |
| `bld_alfandega` | Terminal Portuário | generico | Era 5 |
| `bld_paco_armas` | Academia Militar | generico | Era 5 |
| `bld_ferraria` | Usina Hidrelétrica | generico | Era 6 |
| `bld_escola` | Instituto de Pesquisa | generico | Era 6 |
| `bld_am_mercado` | Mercado Fluvial de Manaus | amazonas | Era 2 |
| `bld_pe_engenho` | Engenho Real de Olinda | pernambuco | Era 2 |
| `bld_pi_curral` | Fazenda de Gado Sertaneja | piaui | Era 1 |
| `bld_mg_fundicao` | Casa de Fundição de Vila Rica | minas_gerais | Era 2 |
| `bld_ms_posto` | Colônia Militar de Fronteira | mato_grosso_do_sul | Era 2 |
| `bld_rs_estancia` | Estância do Pampa | rio_grande_do_sul | Era 2 |
| `bld_ferraria` | Barracão do Seringal | acre | Era 2 |
| `bld_paco_armas` | Baluarte São José | amapa | Era 2 |
| `bld_trapiche` | Mercado Ver-o-Peso | para | Era 2 |
| `bld_ferraria` | Estação do Guaporé | rondonia | Era 2 |
| `bld_celeiro` | Fazenda Nacional do Rio Branco | roraima | Era 1 |
| `bld_trapiche` | Porto Real do Araguaia | tocantins | Era 2 |
| `bld_paco_armas` | Mocambo Fortificado | alagoas | Era 1 |
| `bld_mercado` | Mercado do Porto de Salvador | bahia | Era 2 |
| `bld_trapiche` | Estaleiro de Jangadas | ceara | Era 1 |
| `bld_casa_camara` | Casarão de Comércio de São Luís | maranhao | Era 2 |
| `bld_paco_armas` | Forte de Santa Catarina | paraiba | Era 2 |
| `bld_ferraria` | Salina Real de Mossoró | rio_grande_do_norte | Era 2 |
| `bld_trapiche` | Trapiche de São Cristóvão | sergipe | Era 2 |
| `bld_casa_camara` | Palácio Modernista | distrito_federal | Era 2 |
| `bld_celeiro` | Casa de Fundição de Vila Boa | goias | Era 2 |
| `bld_escola` | Estação Telegráfica de Rondon | mato_grosso | Era 2 |
| `bld_trapiche` | Forte São João da Ilha | espirito_santo | Era 2 |
| `bld_trapiche` | Arsenal da Marinha da Guanabara | rio_de_janeiro | Era 2 |
| `bld_escola` | Armazém Paulista de Café | sao_paulo | Era 2 |
| `bld_ferraria` | Engenho de Erva-Mate | parana | Era 2 |
| `bld_trapiche` | Estaleiro de Laguna | santa_catarina | Era 2 |

## 9. Vegetação, Recursos e Objetos de Cenário (80 modelos · 200–800 tri · Atlas compartilhado)

| Grupo | Bioma / Uso | Exemplos de Props (`prop_*`) | Qtd. |
| :--- | :--- | :--- | ---: |
| Amazônia | Floresta densa e igapó | `prop_samauma_1..3`, `prop_vitoria_regia`, `prop_seringueira`, `prop_acai`, `prop_castanheira`, `prop_palafita_rio`, `prop_arara`, `prop_onca` | 12 |
| Mata Atlântica | Serra e encosta | `prop_pau_brasil_1..2`, `prop_quaresmeira`, `prop_palmeira_jucara`, `prop_cachoeira`, `prop_bromelia`, `prop_rocha_serra`, `prop_tucano`, `prop_mico_leao` | 12 |
| Cerrado | Chapadas e veredas | `prop_ipe_amarelo_1..2`, `prop_arvore_torta_1..3`, `prop_buriti_vereda`, `prop_cupinzeiro`, `prop_chapada_rocha`, `prop_lobo_guara`, `prop_ema` | 12 |
| Caatinga | Sertão seco/verde | `prop_mandacaru_1..2`, `prop_xique_xique`, `prop_juazeiro`, `prop_lajedo`, `prop_acude`, `prop_carcara`, `prop_asa_branca` | 10 |
| Pantanal | Alagado e capões | `prop_ipe_rosa`, `prop_caranda`, `prop_capao_pantanal`, `prop_corixo`, `prop_tuiuiu`, `prop_jacare`, `prop_capivara` | 10 |
| Pampa | Coxilhas e campos | `prop_umbu`, `prop_araucaria_1..2`, `prop_cerca_pedra`, `prop_capao_sul`, `prop_quero_quero`, `prop_cavalo_pampa` | 8 |
| Litoral e Melhorias | Costa e recursos | `prop_coqueiro_1..2`, `prop_mangue`, `prop_duna`, `prop_recife`, `prop_roca`, `prop_engenho_moenda`, `prop_mina_boca`, `prop_garimpo`, `prop_curral`, `prop_salina`, `prop_poco_petroleo`, `prop_forte_isolado`, `prop_porto_trapiche`, `prop_estrada_marco`, `prop_ferrovia_trilho`, `prop_tartaruga` | 16 |

---

## 10. Estado Atual no Build de Produção

- Terreno hexagonal, relevo, variação sazonal (Caatinga seca/verde e Pantanal seco/alagado), água com cor por bacia (shader GLSL), bordas territoriais, bandeiras, névoa de guerra e vegetação instanciada (`InstancedMesh`) já rodam nativamente no motor.
- Todas as unidades, heróis, encantados, cidades, distritos e maravilhas possuem miniaturas procedurais distintas por classe/tribo enquanto os `.glb` do Meshy/Blender podem ser plugados gradualmente sem alterar uma linha de código.

---

## Cidades, distritos, melhorias e Maravilhas (maquetes procedurais)

Tudo é montado em código por `src/render/kit/ModelBuilder.ts` (primitivas fundidas numa geometria só, cor por vértice): 0 bytes de download, uma chamada de desenho por cidade e a cor exata do estado em aro, telhados, muralha e bandeira.

| Era do dono | Estágio | Peça central | Casas |
| :--- | :--- | :--- | :--- |
| 1 | aldeia | maloca de palha | por bioma: palafita, oca comprida, choça de taipa, toldo |
| 2 e 3 | vila colonial | paço de duas torres (capital) ou matriz | por região: azulejo (NE), barrado (SE), adobe (CO), enxaimel (S), palafita (N) |
| 4 | vila imperial | a mesma com mais um andar e cúpula | sobrados |
| 5 e 6 | cidade moderna | torre-sede e palácio de colunas, ou prefeitura com relógio | prédios; na era 6 ficam mais altos |

- O sotaque regional vem de quem FUNDOU a cidade; cores e era, de quem manda hoje.
- Muralha (`fortificationLevel`): paliçada, taipa com telha, pedra com torres, baluartes com canhões. A frente fica aberta para a guarnição.
- Edifícios internos: os 54 aparecem, por categoria (`cityPropFor`): quartel, porto, mercado, usina, fábrica, escola, celeiro. Muralhas e sedes se leem pela muralha e pela peça central. Se faltar vaga, vale a ordem acima.
- As 7 Maravilhas têm marco próprio (`WonderModels.ts`). Os 5 distritos construíveis têm versão antiga (eras 1 a 4) e moderna (5 e 6); o distrito `centro` é a própria cidade. As 11 melhorias têm modelo próprio (`TileModels.ts`).
- Dano (`getCityDamageTier`): fumaça até 80% da vida, focos de fogo até 55%, em chamas e chamuscada até 30%.
- Instantes no mapa: conquista (bandeira desce e sobe na cor nova), mudança de era, obra pronta e crescimento.
- Orçamento testado em `tests/kit-models.test.ts`: até 4.500 triângulos por cidade e 2.500 por peça.
- Os 15 GLBs `building_*`, `wall_*` e `fence_*` do KayKit não são mais usados pelo jogo; seguem no pacote até alguém decidir retirá-los.

---

## Atlas em uso no tabuleiro

O [atlas de referência](atlas/Atlas%20dos%20personagens.html) corresponde a 67 unidades, 27 heróis e 8 encantados. Consulte a [prancha 3D](atlas/miniaturas.png) e o [guia de geração e validação](atlas/README.md). Os arquivos individuais em `public/assets/units/atlas` têm prioridade no mapa; de perto entram os de `public/assets/units/atlas-perto`.

## Catálogo anterior e modelos de reserva

Cada unidade tem uma linha em `src/render/unitLooks.ts` (`UNIT_LOOKS`). O visual é uma das 12 GLB do Meshy, uma peça procedural de `src/render/kit/UnitKit.ts`, ou a GLB com banho de cor e acessórios. Não há mais regra por classe, então nenhuma unidade herda o boneco de outra era; `tests/unit-looks.test.ts` cobra isso.

- Toda unidade tem o disco na cor primária do estado; as peças procedurais levam também farda, manta ou faixa nas cores exatas.
- As 27 únicas têm corpo próprio ou estandarte do estado (primária, faixa secundária e disco dourado) atrás do ombro. As quatro embarcações únicas têm casco exclusivo.
- Enquanto a GLB não chega (ou se faltar) aparece uma peça procedural da mesma família.
- Os 27 heróis usam o mesmo kit por classe (general a cavalo, governador, desbravador), com estandarte mais alto.
- Coluna "Antes": o modelo que a unidade usava até a revisão. Estavam fora da era ou da função: besteiro (arco indígena), aríete (canhão), galeão, nau e fragata (a mesma caravela), voluntário e infantaria de selva (barretina de 1820), morteiro (mosqueteiro de casaca), submarino, corveta, destróier e porta-aviões (couraçado), tropa de mulas, trem e engenheiro (colono de enxada).
- `public/assets/manifest.json` não é mais lido pelo jogo (só guardava escala dos bonecos antigos).

| Unidade | Era | Estado | Antes | Agora | GLB | Triângulos procedurais |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Guerreiro de Borduna (`guerreiro_borduna`) | 1 |  | guerreiro | guerreiro com borduna e cocar | `guerreiro` |  |
| Arqueiro (`arqueiro`) | 1 |  | arqueiro | arqueiro indígena | `arqueiro` |  |
| Batedor (`batedor`) | 1 |  | colono | batedor de lança leve, sem cocar | não | 791 |
| Colono (`colono`) | 1 |  | colono | colono de enxada com carrinho de mudança | `colono` | 424 |
| Trabalhador (`trabalhador`) | 1 |  | colono | trabalhador de picareta e fardo | não | 786 |
| Canoa (Ubá) (`canoa`) | 1 |  | canoa | canoa ubá | `canoa` |  |
| Lanceiro (`lanceiro`) | 2 |  | lanceiro | lanceiro de morrião e rodela | `lanceiro` |  |
| Besteiro (`besteiro`) | 2 |  | arqueiro | besteiro de morrião | não | 892 |
| Batedor Montado (`batedor_montado`) | 2 |  | cavaleiro | cavaleiro de chapéu de couro | `cavaleiro` |  |
| Aríete (`ariete`) | 2 |  | canhao | aríete coberto sobre rodas | não | 856 |
| Caravela (`caravela`) | 2 |  | caravela | caravela | `caravela` |  |
| Tropa de Mulas (`tropa_mulas`) | 2 |  | colono | mula com bruacas | não | 724 |
| Terço de Ordenanças (`terco_ordenancas`) | 3 |  | lanceiro | lanceiro com piques longos do terço | `lanceiro` com banho de cor | 96 |
| Arcabuzeiro (`arcabuzeiro`) | 3 |  | mosqueteiro | mosqueteiro de casaca | `mosqueteiro` |  |
| Dragão (`dragao`) | 3 |  | cavaleiro | dragão de tricórnio e sabre | não | 1386 |
| Bombarda (`bombarda`) | 3 |  | canhao | canhão de bronze | `canhao` |  |
| Nau (`nau`) | 3 |  | caravela | nau de dois mastros | não | 557 |
| Galeão (`galeao`) | 3 |  | caravela | galeão de três mastros e castelo alto | não | 777 |
| Barcaça (`barcaca`) | 3 |  | caravela | barcaça de carga | não | 193 |
| Fuzileiro (`fuzileiro`) | 4 |  | fuzileiro | fuzileiro imperial de barretina | `fuzileiro` |  |
| Caçador (`cacador`) | 4 |  | mosqueteiro | atirador de casaca verde-mata com fardo | `mosqueteiro` com banho de cor | 12 |
| Lanceiro a Cavalo (`lanceiro_cavalo`) | 4 |  | cavaleiro | lanceiro imperial em cavalo claro | não | 1386 |
| Canhão de Campanha (`canhao_campanha`) | 4 |  | canhao | canhão de ferro com cofre de munição | `canhao` com banho de cor | 192 |
| Fragata (`fragata`) | 4 |  | caravela | fragata preta de faixa branca | não | 857 |
| Engenheiro (`engenheiro`) | 4 |  | colono | engenheiro com teodolito | não | 932 |
| Voluntário da Pátria (`voluntario_patria`) | 5 |  | fuzileiro | voluntário de quepe e baioneta | não | 850 |
| Atirador (`atirador`) | 5 |  | mosqueteiro | atirador republicano de cáqui | não | 838 |
| Cavalaria Ligeira (`cavalaria_ligeira`) | 5 |  | cavaleiro | cavalaria de cáqui em cavalo escuro | não | 1410 |
| Artilharia (`artilharia_unit`) | 5 |  | canhao | canhão de tiro rápido com escudo | não | 500 |
| Canhoneira Fluvial (`canhoneira_fluvial`) | 5 |  | couracado | monitor fluvial de rodas de pás | não | 377 |
| Couraçado (`couracado`) | 5 |  | couracado | couraçado Minas Geraes | `couracado` |  |
| Submarino (`submarino`) | 5 |  | couracado | submarino | não | 332 |
| Trem de Suprimentos (`trem_suprimentos`) | 5 |  | colono | locomotiva e vagão de mantimentos | não | 716 |
| Infantaria de Selva (`infantaria_selva`) | 6 |  | fuzileiro | guerreiro de selva de boina e fuzil | não | 794 |
| Morteiro (`morteiro`) | 6 |  | mosqueteiro | morteiro e municiador | não | 936 |
| Blindado (`blindado`) | 6 |  | blindado | carro de combate | `blindado` |  |
| Artilharia Pesada (`artilharia_pesada`) | 6 |  | canhao | obuseiro autopropulsado | não | 472 |
| Corveta (`corveta`) | 6 |  | couracado | corveta com helicóptero | não | 386 |
| Destróier (`destroier`) | 6 |  | couracado | contratorpedeiro de duas chaminés | não | 426 |
| Porta-Aviões (`porta_avioes`) | 6 |  | couracado | porta-aviões | não | 298 |
| Canoa de Guerra Manaó (`canoa_manao`) | 1 | Amazonas | canoa | canoa de guerra com remadores e arqueiro | não | 2484 |
| Terço dos Henriques (`terco_henriques`) | 2 | Pernambuco | lanceiro | terço negro de rodela e espada | não | 997 |
| Vaqueiro do Jenipapo (`vaqueiro_jenipapo`) | 2 | Piauí | lanceiro | vaqueiro a pé de gibão e facão | não | 908 |
| Dragões de Minas (`dragoes_minas`) | 3 | Minas Gerais | cavaleiro | dragão de gala em cavalo baio | não | 1543 |
| Cavaleiro Guaicuru (`cavaleiro_guaicuru`) | 2 | Mato Grosso do Sul | cavaleiro | Guaicuru de cocar em cavalo malhado | não | 1672 |
| Lanceiro Negro (`lanceiro_negro`) | 3 | Rio Grande do Sul | cavaleiro | lanceiro farroupilha de lenço | não | 1552 |
| Seringueiro Armado (`seringueiro_armado`) | 2 | Acre | arqueiro | seringueiro com tigela e espingarda | não | 955 |
| Guarnição de Macapá (`guarnicao_macapa`) | 2 | Amapá | lanceiro | lanceiro da fortaleza com escudo de madeira | `lanceiro` com banho de cor | 149 |
| Cabano (`cabano`) | 2 | Pará | lanceiro | cabano de camisa vermelha e facão | não | 895 |
| Guarda Territorial (`guarda_territorial`) | 3 | Rondônia | lanceiro | guarda de fronteira de capacete de cortiça | não | 1029 |
| Vaqueiro do Lavrado (`vaqueiro_lavrado`) | 2 | Roraima | cavaleiro | vaqueiro do lavrado em cavalo lavradeiro | não | 1555 |
| Canoeiro do Araguaia (`canoeiro_araguaia`) | 1 | Tocantins | canoa | canoa longa com lanceiro na proa | não | 2428 |
| Guerreiro de Palmares (`guerreiro_palmares`) | 2 | Alagoas | lanceiro | guerreiro quilombola de lança e rodela | não | 1016 |
| Batalhão dos Periquitos (`batalhao_periquitos`) | 3 | Bahia | lanceiro | infante de farda verde-periquito | não | 943 |
| Jangadeiro (`jangadeiro`) | 1 | Ceará | canoa | jangada de vela triangular | não | 911 |
| Balaio (`balaio`) | 2 | Maranhão | lanceiro | balaio de cesto e machado | não | 963 |
| Terço da Insurreição (`terco_insurreicao`) | 2 | Paraíba | lanceiro | terço restaurador de chapéu largo | não | 995 |
| Arqueiro Potiguar (`arqueiro_potiguar`) | 1 | Rio Grande do Norte | arqueiro | arqueiro indígena com estandarte | `arqueiro` com banho de cor | 137 |
| Guerreiro de Serigy (`guerreiro_serigy`) | 1 | Sergipe | guerreiro | cacique de cocar alto, borduna e escudo | não | 1056 |
| Candango (`candango`) | 1 | Distrito Federal | colono | candango de capacete de obra e pá | não | 893 |
| Tropeiro Goiano (`tropeiro_goiano`) | 2 | Goiás | cavaleiro | tropeiro de poncho ocre com fardos | não | 1607 |
| Comissão Rondon (`comissao_rondon`) | 2 | Mato Grosso | colono | sertanista com teodolito e mochila | não | 1041 |
| Miliciano Capixaba (`miliciano_capixaba`) | 2 | Espírito Santo | arqueiro | miliciano de tricórnio e mosquete | não | 935 |
| Fuzileiro Naval (`fuzileiro_naval`) | 3 | Rio de Janeiro | lanceiro | fuzileiro naval de farda branca | não | 931 |
| Monção (`moncao_sp`) | 2 | São Paulo | lanceiro | monçoeiro de chapelão e remo | não | 975 |
| Tropeiro dos Pinhais (`tropeiro_pr`) | 2 | Paraná | cavaleiro | tropeiro de poncho verde | não | 1564 |
| Lanchão Juliano (`lanchao_juliano`) | 2 | Santa Catarina | caravela | lanchão corsário de dois mastros | não | 606 |

### Como cada unidade luta

`src/render/combatStyle.ts` diz, para cada unidade, o gesto do corpo, o projétil, o clarão, o impacto e a força do tremor. `CombatVfx.ts` desenha. Nada usa esqueleto: são chaves de pose (avanço, inclinação, giro, achatamento) aplicadas à miniatura, com o disco plantado.

| Golpe | Gesto | O que se vê |
|---|---|---|
| Borduna | pancada de cima para baixo | anel de poeira e lascas |
| Lança | recuo e estocada longa | faísca de corte |
| Lâmina | giro de talho | faísca de corte |
| Baioneta | corrida curta e estocada | faísca de corte |
| Cavalaria | empina, galopa, atropela | poeira grossa |
| Aríete | duas batidas, a segunda forte | poeira grossa |
| Blindado | avança e dispara à queima-roupa | clarão, bola de fogo |
| Flecha, azagaia, besta | puxa e solta | arco alto na flecha, rasante no virote |
| Mosquete | coice forte | clarão e nuvem branca de pólvora |
| Fuzil | três disparos | três traçantes |
| Canhão, obus, morteiro | recuo da carreta | bala em arco baixo, alto e muito alto; explosão |
| Navio à vela | mostra o costado | quatro tiros em sequência |
| Couraçado, corveta, destróier | recuo da torre | salva de dois |
| Submarino, porta-aviões | mergulha a proa / lança aviões | esteira de torpedo / três aviões que bombardeiam |

Quedas: gente tomba para trás, cavaleiro cai de lado, navio aderna e afunda, máquina salta e explode. Quem vence dá dois pulos com um aro na cor do estado. O teste `tests/combat-style.test.ts` limita o golpe com morte a 1,25 s.

### As 12 GLB (Meshy)

- `UNIT_MODEL_SPECS` guarda, por modelo, a altura alvo (em raios de hexágono) e o giro que põe a frente de ação em +Z. A pose de descanso fica em `UNIT_LOOKS`. A normalização (pés no disco, centro, altura, raio máximo de 0,8 R) é feita por matriz em tempo de execução; o arquivo não precisa vir normalizado.
- Uma geometria e um material por modelo, compartilhados por todas as unidades; o piscar vermelho e o sumiço na morte usam uma cópia do material só enquanto duram.
- Peso atual: os 12 modelos estão comprimidos (WebP de 512 px + meshopt): 1,03 MB no total, de 53 a 136 KB cada. Os 4 das eras 3 a 6 (`mosqueteiro`, `fuzileiro`, `blindado`, `couracado`) caíram de 12,3 MB para 395 KB em 2026-12-12. O carregador aceita `EXT_meshopt_compression`, `KHR_mesh_quantization` e `EXT_texture_webp`. Os arquivos brutos ficam em `.tmp-packs/meshy/` (fora do pacote).
- Giros medidos por captura: mosquete, cano do blindado e proa do couraçado apontam para o lado no arquivo (`yaw` -1,0, π/2 e π/2); parado, o mosqueteiro mira em 3/4, o blindado mostra o cano à esquerda e o couraçado fica de proa à direita.

## Realces do mapa

Constantes no topo de `src/render/MapMesh.ts`: movimento `#E9B949` com borda `#FFF3C4`, ataque `#C93B2B` pulsando a 1,2 Hz, seleção em aro tracejado `#F4A261` que gira. Passam por `displayColor` para sair na tela com a cor certa, menos a borda creme: compensada ela acende o bloom e lava os discos de facção vizinhos.

Capturas de antes e depois da revisão visual: `docs/capturas/revisao-visual/`.
