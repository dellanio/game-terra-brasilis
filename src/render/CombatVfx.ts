import * as THREE from 'three'
import type { FallId, ImpactId, MuzzleId, ShotId } from './combatStyle'
import { shotFlight } from './combatStyle'
import { ModelBuilder } from './kit/ModelBuilder'

/** O que o combate pede ao sistema geral de efeitos (que cuida de limite, opacidade e descarte). */
export interface VfxEmitter {
  particle(pos: THREE.Vector3, velocity: THREE.Vector3, color: string, maxAge: number, startScale: number, endScale: number, gravity: number, isDust: boolean, opacity?: number): void
  ring(x: number, y: number, z: number, color: string, startScale: number, endScale: number, maxAge: number, opacity: number, hex: boolean, rise: number): void
  /** Menos partículas na qualidade baixa */
  lowDetail(): boolean
}

type Trail = 'nenhum' | 'fio' | 'fumaca' | 'espuma' | 'brilho'

interface Flyer {
  mesh: THREE.Mesh
  from: THREE.Vector3
  to: THREE.Vector3
  arc: number
  /** Espera antes de aparecer (s) */
  delay: number
  age: number
  dur: number
  /** Quanto do trajeto percorre (aviões passam do alvo) */
  overshoot: number
  trail: Trail
  trailT: number
  spin: number
  /** Marca em que o alvo é atingido (só o primeiro projétil avisa) */
  hitAt: number
  onHit?: () => void
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)
const rnd = (a: number, b: number): number => a + Math.random() * (b - a)

/** Projéteis, clarões, fumaça e impactos das batalhas. */
export class CombatVfx {
  private flyers: Flyer[] = []
  private geos: Record<'flecha' | 'risco' | 'bola' | 'obus' | 'torpedo' | 'aviao' | 'magia', THREE.BufferGeometry>
  private paint = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })

  constructor(
    private group: THREE.Group,
    private fx: VfxEmitter,
  ) {
    const make = (fn: (b: ModelBuilder) => void): THREE.BufferGeometry => {
      const b = new ModelBuilder()
      fn(b)
      return b.build()
    }
    this.geos = {
      flecha: make(b => {
        b.rod([0, 0, -0.26], [0, 0, 0.2], 0.016, '#8a5a30', 4)
        b.cone(0.045, 0.13, 4, '#e8eef0', { y: -0.065, z: 0.25, rx: Math.PI / 2 })
        b.box(0.1, 0.008, 0.11, '#f4efe2', { z: -0.22, shade: 0 })
        b.box(0.008, 0.1, 0.11, '#d8402f', { y: -0.05, z: -0.22, shade: 0 })
      }),
      risco: make(b => void b.box(0.028, 0.028, 0.62, '#ffd98a', { y: -0.014, shade: 0 })),
      bola: make(b => void b.ball(0.085, '#2b2d31', { y: -0.085, detail: 7 })),
      obus: make(b => {
        b.cyl(0.052, 0.052, 0.17, 8, '#8d7a3c', { y: -0.085, rx: Math.PI / 2 })
        b.cone(0.052, 0.12, 8, '#c9a23a', { y: -0.06, z: 0.145, rx: Math.PI / 2 })
      }),
      torpedo: make(b => {
        b.cyl(0.05, 0.04, 0.4, 8, '#59656c', { y: -0.2, rx: Math.PI / 2 })
        b.ball(0.05, '#a8392c', { y: -0.05, z: 0.2, detail: 6 })
      }),
      aviao: make(b => {
        b.cone(0.05, 0.42, 6, '#e6ebed', { y: -0.21, rx: Math.PI / 2 })
        b.raw([[0, 0, 0.09], [-0.24, 0, -0.12], [0.24, 0, -0.12]], '#c3ccd0', { shade: 0 })
        b.raw([[0, 0.13, -0.2], [0, 0, -0.05], [0, 0, -0.2]], '#d8402f', { shade: 0 })
      }),
      magia: make(b => void b.ball(0.11, '#4de8d0', { y: -0.11, detail: 7, shade: 0 })),
    }
  }

  /** Dispara e devolve o tempo de voo; `onHit` toca uma vez, quando o primeiro projétil chega. */
  shoot(kind: ShotId, from: THREE.Vector3, to: THREE.Vector3, onHit: () => void): number {
    const dist = from.distanceTo(to)
    const dur = shotFlight(kind, dist)
    const dir = to.clone().sub(from).setY(0).normalize()
    const side = v(-dir.z, 0, dir.x)
    const a = from.clone().addScaledVector(dir, 0.4).add(v(0, 0.55, 0))
    const b = to.clone().add(v(0, 0.42, 0))
    const fly = (geo: keyof CombatVfx['geos'], o: Partial<Flyer> & { lateral?: number; scale?: number }): void => {
      const { lateral = 0, scale = 1, from: start = a, to: end = b, ...rest } = o
      const mesh = new THREE.Mesh(this.geos[geo], this.paint)
      mesh.scale.setScalar(scale)
      mesh.visible = false
      mesh.raycast = () => {}
      this.group.add(mesh)
      this.flyers.push({
        mesh,
        from: start.clone().addScaledVector(side, lateral),
        to: end.clone().addScaledVector(side, lateral),
        arc: 0, delay: 0, age: 0, dur, overshoot: 1, trail: 'nenhum', trailT: 0, spin: 0, hitAt: 1,
        ...rest,
      })
    }
    switch (kind) {
      case 'flecha':
        fly('flecha', { arc: 0.5 + dist * 0.16, trail: 'fio', onHit, scale: 1.25 })
        break
      case 'chuva':
        for (let i = 0; i < 6; i += 1) fly('flecha', { arc: 1 + dist * 0.2, lateral: (i - 2.5) * 0.15, delay: (i % 3) * 0.03, onHit: i === 0 ? onHit : undefined, scale: 1.05 })
        break
      case 'virote':
        fly('flecha', { arc: 0.12, trail: 'fio', onHit, scale: 0.95 })
        break
      case 'bala':
        fly('risco', { onHit })
        break
      case 'rajada':
        for (let i = 0; i < 3; i += 1) fly('risco', { delay: i * 0.08, lateral: (i - 1) * 0.07, onHit: i === 0 ? onHit : undefined, scale: 0.8 })
        break
      case 'bola':
        fly('bola', { arc: 0.45 + dist * 0.14, trail: 'fumaca', onHit, scale: 1.25 })
        break
      case 'obus':
        fly('obus', { arc: 1.1 + dist * 0.2, trail: 'fumaca', onHit, scale: 1.35 })
        break
      case 'bomba':
        fly('obus', { arc: 2.1 + dist * 0.2, trail: 'fumaca', onHit, scale: 1.1 })
        break
      case 'bordada':
        for (let i = 0; i < 4; i += 1) fly('bola', { arc: 0.3 + dist * 0.09, lateral: (i - 1.5) * 0.24, delay: i * 0.035, trail: i % 2 ? 'nenhum' : 'fumaca', onHit: i === 0 ? onHit : undefined })
        break
      case 'salva':
        for (let i = 0; i < 2; i += 1) fly('obus', { arc: 0.8 + dist * 0.18, lateral: (i - 0.5) * 0.2, delay: i * 0.05, trail: 'fumaca', onHit: i === 0 ? onHit : undefined, scale: 1.15 })
        break
      case 'torpedo':
        fly('torpedo', { from: from.clone().addScaledVector(dir, 0.5).add(v(0, 0.07, 0)), to: to.clone().add(v(0, 0.07, 0)), trail: 'espuma', onHit })
        break
      case 'avioes':
        // Esquadrilha em V: solta as bombas sobre o alvo e segue em frente
        for (let i = 0; i < 3; i += 1) {
          fly('aviao', { from: a.clone().add(v(0, 0.5, 0)), to: b.clone().add(v(0, 0.95, 0)), overshoot: 1.9, dur: dur * 1.9, hitAt: 1 / 1.9, lateral: (i - 1) * 0.4, delay: i === 1 ? 0 : 0.05, onHit: i === 1 ? onHit : undefined, scale: 1.15 })
          fly('bola', { from: b.clone().add(v(0, 0.9, 0)), to: b, delay: dur * 0.68, dur: dur * 0.32, lateral: (i - 1) * 0.25, scale: 0.8 })
        }
        break
      case 'magia':
        fly('magia', { arc: 0.9, trail: 'brilho', onHit, spin: 6 })
        break
    }
    return dur
  }

  /** Clarão e fumaça na boca da arma. */
  muzzle(kind: MuzzleId, from: THREE.Vector3, to: THREE.Vector3): void {
    if (!kind) return
    const dir = to.clone().sub(from).setY(0).normalize()
    const side = v(-dir.z, 0, dir.x)
    const low = this.fx.lowDetail()
    const flash = (p: THREE.Vector3, size: number): void => {
      this.fx.particle(p, v(0, 0, 0), '#ffb63d', 0.12, size * 2.6, size * 0.6, 0, true, 1)
      this.fx.particle(p.clone().addScaledVector(dir, 0.12), dir.clone().multiplyScalar(1.4), '#ffe29a', 0.1, size * 1.7, size * 0.3, 0, true, 1)
    }
    const smoke = (p: THREE.Vector3, n: number, size: number, speed: number, color = '#d9cdb6'): void => {
      for (let i = 0; i < n; i += 1) {
        const vel = dir.clone().multiplyScalar(speed * rnd(0.45, 1)).addScaledVector(side, rnd(-0.22, 0.22)).add(v(0, rnd(0.16, 0.42), 0))
        this.fx.particle(p.clone(), vel, color, rnd(0.55, 0.85), size * 0.8, size * rnd(1.9, 2.5), -0.05, true, 0.62)
      }
    }
    if (kind === 'fuzil') {
      const p = from.clone().addScaledVector(dir, 0.52).add(v(0, 0.56, 0))
      flash(p, 0.45)
      smoke(p, low ? 1 : 2, 0.5, 0.7)
    } else if (kind === 'polvora') {
      // Pólvora negra: a nuvem branca que esconde o atirador por um instante
      const p = from.clone().addScaledVector(dir, 0.6).add(v(0, 0.58, 0))
      flash(p, 0.6)
      smoke(p, low ? 3 : 7, 0.85, 1.15)
    } else if (kind === 'canhao') {
      const p = from.clone().addScaledVector(dir, 0.62).add(v(0, 0.48, 0))
      flash(p, 1.05)
      smoke(p, low ? 4 : 9, 1.2, 1.5)
      this.fx.ring(from.x, from.y + 0.06, from.z, '#dcc7a0', 0.5, 1.5, 0.35, 0.5, false, 0.02)
    } else {
      // Bordada: quatro bocas em sequência ao longo do costado
      for (let i = 0; i < 4; i += 1) {
        const p = from.clone().addScaledVector(dir, 0.34).addScaledVector(side, (i - 1.5) * 0.25).add(v(0, 0.36, 0))
        flash(p, 0.6)
        smoke(p, low ? 1 : 3, 0.95, 1.3)
      }
    }
  }

  impact(kind: ImpactId, pos: THREE.Vector3, dir: THREE.Vector3 | null, heavy: boolean): void {
    const low = this.fx.lowDetail()
    const n = (k: number): number => (low ? Math.ceil(k / 2) : k)
    const at = (y: number): THREE.Vector3 => v(pos.x, pos.y + y, pos.z)
    const burst = (count: number, colors: readonly string[], speed: number, up: number, size: number, dust = false, opacity = 1): void => {
      for (let i = 0; i < n(count); i += 1) {
        const ang = Math.random() * Math.PI * 2
        const sp = speed * rnd(0.6, 1.2)
        const vel = v(Math.cos(ang) * sp, rnd(0.6, 1.2) * up, Math.sin(ang) * sp)
        if (dir) vel.addScaledVector(dir, speed * 0.6)
        this.fx.particle(at(0.4), vel, colors[i % colors.length]!, rnd(0.28, 0.46), size, dust ? size * 2 : 0.06, dust ? -0.05 : 5.5, dust, opacity)
      }
    }
    if (kind === 'corte') {
      this.fx.ring(pos.x, pos.y + 0.1, pos.z, '#ffd9a0', 0.15, 0.7, 0.22, 0.7, false, 0.1)
      burst(heavy ? 11 : 7, ['#fff0c4', '#ffb35c', '#ff6a4a'], 1.1, 1.5, 0.6)
    } else if (kind === 'golpe') {
      this.fx.ring(pos.x, pos.y + 0.1, pos.z, '#ffcf8a', 0.12, 0.6, 0.22, 0.6, false, 0.12)
      burst(heavy ? 8 : 5, ['#c89a5c', '#ffd27a', '#ff6a4a'], 0.8, 1.3, 0.55)
    } else if (kind === 'esmaga') {
      this.fx.ring(pos.x, pos.y + 0.06, pos.z, '#e2c48e', 0.3, 1.45, 0.34, 0.75, false, 0.02)
      burst(heavy ? 9 : 6, ['#ffd27a', '#ff7847', '#8a5a30'], 1.2, 1.5, 0.7)
      for (let i = 0; i < n(7); i += 1) {
        const a = (i / n(7)) * Math.PI * 2
        this.fx.particle(v(pos.x + Math.cos(a) * 0.3, pos.y + 0.1, pos.z + Math.sin(a) * 0.3), v(Math.cos(a) * 1.0, 0.3, Math.sin(a) * 1.0), '#cdb488', 0.5, 0.7, 1.7, 0, true, 0.55)
      }
    } else if (kind === 'bala') {
      burst(heavy ? 9 : 6, ['#fff0c4', '#ffb35c', '#d8402f'], 0.9, 1.4, 0.5)
      for (let i = 0; i < n(3); i += 1) this.fx.particle(at(0.45), v(rnd(-0.3, 0.3), rnd(0.2, 0.5), rnd(-0.3, 0.3)), '#c8b99c', 0.42, 0.5, 1.2, 0, true, 0.5)
    } else if (kind === 'explosao') {
      // Bola de fogo curta, estilhaço e coluna de fumaça escura
      this.fx.particle(at(0.4), v(0, 0.5, 0), '#ffce5a', 0.2, 1.6, 4.0, 0, true, 1)
      for (let i = 0; i < n(6); i += 1) {
        const a = Math.random() * Math.PI * 2
        this.fx.particle(at(0.35), v(Math.cos(a) * rnd(0.5, 1.1), rnd(0.5, 1.4), Math.sin(a) * rnd(0.5, 1.1)), i % 2 ? '#ff7b29' : '#ffab3d', 0.32, 1.2, 2.3, 0, true, 0.95)
      }
      for (let i = 0; i < n(6); i += 1) this.fx.particle(at(0.4), v(rnd(-0.45, 0.45), rnd(0.7, 1.3), rnd(-0.45, 0.45)), i % 2 ? '#574b42' : '#7d6e60', rnd(0.6, 0.9), 1.0, 2.7, -0.08, true, 0.7)
      burst(heavy ? 14 : 9, ['#4a3a2c', '#8a5a30', '#ffb35c'], 1.6, 2.2, 0.85)
      this.fx.ring(pos.x, pos.y + 0.07, pos.z, '#ffb35c', 0.3, 1.9, 0.34, 0.8, false, 0.03)
    } else {
      for (let i = 0; i < n(12); i += 1) {
        const a = Math.random() * Math.PI * 2
        this.fx.particle(at(0.05), v(Math.cos(a) * rnd(0.15, 0.6), rnd(1.6, 3.2), Math.sin(a) * rnd(0.15, 0.6)), i % 3 ? '#d5f0f4' : '#8fd0dc', rnd(0.45, 0.65), 0.95, 1.4, 5.5, true, 0.8)
      }
      this.fx.ring(pos.x, pos.y + 0.05, pos.z, '#d5f0f4', 0.3, 1.8, 0.5, 0.75, false, 0.01)
    }
  }

  /** Efeito de quem cai, conforme o tipo de peça. */
  fall(kind: FallId, pos: THREE.Vector3): void {
    const low = this.fx.lowDetail()
    if (kind === 'navio') {
      this.fx.ring(pos.x, pos.y + 0.05, pos.z, '#d5f0f4', 0.5, 1.9, 0.6, 0.8, false, 0.01)
      for (let i = 0; i < (low ? 4 : 9); i += 1) {
        const a = Math.random() * Math.PI * 2
        this.fx.particle(v(pos.x + Math.cos(a) * 0.35, pos.y + 0.05, pos.z + Math.sin(a) * 0.35), v(Math.cos(a) * 0.3, rnd(0.5, 1.2), Math.sin(a) * 0.3), '#d5f0f4', 0.55, 0.6, 1.3, 2.5, true, 0.7)
      }
    } else if (kind === 'maquina') {
      this.impact('explosao', pos, null, true)
    } else {
      // Poeira do tombo
      for (let i = 0; i < (low ? 3 : 7); i += 1) {
        const a = (i / 7) * Math.PI * 2
        this.fx.particle(v(pos.x + Math.cos(a) * 0.3, pos.y + 0.1, pos.z + Math.sin(a) * 0.3), v(Math.cos(a) * 0.5, 0.25, Math.sin(a) * 0.5), '#cdb894', 0.55, 0.7, 1.7, 0, true, 0.55)
      }
    }
  }

  /** Vencedor: aro na cor do estado e centelhas douradas subindo. */
  victory(pos: THREE.Vector3, color: string): void {
    this.fx.ring(pos.x, pos.y + 0.08, pos.z, color, 0.95, 1.5, 0.5, 0.85, false, 0.04)
    this.fx.ring(pos.x, pos.y + 0.11, pos.z, '#f0c14b', 0.7, 1.4, 0.42, 0.8, false, 0.06)
    for (let i = 0; i < (this.fx.lowDetail() ? 4 : 8); i += 1) {
      const a = (i / 8) * Math.PI * 2
      this.fx.particle(v(pos.x + Math.cos(a) * 0.45, pos.y + 0.3, pos.z + Math.sin(a) * 0.45), v(Math.cos(a) * 0.15, rnd(1.1, 1.7), Math.sin(a) * 0.15), i % 2 ? '#f0c14b' : color, 0.6, 0.6, 0.12, 1.2, false)
    }
  }

  update(dt: number): void {
    for (let i = this.flyers.length - 1; i >= 0; i -= 1) {
      const f = this.flyers[i]!
      f.age += dt
      const t = Math.min(1, (f.age - f.delay) / f.dur)
      if (t < 0) continue
      f.mesh.visible = true
      const prev = f.mesh.position.clone()
      const k = t * f.overshoot
      f.mesh.position.lerpVectors(f.from, f.to, k)
      f.mesh.position.y += Math.sin(Math.min(1, t) * Math.PI) * f.arc
      const next = v(0, 0, 0).lerpVectors(f.from, f.to, k + 0.04)
      next.y += Math.sin(Math.min(1, t + 0.04) * Math.PI) * f.arc
      if (next.distanceToSquared(f.mesh.position) > 1e-8) f.mesh.lookAt(next)
      if (f.spin) f.mesh.rotateZ(f.spin * f.age)
      f.trailT += dt
      if (f.trail !== 'nenhum' && t > 0.04 && f.trailT >= 0.022) {
        f.trailT = 0
        if (f.trail === 'fio') this.fx.particle(prev, v(0, 0, 0), '#fff0c8', 0.16, 0.34, 0.05, 0, false, 0.7)
        else if (f.trail === 'fumaca') this.fx.particle(prev, v(0, 0.1, 0), '#a3978a', 0.38, 0.5, 1.05, 0, true, 0.5)
        else if (f.trail === 'espuma') this.fx.particle(prev, v(rnd(-0.12, 0.12), 0.12, rnd(-0.12, 0.12)), '#d5f0f4', 0.5, 0.55, 1.25, 0, true, 0.75)
        else this.fx.particle(prev, v(0, 0.15, 0), '#4de8d0', 0.26, 0.6, 0.05, 0, false)
      }
      if (f.onHit && t >= f.hitAt) {
        const hit = f.onHit
        f.onHit = undefined
        hit()
      }
      if (t >= 1) {
        this.group.remove(f.mesh)
        const at = this.flyers.indexOf(f)
        if (at >= 0) this.flyers.splice(at, 1)
      }
    }
  }

  dispose(): void {
    for (const f of this.flyers) {
      this.group.remove(f.mesh)
      f.onHit?.()
    }
    this.flyers = []
    for (const geo of Object.values(this.geos)) geo.dispose()
    this.paint.dispose()
  }
}
