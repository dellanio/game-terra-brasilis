# Progresso de Desenvolvimento — Pindorama (Terra Brasilis)

Registro contínuo de entregas, medições reais e pendências por marco, conforme o roteiro M0–M8.

Link jogável publicado: `https://pindorama-kcbjys7n.manus.game`

---

## Marco M0 — Núcleo (`m0`) — Concluído

O núcleo determinístico puro (`src/core/`) foi implementado em TypeScript estrito rodando em Node sem dependências de Three.js ou DOM, com PRNG Mulberry32 serializado no estado, grade hexagonal pointy-top com A\* e Dijkstra, tabelas JSON validadas em runtime (incluindo os 5 biomas da expansão América do Sul como `enabled: false`), renderização Three.js WebGL 2 com `InstancedMesh` e shader GLSL de água, UI HTML/CSS com Preact e testes automatizados.

| Métrica (M0) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0`) | 6/6 passaram (677 ms) | 100% |
| Build de produção (`tsc` + `vite`) | 319 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,16 MB / 1,00 MB / 1,16 MB | < 10 MB |
| Primeira tela jogável (desktop) | 409 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~165 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |

---

## Marco M1 — Partida mínima completa (`m1`) — Concluído

A partida mínima completa de Era 1 com 2 tribos (`Amazonas` e `Rio Grande do Sul`) foi entregue de ponta a ponta. A IA tática (`src/core/ai.ts`) opera estritamente pela mesma interface `Command` via `applyCommand`, respeita a névoa de guerra (`player.fog`) sem trapaça de visão e suporta três níveis de dificuldade (`facil`, `normal`, `dificil`) ajustando pesos de decisão e bônus de rendimento. A interface foi expandida com diorama 3D ao vivo atrás da tela de título, tela de configuração de nova partida, ícones SVG nítidos no HUD, minimapa SVG interativo, modal de diplomacia, tooltips de terreno/combate, tela de vitória/derrota completa, persistência local em IndexedDB (`src/storage/saveDb.ts`) com autosave por turno e slots nomeados, manifesto/Service Worker para PWA instalável offline (`manifest.webmanifest` + `sw.js`) e áudio procedural regional com falas legendadas das tribos (`src/audio/AudioManager.ts`).

| Métrica (M1) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0` + `core-m1`) | 10/10 passaram (2,27 s) | 100% |
| Partida completa IA vs IA até vitória | Concluída em 1,28 s (`phase: ended`) | Obrigatório |
| Salvamento e carregamento IndexedDB | Estado JSON idêntico (Node e Chromium) | Exato |
| Build de produção (`tsc` + `vite`) | 363 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,17 MB / 1,00 MB / 1,17 MB | < 10 MB |
| Primeira tela jogável (desktop) | 1.048 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~126 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta aberta | Checar por marco |

### Próximo passo (Marco M2 — MVP)
Expandir o jogo para os 6 biomas brasileiros completos (Amazônia, Caatinga, Cerrado, Mata Atlântica, Pantanal e Pampa) com relevo, rios navegáveis e recursos, ativar as 6 tribos do MVP (`AM`, `PE`, `PI`, `MG`, `MS`, `RS`) com unidades únicas e heróis jogáveis, ampliar a árvore tecnológica para Eras 1–3, ativar fortificações níveis 1–2, rotas comerciais terrestres/fluviais, melhorias de terreno completas e povos livres (aldeias indígenas, quilombos e missões).
