import { useEffect, useState } from 'preact/hooks'
import type { BiomeDef, HeroDef, TribeDef, UnitDef } from '../core/types'
import { REGIONAL_DOCTRINES } from '../core/regions'
import { UnitPortrait } from './ArtIcons'
import { StateFlag } from './StateFlag'

interface HeroPortrait3DProps {
  tribe: TribeDef
  hero: HeroDef
  biome?: BiomeDef
  uniqueUnit?: UnitDef
}

const CLASS_LABEL: Record<string, string> = {
  general: 'General',
  governador: 'Governador',
  desbravador: 'Desbravador',
}

/** Ficha do Estado e do líder na preparação da partida */
export function HeroPortrait3D({ tribe, hero, biome, uniqueUnit }: HeroPortrait3DProps) {
  const [imgFailed, setImgFailed] = useState(false)
  const portraitSrc = hero.portraitUrl ?? `/assets/heroes/${hero.id}.jpg`
  const doctrine = REGIONAL_DOCTRINES[tribe.region]

  useEffect(() => {
    setImgFailed(false)
  }, [portraitSrc])

  const traits: Array<[string, string, string]> = [
    ['Estado', '', tribe.bonus.description],
    ['Doutrina', doctrine.name, doctrine.rule],
  ]
  if (hero.economyTrait) traits.push(['Economia', hero.economyTrait.name, hero.economyTrait.description])
  if (hero.strategyTrait) traits.push(['Estratégia', hero.strategyTrait.name, hero.strategyTrait.description])

  return (
    <article class="leader" data-hero-id={hero.id}>
      <div class="leader-side">
      <div class="leader-portrait">
        {!imgFailed ? (
          <img
            key={portraitSrc}
            src={portraitSrc}
            alt={`Retrato de ${hero.name}, líder de ${tribe.name}`}
            onError={() => setImgFailed(true)}
          />
        ) : (
          <StateFlag uf={tribe.code} width={96} height={66} />
        )}
      </div>
      <div class="leader-field">
        <div data-hint={`${hero.abilityName}|${hero.abilityDescription} Liberada no nível 3.`}>
          <UnitPortrait kind="m" id={hero.id} unitClass="heroi" />
          <span>
            <strong>{hero.name} em campo</strong>
            Força {hero.strength} · Movimento {hero.movement}
          </span>
        </div>
        {uniqueUnit && (
          <div data-hint={`${uniqueUnit.name}|${uniqueUnit.description}`}>
            <UnitPortrait id={uniqueUnit.id} unitClass={uniqueUnit.unitClass} />
            <span>
              <strong>{uniqueUnit.name}</strong>
              Só deste Estado
            </span>
          </div>
        )}
      </div>
      </div>
      <div class="leader-copy">
      <header class="leader-head">
        <h3>
          <StateFlag uf={tribe.code} width={36} height={25} />
          {tribe.name}
        </h3>
        <p>
          <strong>{hero.name}</strong> · {hero.leaderTitle ?? CLASS_LABEL[hero.heroClass] ?? 'Líder'}
          <br />
          Capital {tribe.capitalName}
          {biome ? ` · ${biome.name}` : ''}
        </p>
      </header>
      <dl class="leader-traits">
        {traits.map(([kind, name, desc]) => (
          <div key={kind}>
            <dt>{kind}</dt>
            <dd>
              {name && <strong>{name}</strong>} {desc}
            </dd>
          </div>
        ))}
      </dl>
      <p class="leader-bio">{hero.bio}</p>
      </div>
    </article>
  )
}
