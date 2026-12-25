import * as THREE from 'three'
import { applySurfaceDetail, SURFACE } from './pbr/surfaceDetail'

export type TileMaterialQuality = 'baixa' | 'media' | 'alta'

/**
 * Paleta orgânica realista-estilizada para os 6 biomas brasileiros (menos saturada,
 * aquecida para ACESFilmicToneMapping + sol baixo #ffd79a).
 * Não altera os dados lógicos de `biomes.json` — apenas a aparência 3D.
 */
export const BIOME_ORGANIC_COLORS: Readonly<Record<string, { base: string; seasonalAlt?: string }>> = {
  amazonia: { base: '#4d6f33', seasonalAlt: '#3f5f2b' },
  mata_atlantica: { base: '#627d37', seasonalAlt: '#567232' },
  pantanal: { base: '#728840', seasonalAlt: '#5a744e' },
  cerrado: { base: '#968b44', seasonalAlt: '#7c843c' },
  caatinga: { base: '#b09160', seasonalAlt: '#828a46' },
  pampa: { base: '#7b9149', seasonalAlt: '#a9b58f' },
}

/**
 * Cria geometria de hexágono pointy-top chanfrado para InstancedMesh:
 * - Topo levemente abaulado em y = 0 (centro y = +0.008)
 * - Borda superior chanfrada (bevel ~36°) que capta luz rasante do sol baixo
 * - Lateral de terra descendo até y = -1.0 (escalável por scaleY) com faixas
 *   para estratos horizontais de húmus, argila, terra ocre e rocha basal
 *
 * Atributos adicionais:
 * - uv.x = distância radial normalizada [0..1]
 * - uv.y = profundidade abaixo do topo [0..1] (0 = topo, 1 = fundo)
 */
export function createBeveledHexTileGeometry(radius = 1.0): THREE.BufferGeometry {
  const sides = 6
  const angles: number[] = []
  for (let i = 0; i < sides; i += 1) {
    angles.push((i / sides) * Math.PI * 2)
  }

  // Perfil do topo até a base (r normalizado ao radius, y de 0 até -1)
  // Faixas:
  // 0->1: plano superior da grama
  // 1->2: chanfro superior (bevel) bem visível sob sol baixo
  // 2->3: colarinho de grama pendente / camada de raízes e húmus
  // 3->4: camada de terra/argila
  // 4->5: base rochosa/subsolo mergulhando na água
  const rings: ReadonlyArray<{ r: number; y: number; depth: number }> = [
    { r: 0.0, y: 0.009, depth: 0.0 },
    { r: 0.892, y: 0.0, depth: 0.0 },
    { r: 0.976, y: -0.056, depth: 0.056 },
    { r: 0.994, y: -0.155, depth: 0.155 },
    { r: 0.998, y: -0.52, depth: 0.52 },
    { r: 1.0, y: -1.0, depth: 1.0 },
  ]

  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []

  const pA = new THREE.Vector3()
  const pB = new THREE.Vector3()
  const pC = new THREE.Vector3()
  const e1 = new THREE.Vector3()
  const e2 = new THREE.Vector3()
  const fn = new THREE.Vector3()

  const pushTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number,
    overrideNormal?: THREE.Vector3,
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz)
    uvs.push(au, av, bu, bv, cu, cv)
    if (overrideNormal) {
      normals.push(
        overrideNormal.x, overrideNormal.y, overrideNormal.z,
        overrideNormal.x, overrideNormal.y, overrideNormal.z,
        overrideNormal.x, overrideNormal.y, overrideNormal.z,
      )
    } else {
      pA.set(ax, ay, az)
      pB.set(bx, by, bz)
      pC.set(cx, cy, cz)
      e1.subVectors(pB, pA)
      e2.subVectors(pC, pA)
      fn.crossVectors(e1, e2).normalize()
      normals.push(fn.x, fn.y, fn.z, fn.x, fn.y, fn.z, fn.x, fn.y, fn.z)
    }
  }

  const ringPoint = (ringIdx: number, cornerIdx: number): [number, number, number] => {
    const ring = rings[ringIdx]!
    const ang = angles[cornerIdx % sides]!
    const rr = ring.r * radius
    return [Math.sin(ang) * rr, ring.y, Math.cos(ang) * rr]
  }

  // 1. Disco superior plano-abaulado (normais suaves apontando para cima)
  const upN = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < sides; i += 1) {
    const [cx, cy, cz] = ringPoint(0, 0)
    const [x1, y1, z1] = ringPoint(1, i)
    const [x2, y2, z2] = ringPoint(1, i + 1)
    // Winding CCW visto de +Y
    pushTri(cx, cy, cz, 0, 0, x1, y1, z1, rings[1]!.r, 0, x2, y2, z2, rings[1]!.r, 0, upN)
  }

  // 2. Faixas do chanfro e laterais (normais nítidas por face -> quinas bem definidas de maquete!)
  for (let rIdx = 1; rIdx < rings.length - 1; rIdx += 1) {
    const rTop = rings[rIdx]!
    const rBot = rings[rIdx + 1]!
    for (let i = 0; i < sides; i += 1) {
      const [ax, ay, az] = ringPoint(rIdx, i)
      const [bx, by, bz] = ringPoint(rIdx + 1, i)
      const [cx, cy, cz] = ringPoint(rIdx + 1, i + 1)
      const [dx, dy, dz] = ringPoint(rIdx, i + 1)

      // Triângulo 1: A -> B -> C (CCW visto de fora)
      pushTri(
        ax, ay, az, rTop.r, rTop.depth,
        bx, by, bz, rBot.r, rBot.depth,
        cx, cy, cz, rBot.r, rBot.depth,
      )
      // Triângulo 2: A -> C -> D
      pushTri(
        ax, ay, az, rTop.r, rTop.depth,
        cx, cy, cz, rBot.r, rBot.depth,
        dx, dy, dz, rTop.r, rTop.depth,
      )
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.computeBoundingSphere()
  geo.computeBoundingBox()
  return geo
}

/**
 * Cria material PBR instanciado para tiles terrestres:
 * - Topo de grama com variação procedural multi-escala (ruído fBM em world-space + variação por tile via instanceColor)
 * - Destaque sutil na borda chanfrada + leve oclusão nas fendas entre hexes
 * - Laterais com camadas geológicas de terra (húmus escuro -> terra ocre -> argila quente -> rocha basal)
 * - Efeito de solo úmido próximo ao nível da água (y <= 0.21)
 */
export function createTerrainTileMaterial(quality: TileMaterialQuality): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.88,
    metalness: 0.02,
  })

  mat.userData.surface = 'grass'
  if (quality === 'baixa') {
    // Em qualidade baixa, mantém variação por vértice/instanceColor super barata sem fBM pesado
    mat.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vTileUv;
          varying float vLocalNormalY;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vTileUv = uv;
          vLocalNormalY = normal.y;`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vTileUv;
          varying float vLocalNormalY;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float sideMask = 1.0 - smoothstep(0.35, 0.72, vLocalNormalY);
          float depth = vTileUv.y;
          vec3 humus = vec3(0.085, 0.048, 0.024);
          vec3 clay = vec3(0.22, 0.115, 0.048);
          vec3 rock = vec3(0.08, 0.064, 0.050);
          vec3 soilCol = mix(humus, clay, smoothstep(0.10, 0.28, depth));
          soilCol = mix(soilCol, rock, smoothstep(0.55, 0.88, depth));
          diffuseColor.rgb = mix(diffuseColor.rgb, soilCol, sideMask);`,
        )
    }
    mat.customProgramCacheKey = () => 'tb-terrain-tile-low-v1'
    return mat
  }

  mat.onBeforeCompile = shader => {
    applySurfaceDetail(shader, mat)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec2 vTileUv;
        varying vec3 vLocalPos;
        varying float vLocalNormalY;
        varying vec3 vTileCenter;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTileUv = uv;
        vLocalPos = position;
        vLocalNormalY = normal.y;
        #ifdef USE_INSTANCING
          vec4 wpTile = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          vTileCenter = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          vec4 wpTile = modelMatrix * vec4(transformed, 1.0);
          vTileCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        vWorldPos = wpTile.xyz;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec2 vTileUv;
        varying vec3 vLocalPos;
        varying float vLocalNormalY;
        varying vec3 vTileCenter;

        float tbHash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float tbNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = tbHash21(i);
          float b = tbHash21(i + vec2(1.0, 0.0));
          float c = tbHash21(i + vec2(0.0, 1.0));
          float d = tbHash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float tbFbm(vec2 p) {
          float v = 0.0;
          float a = 0.56;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 2; i++) {
            v += a * tbNoise(p);
            p = rot * p * 2.07;
            a *= 0.44;
          }
          return v;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // --- 1. Topo de grama com ruído procedural orgânico (manchas de sol, musgo e grão) ---
        float tileSeed = tbHash21(floor(vTileCenter.xz * 1.3 + 0.5));
        float macroNoise = tbFbm(vWorldPos.xz * 0.58 + vec2(tileSeed * 3.1, tileSeed * 1.7));
        float midNoise = tbNoise(vWorldPos.xz * 2.4 + vec2(4.2, 9.1));
        float fineGrain = tbNoise(vWorldPos.xz * 10.5);

        vec3 baseGrass = diffuseColor.rgb;
        // Manchas quentes de capim dourado/seco e sombras de verde-musgo
        vec3 dryPatch = baseGrass * vec3(1.28, 1.16, 0.76) + vec3(0.038, 0.026, 0.004);
        vec3 lushPatch = baseGrass * vec3(0.74, 0.89, 0.70);
        vec3 grassCol = mix(lushPatch, dryPatch, smoothstep(0.24, 0.76, macroNoise));
        grassCol *= 0.89 + 0.22 * midNoise;
        grassCol *= 0.94 + 0.12 * fineGrain;

        // Leve borda chanfrada iluminada + filete sutil de terra nas quinas externas
        float bevelBand = smoothstep(0.84, 0.94, vTileUv.x) * (1.0 - smoothstep(0.96, 1.0, vTileUv.x));
        float rimCrevice = smoothstep(0.955, 0.996, vTileUv.x);
        grassCol = mix(grassCol, grassCol * vec3(1.16, 1.11, 0.90), bevelBand * 0.48);
        grassCol *= 1.0 - rimCrevice * 0.20;

        // --- 2. Lateral de terra com camadas geológicas (estratos horizontais realistas) ---
        float sideMask = 1.0 - smoothstep(0.32, 0.68, vLocalNormalY);
        float depth = vTileUv.y;
        if (sideMask > 0.01 || depth > 0.08) {
          float stratumWarp = (midNoise - 0.5) * 0.085;
          float dStrata = clamp(depth + stratumWarp, 0.0, 1.0);
          float microBands = sin(dStrata * 48.0 + midNoise * 4.5) * 0.5 + 0.5;
          float crackNoise = tbNoise(vec2(vWorldPos.x * 5.2 + vWorldPos.z * 5.2, depth * 14.0));

          // Cores em espaço linear (prontas para ACESFilmic)
          vec3 turfLip = grassCol * vec3(0.66, 0.62, 0.46);           // Borda de grama descendo
          vec3 topHumus = vec3(0.085, 0.045, 0.020);                  // Camada escura de raízes/húmus
          vec3 ochreEarth = vec3(0.245, 0.125, 0.046);                // Terra argilosa ocre-marrom quente
          vec3 sandyClay = vec3(0.340, 0.202, 0.086);                 // Estrato arenoso mais claro
          vec3 deepBedrock = vec3(0.070, 0.054, 0.042);               // Rocha basal escura

          vec3 soilCol = mix(turfLip, topHumus, smoothstep(0.04, 0.13, dStrata));
          soilCol = mix(soilCol, ochreEarth, smoothstep(0.14, 0.27, dStrata));
          soilCol = mix(soilCol, sandyClay, smoothstep(0.32, 0.48, dStrata));
          soilCol = mix(soilCol, ochreEarth * 0.78, smoothstep(0.50, 0.64, dStrata));
          soilCol = mix(soilCol, deepBedrock, smoothstep(0.66, 0.88, dStrata));

          // Estrias finas de sedimentação e fendas sutis na lateral
          soilCol *= 0.85 + 0.28 * microBands;
          soilCol *= 0.87 + 0.24 * crackNoise;

          // Linha de umidade/molhado próximo ao nível do mar (y ~ 0.14)
          float wetMask = 1.0 - smoothstep(0.12, 0.24, vWorldPos.y);
          soilCol *= mix(1.0, 0.56, wetMask * 0.78);

          // Mistura limpa entre topo (grama), chanfro (transição) e lateral (terra em camadas)
          float overhangMask = smoothstep(0.055, 0.135, depth + stratumWarp * 0.55);
          float finalSoilMask = max(sideMask * overhangMask, smoothstep(0.14, 0.24, depth));
          diffuseColor.rgb = mix(grassCol, soilCol, finalSoilMask);
          tbLayer = finalSoilMask > 0.5 ? ${SURFACE.rock}.0 : ${SURFACE.grass}.0;
        } else {
          diffuseColor.rgb = grassCol;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rNoise = tbNoise(vWorldPos.xz * 4.2);
        float wetRough = 1.0 - smoothstep(0.12, 0.22, vWorldPos.y);
        roughnessFactor = clamp(0.84 + rNoise * 0.12 - wetRough * 0.42 + (tbTexel.b - 0.5) * 0.45, 0.3, 0.98);`,
      )
  }

  mat.customProgramCacheKey = () => `tb-terrain-tile-${quality}-v1`
  return mat
}

/**
 * Material rochoso-terroso quente para picos de serra (alinhado aos picos marrom-ocre da referência).
 */
export function createMountainRockMaterial(quality: TileMaterialQuality): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    // Marrom mais fechado e menos saturado: o relevo é fundo de cena, não disputa com miniaturas e cidades
    color: '#86705b',
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
  })
  mat.userData.surface = 'rock'
  if (quality === 'baixa') return mat

  mat.onBeforeCompile = shader => {
    applySurfaceDetail(shader, mat)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMtnWorldPos;
        varying float vMtnLocalY;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMtnLocalY = position.y;
        #ifdef USE_INSTANCING
          vMtnWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vMtnWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMtnWorldPos;
        varying float vMtnLocalY;
        float mHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float mNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mHash(i), mHash(i + vec2(1.0, 0.0)), f.x),
            mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float h = clamp(vMtnLocalY * 0.9, 0.0, 1.0);
        float rockN = mNoise(vMtnWorldPos.xz * 3.4 + vec2(0.0, vMtnWorldPos.y * 2.2));
        float ridges = sin(vMtnWorldPos.y * 24.0 + rockN * 4.0) * 0.5 + 0.5;
        vec3 baseDirt = vec3(0.22, 0.145, 0.085);
        vec3 midOchre = vec3(0.36, 0.255, 0.155);
        vec3 crestWarm = vec3(0.46, 0.355, 0.235);
        vec3 rockCol = mix(baseDirt, midOchre, smoothstep(0.05, 0.55, h));
        rockCol = mix(rockCol, crestWarm, smoothstep(0.58, 0.96, h));
        rockCol *= 0.88 + 0.22 * ridges;
        rockCol *= 0.90 + 0.20 * rockN;
        rockCol = mix(vec3(dot(rockCol, vec3(0.299, 0.587, 0.114))), rockCol, 0.8);
        diffuseColor.rgb = rockCol * diffuseColor.rgb * 1.9;`,
      )
  }
  mat.customProgramCacheKey = () => `tb-mountain-rock-${quality}-v2`
  return mat
}

/**
 * Material PBR procedural para os tiles de pedra clara (calcário/arenito quente)
 * usados como moldura do fim do mapa e base sob a névoa de áreas inexploradas.
 * Possui variação orgânica por bloco, bordas chanfradas destacadas sob sol baixo,
 * fissuras minerais sutis e estratos claros na lateral que escurecem junto à água.
 */
export function createLimestoneTileMaterial(quality: TileMaterialQuality): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.86,
    metalness: 0.02,
  })

  mat.userData.surface = 'rock'
  if (quality === 'baixa') {
    mat.color.set('#d8c4a0')
    return mat
  }

  mat.onBeforeCompile = shader => {
    applySurfaceDetail(shader, mat)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vStoneWorld;
        varying vec2 vStoneUv;
        varying float vStoneNy;
        varying vec3 vStoneCenter;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vStoneUv = uv;
        vStoneNy = normal.y;
        #ifdef USE_INSTANCING
          vec4 wpS = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          vStoneCenter = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          vec4 wpS = modelMatrix * vec4(transformed, 1.0);
          vStoneCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        vStoneWorld = wpS.xyz;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vStoneWorld;
        varying vec2 vStoneUv;
        varying float vStoneNy;
        varying vec3 vStoneCenter;

        float stHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 41.2);
          return fract(p.x * p.y);
        }
        float stNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(stHash(i), stHash(i + vec2(1.0, 0.0)), f.x),
            mix(stHash(i + vec2(0.0, 1.0)), stHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float seed = stHash(floor(vStoneCenter.xz * 1.3 + 0.5));
        float macro = stNoise(vStoneWorld.xz * 0.85 + vec2(seed * 4.3, seed * 2.1));
        float grain = stNoise(vStoneWorld.xz * 5.8 + vec2(1.7, 3.9));

        // Calcário/arenito claro quente (linear para ACESFilmic)
        vec3 paleLimestone = diffuseColor.rgb * vec3(1.08, 1.04, 0.96);
        vec3 warmSandstone = diffuseColor.rgb * vec3(0.84, 0.76, 0.62);
        vec3 topCol = mix(warmSandstone, paleLimestone, smoothstep(0.22, 0.80, macro));
        topCol *= 0.92 + 0.16 * grain;

        // Destaque no chanfro + fenda sombreada entre blocos de pedra
        float bevel = smoothstep(0.84, 0.94, vStoneUv.x) * (1.0 - smoothstep(0.96, 1.0, vStoneUv.x));
        float seam = smoothstep(0.955, 0.996, vStoneUv.x);
        topCol = mix(topCol, topCol * vec3(1.14, 1.11, 1.04), bevel * 0.52);
        topCol *= 1.0 - seam * 0.28;

        float sideMask = 1.0 - smoothstep(0.34, 0.70, vStoneNy);
        if (sideMask > 0.01 || vStoneUv.y > 0.07) {
          float strata = sin(vStoneUv.y * 34.0 + macro * 3.5) * 0.5 + 0.5;
          vec3 cutStone = diffuseColor.rgb * vec3(0.76, 0.68, 0.55);
          vec3 baseStone = diffuseColor.rgb * vec3(0.46, 0.39, 0.31);
          vec3 sideCol = mix(cutStone, baseStone, smoothstep(0.18, 0.86, vStoneUv.y));
          sideCol *= 0.88 + 0.22 * strata;
          sideCol *= 0.90 + 0.18 * grain;
          // Umidade na base em contato com a água
          float wet = 1.0 - smoothstep(0.13, 0.26, vStoneWorld.y);
          sideCol *= mix(1.0, 0.62, wet * 0.75);
          float fMask = max(sideMask * smoothstep(0.04, 0.14, vStoneUv.y), smoothstep(0.16, 0.26, vStoneUv.y));
          diffuseColor.rgb = mix(topCol, sideCol, fMask);
        } else {
          diffuseColor.rgb = topCol;
        }`,
      )
  }
  mat.customProgramCacheKey = () => `tb-limestone-tile-${quality}-v1`
  return mat
}

/**
 * Material do "nunca visto": papel de mapa antigo escuro (#7d6b4e / #6f5e44 por instância) com fibra sutil
 * e linhas de grade a 12% nas arestas dos hexágonos. O topo e o chanfro usam a mesma normal (para cima),
 * para que a grade seja só a tinta a 12% e não um sulco iluminado mais claro que o mapa explorado.
 */
export function createMapPaperTileMaterial(quality: TileMaterialQuality): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 1.0,
    metalness: 0.0,
  })
  mat.userData.surface = 'smooth'
  if (quality === 'baixa') return mat

  mat.onBeforeCompile = shader => {
    applySurfaceDetail(shader, mat)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPaperWorld;
        varying vec2 vPaperUv;
        varying float vPaperNy;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vPaperNy = objectNormal.y;
        // Topo e chanfro iluminados como uma folha plana
        if (objectNormal.y > 0.3) objectNormal = vec3(0.0, 1.0, 0.0);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPaperUv = uv;
        #ifdef USE_INSTANCING
          vPaperWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vPaperWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPaperWorld;
        varying vec2 vPaperUv;
        varying float vPaperNy;

        float ppHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 41.2);
          return fract(p.x * p.y);
        }
        float ppNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(ppHash(i), ppHash(i + vec2(1.0, 0.0)), f.x),
            mix(ppHash(i + vec2(0.0, 1.0)), ppHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Manchas largas de papel envelhecido + fibra fina
        float blotch = ppNoise(vPaperWorld.xz * 0.42 + vec2(3.1, 7.7));
        float fibre = ppNoise(vPaperWorld.xz * vec2(9.0, 3.2) + vec2(1.7, 3.9));
        vec3 paper = diffuseColor.rgb * (0.93 + 0.12 * blotch) * (0.97 + 0.06 * fibre);
        if (vPaperNy > 0.3) {
          // Linha de grade: tinta escura a 12% junto à aresta do hexágono
          float grid = smoothstep(0.915, 0.965, vPaperUv.x);
          diffuseColor.rgb = mix(paper, vec3(0.012, 0.008, 0.004), grid * 0.12);
        } else {
          // Lateral da folha (só aparece na margem do mapa e junto à água)
          diffuseColor.rgb = paper * mix(0.72, 0.42, smoothstep(0.1, 0.8, vPaperUv.y));
        }`,
      )
  }
  mat.customProgramCacheKey = () => `tb-map-paper-tile-${quality}-v1`
  return mat
}
