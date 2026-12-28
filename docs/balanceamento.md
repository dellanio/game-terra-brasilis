# Relatório de Balanceamento — 27 Tribos Brasileiras (Reforma 4X, cenário real)

Simulação automatizada IA vs IA executada sobre o núcleo puro (`src/core/`) em Node.js com semente determinística por partida.

## Parâmetros da Simulação

- **Data da medição**: 2026-12-27
- **Comando**: `BALANCE_MATCHES=500 node node_modules/tsx/dist/cli.mjs scripts/simulate-balance.ts` (sementes fixas `bal-m4-1` a `bal-m4-500`)
- **Partidas simuladas**: 500
- **Tribos por partida**: 6 (rotação balanceada entre as 27 tribos, média de 111.1 partidas por tribo)
- **Turnos máximos por partida**: 60 (média real: 49.5 turnos)
- **Cenário**: `m2_mvp` — Partida Padrão — 6 Biomas (60 turnos) (mapa 22×18, vitórias: dominacao, economica, guardiao, pontuacao)
- **Dificuldade**: normal (todas as IAs com as mesmas regras do jogador, respeitando névoa de guerra)
- **Workers paralelos / tempo total**: 4 processos, em 50 blocos de 10 partidas · 1821 s
- **Distribuição de vitórias**: Dominação 0 (0.0%) · Hegemonia Econômica 255 (51.0%) · Guardião 61 (12.2%) · Pontuação 184 (36.8%) — meta: pontuação ≤ 50%
- **População média por jogador no turno 60** (só partidas que chegaram ao último turno, 197): 20.57 habitantes em 3.03 cidades · no fim de todas as partidas: 16.94
- **Antes da reforma** (mesmo cenário e mesmo roteiro, regras e IA antigas, 500 partidas): população média de 12.95 habitantes por jogador em 1.64 cidades (7.90 por cidade); vitórias: Dominação 15,2% · Hegemonia Econômica 20,6% · Guardião 5,6% · Pontuação 58,6%
- **Comparação da população no turno 60**: por jogador 20.57 contra 12.95 (+58.9%) · por cidade 6.78 contra 7.90 (-14.1%) (meta: por cidade dentro de ±15%; por jogador o número acompanha a quantidade de cidades)
- **Capital no turno 12** (meta: 4 habitantes por volta do turno 12): 3.82 habitantes em média
- **Partidas travadas** (meta: nenhuma): 0
- **Eventos de tensão** (partidas com ao menos uma ocorrência no registro): coalizao 157 · invasao 477 · saqueadores 160 · ira 155 · revolta 135 · fome 0
- **Critério de aceitação** (cada tribo entre 1,0% e 12,0% das vitórias; cada região entre 10% e 30%; pontuação ≤ 50%; população por cidade no turno 60 dentro de ±15% do valor de antes da reforma; nenhuma partida travada): **APROVADO**

## Resultados por Tribo (27 Estados + DF)

| # | UF | Tribo | Região | Partidas | Vitórias | % Global (meta 1%–12%) | % por Aparição | Pontuação Média |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | MG | Minas Gerais | sudeste | 111 | 33 | 6.60% | 29.7% | 351.1 |
| 2 | AM | Amazonas | norte | 111 | 29 | 5.80% | 26.1% | 396.4 |
| 3 | MS | Mato Grosso do Sul | centro_oeste | 111 | 28 | 5.60% | 25.2% | 411.4 |
| 4 | RO | Rondônia | norte | 111 | 26 | 5.20% | 23.4% | 388.2 |
| 5 | SP | São Paulo | sudeste | 111 | 26 | 5.20% | 23.4% | 373.9 |
| 6 | AC | Acre | norte | 111 | 24 | 4.80% | 21.6% | 412.6 |
| 7 | DF | Distrito Federal | centro_oeste | 111 | 22 | 4.40% | 19.8% | 407.3 |
| 8 | ES | Espírito Santo | sudeste | 111 | 22 | 4.40% | 19.8% | 360.8 |
| 9 | AL | Alagoas | nordeste | 111 | 20 | 4.00% | 18.0% | 460.0 |
| 10 | BA | Bahia | nordeste | 111 | 19 | 3.80% | 17.1% | 399.5 |
| 11 | RS | Rio Grande do Sul | sul | 111 | 19 | 3.80% | 17.1% | 384.5 |
| 12 | PA | Pará | norte | 111 | 18 | 3.60% | 16.2% | 383.7 |
| 13 | SC | Santa Catarina | sul | 112 | 18 | 3.60% | 16.1% | 355.7 |
| 14 | MA | Maranhão | nordeste | 111 | 17 | 3.40% | 15.3% | 400.0 |
| 15 | MT | Mato Grosso | centro_oeste | 112 | 17 | 3.40% | 15.2% | 366.5 |
| 16 | RR | Roraima | norte | 111 | 17 | 3.40% | 15.3% | 368.5 |
| 17 | RN | Rio Grande do Norte | nordeste | 111 | 16 | 3.20% | 14.4% | 389.7 |
| 18 | PI | Piauí | nordeste | 111 | 15 | 3.00% | 13.5% | 378.8 |
| 19 | CE | Ceará | nordeste | 111 | 15 | 3.00% | 13.5% | 367.4 |
| 20 | AP | Amapá | norte | 111 | 15 | 3.00% | 13.5% | 355.3 |
| 21 | RJ | Rio de Janeiro | sudeste | 111 | 15 | 3.00% | 13.5% | 344.8 |
| 22 | PR | Paraná | sul | 111 | 14 | 2.80% | 12.6% | 359.9 |
| 23 | PE | Pernambuco | nordeste | 111 | 13 | 2.60% | 11.7% | 358.2 |
| 24 | SE | Sergipe | nordeste | 112 | 12 | 2.40% | 10.7% | 400.4 |
| 25 | GO | Goiás | centro_oeste | 111 | 12 | 2.40% | 10.8% | 384.3 |
| 26 | TO | Tocantins | norte | 111 | 12 | 2.40% | 10.8% | 376.2 |
| 27 | PB | Paraíba | nordeste | 111 | 6 | 1.20% | 5.4% | 368.3 |

## Resultados por Região (doutrina regional e personalidade da IA)

Meta: nenhuma região acima de 30% nem abaixo de 10% das vitórias.

| Região | Estados | Vitórias | % das vitórias (meta 10%–30%) | % por Aparição | Dominação | Hegemonia | Guardião | Pontuação | Pontuação média | Cidades | População |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| norte | 7 | 141 | 28.2% | 18.1% | 0 | 39 | 59 | 43 | 383 | 2.45 | 16.4 |
| nordeste | 9 | 133 | 26.6% | 13.3% | 0 | 58 | 2 | 73 | 391 | 2.97 | 18.0 |
| sudeste | 4 | 96 | 19.2% | 21.6% | 0 | 79 | 0 | 17 | 358 | 2.50 | 14.2 |
| centro_oeste | 4 | 79 | 15.8% | 17.8% | 0 | 41 | 0 | 38 | 392 | 3.18 | 18.4 |
| sul | 3 | 51 | 10.2% | 15.3% | 0 | 38 | 0 | 13 | 367 | 3.01 | 16.6 |
