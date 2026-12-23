# Pipeline de renderização

A geometria é desenhada uma vez por quadro; a profundidade desse passe alimenta todos os efeitos.

| Etapa | Onde | Alta | Média | Alívio | Baixa |
|---|---|---|---|---|---|
| Iluminação por HDRI (PMREM) | `pbr/environment.ts` | sim | sim | sim | sim |
| Normal + rugosidade + cavidade em todo `MeshStandardMaterial` | `pbr/surfaceDetail.ts` | sim | sim | não | não |
| Perspectiva aérea (extinção por comprimento de onda) | `pbr/atmosphere.ts` | sim | sim | sim | sim |
| Oclusão ambiente + sombra de contato | `pbr/postShaders.ts` | sim | sim | não | não |
| Água: Fresnel, sol GGX, reflexo do céu HDR | `WaterShader.ts` | sim | sim | sim | sim |
| Reflexo do cenário na água (quadro anterior) | `WaterShader.ts` | sim | não | não | não |
| Anti-serrilhado temporal | `PostProcessingPipeline.ts` | sim | sim | sim | não (MSAA) |
| Desfoque de movimento por velocidade | `PostProcessingPipeline.ts` | sim | não | não | não |
| Bloom e tilt-shift | `PostProcessingPipeline.ts` | sim | sim | não | não |
| ACES | revelação final | sim | sim | sim | sim (renderer) |

"Alívio" é o nível 1, a que o ajuste automático desce quando o FPS fica abaixo de 50; de lá ele pode ir ao 0.

## Regras para mexer aqui

- **Exposição 1 e ACES são fixos.** `displayColor()` em `HexOverlay.ts` inverte essa curva para as marcas táticas
  aparecerem na cor pedida. Mudar a exposição desloca todas elas.
- **O que o jogador lê vai na camada de interface** (`markAsOverlay`): barra de vida, dano e selos são desenhados depois
  da revelação e não recebem borrão, bruma nem acumulação temporal.
- **Material com `onBeforeCompile` próprio** precisa chamar `applySurfaceDetail(shader, material)`; os demais já herdam.
- **Do que a peça é feita**: nas peças do kit, a cor da paleta decide (`SURFACE_BY_PAINT` em `ModelBuilder.ts`); nos
  outros materiais, `material.userData.surface`.
- **Desfoque de movimento** fica desligado com `prefers-reduced-motion`, durante o tremor de impacto e após corte de câmera.
