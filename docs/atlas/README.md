# Terra Brasilis · Atlas de miniaturas

O [HTML original](Atlas%20dos%20personagens.html) foi fornecido pelo autor do projeto em 23/12/2026, junto com a referência ao [artefato do Claude](https://claude.ai/artifact/7CDQfPLYYv5pT4aJkm9kDV). O ponto de partida é a branch `main-jzkrrz`, revisão `ce5a683`. O conteúdo do HTML foi preservado.

## Como examinar as peças

Com as dependências instaladas, rode `pnpm dev` e abra `/atlas.html` no servidor do jogo. Escolha uma ficha, gire o modelo com o ponteiro e use a roda para aproximar. As setas do teclado alternam as fichas filtradas. Para levar a galeria inteira em um arquivo, rode `pnpm atlas:offline` e abra `shots/atlas-3d.html` em um navegador com WebGL 2. A pasta `shots` é ignorada pelo Git.

[Comparação de arte e malha](galeria.png) · [Prancha com as 102 miniaturas](miniaturas.png) · [Partida no desktop](partida.png) · [Partida em tela vertical](celular.png)

## Fonte e reconstrução

| Grupo | Fichas | Convenção em `public/assets/units/atlas/` |
| --- | ---: | --- |
| Unidades | 67 | `u-<id>.glb` |
| Heróis dos estados | 27 | `h-<id>.glb` |
| Encantados | 8 | `e-<id>.glb` |

O gerador de imagens integrado ao Codex produziu 12 pranchas. Cada campo `ids` em [prompts.json](../../assets/concepts/prompts.json) registra a ordem das imagens da esquerda para a direita e de cima para baixo. Cada célula foi extraída para `assets/concepts/<id>.png`. Esses arquivos servem para a direção de arte e a galeria. A partida carrega só as malhas solicitadas.

A modelagem em Three.js é procedural, com proporções de miniaturas, faces facetadas, cor por vértice e atributos de superfície para o material da maquete. Os trajes e acessórios são interpretações visuais para o jogo. Não houve revisão histórica especializada. As miniaturas são rígidas e usam os movimentos de peça do tabuleiro. Não há esqueletos ou clipes individuais.

- Em [scripts/atlas](../../scripts/atlas/), edite `dress.ts` e `people.ts` para personagens e montarias, `machines.ts` para máquinas, `fleet.ts` para embarcações e `folklore.ts` para os encantados.
- Para reexportar os GLBs, rode `pnpm atlas`. A exportação centraliza a base em Y = 0 e limita o raio a 0,799 do raio do hexágono. Cada GLB tem uma primitiva com compressão Meshopt. Os estandartes são acrescentados em tempo de execução com as cores do estado.
- O jogo resolve cada peça em `unitLooks.ts`, `UnitModels.ts` e `EntityRenderer.ts`. Durante a carga, os modelos simplificados continuam visíveis. Os arquivos antigos e as peças procedurais ficam disponíveis como reserva.
- O verificador lê o objeto de dados do HTML, sem executar o JavaScript do documento. Se o formato da exportação mudar, confira a extração de `const D=` antes de reexportar.

## Verificação local

O teste `pnpm exec vitest run tests/atlas.test.mjs` compara os identificadores das fichas, das artes e dos dados do jogo, abre os 102 arquivos pelo carregador real e testa geometria, cores, orçamento, cache e reserva para falhas. O validador glTF registrou zero erros e zero avisos. O carregamento conjunto no Three.js desenhou 185.959 triângulos em 102 chamadas, sem estandartes ou terreno. Esse número descreve a prancha completa.

O build de produção passou. A suíte de 183 testes passou em série com limites ampliados localmente para 240 segundos. Com os limites originais ocorreram estouros de tempo nas simulações. O teste de navegador original também excedeu o tempo. Com mais tempo em Chromium, as qualidades baixa e alta passaram em 1366 × 768 e 390 × 844, com avanço de turno, salvamento e leitura no desktop. As capturas de partida usam a qualidade alta. O teste de mapa cobre as peças visíveis no início da partida. O catálogo completo foi conferido no carregador e na prancha 3D.
