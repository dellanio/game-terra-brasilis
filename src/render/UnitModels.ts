import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { UnitClass, UnitDef } from '../core/types'
import { UNIT_MAX_FOOTPRINT_RADIUS } from './unitPresentation'

/**
 * Miniaturas GLB das unidades (public/assets/units/<arquivo>.glb), estáticas e sem esqueleto.
 *
 * Para acrescentar um modelo (eras 4–6, unidade única de um estado):
 *   1. ponha o .glb em public/assets/units/;
 *   2. registre-o em UNIT_MODEL_SPECS (altura alvo em raios de hexágono e giro para olhar para +Z);
 *   3. aponte a classe/era para ele em UNIT_CLASS_MODELS (ou a unidade em UNIT_DEF_MODELS).
 * Nada mais muda: carga, normalização (pés no chão, centro, escala) e reserva procedural são automáticas.
 */

const UNIT_MODEL_BASE = './assets/units'

/** Lado máximo da textura na GPU: o GLB bruto traz 2k, exagero para uma peça de ~100 px na tela. */
const MAX_TEXTURE_SIZE = 1024
/**
 * Ganho na cor base: as texturas vêm em tom médio e a cena usa sol baixo com tone mapping ACES, que
 * escurece os meios-tons. Sem o ganho as peças ficam mais escuras que o terreno em volta.
 */
const ALBEDO_GAIN = 1.7

export type UnitModelId =
  | 'guerreiro'
  | 'lanceiro'
  | 'arqueiro'
  | 'cavaleiro'
  | 'canhao'
  | 'canoa'
  | 'caravela'
  | 'colono'
  | 'mosqueteiro'
  | 'fuzileiro'
  | 'blindado'
  | 'couracado'

export interface UnitModelSpec {
  readonly file: string
  /** Altura alvo em raios de hexágono (R = 1) */
  readonly height: number
  /** Giro em Y (rad) aplicado ao arquivo para a frente de ação (arma, proa, cano) apontar para +Z */
  readonly yaw: number
  /** Giro de descanso (rad): como a peça fica parada antes de andar ou atacar. 0 = de frente para a câmera */
  readonly idleYaw: number
}

export const UNIT_MODEL_SPECS: Readonly<Record<UnitModelId, UnitModelSpec>> = {
  guerreiro: { file: 'guerreiro.glb', height: 1.05, yaw: 0, idleYaw: 0 },
  lanceiro: { file: 'lanceiro.glb', height: 1.08, yaw: 0, idleYaw: 0 },
  // No arquivo o arco aponta para +X: gira para a flecha sair pela frente; parado fica em 3/4
  arqueiro: { file: 'arqueiro.glb', height: 1.05, yaw: -Math.PI / 2, idleYaw: 0.95 },
  colono: { file: 'colono.glb', height: 1.02, yaw: 0, idleYaw: 0 },
  cavaleiro: { file: 'cavaleiro.glb', height: 1.2, yaw: 0, idleYaw: 0.5 },
  // Cano e proa apontam para -X no arquivo
  canhao: { file: 'canhao.glb', height: 0.66, yaw: Math.PI / 2, idleYaw: -0.95 },
  canoa: { file: 'canoa.glb', height: 0.46, yaw: 0, idleYaw: 0.8 },
  // Proa para a direita: o sol vem da esquerda e pega as velas de frente (do outro lado elas ficam na sombra)
  caravela: { file: 'caravela.glb', height: 1.15, yaw: Math.PI / 2, idleYaw: 1.0 },
  // Mosquete para +X no arquivo e um pouco para a frente (medido por captura: ~0,55 rad além do arco); parado mira em 3/4
  mosqueteiro: { file: 'mosqueteiro.glb', height: 1.05, yaw: -1.0, idleYaw: 0.8 },
  fuzileiro: { file: 'fuzileiro.glb', height: 1.1, yaw: 0, idleYaw: 0 },
  // Cano e proa para -X no arquivo (como canhão e caravela)
  blindado: { file: 'blindado.glb', height: 0.62, yaw: Math.PI / 2, idleYaw: -0.95 },
  couracado: { file: 'couracado.glb', height: 0.85, yaw: Math.PI / 2, idleYaw: 1.0 },
}

export function getUnitModelIdleYaw(id: UnitModelId | null): number {
  return id ? UNIT_MODEL_SPECS[id].idleYaw : 0
}

/** Classe usada só para escolher o modelo: unidade embarcada conta como naval, seja qual for a classe de regra. */
type ModelClass = Exclude<UnitClass, 'heroi'>

/**
 * Mapeamento classe -> modelo, por era mínima (vale a regra de maior `minEra` que não passe da era da unidade).
 * Herói não entra: segue com a miniatura procedural.
 */
export const UNIT_CLASS_MODELS: Readonly<Record<ModelClass, ReadonlyArray<{ readonly minEra: number; readonly model: UnitModelId }>>> = {
  infantaria: [
    { minEra: 1, model: 'guerreiro' },
    { minEra: 2, model: 'lanceiro' },
    { minEra: 4, model: 'fuzileiro' },
  ],
  distancia: [
    { minEra: 1, model: 'arqueiro' },
    // Arcabuzeiro, caçador, atirador (e, por ora, o morteiro da era 6)
    { minEra: 3, model: 'mosqueteiro' },
  ],
  cavalaria: [
    { minEra: 1, model: 'cavaleiro' },
    { minEra: 6, model: 'blindado' },
  ],
  cerco: [{ minEra: 1, model: 'canhao' }],
  naval: [
    { minEra: 1, model: 'canoa' },
    { minEra: 2, model: 'caravela' },
    { minEra: 5, model: 'couracado' },
  ],
  apoio: [{ minEra: 1, model: 'colono' }],
}

/** Exceções por id de unidade (têm prioridade sobre a classe). Vazio por enquanto. */
export const UNIT_DEF_MODELS: Readonly<Record<string, UnitModelId>> = {}

type UnitModelDef = Pick<UnitDef, 'id' | 'unitClass' | 'era' | 'naval'>

export function resolveUnitModelId(def: UnitModelDef | null | undefined): UnitModelId | null {
  if (!def || def.unitClass === 'heroi') return null
  const byDef = UNIT_DEF_MODELS[def.id]
  if (byDef) return byDef
  const cls: ModelClass = def.naval ? 'naval' : def.unitClass
  const rules = UNIT_CLASS_MODELS[cls]
  let best: { readonly minEra: number; readonly model: UnitModelId } | null = null
  for (const rule of rules) {
    if (rule.minEra <= def.era && (!best || rule.minEra > best.minEra)) best = rule
  }
  return best?.model ?? rules[0]?.model ?? null
}

export interface UnitModelPart {
  readonly geometry: THREE.BufferGeometry
  readonly material: THREE.Material
  /** Transformação já normalizada: pés em y = 0, centro em x = z = 0, frente em +Z, altura alvo */
  readonly matrix: THREE.Matrix4
}

export interface UnitModelTemplate {
  readonly id: UnitModelId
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
  private templates = new Map<UnitModelId, UnitModelTemplate>()
  private pending = new Set<UnitModelId>()
  private failed = new Set<UnitModelId>()
  /** Chamado quando um modelo acabou de chegar (para trocar a reserva procedural pelas miniaturas) */
  onModelReady: ((id: UnitModelId) => void) | null = null

  constructor() {
    this.loader = new GLTFLoader()
    this.loader.setMeshoptDecoder(MeshoptDecoder)
  }

  get(id: UnitModelId): UnitModelTemplate | null {
    return this.templates.get(id) ?? null
  }

  /** Devolve o modelo se já chegou; senão dispara a carga em segundo plano e devolve null. */
  request(id: UnitModelId): UnitModelTemplate | null {
    const ready = this.templates.get(id)
    if (ready) return ready
    if (this.pending.has(id) || this.failed.has(id)) return null
    this.pending.add(id)
    const spec = UNIT_MODEL_SPECS[id]
    this.loader.load(
      `${UNIT_MODEL_BASE}/${spec.file}`,
      gltf => {
        this.pending.delete(id)
        let template: UnitModelTemplate | null = null
        try {
          template = this.buildTemplate(id, spec, gltf.scene)
        } catch {
          template = null
        }
        if (!template) {
          this.failed.add(id)
          return
        }
        this.templates.set(id, template)
        this.onModelReady?.(id)
      },
      undefined,
      () => {
        this.pending.delete(id)
        this.failed.add(id)
      },
    )
    return null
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
    for (const tpl of this.templates.values()) {
      for (const part of tpl.parts) {
        part.geometry.dispose()
        const mat = part.material as THREE.MeshStandardMaterial
        mat.map?.dispose()
        mat.dispose()
      }
    }
    this.templates.clear()
    this.pending.clear()
    this.failed.clear()
  }

  private buildTemplate(id: UnitModelId, spec: UnitModelSpec, root: THREE.Object3D): UnitModelTemplate | null {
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
    return { id, parts, height: rawHeight * scale, radius: rawRadius * scale }
  }
}
