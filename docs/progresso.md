# Progresso de Desenvolvimento — Pindorama (Terra Brasilis)

Registro contínuo de entregas, medições reais e pendências por marco, conforme o roteiro M0–M8.

---

## Marco M0 — Núcleo (`m0`) — Concluído

### O que foi entregue
- **Arquitetura separada**: núcleo determinístico puro em TypeScript (`src/core/`) executando em Node sem qualquer dependência de Three.js ou DOM (`rng.ts`, `hex.ts`, `types.ts`, `fog.ts`, `combat.ts`, `economy.ts`, `mapgen.ts`, `engine.ts`, `data/schema.ts`, `data/registry.ts`).
- **PRNG determinístico no estado**: Mulberry32 serializado em `GameState.rngState`; duas execuções com a mesma semente e sequência de comandos produzem o mesmo estado JSON.
- **Grade hexagonal pointy-top com A\***: coordenadas axiais `(q, r)`, custo por bioma/relevo/rio, mapa de alcance (Dijkstra) e zona de controle (ZoC).
- **Dados fora do código com validação de esquema**: tabelas JSON em `src/data/` (`biomes.json`, `resources.json`, `units.json`, `tribes.json`, `heroes.json`, `technologies.json`, `buildings.json`, `districts.json`, `wonders.json`, `enchanted.json`, `festivals.json`, `recipes.json`, `scenarios.json`, `strings.pt-BR.json`) validadas em runtime por `schema.ts`. Os 5 biomas da expansão América do Sul estão cadastrados como desabilitados (`enabled: false`).
- **Renderização 3D minimalista (WebGL 2 / Three.js)**: hexágonos e vegetação em `InstancedMesh`, shader GLSL customizado de água, miniaturas estilizadas procedurais lidas via `public/assets/manifest.json`, iluminação tropical e câmera pan/zoom/órbita limitada para mouse e toque.
- **UI HTML/CSS com Preact**: tela de título em estética cordel/papel/madeira, barra de recursos, painel contextual de unidade/cidade/hexágono, modal de tecnologias e botão de encerrar turno.
- **Testes automatizados**:
  - `tests/core-m0.test.ts` (Vitest): 6 testes cobrindo validação de dados, determinismo com PRNG, A\* por bioma, movimento, combate determinístico, produção em cidade e loop de turnos.
  - `scripts/smoke.mjs` (Playwright): verificação E2E em desktop (`1366×768`) e celular (`390×844`) sem erros de console/rede.

### Medições reais (M0)
- **Testes unitários**: `6/6` passaram em `677 ms`.
- **Build de produção (`tsc --noEmit && vite build`)**: sucesso em `319 ms`, zero erros TypeScript.
- **Tamanho do pacote (gzip)**: JS `0,16 MB` / Fontes `1,00 MB` / Transferência total `1,16 MB` (meta: `< 10 MB`).
- **Primeira tela jogável (Playwright desktop)**: `409 ms` (meta: `< 5.000 ms`).
- **FPS desktop (Playwright)**: `~165 fps` (meta: `60 fps`).
- **Smoke E2E (desktop 1366×768 e mobile 390×844)**: `OK`, zero erros de console ou HTTP.
- **`docs/respostas.md`**: verificado — nenhuma pergunta em aberto.

### O que ficou pendente / próximo passo
- Ajustar posicionamento de toasts no celular (`top: 136px`) e refinar shader de água e ícones SVG no HUD durante o **Marco M1**.
- Próximo marco (**M1 — Partida mínima completa**): IA básica respeitando névoa de guerra, partida completa com 2 tribos e Era 1 do início ao fim, tela de configuração/minimapa/diplomacia/vitória, salvamento em IndexedDB, PWA instalável e áudio procedural regional.
