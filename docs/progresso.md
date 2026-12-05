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

---

## Marco M2 — MVP (`m2`) — Concluído

O jogo foi expandido para o MVP jogável completo de 20–30 minutos (`m2_mvp`, 60 turnos): todos os 6 biomas brasileiros ativos (`Amazônia`, `Mata Atlântica`, `Cerrado`, `Caatinga`, `Pantanal` e `Pampa`) com variação sazonal (seca/chuva na Caatinga e alagamento no Pantanal), relevo, rios navegáveis e catálogo completo de recursos básicos, de luxo e estratégicos; as 6 tribos do MVP (`AM`, `PE`, `PI`, `MG`, `MS` e `RS`), cada uma com bônus passivo próprio, unidade única, construção única e herói jogável (`Ajuricaba`, `Frei Caneca`, `Mandu Ladino`, `Tiradentes`, `Antônio João Ribeiro` e `Bento Gonçalves`) com progressão de nível 1–5, habilidade ativa no nível 3 e retorno à capital em 8 turnos; árvore tecnológica das Eras 1 a 3 (18 tecnologias com impulsos de -40% e afinidade de bioma); fortificações níveis 1 e 2 (`Paliçada` e `Muralha de Taipa` com bombardeio de alcance 2); rotas comerciais terrestres e fluviais/marítimas (`Tropa de Mulas` e `Barcaça`) com bloqueio em guerra; melhorias de terreno completas (`roça`, `fazenda`, `curral`, `engenho`, `mina`, `garimpo`, `seringal`, `serraria`, `salina`) renderizadas no mapa 3D; e Povos Livres (`Aldeias Indígenas`, `Quilombos` e `Missões`) com comércio, aliança (visão raio 3, ciência ou guarnição) e combate.

| Métrica (M2) | Valor medido | Meta |
| --- | --- | --- |
| Testes unitários (`core-m0` + `core-m1` + `core-m2`) | 15/15 passaram (2,76 s) | 100% |
| Partida completa MVP 6 tribos / 6 IAs até vitória | Concluída em 2,06 s (`phase: ended`) | Obrigatório |
| Build de produção (`tsc` + `vite`) | 311 ms, 0 erros | 0 erros |
| Pacote gzip (JS / Fontes / Total) | 0,18 MB / 1,00 MB / 1,18 MB | < 10 MB |
| Primeira tela jogável (desktop, 6 tribos / 6 biomas) | 1.089 ms | < 5.000 ms |
| FPS desktop (Playwright) | ~130 fps | ≥ 60 fps |
| Smoke E2E (1366×768 e 390×844) | OK, 0 erros | 0 erros |
| `docs/respostas.md` | Verificado — nenhuma pergunta aberta | Checar por marco |

### Próximo passo (Marco M3 — Sistemas completos do jogo base)
Ampliar para todas as 6 Eras (36 tecnologias com impulsos e afinidade de bioma), distritos com adjacência no mapa (`Centro`, `Engenho`, `Porto`, `Quartel`, `Oficina`, `Liceu`), fortificações níveis 3 e 4 (`Forte de Pedra` e `Fortaleza Abaluartada`) e fortes isolados, ciclos econômicos com aviso antecipado de 5 turnos, monopólios e bloqueio de rotas, suprimento militar, cerco completo, vassalagem de cidades conquistadas, diplomacia completa da seção 6, fenômenos naturais anunciados, maravilhas nacionais, Vitória por Hegemonia Econômica e modo Épico de 150 turnos.
