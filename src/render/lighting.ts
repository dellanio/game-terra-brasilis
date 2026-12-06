import * as THREE from 'three'

/** Cor quente do sol baixo (dourado-âmbar realista-estilizado). */
export const SUN_COLOR = '#ffd79a'

/** Offset do sol principal (~29° de elevação, vindo da esquerda-frente para sombras longas). */
export const SUN_OFFSET = new THREE.Vector3(-26, 16.5, 16)

/** Direção normalizada do sol derivada de SUN_OFFSET. */
export const SUN_DIR = SUN_OFFSET.clone().normalize()
