const VERTEX = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`
export const FULLSCREEN_VERTEX = VERTEX

/** Profundidade linear (distância ao plano da câmera) em meia resolução; 0 marca o céu. */
export const LINEAR_DEPTH_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D tDepth;
  uniform float uNear;
  uniform float uFar;
  in vec2 vUv;
  out vec4 outColor;
  void main() {
    ivec2 size = textureSize(tDepth, 0);
    // O mais próximo dos 4: uma lança de 1 px não some na metade da resolução
    ivec2 p = min(ivec2(gl_FragCoord.xy) * 2, size - 2);
    float d = min(min(texelFetch(tDepth, p, 0).r, texelFetch(tDepth, p + ivec2(1, 0), 0).r),
                  min(texelFetch(tDepth, p + ivec2(0, 1), 0).r, texelFetch(tDepth, p + ivec2(1, 1), 0).r));
    outColor = vec4(d >= 1.0 ? 0.0 : uNear * uFar / (uFar - d * (uFar - uNear)), 0.0, 0.0, 1.0);
  }
`

/** R = oclusão ambiente, G = sombra de contato na direção do sol. A normal sai da própria profundidade. */
export const OCCLUSION_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D tLinear;
  uniform vec2 uTexel;
  uniform vec2 uProj;
  uniform vec3 uSunView;
  uniform float uFrame;
  uniform float uFadeFar;
  in vec2 vUv;
  out vec4 outColor;

  const int AO_TAPS = 9;
  const float AO_RADIUS = 0.46;
  const int CONTACT_STEPS = 9;
  const float CONTACT_LENGTH = 0.34;

  float depthAt(vec2 uv) { return textureLod(tLinear, uv, 0.0).r; }
  vec3 viewPos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) / uProj * z, -z); }
  float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  void main() {
    float z = depthAt(vUv);
    if (z <= 0.0 || z > uFadeFar) { outColor = vec4(1.0); return; }
    vec3 P = viewPos(vUv, z);

    // Entre os dois vizinhos de cada eixo fica o da mesma superfície: a silhueta não vira normal falsa
    float zl = depthAt(vUv - vec2(uTexel.x, 0.0)), zr = depthAt(vUv + vec2(uTexel.x, 0.0));
    float zb = depthAt(vUv - vec2(0.0, uTexel.y)), zt = depthAt(vUv + vec2(0.0, uTexel.y));
    vec3 dx = abs(zl - z) < abs(zr - z) ? P - viewPos(vUv - vec2(uTexel.x, 0.0), zl) : viewPos(vUv + vec2(uTexel.x, 0.0), zr) - P;
    vec3 dy = abs(zb - z) < abs(zt - z) ? P - viewPos(vUv - vec2(0.0, uTexel.y), zb) : viewPos(vUv + vec2(0.0, uTexel.y), zt) - P;
    vec3 N = normalize(cross(dx, dy));

    // Ruído diferente a cada quadro: quem soma as amostras é a acumulação temporal
    float rnd = noise(gl_FragCoord.xy + 5.588238 * uFrame);
    vec2 pxRadius = AO_RADIUS * uProj * 0.5 / z;
    float occ = 0.0;
    for (int i = 0; i < AO_TAPS; i++) {
      float r = (float(i) + rnd) / float(AO_TAPS);
      float a = (float(i) * 2.399963) + rnd * 6.2831853;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * pxRadius * r;
      float sz = depthAt(uv);
      if (sz <= 0.0) continue;
      vec3 v = viewPos(uv, sz) - P;
      float d2 = dot(v, v);
      float falloff = max(1.0 - d2 / (AO_RADIUS * AO_RADIUS), 0.0);
      occ += max(dot(v, N) - 0.012 - z * 0.0009, 0.0) / (sqrt(d2) + 0.02) * falloff;
    }
    float ao = clamp(1.0 - occ * 2.3 / float(AO_TAPS), 0.0, 1.0);

    // Marcha curta até o sol: a sombra que o mapa de sombras, grosso demais, deixa descolada do pé da peça
    float contact = 0.0;
    float facing = dot(N, uSunView);
    if (facing > 0.04) {
      vec3 start = P + N * (0.008 + z * 0.0012);
      for (int i = 0; i < CONTACT_STEPS; i++) {
        float t = (float(i) + rnd) / float(CONTACT_STEPS);
        vec3 q = start + uSunView * CONTACT_LENGTH * t;
        vec2 uv = q.xy * uProj / -q.z * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
        float sz = depthAt(uv);
        float gap = -q.z - sz;
        if (sz > 0.0 && gap > 0.01 && gap < 0.3) { contact = 1.0 - t * t; break; }
      }
    }
    float fade = 1.0 - smoothstep(uFadeFar * 0.6, uFadeFar, z);
    outColor = vec4(mix(1.0, ao, fade), 1.0 - contact * fade, 0.0, 1.0);
  }
`

/** Desfoque 4×4 que não atravessa degraus de profundidade. */
export const OCCLUSION_BLUR_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D tOcclusion;
  uniform sampler2D tLinear;
  uniform vec2 uTexel;
  in vec2 vUv;
  out vec4 outColor;
  void main() {
    float z = textureLod(tLinear, vUv, 0.0).r;
    vec2 sum = vec2(0.0);
    float w = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 uv = vUv + vec2(float(x), float(y)) * uTexel * 1.35;
      float k = exp(-abs(textureLod(tLinear, uv, 0.0).r - z) * 9.0) + 1e-4;
      sum += textureLod(tOcclusion, uv, 0.0).rg * k;
      w += k;
    }
    outColor = vec4(sum / w, 0.0, 1.0);
  }
`

/** Aplica oclusão e sombra de contato à luz da cena. */
export const COMPOSE_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D tColor;
  uniform sampler2D tOcclusion;
  uniform sampler2D tLinear;
  uniform sampler2D tDepth;
  uniform vec2 uTexel;
  uniform float uNear;
  uniform float uFar;
  in vec2 vUv;
  out vec4 outColor;
  void main() {
    vec4 c = texelFetch(tColor, ivec2(gl_FragCoord.xy), 0);
    float d = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r;
    if (d >= 1.0) { outColor = vec4(c.rgb, 1.0); return; }
    float z = uNear * uFar / (uFar - d * (uFar - uNear));
    // Ampliação guiada pela profundidade: a oclusão do fundo não vaza para a peça da frente
    vec2 sum = vec2(0.0);
    float w = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 uv = vUv + (vec2(float(i & 1), float(i >> 1)) - 0.5) * uTexel;
      float k = 1.0 / (0.02 + abs(textureLod(tLinear, uv, 0.0).r - z));
      sum += textureLod(tOcclusion, uv, 0.0).rg * k;
      w += k;
    }
    vec2 occ = sum / w;
    // Fresta em material claro ainda recebe luz rebatida: oclusão colorida em vez de cinza
    vec3 albedo = clamp(c.rgb, 0.0, 1.0);
    vec3 ao = max(vec3(occ.r), ((occ.r * (2.0404 * albedo - 0.3324) + (-4.7951 * albedo + 0.6417)) * occ.r + (2.7552 * albedo + 0.6903)) * occ.r);
    // O sol é ~2/3 da luz de uma face exposta
    outColor = vec4(max(c.rgb, 0.0) * mix(vec3(1.0), ao, 0.82) * mix(0.46, 1.0, occ.g), 1.0);
  }
`

export const VELOCITY_VERTEX = /* glsl */ `
  uniform mat4 uCurrent;
  uniform mat4 uPrevious;
  out vec4 vCurrent;
  out vec4 vPrevious;
  void main() {
    vCurrent = uCurrent * vec4(position, 1.0);
    vPrevious = uPrevious * vec4(position, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

/** Velocidade em UV das peças que se mexem sozinhas; A = 1 marca o pixel. */
export const VELOCITY_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D tDepth;
  in vec4 vCurrent;
  in vec4 vPrevious;
  out vec4 outColor;
  void main() {
    // Peça escondida atrás de outra não escreve velocidade
    if (gl_FragCoord.z > texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r + 0.00006) discard;
    outColor = vec4((vCurrent.xy / vCurrent.w - vPrevious.xy / vPrevious.w) * 0.5, 0.0, 1.0);
  }
`

const VELOCITY_LOOKUP = /* glsl */ `
  uniform sampler2D tDepth;
  uniform sampler2D tVelocity;
  uniform float uHasVelocity;
  uniform mat4 uInverseViewProjection;
  uniform mat4 uViewProjection;
  uniform mat4 uPreviousViewProjection;
  // Cenário parado: a velocidade sai da profundidade e das duas câmeras; peça em movimento traz a sua
  vec2 velocityAt(vec2 uv, float depth) {
    if (uHasVelocity > 0.5) {
      vec4 v = textureLod(tVelocity, uv, 0.0);
      if (v.a > 0.5) return v.xy;
    }
    vec4 world = uInverseViewProjection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    world /= world.w;
    vec4 cur = uViewProjection * world;
    vec4 prev = uPreviousViewProjection * world;
    return (cur.xy / cur.w - prev.xy / prev.w) * 0.5;
  }
`

/** Anti-serrilhado temporal: reprojeta o histórico e o recorta pela vizinhança do quadro atual. */
export const TEMPORAL_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D tColor;
  uniform sampler2D tHistory;
  uniform vec2 uSize;
  uniform float uReset;
  in vec2 vUv;
  out vec4 outColor;
  ${VELOCITY_LOOKUP}

  vec3 toYCoCg(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
  vec3 fromYCoCg(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
  // Comprime a faixa antes de acumular: um brilho isolado não pisca
  vec3 squash(vec3 c) { return c / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))); }
  vec3 expand(vec3 c) { return c / max(1.0 - dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.002); }

  // Catmull-Rom em 5 leituras: o histórico não amolece a cada quadro
  vec3 sampleHistory(vec2 uv) {
    vec2 p = uv * uSize;
    vec2 c = floor(p - 0.5) + 0.5;
    vec2 f = p - c;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
    vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
    vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
    vec2 w3 = f * f * (-0.5 + 0.5 * f);
    vec2 w12 = w1 + w2;
    vec2 t0 = (c - 1.0) / uSize, t3 = (c + 2.0) / uSize, t12 = (c + w2 / w12) / uSize;
    vec4 s = vec4(textureLod(tHistory, t12, 0.0).rgb, 1.0) * w12.x * w12.y
           + vec4(textureLod(tHistory, vec2(t12.x, t0.y), 0.0).rgb, 1.0) * w12.x * w0.y
           + vec4(textureLod(tHistory, vec2(t0.x, t12.y), 0.0).rgb, 1.0) * w0.x * w12.y
           + vec4(textureLod(tHistory, vec2(t3.x, t12.y), 0.0).rgb, 1.0) * w3.x * w12.y
           + vec4(textureLod(tHistory, vec2(t12.x, t3.y), 0.0).rgb, 1.0) * w12.x * w3.y;
    return max(s.rgb / s.a, 0.0);
  }

  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    ivec2 last = ivec2(uSize) - 1;
    vec3 mean = vec3(0.0), sq = vec3(0.0), center = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec3 s = toYCoCg(squash(texelFetch(tColor, clamp(p + ivec2(x, y), ivec2(0), last), 0).rgb));
      mean += s;
      sq += s * s;
      if (x == 0 && y == 0) center = s;
    }
    vec3 current = expand(fromYCoCg(center));
    if (uReset > 0.5) { outColor = vec4(current, 1.0); return; }

    // Vizinho mais próximo da câmera: a borda da peça anda com a peça, não com o fundo
    ivec2 best = p;
    float depth = texelFetch(tDepth, p, 0).r;
    for (int i = 0; i < 4; i++) {
      ivec2 q = clamp(p + ivec2((i & 1) * 2 - 1, (i >> 1) * 2 - 1), ivec2(0), last);
      float d = texelFetch(tDepth, q, 0).r;
      if (d < depth) { depth = d; best = q; }
    }
    vec2 velocity = velocityAt((vec2(best) + 0.5) / uSize, depth);
    vec2 prevUv = vUv - velocity;
    if (prevUv.x < 0.0 || prevUv.y < 0.0 || prevUv.x > 1.0 || prevUv.y > 1.0) { outColor = vec4(current, 1.0); return; }

    mean /= 9.0;
    vec3 sigma = sqrt(max(sq / 9.0 - mean * mean, 0.0));
    float speed = length(velocity * uSize);
    // Parado, tolera mais (acumula de verdade); em movimento, aperta (não deixa rastro)
    float gamma = mix(1.5, 0.9, clamp(speed * 0.5, 0.0, 1.0));
    vec3 history = toYCoCg(squash(sampleHistory(prevUv)));
    vec3 offset = history - mean;
    vec3 ratio = abs(offset) / max(sigma * gamma, 1e-4);
    float clip = max(ratio.x, max(ratio.y, ratio.z));
    if (clip > 1.0) history = mean + offset / clip;
    float blend = mix(0.07, 0.16, clamp(speed * 0.25, 0.0, 1.0));
    outColor = vec4(max(expand(fromYCoCg(mix(history, center, blend))), 0.0), 1.0);
  }
`

/** Desfoque de movimento ao longo da velocidade de cada pixel, com obturador e teto. */
export const MOTION_BLUR_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D tColor;
  uniform vec2 uSize;
  uniform float uShutter;
  uniform float uMaxPixels;
  uniform float uFrame;
  in vec2 vUv;
  out vec4 outColor;
  ${VELOCITY_LOOKUP}
  void main() {
    vec3 c = texelFetch(tColor, ivec2(gl_FragCoord.xy), 0).rgb;
    vec2 texel = 1.0 / uSize;
    // A maior velocidade por perto manda: o borrão passa da silhueta da peça
    vec2 v = vec2(0.0);
    float best = -1.0;
    for (int i = 0; i < 5; i++) {
      vec2 o = i == 0 ? vec2(0.0) : vec2(float((i - 1) & 1) * 2.0 - 1.0, float((i - 1) >> 1) * 2.0 - 1.0) * uMaxPixels * 0.4 * texel;
      vec2 uv = clamp(vUv + o, texel, 1.0 - texel);
      vec2 s = velocityAt(uv, textureLod(tDepth, uv, 0.0).r);
      float l = dot(s * uSize, s * uSize);
      if (l > best) { best = l; v = s; }
    }
    v *= uShutter;
    float px = length(v * uSize);
    if (px < 1.0) { outColor = vec4(c, 1.0); return; }
    v *= min(1.0, uMaxPixels / px);
    float rnd = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(0.06711056, 0.00583715)))) - 0.5;
    vec3 sum = c;
    for (int i = 0; i < 8; i++) {
      float t = (float(i) + 0.5 + rnd) / 8.0 - 0.5;
      sum += textureLod(tColor, clamp(vUv + v * t, texel, 1.0 - texel), 0.0).rgb;
    }
    outColor = vec4(sum / 9.0, 1.0);
  }
`

/** Lente e revelação: tilt-shift, nitidez, vinheta, ACES, correção de cor, sRGB e dither. */
export const LENS_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D tColor;
  uniform vec2 uSize;
  uniform float uFrame;
  uniform float uTilt;
  uniform float uSharpen;
  uniform float uVignette;
  in vec2 vUv;
  out vec4 outColor;

  #include <tonemapping_pars_fragment>

  const vec2 TAPS[12] = vec2[12](
    vec2(0.500, 0.000), vec2(0.250, 0.433), vec2(-0.250, 0.433), vec2(-0.500, 0.000), vec2(-0.250, -0.433), vec2(0.250, -0.433),
    vec2(0.966, 0.259), vec2(0.259, 0.966), vec2(-0.707, 0.707), vec2(-0.966, -0.259), vec2(-0.259, -0.966), vec2(0.707, -0.707)
  );

  void main() {
    vec2 texel = 1.0 / uSize;
    vec3 col = textureLod(tColor, vUv, 0.0).rgb;
    float blur = smoothstep(0.27, 0.54, abs(vUv.y - 0.5)) * uTilt;
    if (blur > 0.01) {
      // Raio relativo à altura: a mesma lente em qualquer resolução
      vec2 r = texel * blur * uSize.y * 0.0042;
      vec3 acc = col * 1.4;
      float w = 1.4;
      for (int i = 0; i < 12; i++) {
        vec3 s = textureLod(tColor, clamp(vUv + TAPS[i] * r, vec2(0.001), vec2(0.999)), 0.0).rgb;
        float k = 1.0 + smoothstep(0.65, 1.35, dot(s, vec3(0.2126, 0.7152, 0.0722))) * 0.28;
        acc += s * k;
        w += k;
      }
      col = acc / w;
    } else if (uSharpen > 0.0) {
      // Devolve a nitidez que a acumulação temporal tira, sem passar do mínimo e do máximo vizinhos
      vec3 n = textureLod(tColor, vUv + vec2(0.0, texel.y), 0.0).rgb, s = textureLod(tColor, vUv - vec2(0.0, texel.y), 0.0).rgb;
      vec3 e = textureLod(tColor, vUv + vec2(texel.x, 0.0), 0.0).rgb, o = textureLod(tColor, vUv - vec2(texel.x, 0.0), 0.0).rgb;
      vec3 lo = min(col, min(min(n, s), min(e, o))), hi = max(col, max(max(n, s), max(e, o)));
      col = clamp(col + (col * 4.0 - n - s - e - o) * uSharpen, lo, hi);
    }

    float vig = smoothstep(0.42, 1.05, length((vUv - 0.5) * vec2(1.16, 1.04)));
    col = mix(col, vec3(0.035, 0.022, 0.012), vig * uVignette);

    // Meios-tons intactos (as marcas táticas dependem deles): só as pontas ganham temperatura
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col *= mix(vec3(0.965, 0.995, 1.045), vec3(1.0), smoothstep(0.0, 0.22, luma));
    col *= mix(vec3(1.0), vec3(1.05, 1.02, 0.95), smoothstep(0.45, 1.4, luma));

    col = sRGBTransferOETF(vec4(ACESFilmicToneMapping(col), 1.0)).rgb;
    // Dither de 1/255: degradês do céu e da bruma sem faixas
    float rnd = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(0.06711056, 0.00583715))));
    outColor = vec4(col + (rnd - 0.5) / 255.0, 1.0);
  }
`
