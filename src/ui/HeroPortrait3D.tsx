import { useEffect, useState } from 'preact/hooks'
import type { BiomeDef, HeroDef, TribeDef, UnitDef } from '../core/types'
import { REGIONAL_DOCTRINES } from '../core/regions'
import { StateFlag } from './StateFlag'

interface HeroPortrait3DProps {
  tribe: TribeDef
  hero: HeroDef
  biome?: BiomeDef
  uniqueUnit?: UnitDef
}

const CLASS_META: Record<string, { label: string; color: string; glow: string }> = {
  general: { label: 'Líder · General', color: '#C99532', glow: 'rgba(201, 149, 50, 0.35)' },
  governador: { label: 'Líder · Governador', color: '#5BA4DA', glow: 'rgba(91, 164, 218, 0.35)' },
  desbravador: { label: 'Líder · Desbravador', color: '#5BC486', glow: 'rgba(91, 196, 134, 0.35)' },
}

export function HeroPortrait3D({ tribe, hero, biome, uniqueUnit }: HeroPortrait3DProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 30 })
  const [imgFailed, setImgFailed] = useState(false)

  const cls = CLASS_META[hero.heroClass] ?? CLASS_META.general!
  const portraitSrc = hero.portraitUrl ?? `/assets/heroes/${hero.id}.jpg`

  useEffect(() => {
    setImgFailed(false)
  }, [portraitSrc])

  return (
    <div class="hero-portrait-card" data-hero-id={hero.id}>
      {/* Moldura 3D Parallax do Retrato Gerado */}
      <div
        class="hero-portrait-frame"
        style={{
          borderColor: cls.color,
          boxShadow: `0 0 22px ${cls.glow}, inset 0 0 24px rgba(5, 9, 18, 0.65)`,
          transform: `perspective(680px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        }}
        data-hint={`Líder de ${tribe.name}: ${hero.name}|Além de atuar como herói em campo, concede bônus permanentes de Economia e Estratégia para toda a tribo.`}
        onMouseMove={e => {
          const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect()
          const nx = (e.clientX - rect.left) / rect.width
          const ny = (e.clientY - rect.top) / rect.height
          setTilt({
            rx: (0.5 - ny) * 10,
            ry: (nx - 0.5) * 14,
            gx: Math.round(nx * 100),
            gy: Math.round(ny * 100),
          })
        }}
        onMouseLeave={() => setTilt({ rx: 0, ry: 0, gx: 50, gy: 30 })}
      >
        {!imgFailed ? (
          <img
            key={portraitSrc}
            src={portraitSrc}
            alt={`Retrato histórico de ${hero.name}, líder de ${tribe.name}`}
            class="hero-portrait-img"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div
            class="hero-portrait-fallback"
            style={{
              background: `radial-gradient(circle at 50% 30%, ${tribe.primaryColor}, #0b111c 90%)`,
            }}
          >
            <StateFlag uf={tribe.code} width={68} height={46} />
            <div style={{ fontSize: '0.875rem', fontWeight: 800, color: '#f4f8ff', marginTop: 10 }}>{hero.name}</div>
          </div>
        )}

        {/* Brilho especular dinâmico */}
        <div
          class="hero-portrait-glint"
          style={{
            background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.22), transparent 55%)`,
          }}
        />

        {/* Bandeira do Estado no canto superior esquerdo */}
        <div class="hero-portrait-flag-corner">
          <StateFlag uf={tribe.code} width={34} height={23} title={`Bandeira de ${tribe.name}`} />
        </div>

        {/* Placa inferior com raridade e título */}
        <div class="hero-portrait-plate" style={{ borderTopColor: cls.color }}>
          <div class="hero-rarity-pill" style={{ background: cls.color }}>
            {cls.label}
          </div>
          <div class="hero-plate-sub">{hero.leaderTitle ?? tribe.name}</div>
        </div>
      </div>

      {/* Coluna Direita: Identidade do Líder, Traços Econômico & Estratégico e História */}
      <div class="hero-portrait-story">
        <div class="hero-portrait-header">
          <div>
            <h3 class="hero-portrait-name">{hero.name}</h3>
            <div class="hero-portrait-sub">
              Líder de <strong>{tribe.name}</strong> · Capital: <strong>{tribe.capitalName}</strong>
              {biome ? ` · ${biome.name}` : ''}
            </div>
          </div>
          <div class="hero-flag-badge" title={`Bandeira de ${tribe.name}`}>
            <StateFlag uf={tribe.code} width={38} height={26} />
          </div>
        </div>

        {/* Traços de Líder da Tribo (Economia + Estratégia) */}
        {(hero.economyTrait || hero.strategyTrait) && (
          <div class="leader-traits-grid">
            {hero.economyTrait && (
              <div
                class="leader-trait-box leader-trait-eco"
                data-hint={`Traço Econômico do Líder|${hero.economyTrait.name}: ${hero.economyTrait.description}`}
              >
                <span class="trait-tag trait-tag-eco">Economia</span>
                <strong>{hero.economyTrait.name}</strong>
                <div class="trait-desc">{hero.economyTrait.description}</div>
              </div>
            )}
            {hero.strategyTrait && (
              <div
                class="leader-trait-box leader-trait-strat"
                data-hint={`Traço Estratégico do Líder|${hero.strategyTrait.name}: ${hero.strategyTrait.description}`}
              >
                <span class="trait-tag trait-tag-strat">Estratégia</span>
                <strong>{hero.strategyTrait.name}</strong>
                <div class="trait-desc">{hero.strategyTrait.description}</div>
              </div>
            )}
          </div>
        )}

        <p class="hero-portrait-bio">{hero.bio}</p>

        <div class="hero-portrait-stats">
          <span data-hint="Força do Herói em Campo|Força de combate base quando o herói lidera tropas no mapa (escala por nível).">
            Força {hero.strength}
          </span>
          <span data-hint="Movimento do Herói|Hexágonos por turno que o herói percorre.">
            Mov. {hero.movement}
          </span>
          <span data-hint="Visão do Herói|Raio de descoberta da névoa e nuvens ao redor do herói.">
            Visão {hero.vision}
          </span>
          <span data-hint={`Habilidade Ativa (${hero.abilityName})|Desbloqueada no nível 3 do herói em campo.`}>
            ★ {hero.abilityName}
          </span>
        </div>

        <div class="hero-portrait-details">
          <div>
            <strong>Bônus da Tribo:</strong> {tribe.bonus.description}
          </div>
          <div>
            <strong>Doutrina regional — {REGIONAL_DOCTRINES[tribe.region].name}:</strong> {REGIONAL_DOCTRINES[tribe.region].rule}
          </div>
          {uniqueUnit && (
            <div>
              <strong>Unidade Única:</strong> {uniqueUnit.name} — {uniqueUnit.description}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
