# Relatório de Balanceamento — 27 Tribos Brasileiras (Reforma 4X, cenário real)

Simulação automatizada IA vs IA executada sobre o núcleo puro (`src/core/`) em Node.js com semente determinística por partida.

## Parâmetros da Simulação

- **Data da medição**: 2026-12-12
- **Comando**: `BALANCE_MATCHES=500 node node_modules/tsx/dist/cli.mjs scripts/simulate-balance.ts` (sementes fixas `bal-m4-1` a `bal-m4-500`)
- **Partidas simuladas**: 500
- **Tribos por partida**: 6 (rotação balanceada entre as 27 tribos, média de 111.1 partidas por tribo)
- **Turnos máximos por partida**: 60 (média real: 49.4 turnos)
- **Cenário**: `m2_mvp` — Partida Padrão — 6 Biomas (60 turnos) (mapa 22×18, vitórias: dominacao, economica, guardiao, pontuacao)
- **Dificuldade**: normal (todas as IAs com as mesmas regras do jogador, respeitando névoa de guerra)
- **Workers paralelos / tempo total**: 12 workers · 1332.64 s
- **Distribuição de vitórias**: Dominação 0 (0.0%) · Hegemonia Econômica 252 (50.4%) · Guardião 65 (13.0%) · Pontuação 183 (36.6%) — meta: pontuação ≤ 50%
- **População média por jogador no turno 60** (só partidas que chegaram ao último turno, 196): 20.48 habitantes em 3.02 cidades · no fim de todas as partidas: 16.94
- **Antes da reforma** (mesmo cenário e mesmo roteiro, regras e IA antigas, 500 partidas): população média de 12.95 habitantes por jogador em 1.64 cidades (7.90 por cidade); vitórias: Dominação 15,2% · Hegemonia Econômica 20,6% · Guardião 5,6% · Pontuação 58,6%
- **Comparação da população no turno 60**: por jogador 20.48 contra 12.95 (+58.1%) · por cidade 6.78 contra 7.90 (-14.2%) (meta: por cidade dentro de ±15%; por jogador o número acompanha a quantidade de cidades)
- **Capital no turno 12** (meta: 4 habitantes por volta do turno 12): 3.83 habitantes em média
- **Partidas travadas** (meta: nenhuma): 0
- **Eventos de tensão** (partidas com ao menos uma ocorrência no registro): coalizao 152 · invasao 475 · saqueadores 159 · ira 164 · revolta 128 · fome 0
- **Critério de aceitação** (cada tribo entre 1,0% e 12,0% das vitórias; cada região entre 10% e 30%; pontuação ≤ 50%; população por cidade no turno 60 dentro de ±15% do valor de antes da reforma; nenhuma partida travada): **APROVADO**

## Resultados por Tribo (27 Estados + DF)

| # | UF | Tribo | Região | Partidas | Vitórias | % Global (meta 1%–12%) | % por Aparição | Pontuação Média |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | MS | Mato Grosso do Sul | centro_oeste | 111 | 30 | 6.00% | 27.0% | 404.3 |
| 2 | SP | São Paulo | sudeste | 111 | 30 | 6.00% | 27.0% | 373.2 |
| 3 | MG | Minas Gerais | sudeste | 111 | 26 | 5.20% | 23.4% | 348.2 |
| 4 | AL | Alagoas | nordeste | 111 | 25 | 5.00% | 22.5% | 468.7 |
| 5 | AM | Amazonas | norte | 111 | 24 | 4.80% | 21.6% | 388.6 |
| 6 | AC | Acre | norte | 111 | 23 | 4.60% | 20.7% | 397.0 |
| 7 | RO | Rondônia | norte | 111 | 21 | 4.20% | 18.9% | 371.6 |
| 8 | ES | Espírito Santo | sudeste | 111 | 21 | 4.20% | 18.9% | 359.7 |
| 9 | DF | Distrito Federal | centro_oeste | 111 | 20 | 4.00% | 18.0% | 432.7 |
| 10 | PA | Pará | norte | 111 | 20 | 4.00% | 18.0% | 391.6 |
| 11 | RS | Rio Grande do Sul | sul | 111 | 19 | 3.80% | 17.1% | 372.8 |
| 12 | BA | Bahia | nordeste | 111 | 18 | 3.60% | 16.2% | 386.2 |
| 13 | PI | Piauí | nordeste | 111 | 17 | 3.40% | 15.3% | 386.7 |
| 14 | TO | Tocantins | norte | 111 | 17 | 3.40% | 15.3% | 382.4 |
| 15 | MT | Mato Grosso | centro_oeste | 112 | 17 | 3.40% | 15.2% | 371.7 |
| 16 | RJ | Rio de Janeiro | sudeste | 111 | 17 | 3.40% | 15.3% | 337.8 |
| 17 | MA | Maranhão | nordeste | 111 | 16 | 3.20% | 14.4% | 401.5 |
| 18 | AP | Amapá | norte | 111 | 16 | 3.20% | 14.4% | 358.9 |
| 19 | SC | Santa Catarina | sul | 112 | 16 | 3.20% | 14.3% | 350.8 |
| 20 | SE | Sergipe | nordeste | 112 | 15 | 3.00% | 13.4% | 405.0 |
| 21 | GO | Goiás | centro_oeste | 111 | 15 | 3.00% | 13.5% | 384.9 |
| 22 | RR | Roraima | norte | 111 | 15 | 3.00% | 13.5% | 356.9 |
| 23 | PR | Paraná | sul | 111 | 15 | 3.00% | 13.5% | 346.1 |
| 24 | PE | Pernambuco | nordeste | 111 | 14 | 2.80% | 12.6% | 350.4 |
| 25 | CE | Ceará | nordeste | 111 | 13 | 2.60% | 11.7% | 363.7 |
| 26 | RN | Rio Grande do Norte | nordeste | 111 | 12 | 2.40% | 10.8% | 396.6 |
| 27 | PB | Paraíba | nordeste | 111 | 8 | 1.60% | 7.2% | 378.5 |

## Resultados por Região (doutrina regional e personalidade da IA)

Meta: nenhuma região acima de 30% nem abaixo de 10% das vitórias.

| Região | Estados | Vitórias | % das vitórias (meta 10%–30%) | % por Aparição | Dominação | Hegemonia | Guardião | Pontuação | Pontuação média | Cidades | População |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| nordeste | 9 | 138 | 27.6% | 13.8% | 0 | 59 | 0 | 79 | 393 | 3.00 | 18.2 |
| norte | 7 | 136 | 27.2% | 17.5% | 0 | 33 | 65 | 38 | 378 | 2.43 | 16.2 |
| sudeste | 4 | 94 | 18.8% | 21.2% | 0 | 77 | 0 | 17 | 355 | 2.52 | 14.1 |
| centro_oeste | 4 | 82 | 16.4% | 18.4% | 0 | 45 | 0 | 37 | 398 | 3.20 | 18.9 |
| sul | 3 | 50 | 10.0% | 15.0% | 0 | 38 | 0 | 12 | 357 | 2.96 | 16.0 |
