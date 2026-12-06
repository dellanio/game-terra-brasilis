import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Escala confirmada do KayKit Medieval Hexagon Pack:
 * `hex_grass.gltf` tem circunradius 1.1547 (X [-1, 1], Z [-1.1547, 1.1547], Y [-1, 0]).
 * O jogo usa `HEX_RADIUS = 1.0`, logo 1 / 1.154700538 = 0.8660254.
 */
export const KAYKIT_HEX_SCALE = 1 / 1.1547005383792515

export interface GltfLoadOptions {
  readonly scale?: number
  readonly pivotY?: 'bottom' | 'top' | 'none'
  readonly centerXZ?: boolean
}

export interface GltfTemplate {
  readonly id: string
  readonly url: string
  readonly geometry: THREE.BufferGeometry
  readonly material: THREE.Material
  readonly bbox: THREE.Box3
  readonly scene: THREE.Group
  readonly animations: readonly THREE.AnimationClip[]
}

export interface GltfPreloadSpec extends GltfLoadOptions {
  readonly id: string
  readonly url: string
}

export type ManifestSourceResolved =
  | { readonly kind: 'glb'; readonly url: string }
  | { readonly kind: 'procedural'; readonly key: string }

export function resolveManifestSource(source: string): ManifestSourceResolved {
  if (source.startsWith('glb:')) {
    const raw = source.slice(4).trim()
    return { kind: 'glb', url: raw.startsWith('./') || raw.startsWith('/') ? raw : `./${raw}` }
  }
  return { kind: 'procedural', key: source.replace(/^procedural:/, '') }
}

/**
 * Biblioteca central de modelos GLB (meshopt) e atlas de textura.
 * Carrega sob demanda sem bloquear a tela inicial, normaliza pivô/escala e
 * faz fallback silencioso retornando `null` caso algum arquivo falte.
 */
export class GltfLibrary {
  private loader: GLTFLoader
  private texLoader: THREE.TextureLoader
  private templates = new Map<string, GltfTemplate>()
  private pendingTemplates = new Map<string, Promise<GltfTemplate | null>>()
  private textures = new Map<string, THREE.Texture>()
  private pendingTextures = new Map<string, Promise<THREE.Texture | null>>()

  constructor() {
    this.loader = new GLTFLoader()
    this.loader.setMeshoptDecoder(MeshoptDecoder)
    this.texLoader = new THREE.TextureLoader()
  }

  getTemplate(id: string): GltfTemplate | null {
    return this.templates.get(id) ?? null
  }

  hasTemplate(id: string): boolean {
    return this.templates.has(id)
  }

  getAtlasTexture(id: string): THREE.Texture | null {
    return this.textures.get(id) ?? null
  }

  async loadTemplate(id: string, url: string, options: GltfLoadOptions = {}): Promise<GltfTemplate | null> {
    const cached = this.templates.get(id)
    if (cached) return cached

    const inFlight = this.pendingTemplates.get(id)
    if (inFlight) return inFlight

    const promise = new Promise<GltfTemplate | null>(resolve => {
      this.loader.load(
        url,
        gltf => {
          try {
            const root = gltf.scene
            root.updateMatrixWorld(true)

            const geometries: THREE.BufferGeometry[] = []
            let firstMat: THREE.Material | null = null

            root.traverse(obj => {
              if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BufferGeometry) {
                const g = obj.geometry.clone()
                g.applyMatrix4(obj.matrixWorld)
                // Garantir compatibilidade de atributos antes do merge
                const nonIdx = g.index ? g.toNonIndexed() : g
                if (!nonIdx.getAttribute('normal')) nonIdx.computeVertexNormals()
                // Manter somente position, normal, uv (e color se existir em todas)
                const keep = new Set(['position', 'normal', 'uv'])
                for (const attr of Object.keys(nonIdx.attributes)) {
                  if (!keep.has(attr)) nonIdx.deleteAttribute(attr)
                }
                geometries.push(nonIdx)
                if (g !== nonIdx) g.dispose()
                if (!firstMat) {
                  firstMat = Array.isArray(obj.material) ? obj.material[0] ?? null : obj.material
                }
              }
            })

            if (geometries.length === 0) {
              resolve(null)
              return
            }

            const merged = geometries.length === 1 ? geometries[0]! : mergeGeometries(geometries, false)
            if (geometries.length > 1) {
              for (const g of geometries) g.dispose()
            }
            if (!merged) {
              resolve(null)
              return
            }

            const scale = options.scale ?? 1
            if (scale !== 1) {
              merged.scale(scale, scale, scale)
            }

            merged.computeBoundingBox()
            const rawBox = merged.boundingBox
            if (rawBox) {
              const tx = options.centerXZ ? -(rawBox.min.x + rawBox.max.x) * 0.5 : 0
              const tz = options.centerXZ ? -(rawBox.min.z + rawBox.max.z) * 0.5 : 0
              let ty = 0
              if (options.pivotY === 'bottom') ty = -rawBox.min.y
              else if (options.pivotY === 'top') ty = -rawBox.max.y
              if (tx !== 0 || ty !== 0 || tz !== 0) {
                merged.translate(tx, ty, tz)
              }
            }

            merged.computeBoundingBox()
            merged.computeBoundingSphere()

            const material = firstMat
              ? (firstMat as THREE.Material).clone()
              : new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, flatShading: true })

            const template: GltfTemplate = {
              id,
              url,
              geometry: merged,
              material,
              bbox: (merged.boundingBox ?? new THREE.Box3()).clone(),
              scene: root,
              animations: gltf.animations ?? [],
            }
            this.templates.set(id, template)
            resolve(template)
          } catch {
            resolve(null)
          }
        },
        undefined,
        () => {
          // Fallback silencioso caso o GLB ainda não exista
          resolve(null)
        },
      )
    }).finally(() => {
      this.pendingTemplates.delete(id)
    })

    this.pendingTemplates.set(id, promise)
    return promise
  }

  async loadAtlasTexture(id: string, url: string): Promise<THREE.Texture | null> {
    const cached = this.textures.get(id)
    if (cached) return cached

    const inFlight = this.pendingTextures.get(id)
    if (inFlight) return inFlight

    const promise = new Promise<THREE.Texture | null>(resolve => {
      this.texLoader.load(
        url,
        tex => {
          tex.colorSpace = THREE.SRGBColorSpace
          tex.flipY = false
          tex.wrapS = THREE.ClampToEdgeWrapping
          tex.wrapT = THREE.ClampToEdgeWrapping
          tex.minFilter = THREE.LinearMipmapLinearFilter
          tex.magFilter = THREE.LinearFilter
          tex.generateMipmaps = true
          tex.needsUpdate = true
          this.textures.set(id, tex)
          resolve(tex)
        },
        undefined,
        () => resolve(null),
      )
    }).finally(() => {
      this.pendingTextures.delete(id)
    })

    this.pendingTextures.set(id, promise)
    return promise
  }

  async preload(
    models: readonly GltfPreloadSpec[],
    atlases: ReadonlyArray<{ readonly id: string; readonly url: string }> = [],
  ): Promise<void> {
    await Promise.all([
      ...models.map(m => this.loadTemplate(m.id, m.url, m)),
      ...atlases.map(a => this.loadAtlasTexture(a.id, a.url)),
    ])
  }

  dispose(): void {
    for (const tpl of this.templates.values()) {
      tpl.geometry.dispose()
      tpl.material.dispose()
    }
    this.templates.clear()
    for (const tex of this.textures.values()) {
      tex.dispose()
    }
    this.textures.clear()
    this.pendingTemplates.clear()
    this.pendingTextures.clear()
  }
}
