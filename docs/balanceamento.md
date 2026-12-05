# Relatório de Balanceamento — 27 Tribos Brasileiras (Marco M4)

Simulação automatizada IA vs IA executada sobre o núcleo puro (`src/core/`) em Node.js com semente determinística por partida.

## Parâmetros da Simulação

- **Partidas simuladas**: 500
- **Tribos por partida**: 6 (rotação balanceada entre as 27 tribos, média de 111.1 partidas por tribo)
- **Turnos máximos por partida**: 40 (média real: 39.1 turnos)
- **Dificuldade**: Normal (todas as IAs sem bônus assimétrico, respeitando névoa de guerra)
- **Workers paralelos / tempo total**: 12 workers · 179.50 s
- **Distribuição de vitórias**: Dominação 40 (8.0%) · Hegemonia Econômica 85 (17.0%) · Pontuação 375 (75.0%)
- **Critério de aceitação M4** (participação global entre 1,0% e 12,0% por tribo; média ideal = 3,70%): **APROVADO (27/27 tribos dentro da faixa)**

## Resultados por Tribo (27 Estados + DF)

| # | UF | Tribo | Região | Partidas | Vitórias | % Global (meta 1%–12%) | % por Aparição | Pontuação Média |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | MS | Mato Grosso do Sul | centro_oeste | 111 | 46 | 9.20% | 41.4% | 338.7 |
| 2 | AL | Alagoas | nordeste | 111 | 39 | 7.80% | 35.1% | 306.2 |
| 3 | PI | Piauí | nordeste | 111 | 32 | 6.40% | 28.8% | 268.2 |
| 4 | PA | Pará | norte | 111 | 30 | 6.00% | 27.0% | 259.4 |
| 5 | AC | Acre | norte | 111 | 29 | 5.80% | 26.1% | 277.1 |
| 6 | RN | Rio Grande do Norte | nordeste | 111 | 26 | 5.20% | 23.4% | 289.6 |
| 7 | PB | Paraíba | nordeste | 111 | 26 | 5.20% | 23.4% | 265.6 |
| 8 | SE | Sergipe | nordeste | 112 | 25 | 5.00% | 22.3% | 278.5 |
| 9 | AP | Amapá | norte | 111 | 24 | 4.80% | 21.6% | 240.8 |
| 10 | SC | Santa Catarina | sul | 112 | 22 | 4.40% | 19.6% | 253.9 |
| 11 | MA | Maranhão | nordeste | 111 | 21 | 4.20% | 18.9% | 241.9 |
| 12 | BA | Bahia | nordeste | 111 | 18 | 3.60% | 16.2% | 226.5 |
| 13 | ES | Espírito Santo | sudeste | 111 | 17 | 3.40% | 15.3% | 234.5 |
| 14 | RJ | Rio de Janeiro | sudeste | 111 | 16 | 3.20% | 14.4% | 224.8 |
| 15 | TO | Tocantins | norte | 111 | 13 | 2.60% | 11.7% | 218.2 |
| 16 | SP | São Paulo | sudeste | 111 | 13 | 2.60% | 11.7% | 218.0 |
| 17 | AM | Amazonas | norte | 111 | 13 | 2.60% | 11.7% | 213.0 |
| 18 | PE | Pernambuco | nordeste | 111 | 12 | 2.40% | 10.8% | 189.4 |
| 19 | GO | Goiás | centro_oeste | 111 | 12 | 2.40% | 10.8% | 188.9 |
| 20 | RR | Roraima | norte | 111 | 11 | 2.20% | 9.9% | 194.8 |
| 21 | RS | Rio Grande do Sul | sul | 111 | 10 | 2.00% | 9.0% | 210.6 |
| 22 | RO | Rondônia | norte | 111 | 9 | 1.80% | 8.1% | 195.1 |
| 23 | DF | Distrito Federal | centro_oeste | 111 | 9 | 1.80% | 8.1% | 185.2 |
| 24 | MT | Mato Grosso | centro_oeste | 112 | 8 | 1.60% | 7.1% | 176.0 |
| 25 | PR | Paraná | sul | 111 | 7 | 1.40% | 6.3% | 174.0 |
| 26 | MG | Minas Gerais | sudeste | 111 | 6 | 1.20% | 5.4% | 173.5 |
| 27 | CE | Ceará | nordeste | 111 | 6 | 1.20% | 5.4% | 159.6 |
