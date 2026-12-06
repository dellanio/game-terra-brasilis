import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import * as THREE from 'three'
import brazilGeoRaw from '../data/brazilGeo.json'
import type { GameData } from '../core'
import type { SeasonLeaderboard, StateSeasonStanding } from '../services'
import { StateFlag } from './StateFlag'

interface BrazilGeoEntry {
  center: [number, number]
  polygons: Array<Array<[number, number]>>
}

const BRAZIL_GEO = brazilGeoRaw as unknown as Record<string, BrazilGeoEntry>

export interface BrazilWarMapProps {
  leaderboard: SeasonLeaderboard
  data: GameData
  heartStateId: string
  compact?: boolean
  onSelectState?: (tribeId: string) => void
}

function rankFill(standing?: StateSeasonStanding, isHeart?: boolean): string {
  if (!standing) return '#5b4230'
  if (standing.rank === 1) return '#ecc468' // Ouro Claro — Campeão
  if (isHeart) return '#5ba4da'             // Azulejo Claro — Seu Estado
  if (standing.rank === 2) return '#e6d4b1' // Velino Deep — Vice
  if (standing.rank === 3) return '#c99532' // Ouro de Minas — 3º
  if (standing.rank <= 10) return '#5bc486' // Mata Claro — Top 10
  if (standing.badge === 'lanterna') return '#c73e36' // Lacre Claro — Lanterna
  if (standing.rank <= 19) return '#1e5687' // Azul Azulejo — Meio da tabela
  return '#5b4230'                          // Sépia Papel — Demais estados
}

function rankDepth(standing?: StateSeasonStanding, isHeart?: boolean): number {
  let d = 0.16
  if (!standing) return d
  if (standing.rank === 1) d = 0.36
  else if (standing.rank === 2) d = 0.3
  else if (standing.rank === 3) d = 0.26
  else if (standing.rank <= 10) d = 0.22
  else if (standing.badge === 'lanterna') d = 0.13
  if (isHeart) d += 0.08
  return d
}

export function BrazilWarMap({
  leaderboard,
  data,
  heartStateId,
  compact = false,
  onSelectState,
}: BrazilWarMapProps) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [webglFailed, setWebglFailed] = useState(false)
  const [hoveredUf, setHoveredUf] = useState<string | null>(null)
  const [focusedUf, setFocusedUf] = useState<string | null>(null)

  const byUf = useMemo(() => {
    const map = new Map<string, { uf: string; standing: StateSeasonStanding; tribeId: string; primaryColor: string }>()
    const standingById = new Map(leaderboard.standings.map(s => [s.tribeId, s]))
    for (const tribe of data.tribeList) {
      const standing = standingById.get(tribe.id)
      if (standing) {
        const uf = tribe.code.toUpperCase()
        map.set(uf, {
          uf,
          standing,
          tribeId: tribe.id,
          primaryColor: tribe.primaryColor,
        })
      }
    }
    return map
  }, [leaderboard, data])

  const orderedStates = useMemo(
    () => Array.from(byUf.values()).sort((a, b) => a.standing.rank - b.standing.rank),
    [byUf],
  )

  const heartUf = useMemo(() => data.tribes[heartStateId]?.code?.toUpperCase() ?? '', [data, heartStateId])
  const width = compact ? 186 : 330
  const height = compact ? 176 : 272

  const onSelectRef = useRef(onSelectState)
  onSelectRef.current = onSelectState

  const activeUf = hoveredUf ?? focusedUf
  const syncHighlightRef = useRef<((uf: string | null) => void) | null>(null)

  useEffect(() => {
    syncHighlightRef.current?.(activeUf)
  }, [activeUf])

  useEffect(() => {
    const el = mountRef.current
    if (!el) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    } catch {
      setWebglFailed(true)
      return
    }

    const reducedMotion = typeof window !== 'undefined'
      && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    el.innerHTML = ''
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40)
    camera.position.set(0, -3.55, 5.45)
    camera.lookAt(0, -0.06, 0.05)

    // Iluminação cartográfica quente (Velino + Jacarandá + Ouro + toque Azulejo)
    const hemi = new THREE.HemisphereLight('#f4e9d2', '#1d130d', 1.15)
    const keyLight = new THREE.DirectionalLight('#fff2d6', 1.75)
    keyLight.position.set(3.2, -2.5, 6.2)
    const rimLight = new THREE.DirectionalLight('#5ba4da', 0.72)
    rimLight.position.set(-4.0, 3.6, 2.8)
    const goldPoint = new THREE.PointLight('#ecc468', 0.85, 12)
    goldPoint.position.set(0.5, 0.2, 2.4)
    scene.add(hemi, keyLight, rimLight, goldPoint)

    const mapGroup = new THREE.Group()
    mapGroup.rotation.x = 0.08
    scene.add(mapGroup)

    // Base cartográfica de jacarandá entalhado com anéis de latão
    const plateBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.55, 2.65, 0.1, 48),
      new THREE.MeshStandardMaterial({
        color: '#1d130d',
        roughness: 0.72,
        metalness: 0.14,
      }),
    )
    plateBase.rotation.x = Math.PI / 2
    plateBase.position.z = -0.07
    mapGroup.add(plateBase)

    for (const r of [1.25, 1.95, 2.52]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.015, r, 64),
        new THREE.MeshBasicMaterial({
          color: r > 2.4 ? '#c99532' : '#3d281b',
          transparent: true,
          opacity: r > 2.4 ? 0.58 : 0.65,
        }),
      )
      ring.position.z = -0.01
      mapGroup.add(ring)
    }

    // Construção dos 27 estados em 3D fiel aos polígonos reais do IBGE
    const scale = 3.62
    const pickables: THREE.Mesh[] = []
    const stateMaterials = new Map<string, { mat: THREE.MeshStandardMaterial; baseEmissive: number }>()
    let heartRing: THREE.Mesh | null = null
    let champBeam: THREE.Mesh | null = null

    const toLocal = (pt: [number, number]): [number, number] => [
      (pt[0] - 0.52) * scale,
      (0.5 - pt[1]) * scale,
    ]

    for (const [uf, geo] of Object.entries(BRAZIL_GEO)) {
      const info = byUf.get(uf)
      const isHeart = uf === heartUf
      const isChamp = info?.standing.rank === 1
      const fillHex = rankFill(info?.standing, isHeart)
      const depth = rankDepth(info?.standing, isHeart)

      const baseEmissive = isChamp ? 0.28 : isHeart ? 0.24 : 0.07
      const mat = new THREE.MeshStandardMaterial({
        color: fillHex,
        emissive: isHeart ? '#5ba4da' : fillHex,
        emissiveIntensity: baseEmissive,
        roughness: 0.4,
        metalness: isChamp ? 0.4 : 0.16,
      })
      stateMaterials.set(uf, { mat, baseEmissive })

      const borderMat = new THREE.LineBasicMaterial({
        color: isHeart ? '#5ba4da' : '#140c07',
        transparent: true,
        opacity: isHeart ? 0.96 : 0.78,
      })

      for (const ring of geo.polygons) {
        if (ring.length < 3) continue
        const shape = new THREE.Shape()
        const [x0, y0] = toLocal(ring[0]!)
        shape.moveTo(x0, y0)
        for (let i = 1; i < ring.length; i += 1) {
          const [xi, yi] = toLocal(ring[i]!)
          shape.lineTo(xi, yi)
        }
        shape.closePath()

        const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
          depth,
          bevelEnabled: true,
          bevelThickness: 0.025,
          bevelSize: 0.015,
          bevelSegments: 2,
          curveSegments: 1,
        })

        const mesh = new THREE.Mesh(extrudeGeo, mat)
        mesh.userData = { uf, tribeId: info?.tribeId }
        mapGroup.add(mesh)
        pickables.push(mesh)

        const borderPts = ring.map(p => {
          const [lx, ly] = toLocal(p)
          return new THREE.Vector3(lx, ly, depth + 0.028)
        })
        const lineGeo = new THREE.BufferGeometry().setFromPoints(borderPts)
        mapGroup.add(new THREE.Line(lineGeo, borderMat))
      }

      const [cx, cy] = toLocal(geo.center)
      if (isHeart) {
        heartRing = new THREE.Mesh(
          new THREE.RingGeometry(0.11, 0.16, 24),
          new THREE.MeshBasicMaterial({ color: '#5ba4da', side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
        )
        heartRing.position.set(cx, cy, depth + 0.06)
        mapGroup.add(heartRing)
      }
      if (isChamp) {
        champBeam = new THREE.Mesh(
          new THREE.ConeGeometry(0.08, 0.24, 6),
          new THREE.MeshStandardMaterial({
            color: '#ecc468',
            emissive: '#c99532',
            emissiveIntensity: 0.52,
            roughness: 0.24,
            metalness: 0.56,
          }),
        )
        champBeam.rotation.x = Math.PI / 2
        champBeam.position.set(cx, cy, depth + 0.22)
        mapGroup.add(champBeam)
      }
    }

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2(-10, -10)
    const tilt = { x: 0, y: 0 }
    let highlightedUf: string | null = null

    const applyHighlight = (nextUf: string | null) => {
      if (nextUf === highlightedUf) return
      if (highlightedUf) {
        const prev = stateMaterials.get(highlightedUf)
        if (prev) prev.mat.emissiveIntensity = prev.baseEmissive
      }
      highlightedUf = nextUf
      if (nextUf) {
        const cur = stateMaterials.get(nextUf)
        if (cur) cur.mat.emissiveIntensity = 0.56
      }
      if (reducedMotion) {
        renderer.render(scene, camera)
      }
    }
    syncHighlightRef.current = applyHighlight

    const onPointerMove = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect()
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1
      const ny = -((ev.clientY - rect.top) / rect.height) * 2 + 1
      pointer.set(nx, ny)
      if (!reducedMotion) {
        tilt.x = nx
        tilt.y = ny
      }
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(pickables, false)
      const hitUf = (hits[0]?.object?.userData?.uf as string | undefined) ?? null
      setHoveredUf(hitUf)
    }

    const onPointerLeave = () => {
      tilt.x = 0
      tilt.y = 0
      setHoveredUf(null)
    }

    const onClick = (ev: MouseEvent) => {
      if (!onSelectRef.current) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.set(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      )
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(pickables, false)
      const tribeId = hits[0]?.object?.userData?.tribeId as string | undefined
      if (tribeId) {
        ev.stopPropagation()
        onSelectRef.current(tribeId)
      }
    }

    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerleave', onPointerLeave)
    renderer.domElement.addEventListener('click', onClick)

    const clock = new THREE.Clock()
    let rafId = 0
    if (reducedMotion) {
      renderer.render(scene, camera)
    } else {
      const tick = () => {
        rafId = requestAnimationFrame(tick)
        const t = clock.getElapsedTime()
        const targetRotZ = Math.sin(t * 0.55) * 0.08 + tilt.x * 0.2
        const targetRotX = 0.08 + Math.cos(t * 0.45) * 0.03 - tilt.y * 0.14
        mapGroup.rotation.z += (targetRotZ - mapGroup.rotation.z) * 0.08
        mapGroup.rotation.x += (targetRotX - mapGroup.rotation.x) * 0.08
        if (heartRing) {
          const s = 1 + Math.sin(t * 3.4) * 0.16
          heartRing.scale.set(s, s, 1)
        }
        if (champBeam) {
          champBeam.rotation.y = t * 1.4
        }
        renderer.render(scene, camera)
      }
      tick()
    }

    return () => {
      syncHighlightRef.current = null
      if (rafId) cancelAnimationFrame(rafId)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave)
      renderer.domElement.removeEventListener('click', onClick)
      scene.traverse(obj => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose()
        const m = (obj as THREE.Mesh).material
        if (Array.isArray(m)) m.forEach(x => x.dispose())
        else if (m) m.dispose()
      })
      renderer.dispose()
      el.innerHTML = ''
    }
  }, [byUf, heartUf, width, height])

  const activeInfo = activeUf ? byUf.get(activeUf) : undefined

  const handleStageKeyDown = (e: KeyboardEvent) => {
    if (!onSelectState || orderedStates.length === 0) return
    const currentIdx = focusedUf ? orderedStates.findIndex(s => s.uf === focusedUf) : -1
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault()
      const next = orderedStates[(currentIdx + 1 + orderedStates.length) % orderedStates.length]!
      setFocusedUf(next.uf)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault()
      const prev = orderedStates[(currentIdx - 1 + orderedStates.length) % orderedStates.length]!
      setFocusedUf(prev.uf)
    } else if (e.key === 'Home') {
      e.preventDefault()
      setFocusedUf(orderedStates[0]!.uf)
    } else if (e.key === 'End') {
      e.preventDefault()
      setFocusedUf(orderedStates[orderedStates.length - 1]!.uf)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const chosen = (focusedUf ? byUf.get(focusedUf) : undefined) ?? byUf.get(heartUf) ?? orderedStates[0]
      if (chosen) onSelectState(chosen.tribeId)
    }
  }

  return (
    <div class="brazil-map-3d-wrap">
      <div
        class={`brazil-map-3d-stage${compact ? ' is-compact' : ''}${onSelectState ? ' is-interactive' : ''}`}
        role={onSelectState ? 'application' : 'img'}
        aria-roledescription={onSelectState ? 'Mapa interativo dos 27 estados' : undefined}
        tabIndex={onSelectState ? 0 : undefined}
        aria-label={
          onSelectState
            ? activeInfo
              ? `Mapa 3D do Brasil — ${activeInfo.standing.rank}º ${activeInfo.standing.stateName} (${activeInfo.standing.weightedScore} pontos). Use as setas para trocar de estado e Enter para comandar.`
              : 'Mapa 3D interativo do Brasil com os 27 estados. Use as setas para percorrer os estados e Enter para comandar.'
            : 'Mapa 3D fiel do Brasil com os 27 estados na Guerra dos Estados'
        }
        onFocus={() => {
          if (onSelectState && !focusedUf) {
            setFocusedUf(heartUf || orderedStates[0]?.uf || null)
          }
        }}
        onBlur={() => setFocusedUf(null)}
        onKeyDown={handleStageKeyDown}
      >
        {!webglFailed ? (
          <div ref={mountRef} class="brazil-map-mount" />
        ) : (
          /* Fallback vetorial exato com os 27 polígonos oficiais do Brasil */
          <svg viewBox="0 0 100 100" width={width} height={height} aria-hidden="true">
            {Object.entries(BRAZIL_GEO).map(([uf, geo]) => {
              const info = byUf.get(uf)
              const isHeart = uf === heartUf
              const fill = rankFill(info?.standing, isHeart)
              return (
                <g
                  key={uf}
                  class={onSelectState ? 'brazil-map-svg-group is-interactive' : 'brazil-map-svg-group'}
                  onClick={() => info && onSelectState?.(info.tribeId)}
                >
                  {geo.polygons.map((ring, ri) => (
                    <polygon
                      key={ri}
                      points={ring.map(([x, y]) => `${(x * 92 + 4).toFixed(1)},${(y * 92 + 4).toFixed(1)}`).join(' ')}
                      fill={fill}
                      stroke={isHeart ? '#5ba4da' : '#140c07'}
                      stroke-width={isHeart ? '0.9' : '0.45'}
                    />
                  ))}
                </g>
              )
            })}
          </svg>
        )}

        {/* Etiqueta flutuante ao passar o cursor ou navegar por teclado nos 27 estados 3D */}
        {activeInfo && (
          <div class="brazil-map-tooltip" aria-live="polite">
            <StateFlag uf={activeInfo.standing.uf} width={22} height={15} />
            <div class="brazil-map-tooltip-text">
              <strong>#{activeInfo.standing.rank} {activeInfo.standing.stateName}</strong>
              <span class="brazil-map-tooltip-pts num-tabular">{activeInfo.standing.weightedScore} pts</span>
            </div>
          </div>
        )}
      </div>

      {!compact && (
        <div class="brazil-map-legend">
          <span><b class="brazil-legend-dot is-champ">●</b> 1º Campeão</span>
          <span><b class="brazil-legend-dot is-vice">●</b> 2º Vice</span>
          <span><b class="brazil-legend-dot is-top10">●</b> Top 10</span>
          <span><b class="brazil-legend-dot is-lanterna">●</b> Lanterna</span>
          <span><b class="brazil-legend-dot is-heart">◎</b> Seu Estado</span>
        </div>
      )}

      {!compact && onSelectState && (
        <div class="brazil-map-kbd-row">
          <label class="sr-only" htmlFor="brazil-map-state-select">
            Escolher um dos 27 estados para comandar
          </label>
          <select
            id="brazil-map-state-select"
            class="brazil-map-select"
            aria-label="Escolher um dos 27 estados para comandar"
            value=""
            onChange={e => {
              const tribeId = (e.target as HTMLSelectElement).value
              if (tribeId) onSelectState(tribeId)
            }}
          >
            <option value="" disabled>
              Comandar um dos 27 Estados...
            </option>
            {orderedStates.map(item => (
              <option key={item.uf} value={item.tribeId}>
                #{item.standing.rank} {item.standing.stateName} ({item.uf}) — {item.standing.weightedScore} pts
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  )
}
