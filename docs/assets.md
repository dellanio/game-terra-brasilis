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

## Miniaturas de unidade da Reforma 4X (Meshy, 12 modelos)

As unidades usam miniaturas GLB estáticas (sem esqueleto) em `public/assets/units/`, carregadas sob demanda por `src/render/UnitModels.ts`. Enquanto o arquivo não chega, ou se faltar, vale a miniatura procedural antiga.

| Classe (`unitClass`) | Era | Arquivo |
| :--- | :--- | :--- |
| `infantaria` | 1 | `guerreiro.glb` |
| `infantaria` | 2 e 3 | `lanceiro.glb` |
| `infantaria` | 4 em diante | `fuzileiro.glb` |
| `distancia` | 1 e 2 | `arqueiro.glb` |
| `distancia` | 3 em diante (arcabuzeiro, caçador, atirador e, por ora, o morteiro) | `mosqueteiro.glb` |
| `cavalaria` | 1 a 5 | `cavaleiro.glb` |
| `cavalaria` | 6 | `blindado.glb` |
| `cerco` | qualquer | `canhao.glb` |
| `naval` (inclui a barcaça de apoio) | 1 | `canoa.glb` |
| `naval` | 2 a 4 | `caravela.glb` |
| `naval` | 5 em diante | `couracado.glb` |
| `apoio` | qualquer | `colono.glb` |
| `heroi` | qualquer | procedural (sem GLB) |

- O mapeamento fica num só lugar: `UNIT_CLASS_MODELS` (classe e era mínima) e `UNIT_DEF_MODELS` (exceção por `defId`) em `src/render/UnitModels.ts`. Para as eras 4 a 6 basta acrescentar o modelo em `UNIT_MODEL_SPECS` e uma linha com `minEra`.
- `UNIT_MODEL_SPECS` guarda, por modelo, a altura alvo (em raios de hexágono), o giro que põe a frente de ação em +Z e a pose de descanso. A normalização (pés no disco, centro, altura, raio máximo de 0,8 R) é feita por matriz em tempo de execução; o arquivo não precisa vir normalizado.
- Uma geometria e um material por modelo, compartilhados por todas as unidades; o piscar vermelho e o sumiço na morte usam uma cópia do material só enquanto duram.
- Peso atual: os 12 modelos estão comprimidos (WebP de 512 px + meshopt): 1,03 MB no total, de 53 a 136 KB cada. Os 4 das eras 3 a 6 (`mosqueteiro`, `fuzileiro`, `blindado`, `couracado`) caíram de 12,3 MB para 395 KB em 2026-12-12. O carregador aceita `EXT_meshopt_compression`, `KHR_mesh_quantization` e `EXT_texture_webp`. Os arquivos brutos ficam em `.tmp-packs/meshy/` (fora do pacote).
- Giros medidos por captura: mosquete, cano do blindado e proa do couraçado apontam para o lado no arquivo (`yaw` -1,0, π/2 e π/2); parado, o mosqueteiro mira em 3/4, o blindado mostra o cano à esquerda e o couraçado fica de proa à direita.
