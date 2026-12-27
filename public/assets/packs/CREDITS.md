# Créditos e Licenças dos Packs 3D — Terra Brasilis

Todos os packs gratuitos integrados abaixo são licenciados sob **CC0 1.0 Universal (Domínio Público)**. As licenças originais estão preservadas ao lado dos arquivos de cada pack.

| Pack | Autor | Licença | URL Oficial | Data do Download | Arquivos Integrados | Modificações Aplicadas |
|---|---|---|---|---|---|---|
| KayKit: Medieval Hexagon Pack (v1.0) | Kay Lousberg | CC0 1.0 ([LICENSE.txt](./kaykit-medieval-hexagon/LICENSE.txt)) | https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 | 2026-12-05 | **Fase 1 (22 GLBs):** `hex_grass`, `hex_grass_bottom`, `hex_grass_sloped_high`, `hex_grass_sloped_low`, `hex_water`, `hill_single_A/B/C`, `hills_A/B/C`, `mountain_A/B/C`, `mountain_A/B/C_grass`, `rock_single_A/B/C/D/E` + 7 atlas `128x128` derivativos de `hexagons_medieval.png` | Remapeamento UV da parede vertical de `hex_grass*` para a célula de estratos de terra (`c2r1`); remoção de textura 1024px embutida; compressão `meshopt` (`@gltf-transform/cli 4.5.1`, dedup/prune/weld); escala em runtime `0.8660254` (`1 / 1.1547`) para circunradius `HEX_RADIUS = 1.0`; recoloração da paleta para 6 biomas brasileiros + pergaminho (`Azulejo & Madeira de Lei`). |
| Quaternius: Ultimate Nature Pack (Jun 2019) | Quaternius (Tomás Laulhé) | CC0 1.0 ([LICENSE.txt](./quaternius-ultimate-nature/LICENSE.txt)) | https://quaternius.com/packs/ultimatenature.html (espelho OpenGameArt: https://opengameart.org/sites/default/files/ultimate_nature_pack_by_quaternius_1.zip) | 2026-12-05 | Licença copiada na Fase 1; seleção de vegetação tropical (palmeiras, cactos, vitória-régia, árvores, capins, arbustos, pedras e lavoura) preparada para conversão em GLB na Fase 2. | Conversão OBJ/FBX para GLB otimizado com `meshopt` e recoloração para os biomas brasileiros (Fase 2). |

### Reforma 4X: kit de cidade (KayKit Medieval Hexagon Pack, mesma licença CC0 1.0)

Arquivos adicionados em `kaykit-medieval-hexagon/glb/` (15 GLBs, 280.600 bytes) e `kaykit-medieval-hexagon/atlases/hexagons_medieval.png` (atlas original do pack, 15.783 bytes):
`building_castle`, `building_home_A`, `building_home_B`, `building_market`, `building_tavern`, `building_church`, `building_tower_A`, `building_well`, `building_tower_base`, `wall_straight`, `wall_straight_gate`, `fence_wood_straight`, `fence_wood_straight_gate`, `fence_stone_straight`, `fence_stone_straight_gate`.

Modificações aplicadas: só o conjunto azul do pack é distribuído; as outras cores de equipe (vermelho, amarelo, verde) saem do mesmo arquivo por deslocamento de U no atlas (+0,125 / +0,25 / +0,375), com os vértices de equipe marcados no próprio UV (`u' = (u + 1) / 2`). Conversão por script próprio com `meshoptimizer` 1.1.1 (já presente em `node_modules`): simplificação leve (razão 0,6, erro 0,01), quantização `KHR_mesh_quantization` e compressão `EXT_meshopt_compression`; textura embutida removida. **Sem uso desde a revisão visual:** as cidades passaram a ser maquetes procedurais (`src/render/kit/`); os arquivos seguem aqui só até a retirada.

### Revisão visual: maquetes procedurais (sem asset de terceiros)

Cidades, muralhas, edifícios internos, distritos, melhorias, Maravilhas, heróis e as unidades sem GLB são geometria escrita em código neste repositório (`src/render/kit/`). Não há arquivo, textura nem modelo de terceiros envolvido.

### Reforma 4X: miniaturas de unidade (Meshy)

Arquivos em `../units/` (12 GLBs):

- Os 12 comprimidos (textura WebP de 512 px + `meshopt`, 1.030.332 bytes no total): `guerreiro`, `lanceiro`, `arqueiro`, `cavaleiro`, `canhao`, `colono`, `canoa`, `caravela`, `mosqueteiro`, `fuzileiro`, `blindado`, `couracado`.

Origem: modelos gerados no Meshy (texto para 3D, com refino de textura) na conta do projeto em 2026-12-11, lote `unidades-piloto`; não vêm de pack de terceiros. O uso segue os termos do plano Meshy da conta. Modificações aplicadas: só a compressão acima, nos 12. Escala, giro e apoio no chão são feitos em tempo de execução por `src/render/UnitModels.ts`.

### Atlas: 102 miniaturas (Meshy)

Arquivos em `../units/atlas/` e `../units/atlas-perto/` (102 GLBs em cada), com as fontes em `assets/atlas/`.

Origem: formas geradas no Meshy (imagem para 3D, sem textura) em contas do projeto em 2026-12-23, `meshy-6-lite` em 93 peças e `meshy-7.5` em `couracado`, `canhoneira_fluvial`, `fragata`, `galeao`, `caravela`, `nau`, `barcaca`, `corveta` e `lanchao_juliano`, a partir das artes próprias em `assets/concepts/`; não vêm de pack de terceiros. O uso segue os termos do plano Meshy da conta que gerou cada peça. Modificações aplicadas: redução de faces, ajuste à silhueta da arte, UV e pintura feitas por `scripts/atlas/escultura/`, compressão `meshopt` e textura WebP.

### Efeitos sonoros (Kenney)

Arquivos em `../audio/sfx/` (31 OGG, 227.812 bytes no total), listados em `../audio/manifest.json`.

| Efeito no jogo | Arquivos | Pack de origem | Arquivos originais |
| --- | --- | --- | --- |
| `click` | `click-1..3.ogg` | UI Audio | `click1..3.ogg` |
| `page` | `page-1..3.ogg` | RPG Audio | `bookFlip1..3.ogg` |
| `stamp` | `stamp-1..3.ogg` | RPG Audio | `bookPlace1..3.ogg` |
| `move` | `move-1..5.ogg` | Impact Sounds | `footstep_grass_000..004.ogg` |
| `attack` | `attack-1..2.ogg` | RPG Audio | `knifeSlice.ogg`, `knifeSlice2.ogg` |
| `hit` | `hit-1..5.ogg` | Impact Sounds | `impactPunch_heavy_000..004.ogg` |
| `death` | `death-1..3.ogg` | Impact Sounds | `impactSoft_heavy_000..002.ogg` |
| `city` | `city-1..3.ogg` | Impact Sounds | `impactPlank_medium_000..002.ogg` |
| `gift` | `gift-1..2.ogg` | RPG Audio | `handleCoins.ogg`, `handleCoins2.ogg` |
| `alert` | `alert-1..2.ogg` | Impact Sounds | `impactBell_heavy_000..001.ogg` |

Autor: Kenney (www.kenney.nl). Licença: Creative Commons Zero (CC0 1.0), conforme o `License.txt` de cada pack.
Origem: https://kenney.nl/assets/impact-sounds, https://kenney.nl/assets/ui-audio e https://kenney.nl/assets/rpg-audio,
baixados em 2026-12-12. Modificações aplicadas: mistura para mono, 44,1 kHz, volume nivelado por efeito e
recodificação em OGG Vorbis (ffmpeg, qualidade 4).

## Iluminação (HDRI)

| Arquivo | Origem | Autor | Licença |
|---|---|---|---|
| `public/assets/hdri/park.hdr` | "Rooitou Park", Poly Haven (https://polyhaven.com/a/rooitou_park), obtido pelo pacote npm `@pmndrs/assets` 1.7.0 | Poly Haven | CC0 1.0 |

Modificações aplicadas: reduzido a 512×256, disco solar limitado (o sol da cena é uma luz direcional à parte),
luminância média normalizada e panorama girado para o sol coincidir com o da cena.
Os mapas de normal e rugosidade não vêm de terceiros: são gerados em código (`src/render/pbr/surfaceDetail.ts`).


## Ícones e miniaturas da interface

| Arquivo | Origem | Autor | Licença |
|---|---|---|---|
| `src/ui/glyphs.ts` e `src/render/resourceIcons.ts` (ícones de jogo) | https://game-icons.net, pelo pacote de ícones publicado no npm | Lorc, Delapouite e colaboradores do game-icons.net | CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/) |
| `src/ui/glyphs.ts` (ícones de sistema) | Phosphor Icons (https://phosphoricons.com) | Phosphor Icons | MIT, Copyright (c) 2020 Phosphor Icons |
| `public/assets/units/portraits/*.webp` | Renderizações dos modelos do próprio jogo listados neste arquivo | Terra Brasilis | A mesma dos modelos de origem |

Modificações aplicadas: só o contorno de cada ícone foi mantido e a cor passou a ser definida pela interface.

### Terreno procedural (sem asset de terceiros)

Hexágonos, colinas, serras e a folha de mapa do terreno nunca visto são geometria e desenho feitos em código neste repositório (`src/render/TileGeometry.ts`, `src/render/MountainModels.ts` e `src/render/UnknownMap.ts`). **Sem uso desde 25/12/2026:** os GLBs e atlas de relevo do KayKit Medieval Hexagon Pack (Fase 1, acima); o jogo não os carrega mais.
