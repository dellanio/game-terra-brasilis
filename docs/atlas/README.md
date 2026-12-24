# Terra Brasilis · Atlas de miniaturas

O [HTML original](Atlas%20dos%20personagens.html) foi fornecido pelo autor do projeto em 23/12/2026, junto com a referência ao [artefato do Claude](https://claude.ai/artifact/7CDQfPLYYv5pT4aJkm9kDV). O ponto de partida é a branch `main-jzkrrz`, revisão `ce5a683`. O conteúdo do HTML foi preservado.

## Como examinar as peças

Com as dependências instaladas, rode `pnpm dev` e abra `/atlas.html` no servidor do jogo. Escolha uma ficha, gire o modelo com o ponteiro e use a roda para aproximar. As setas do teclado alternam as fichas filtradas. Para levar a galeria inteira em um arquivo, rode `pnpm atlas:offline` e abra `shots/atlas-3d.html` em um navegador com WebGL 2. A pasta `shots` é ignorada pelo Git, mas esse arquivo é versionado (use `git add -f`). O seletor da galeria alterna entre a versão de perto e a do tabuleiro.

[Galeria](galeria.png) · [Prancha com as 102 miniaturas](miniaturas.png) · [Partida no desktop](partida.png) · [Partida em tela vertical](celular.png) · [Tabuleiro de perto](tabuleiro-perto.webp) · [Câmera afastada](tabuleiro-longe.webp) · [Frota](tabuleiro-frota.webp) · [Combate](combate.webp)

Em [comparacoes](comparacoes/), as pranchas `prancha-01` a `prancha-09` mostram referência, render anterior e render novo das 102 fichas no mesmo ângulo; `volta-01` a `volta-04` mostram frente, perfis, costas e alto.

## Fonte e reconstrução

| Grupo | Fichas | Convenção em `public/assets/units/atlas/` |
| --- | ---: | --- |
| Unidades | 67 | `u-<id>.glb` |
| Heróis dos estados | 27 | `h-<id>.glb` |
| Encantados | 8 | `e-<id>.glb` |

O gerador de imagens integrado ao Codex produziu 12 pranchas. Cada campo `ids` em [prompts.json](../../assets/concepts/prompts.json) registra a ordem das imagens da esquerda para a direita e de cima para baixo. Cada célula foi extraída para `assets/concepts/<id>.png`. Esses arquivos servem para a direção de arte e a galeria. A partida carrega só as malhas solicitadas.

As 102 peças foram refeitas a partir dessas artes. O caminho tem três etapas, e cada uma tem fonte editável:

1. **Forma.** Cada PNG gerou uma escultura no Meshy (`meshy-6-lite`, só geometria, sem textura; `meshy-7.5` em `couracado`, `canhoneira_fluvial`, `fragata`, `galeao`, `caravela`, `nau`, `barcaca`, `corveta` e `lanchao_juliano`). A escultura reduzida a 30 mil faces está em `assets/atlas/formas/<id>.npz`. No `lanchao_juliano`, as velas dessa forma foram giradas 35° em torno dos mastros e estreitadas em 20%, para seguir a arte.
2. **Pintura.** `scripts/atlas/escultura/` acha a câmera da ilustração, ajusta a forma à silhueta, transfere a cor para uma textura UV e completa os lados que a arte não mostra: simetria, cor dos materiais vizinhos e os retoques manuais de `assets/atlas/retoques.json`. A luz pintada é atenuada. O resultado é `assets/atlas/fonte/<id>.glb`, com UV e textura WebP, que abre no Blender.
3. **Exportação.** `pnpm atlas` lê `assets/atlas/fonte/` e `assets/atlas/fichas.json` (altura, frente, giro de repouso, inclinação da arte) e grava os arquivos do jogo e `src/render/atlasPoses.json`.

| Saída | Triângulos | Textura | Uso |
| --- | ---: | ---: | --- |
| `public/assets/units/atlas/` | até 3.000 | 384 px | Tabuleiro |
| `public/assets/units/atlas-perto/` | até 8.000 | 512 px | Câmera a menos de 10,5 raios de hexágono e galeria |

## Como editar

- **À mão:** abra `assets/atlas/fonte/<id>.glb` no Blender, edite as malhas `tabuleiro` e `perto`, aplique a rotação, exporte por cima e rode `pnpm atlas`. A exportação só lê a fonte, então a edição é preservada.
- **Pela pintura:** acrescente retoques e rode `pnpm atlas:esculpir <id> --so-pintura`. Sem `--so-pintura` a câmera é ajustada de novo. Esse comando sobrescreve a fonte da peça, inclusive edições feitas no Blender. Dependências: `pip install -r scripts/atlas/escultura/requirements.txt` e, no Linux, `libopengl0`.
- **Pranchas:** `ANTES=<pasta com GLBs anteriores> pnpm atlas:comparar`. Os GLBs anteriores saem de `git show 0e4e5e0:public/assets/units/atlas/<arquivo>.glb`. Sem `ANTES`, a coluna do meio é omitida.

A exportação mantém os pés em Y = 0, a frente em +Z e o raio máximo de 0,799 do hexágono. Cada GLB tem uma primitiva com Meshopt. Estandartes, discos e halos continuam sendo acrescentados em tempo de execução. As peças param no giro da ilustração (`atlasPoses.json`) e viram para o alvo ao andar e lutar. São rígidas, sem esqueleto. Na qualidade baixa a versão de perto não é usada. Os encantados usam sempre a versão do tabuleiro na partida.

Os trajes e acessórios são interpretações visuais. Não houve revisão histórica especializada.

## Divergências conhecidas

| Ficha | O que falta |
| --- | --- |
| `canhoneira_fluvial` | Convés superior marrom em vez de creme; emblema da bandeira simplificado; popa com manchas no lado oculto |
| `couracado` | Lado oculto sem escotilhas e com a superestrutura marrom; emblema da bandeira simplificado |
| `galeao` | Lado oculto das velas sem costuras; convés com manchas |
| `fragata` | Escadas de corda claras em alguns trechos; pequenas marcas marrons nas velas junto às vergas; emblema da bandeira simplificado |
| `lanchao_juliano` | Vela dianteira ainda encosta na traseira no ângulo da arte; ponta do mastro traseiro clara; lado oculto das velas com manchas |
| `caravela`, `nau` | Lado oculto das velas sem costuras e com manchas; popa em cor lisa |
| `barcaca` | Lado oculto: emblema da bandeira ausente e parede da cabine lisa |
| `lanceiro_cavalo` | Flâmula dividida em tiras, com amarelo e verde fora da divisão original |
| `canhao_campanha` | Um baú a mais do outro lado do canhão |
| `corveta` | Pás do helicóptero um pouco inclinadas; popa simplificada |
| `saci` | Sem a fumaça do cachimbo e as bolas de poeira |
| `caipora`, `cuca`, `tiradentes` | Rosto com assimetria de pintura quando visto exatamente de frente |
| `bento_goncalves` | Sabre menor e mais escuro que o da arte |
| `boto`, `besteiro`, `terco_henriques`, `iara`, `porta_avioes` | Lado oculto com manchas ou transições de cor pouco definidas |

Nas demais, as costas têm menos detalhe que a frente, porque a referência mostra um lado só.

## Verificação local

- `pnpm atlas`, `pnpm atlas:offline`, `pnpm typecheck` e `pnpm build` passaram.
- `pnpm test`, com os limites originais: 184 testes, 183 passam. Falha `tests/browser-title.test.mjs`, que procura `manus-webdev.json`, ausente do repositório. A falha já existia em `0e4e5e0`.
- `pnpm smoke`, com os limites originais: excedeu os 120 segundos em Chromium sem GPU. Com os mesmos passos e tempos dez vezes maiores, desktop e celular passaram, com avanço de turno e leitura de salvamento.
- `shots/atlas-3d.html` abriu por `file://` com a rede desligada, girou a peça e trocou de versão sem pedir nada à rede e sem erros. As referências estão embutidas em WebP; os PNG originais não foram alterados.
- Uma cena com 36 unidades, 800 × 450, qualidade média, processador sem GPU: 662 chamadas de desenho antes e depois, 176 mil triângulos antes e 276 mil depois, 291 ms por quadro antes e 331 ms depois, 31 texturas antes e 70 depois. Não houve medição em placa de vídeo nem em celular físico.
- O teste `tests/atlas.test.mjs` abre os 204 arquivos pelo carregador do jogo e confere identificadores, limites, normais, texturas e a correspondência entre as duas versões.
