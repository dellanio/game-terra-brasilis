# Áudio do jogo

O jogo toca os arquivos listados em `manifest.json`. Evento sem arquivo usa o som sintetizado de reserva
(`src/audio/AudioManager.ts`), então dá para entregar os arquivos aos poucos.

Formato: OGG Vorbis (ou MP3), 44,1 kHz. Efeitos em mono, até 2 s; música e ambiente em estéreo, cortados para laço.

```json
{
  "version": 1,
  "sfx": { "hit": ["sfx/hit-1.ogg", "sfx/hit-2.ogg"], "click": ["sfx/click.ogg"] },
  "music": { "norte": ["music/norte-1.ogg"], "menu": ["music/menu.ogg"] },
  "ambience": { "amazonia": "ambience/amazonia.ogg" }
}
```

| Grupo | Chaves aceitas |
| --- | --- |
| `sfx` | `click`, `page`, `stamp`, `move`, `attack`, `hit`, `ranged`, `death`, `capture`, `city`, `tech`, `turn`, `victory`, `festival`, `enchanted`, `gift`, `alert`, `cycle`, `proposal`, `pending` |
| `music` | `norte`, `nordeste`, `centro_oeste`, `sudeste`, `sul`, `menu` (várias faixas alternam com crossfade de 2,5 s) |
| `ambience` | id do bioma natal da facção (`amazonia`, `caatinga`, `cerrado`, `mata_atlantica`, `pantanal`, `pampa`) |

Toda entrada nova precisa de linha em `public/assets/packs/CREDITS.md` com autor, licença e origem.

## Situação em 2026-12-12

Com arquivo (packs CC0 da Kenney, ver `CREDITS.md`): `click`, `page`, `stamp`, `move`, `attack`, `hit`, `death`,
`city`, `gift`, `alert`.

Ainda sintetizados: `ranged`, `capture`, `tech`, `turn`, `victory`, `festival`, `enchanted`, `cycle`, `proposal`,
`pending`, toda a música e todo o ambiente. Os packs baixados não têm tiro, flecha, fanfarra nem laço de ambiente.

O volume das amostras passa por `SAMPLE_GAIN` em `src/audio/AudioManager.ts`; os arquivos já saem nivelados por
efeito (clique mais baixo, golpe mais alto).
