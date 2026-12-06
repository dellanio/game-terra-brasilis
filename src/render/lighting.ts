import * as THREE from 'three'

/** Offset do sol principal (~42° de elevação) compartilhado entre luz direcional e shaders. */
export const SUN_OFFSET = new THREE.Vector3(22, 26, 19)

/** Direção normalizada do sol derivada de SUN_OFFSET. */
export const SUN_DIR = SUN_OFFSET.clone().normalize()
