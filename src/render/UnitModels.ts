import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { getPaintMaterial, ModelBuilder } from './kit/ModelBuilder'
import { standard } from './kit/UnitKit'
import type { KitColors } from './kit/UnitKit'
import { buildUnitLook } from './unitLooks'
import type { AtlasId, UnitLook, UnitModelId } from './unitLooks'
import { UNIT_MAX_FOOTPRINT_RADIUS } from './unitPresentation'

/**
 * Miniaturas das unidades. O que cada unidade mostra está em `unitLooks.ts`: uma GLB estática
 * (public/assets/units/<arquivo>.glb), uma peça procedural (`kit/UnitKit.ts`) ou as duas somadas.
 * Aqui ficam a carga e a normalização das GLB (pés no chão, centro, escala) e a montagem final.
 */

type ModelKey = UnitModelId | AtlasId
const UNIT_MODEL_BASE = './assets/units'

/** Lado máximo da textura na GPU: o GLB bruto traz 2k, exagero para uma peça de ~100 px na tela. */
const MAX_TEXTURE_SIZE = 1024
/**
 * Ganho na cor base: as texturas vêm em tom médio e a cena usa sol baixo com tone mapping ACES, que
 * escurece os meios-tons. Sem o ganho as peças ficam mais escuras que o terreno em volta.
 */
const ALBEDO_GAIN = 1.7
/** As miniaturas do atlas já trazem a cor da pintura de referência: precisam de um ganho bem menor. */
const ATLAS_GAIN = 1.25
/** Pasta das versões de perto (mesma peça e mesmo pivô, mais triângulos e textura maior) */
const ATLAS_NEAR_DIR = 'atlas-perto'

export interface UnitModelSpec {
  readonly file: string
  /** Altura alvo em raios de hexágono (R = 1) */
  readonly height: number
  /** Giro em Y (rad) aplicado ao arquivo para a frente de ação (arma, proa, cano) apontar para +Z */
  readonly yaw: number
}

export const UNIT_MODEL_SPECS: Readonly<Record<UnitModelId, UnitModelSpec>> = {
  guerreiro: { file: 'guerreiro.glb', height: 1.05, yaw: 0 },
  lanceiro: { file: 'lanceiro.glb', height: 1.08, yaw: 0 },
  // No arquivo o arco aponta para +X: gira para a flecha sair pela frente; parado fica em 3/4
  arqueiro: { file: 'arqueiro.glb', height: 1.05, yaw: -Math.PI / 2 },
  colono: { file: 'colono.glb', height: 1.02, yaw: 0 },
  cavaleiro: { file: 'cavaleiro.glb', height: 1.2, yaw: 0 },
  // Cano e proa apontam para -X no arquivo
  canhao: { file: 'canhao.glb', height: 0.66, yaw: Math.PI / 2 },
  canoa: { file: 'canoa.glb', height: 0.46, yaw: 0 },
  // Proa para a direita: o sol vem da esquerda e pega as velas de frente (do outro lado elas ficam na sombra)
  caravela: { file: 'caravela.glb', height: 1.15, yaw: Math.PI / 2 },
  // Mosquete para +X no arquivo e um pouco para a frente (medido por captura: ~0,55 rad além do arco); parado mira em 3/4
  mosqueteiro: { file: 'mosqueteiro.glb', height: 1.05, yaw: -1.0 },
  fuzileiro: { file: 'fuzileiro.glb', height: 1.1, yaw: 0 },
  // Cano e proa para -X no arquivo (como canhão e caravela)
  blindado: { file: 'blindado.glb', height: 0.62, yaw: Math.PI / 2 },
  couracado: { file: 'couracado.glb', height: 0.85, yaw: Math.PI / 2 },
}

export interface UnitModelPart {
  readonly geometry: THREE.BufferGeometry
  readonly material: THREE.Material
  /** Transformação já normalizada: pés em y = 0, centro em x = z = 0, frente em +Z, altura alvo */
  readonly matrix: THREE.Matrix4
}

export interface UnitModelTemplate {
  readonly parts: readonly UnitModelPart[]
  /** Altura final (R) */
  readonly height: number
  /** Maior distância horizontal de um vértice ao eixo da peça (R) */
  readonly radius: number
}

function capTextureSize(material: THREE.MeshStandardMaterial): void {
  const map = material.map
  const img = map?.image as { width?: number; height?: number } | undefined
  if (!map || !img || !img.width || !img.height) return
  const longest = Math.max(img.width, img.height)
  if (longest <= MAX_TEXTURE_SIZE || typeof document === 'undefined') return
  const k = MAX_TEXTURE_SIZE / longest
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * k))
  canvas.height = Math.max(1, Math.round(img.height * k))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img as CanvasImageSource, 0, 0, canvas.width, canvas.height)
  const small = new THREE.CanvasTexture(canvas)
  small.colorSpace = map.colorSpace
  small.flipY = map.flipY
  small.wrapS = map.wrapS
  small.wrapT = map.wrapT
  small.channel = map.channel
  small.offset.copy(map.offset)
  small.repeat.copy(map.repeat)
  small.rotation = map.rotation
  small.center.copy(map.center)
  small.needsUpdate = true
  material.map = small
  ;(img as { close?: () => void }).close?.()
  map.dispose()
}

/** Ajusta o material do arquivo (só cor base, sem mapas PBR) para a luz da maquete. */
function prepareMaterial(source: THREE.Material): THREE.Material {
  if (!(source instanceof THREE.MeshStandardMaterial)) return source
  source.metalness = 0
  source.roughness = Math.max(0.72, source.roughness)
  source.envMapIntensity = 1
  source.color.multiplyScalar(ALBEDO_GAIN)
  if (source.map) {
    capTextureSize(source)
    source.map.anisotropy = 4
    source.map.generateMipmaps = true
    source.map.minFilter = THREE.LinearMipmapLinearFilter
    source.map.magFilter = THREE.LinearFilter
  }
  return source
}

/**
 * Carrega os GLB sob demanda (meshopt e WebP aceitos), normaliza cada um uma única vez e devolve
 * instâncias que compartilham geometria e material. Arquivo ausente ou inválido: `request` segue devolvendo
 * null e a unidade fica com a miniatura procedural.
 */
export class UnitModelLibrary {
  private loader: GLTFLoader
  private templates = new Map<ModelKey, UnitModelTemplate>()
  private pending = new Set<ModelKey>()
  private failed = new Set<ModelKey>()
  private composed = new Map<string, UnitModelTemplate>()
  private near = new Map<AtlasId, UnitModelPart | null>()
  private kitGeometries: THREE.BufferGeometry[] = []
  private tints = new Map<string, THREE.Material>()
  /** Chamado quando um modelo acabou de chegar (para trocar a reserva procedural pelas miniaturas) */
  onModelReady: ((id: ModelKey) => void) | null = null

  /** Chamado quando a versão de perto de uma peça chegou */
  onNearReady: ((id: AtlasId) => void) | null = null

  constructor() {
    this.loader = new GLTFLoader()
    this.loader.setMeshoptDecoder(MeshoptDecoder)
  }

  /**
   * Peça pronta de um visual nas cores do estado. Se a GLB de base ainda não chegou, devolve a reserva
   * procedural com `pending: true` e a carga segue em segundo plano (`onModelReady` avisa).
   */
  compose(look: UnitLook, colors: KitColors): { template: UnitModelTemplate; pending: boolean } {
    // O atlas já contém a roupa e os acessórios. Só o estandarte é dinâmico.
    if (look.atlasId && !this.failed.has(look.atlasId)) {
      const ready = this.request(look.atlasId)
      if (ready) {
        if (!look.standard) return { template: ready, pending: false }
        const key = [look.atlasId, colors.primary, colors.secondary].join('|')
        let template = this.composed.get(key)
        if (!template) {
          const b = new ModelBuilder()
          standard(b, colors, ...look.standard)
          const geometry = b.build()
          this.kitGeometries.push(geometry)
          template = {
            parts: [...ready.parts, { geometry, material: getPaintMaterial(), matrix: new THREE.Matrix4() }],
            height: Math.max(ready.height, geometry.boundingBox!.max.y),
            radius: Math.max(ready.radius, Math.hypot(Math.abs(look.standard[0]) + 0.15, look.standard[1])),
          }
          this.composed.set(key, template)
        }
        return { template, pending: false }
      }
    }
    const waiting = !!look.atlasId && this.pending.has(look.atlasId)
    const base = look.base && !waiting ? this.request(look.base) : null
    const pending = waiting || (look.base !== undefined && !base && !this.failed.has(look.base))
    const key = `${look.label}|${colors.primary}|${colors.secondary}|${pending ? 'reserva' : ''}`
    let template = this.composed.get(key)
    if (!template) {
      template = this.assemble(look, colors, base, !base && !!look.base)
      this.composed.set(key, template)
    }
    return { template, pending }
  }

  private assemble(look: UnitLook, colors: KitColors, base: UnitModelTemplate | null, reserve: boolean): UnitModelTemplate {
    const parts: UnitModelPart[] = (base?.parts ?? []).map(p => ({ ...p, material: look.tint ? this.tinted(p.material, look.tint) : p.material }))
    const b = new ModelBuilder()
    buildUnitLook(b, look, colors, reserve)
    if (b.triangles > 0) {
      const geometry = b.build()
      const pos = geometry.getAttribute('position')
      let r = 0
      for (let i = 0; i < pos.count; i += 1) r = Math.max(r, Math.hypot(pos.getX(i), pos.getZ(i)))
      // Só a peça inteira é encolhida para caber no hexágono; acessório já nasce na escala da GLB
      const k = base ? 1 : Math.min(1, UNIT_MAX_FOOTPRINT_RADIUS / Math.max(1e-4, r))
      this.kitGeometries.push(geometry)
      parts.push({ geometry, material: getPaintMaterial(), matrix: new THREE.Matrix4().makeScale(k, k, k) })
    }
    const height = Math.max(look.height, look.standard ? look.standard[2] : 0)
    return { parts, height, radius: base?.radius ?? UNIT_MAX_FOOTPRINT_RADIUS }
  }

  private tinted(source: THREE.Material, tint: string): THREE.Material {
    const key = `${source.uuid}|${tint}`
    let m = this.tints.get(key)
    if (!m) {
      m = source.clone()
      if (m instanceof THREE.MeshStandardMaterial) m.color.multiply(new THREE.Color(tint))
      this.tints.set(key, m)
    }
    return m
  }

  /** Devolve o modelo se já chegou; senão dispara a carga em segundo plano e devolve null. */
  request(id: ModelKey): UnitModelTemplate | null {
    const ready = this.templates.get(id)
    if (ready) return ready
    if (this.pending.has(id) || this.failed.has(id)) return null
    this.pending.add(id)
    const spec = UNIT_MODEL_SPECS[id as UnitModelId]
    const file = spec?.file ?? `atlas/${encodeURIComponent(id)}.glb`
    this.loader.load(
      `${UNIT_MODEL_BASE}/${file}`,
      gltf => {
        this.pending.delete(id)
        let template: UnitModelTemplate | null = null
        try {
          template = spec ? this.buildTemplate(spec, gltf.scene) : this.atlasTemplate(gltf.scene)
        } catch {
          template = null
        }
        if (!template) {
          this.failed.add(id)
          this.onModelReady?.(id)
          return
        }
        this.templates.set(id, template)
        this.onModelReady?.(id)
      },
      undefined,
      () => {
        this.pending.delete(id)
        this.failed.add(id)
        this.onModelReady?.(id)
      },
    )
    return null
  }

  /**
   * Corpo detalhado de uma peça do atlas, para a câmera próxima e a galeria. Carrega à parte e só quando
   * pedido; até chegar (ou se falhar) devolve null e a peça segue com a versão do tabuleiro.
   */
  requestNear(id: AtlasId): UnitModelPart | null {
    const known = this.near.get(id)
    if (known !== undefined) return known
    this.near.set(id, null)
    this.loader.load(`${UNIT_MODEL_BASE}/${ATLAS_NEAR_DIR}/${encodeURIComponent(id)}.glb`, gltf => {
      try {
        const part = this.atlasTemplate(gltf.scene)?.parts[0]
        if (!part) return
        this.near.set(id, part)
        this.onNearReady?.(id)
      } catch {
        // Fica a versão do tabuleiro
      }
    }, undefined, () => {})
    return null
  }

  /** O exportador já centralizou e normalizou a malha: pés em Y = 0, frente em +Z, escala do hexágono. */
  private atlasTemplate(root: THREE.Object3D): UnitModelTemplate | null {
    const mesh = root.children[0]
    if (!(mesh instanceof THREE.Mesh)) return null
    const geometry: THREE.BufferGeometry = mesh.geometry
    const surface = geometry.getAttribute('_surface')
    if (!surface || !geometry.getAttribute('color')) return null
    geometry.setAttribute('surface', surface)
    geometry.deleteAttribute('_surface')
    let material: THREE.Material = getPaintMaterial()
    const source = mesh.material as THREE.MeshStandardMaterial
    if (source.map) {
      // Pintura em textura: a cor por vértice só escurece as reentrâncias
      source.map.anisotropy = 4
      source.color.setScalar(ATLAS_GAIN)
      source.metalness = 0
      source.side = THREE.DoubleSide
      source.shadowSide = THREE.BackSide
      source.defines = { ...source.defines, TB_SURFACE_ATTRIBUTE: '' }
      material = source
    } else if (geometry.getAttribute('uv')) {
      return null // a textura não abriu: melhor a peça de reserva do que uma figura branca
    } else {
      source.dispose()
    }
    geometry.computeBoundingBox()
    const p = geometry.getAttribute('position')
    let radius = 0
    for (let i = 0; i < p.count; i++) radius = Math.max(radius, Math.hypot(p.getX(i), p.getZ(i)))
    return {
      parts: [{ geometry, material, matrix: new THREE.Matrix4() }],
      height: geometry.boundingBox!.max.y, radius,
    }
  }

  /** Malhas novas (uma por parte) apontando para a geometria e o material compartilhados do modelo. */
  instantiate(template: UnitModelTemplate): THREE.Mesh[] {
    return template.parts.map(part => {
      const mesh = new THREE.Mesh(part.geometry, part.material)
      mesh.matrixAutoUpdate = false
      mesh.matrix.copy(part.matrix)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.raycast = () => {}
      mesh.userData.sharedAsset = true
      return mesh
    })
  }

  dispose(): void {
    const near = [...this.near.values()].filter(p => p !== null)
    for (const parts of [...[...this.templates.values()].map(t => t.parts), near]) {
      for (const part of parts) {
        part.geometry.dispose()
        const mat = part.material as THREE.MeshStandardMaterial
        if (mat === getPaintMaterial()) continue
        mat.map?.dispose()
        mat.dispose()
      }
    }
    for (const g of this.kitGeometries) g.dispose()
    for (const m of this.tints.values()) m.dispose()
    this.kitGeometries = []
    this.tints.clear()
    this.composed.clear()
    this.templates.clear()
    this.near.clear()
    this.pending.clear()
    this.failed.clear()
  }

  private buildTemplate(spec: UnitModelSpec, root: THREE.Object3D): UnitModelTemplate | null {
    root.updateMatrixWorld(true)
    const meshes: THREE.Mesh[] = []
    root.traverse(obj => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BufferGeometry && obj.geometry.getAttribute('position')) {
        meshes.push(obj)
      }
    })
    if (meshes.length === 0) return null

    // Os atributos podem vir quantizados (meshopt): getX já devolve o valor real e a matriz do nó completa a conta
    const rot = new THREE.Matrix4().makeRotationY(spec.yaw)
    const oriented = meshes.map(m => new THREE.Matrix4().multiplyMatrices(rot, m.matrixWorld))
    const v = new THREE.Vector3()
    const box = new THREE.Box3()
    meshes.forEach((m, i) => {
      const pos = m.geometry.getAttribute('position')
      for (let k = 0; k < pos.count; k += 1) {
        box.expandByPoint(v.set(pos.getX(k), pos.getY(k), pos.getZ(k)).applyMatrix4(oriented[i]!))
      }
    })
    const rawHeight = box.max.y - box.min.y
    if (!(rawHeight > 1e-5)) return null
    const cx = (box.min.x + box.max.x) / 2
    const cz = (box.min.z + box.max.z) / 2
    let rawRadiusSq = 0
    meshes.forEach((m, i) => {
      const pos = m.geometry.getAttribute('position')
      for (let k = 0; k < pos.count; k += 1) {
        v.set(pos.getX(k), pos.getY(k), pos.getZ(k)).applyMatrix4(oriented[i]!)
        const d = (v.x - cx) * (v.x - cx) + (v.z - cz) * (v.z - cz)
        if (d > rawRadiusSq) rawRadiusSq = d
      }
    })
    const rawRadius = Math.sqrt(rawRadiusSq)
    let scale = spec.height / rawHeight
    // Nada passa do raio útil do hexágono, mesmo com a peça girando parada
    if (rawRadius * scale > UNIT_MAX_FOOTPRINT_RADIUS) scale = UNIT_MAX_FOOTPRINT_RADIUS / rawRadius

    const normalize = new THREE.Matrix4()
      .makeScale(scale, scale, scale)
      .multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz))
    const prepared = new Map<THREE.Material, THREE.Material>()
    const parts: UnitModelPart[] = meshes.map((m, i) => {
      const src = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material
      let material = prepared.get(src)
      if (!material) {
        material = prepareMaterial(src)
        prepared.set(src, material)
      }
      if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals()
      return {
        geometry: m.geometry,
        material,
        matrix: new THREE.Matrix4().multiplyMatrices(normalize, oriented[i]!),
      }
    })
    return { parts, height: rawHeight * scale, radius: rawRadius * scale }
  }
}
