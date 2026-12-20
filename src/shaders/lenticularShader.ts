export const lenticularVertexShader = /* glsl */ `
  uniform vec2 uCardSize;

  varying vec2 vLocalUv;
  varying vec3 vLocalNormal;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vViewPos;

  void main() {
    vLocalUv = vec2(
      (position.x + uCardSize.x * 0.5) / uCardSize.x,
      (position.y + uCardSize.y * 0.5) / uCardSize.y
    );
    vLocalNormal = normalize(normal);

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);

    vec4 mvPosition = viewMatrix * worldPosition;
    vViewPos = -mvPosition.xyz;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const lenticularFragmentShader = /* glsl */ `
  precision highp float;

  uniform sampler2D uFrontTex;   // Face 1 (Left / outer)
  uniform sampler2D uMiddleTex;  // Face 2 (Center / distinct middle portrait)
  uniform sampler2D uBackTex;    // Face 3 (Right / eyes closed + rainbow prism)

  uniform float uFrontAspect;
  uniform float uMiddleAspect;
  uniform float uBackAspect;
  uniform vec2 uCardSize;

  uniform float uTime;
  uniform float uRibCount;
  uniform float uMixPos;       // -1.0 = Face 1, 0.0 = Face 2 (Middle), +1.0 = Face 3
  uniform float uTiltY;        // normalized card Y rotation (-1..1)
  uniform float uTiltX;        // normalized card X rotation (-1..1)
  uniform float uVelocity;     // motion intensity (0..1)
  uniform float uHover;        // hover factor (0..1)
  uniform float uGlitch;       // click / transition glitch burst (0..1)
  uniform float uIntro;        // intro settle factor (0..1)
  uniform float uReducedMotion;

  varying vec2 vLocalUv;
  varying vec3 vLocalNormal;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vViewPos;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  /** C2-continuous quintic smootherstep for silky, zero-jerk face transitions */
  float smootherstep(float edge0, float edge1, float x) {
    float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  }

  float luma(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  /** Cover-fit UV mapping so user-replaceable images never stretch */
  vec2 coverUv(vec2 uv, float imgAspect, float cardAspect) {
    vec2 outUv = uv;
    if (imgAspect > cardAspect) {
      float scale = cardAspect / imgAspect;
      outUv.x = (uv.x - 0.5) * scale + 0.5;
    } else {
      float scale = imgAspect / cardAspect;
      outUv.y = (uv.y - 0.5) * scale + 0.5;
    }
    return outUv;
  }

  /** Safe edge-clamped black-padded sample */
  vec3 samplePortrait(sampler2D tex, vec2 uv, float imgAspect, float cardAspect) {
    vec2 cUv = coverUv(uv, imgAspect, cardAspect);
    if (cUv.x < 0.0 || cUv.x > 1.0 || cUv.y < 0.0 || cUv.y > 1.0) {
      return vec3(0.0);
    }
    float edgeMask =
      smoothstep(0.0, 0.04, cUv.x) *
      smoothstep(0.0, 0.04, 1.0 - cUv.x) *
      smoothstep(0.0, 0.04, cUv.y) *
      smoothstep(0.0, 0.04, 1.0 - cUv.y);
    return texture2D(tex, cUv).rgb * edgeMask;
  }

  /** RGB-split portrait sample with optional light horizontal motion smear */
  vec3 sampleChromatic(
    sampler2D tex,
    vec2 uv,
    float imgAspect,
    float cardAspect,
    float abAmount,
    float blurAmount
  ) {
    vec2 rShift = vec2(abAmount, abAmount * 0.14);
    vec2 bShift = vec2(-abAmount, -abAmount * 0.12);

    vec3 c0;
    c0.r = samplePortrait(tex, uv + rShift, imgAspect, cardAspect).r;
    c0.g = samplePortrait(tex, uv, imgAspect, cardAspect).g;
    c0.b = samplePortrait(tex, uv + bShift, imgAspect, cardAspect).b;

    if (blurAmount > 0.001) {
      vec3 c1 = vec3(
        samplePortrait(tex, uv + rShift + vec2(blurAmount, 0.0), imgAspect, cardAspect).r,
        samplePortrait(tex, uv + vec2(blurAmount, 0.0), imgAspect, cardAspect).g,
        samplePortrait(tex, uv + bShift + vec2(blurAmount, 0.0), imgAspect, cardAspect).b
      );
      vec3 c2 = vec3(
        samplePortrait(tex, uv + rShift - vec2(blurAmount, 0.0), imgAspect, cardAspect).r,
        samplePortrait(tex, uv - vec2(blurAmount, 0.0), imgAspect, cardAspect).g,
        samplePortrait(tex, uv + bShift - vec2(blurAmount, 0.0), imgAspect, cardAspect).b
      );
      c0 = c0 * 0.56 + (c1 + c2) * 0.22;
    }

    return c0;
  }

  /** Vivid cosine rainbow spectrum helper for optical prism dispersion */
  vec3 spectrum(float t) {
    return clamp(0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))), 0.0, 1.0);
  }

  /** Normalized multi-tap prismatic dispersion mimicking fluted glass refraction */
  vec3 samplePrismDispersion(
    sampler2D tex,
    vec2 uv,
    float imgAspect,
    float cardAspect,
    float spread,
    float intensity
  ) {
    vec3 acc = vec3(0.0);
    vec2 dir = normalize(vec2(1.0, 0.18));
    for (int i = 0; i < 7; i++) {
      float fi = float(i) / 6.0;
      float off = (fi - 0.5) * 2.0 * spread;
      vec3 s = samplePortrait(tex, uv + dir * off, imgAspect, cardAspect);
      vec3 w = spectrum(fi * 0.90 + 0.58);
      acc += s * w;
    }
    return (acc / 5.4) * intensity;
  }

  void main() {
    float cardAspect = uCardSize.x / uCardSize.y;
    vec3 V = normalize(vViewPos);
    vec3 N = normalize(vWorldNormal);

    bool isSide = abs(vLocalNormal.z) < 0.52;
    bool isBack = vLocalNormal.z < -0.52;

    // -------------------------------------------------------------------------
    // Beveled physical glass / obsidian card edge
    // -------------------------------------------------------------------------
    if (isSide) {
      float fres = pow(1.0 - max(dot(N, V), 0.0), 2.5);
      vec3 lightDir = normalize(vec3(0.5, 0.8, 0.9));
      float spec = pow(max(dot(reflect(-lightDir, N), V), 0.0), 24.0);
      vec3 irid = spectrum(N.x * 0.6 + N.y * 0.4 + uTiltY * 0.5 + 0.2) * 0.24;
      vec3 edgeCol = vec3(0.03, 0.03, 0.035) + vec3(0.30) * fres + vec3(0.45) * spec + irid * fres;
      gl_FragColor = vec4(edgeCol, 1.0);
      return;
    }

    // Ensure both faces are upright and never mirrored
    vec2 uv = isBack ? vec2(1.0 - vLocalUv.x, vLocalUv.y) : vLocalUv;
    uv = clamp(uv, 0.0, 1.0);

    vec2 baseUv = (uv - 0.5) * 0.96 + 0.5;
    baseUv.y += 0.02;

    // -------------------------------------------------------------------------
    // Vertical lenticular ribs geometry (signature tactile surface)
    // -------------------------------------------------------------------------
    float ribX = uv.x * uRibCount;
    float ribCell = fract(ribX);
    float ribId = floor(ribX);
    float ribNormX = (ribCell - 0.5) * 2.0;

    float edgeDist = min(ribCell, 1.0 - ribCell);
    float grooveMask = smoothstep(0.02, 0.22, edgeDist);
    float ridgeProfile = sqrt(max(1.0 - ribNormX * ribNormX * 0.88, 0.0));

    float specCenter = clamp(0.48 + uTiltY * 0.30 + (uv.x - 0.5) * 0.22, 0.14, 0.86);
    float ribSpec = exp(-pow((ribCell - specCenter) * 6.2, 2.0));

    float tickPhase = sin(uv.y * 92.0 + ribId * 3.17 + uTime * 0.45);
    float microShimmer = smoothstep(0.75, 1.0, tickPhase) * 0.12 * (0.35 + uVelocity * 0.9 + uGlitch * 1.1);

    // -------------------------------------------------------------------------
    // Transition proximity (peaks softly at -0.5 and +0.5 boundaries between faces)
    // -------------------------------------------------------------------------
    float effectivePos = isBack ? -uMixPos : uMixPos;
    float distBoundary1 = abs(effectivePos - (-0.5));
    float distBoundary2 = abs(effectivePos - (0.5));
    float transitionProximity = max(
      1.0 - clamp(distBoundary1 / 0.48, 0.0, 1.0),
      1.0 - clamp(distBoundary2 / 0.48, 0.0, 1.0)
    );
    transitionProximity = smootherstep(0.0, 1.0, transitionProximity);

    // -------------------------------------------------------------------------
    // Glitch horizontal micro-slice distortion (bursts on click & transitions)
    // -------------------------------------------------------------------------
    float glitchEnv = uGlitch * (1.0 - uReducedMotion * 0.75);
    float microBand = floor(uv.y * (26.0 + floor(hash11(floor(uTime * 10.0)) * 18.0)));
    float bandRand = hash12(vec2(microBand, floor(uTime * 16.0)));
    float sliceTrigger = step(1.0 - (0.08 * transitionProximity + 0.55 * glitchEnv), bandRand);
    float sliceOffset = (hash12(vec2(microBand + 9.1, floor(uTime * 18.0))) - 0.5)
      * (0.008 * transitionProximity + 0.11 * glitchEnv)
      * sliceTrigger;

    float waveWarp = sin(uv.y * 28.0 + uTime * 14.0) * 0.012 * glitchEnv;
    float refractOffset = ribNormX * (0.0026 + 0.004 * transitionProximity + 0.005 * glitchEnv);
    vec2 sampleUv = baseUv + vec2(sliceOffset + waveWarp + refractOffset, 0.0);

    // -------------------------------------------------------------------------
    // 3-Face Lenticular Rib Switching: Face 1 (-1) <-> Face 2 (0) <-> Face 3 (+1)
    // Wider quintic smootherstep cascade makes every vertical rib flow like liquid glass
    // -------------------------------------------------------------------------
    float ribLensAngle = (ribCell - 0.5) * 0.34;
    float ribPos = effectivePos + ribLensAngle + (uv.x - 0.5) * 0.14;

    // Silky overlapping rib-interlaced transitions centered at -0.50 and +0.50
    float w12 = smootherstep(-0.78, -0.22, ribPos);
    float w23 = smootherstep(0.22, 0.78, ribPos);

    // Chromatic aberration & controlled motion blur
    float abBase = 0.0024;
    float abBoost = 0.0085 * transitionProximity
      + 0.0075 * uVelocity
      + 0.0055 * uHover
      + 0.024 * glitchEnv
      + 0.010 * (1.0 - uIntro);
    float abAmount = abBase + abBoost;
    float blurAmount = (uVelocity * 0.010 + glitchEnv * 0.022) * (1.0 - uReducedMotion * 0.8);
    float ghostSpread = 0.028 * uVelocity + 0.022 * uHover + 0.065 * glitchEnv;

    // -------------------------------------------------------------------------
    // FACE 1 (Left): Woman, eyes open — triple-exposure echoes ALL 3 inside card
    // -------------------------------------------------------------------------
    vec3 portrait1 = vec3(0.0);
    if (w12 < 0.999) {
      // Scale center & side echoes slightly tighter so ALL 3 faces sit visibly inside card!
      vec2 f1CenterUv = (sampleUv - vec2(0.5, 0.52)) * 1.12 + vec2(0.5, 0.52);
      vec3 f1Center = sampleChromatic(uFrontTex, f1CenterUv, uFrontAspect, cardAspect, abAmount, blurAmount);

      float echoShift = 0.255 + ghostSpread * 0.45;
      vec2 f1LeftUv = f1CenterUv + vec2(echoShift, 0.010);
      vec2 f1RightUv = f1CenterUv + vec2(-echoShift, -0.008);
      vec3 f1Left = sampleChromatic(uFrontTex, f1LeftUv, uFrontAspect, cardAspect, abAmount * 1.5 + 0.003, 0.006 + blurAmount * 0.6);
      vec3 f1Right = sampleChromatic(uFrontTex, f1RightUv, uFrontAspect, cardAspect, abAmount * 1.5 + 0.003, 0.006 + blurAmount * 0.6);

      // Tint side echoes subtly warm/cool like editorial double-exposure film
      f1Left *= vec3(1.05, 0.95, 0.98);
      f1Right *= vec3(0.95, 0.99, 1.05);

      float f1CenterMask = smoothstep(0.08, 0.40, luma(f1Center));
      float sideEchoVis = 0.82 + 0.16 * uHover + 0.20 * glitchEnv;
      portrait1 = f1Center + (f1Left * 0.85 + f1Right * 0.82) * sideEchoVis * (1.0 - f1CenterMask * 0.90);

      // Subtle prismatic fringe at far edges
      vec3 p1 = samplePrismDispersion(
        uFrontTex,
        f1CenterUv,
        uFrontAspect,
        cardAspect,
        0.016 + 0.022 * (transitionProximity + glitchEnv),
        0.28 * (0.4 + transitionProximity + uHover * 0.5 + glitchEnv)
      );
      portrait1 += p1 * (1.0 - f1CenterMask);
    }

    // -------------------------------------------------------------------------
    // FACE 2 (Middle): COMPLETELY DIFFERENT editorial model — crisp & clear
    // -------------------------------------------------------------------------
    vec3 portrait2 = vec3(0.0);
    if (w12 > 0.001 && w23 < 0.999) {
      vec3 f2Center = sampleChromatic(uMiddleTex, sampleUv, uMiddleAspect, cardAspect, abAmount * 1.15, blurAmount);
      float f2Luma = luma(f2Center);
      float f2Mask = smoothstep(0.10, 0.44, f2Luma);

      // Subtle cool cyan/emerald/violet chromatic motion ghosting around shoulders/crown
      float mShift = 0.048 + ghostSpread * 0.8;
      vec3 f2GhostL = sampleChromatic(uMiddleTex, sampleUv + vec2(mShift, 0.008), uMiddleAspect, cardAspect, abAmount * 1.8, 0.012);
      vec3 f2GhostR = sampleChromatic(uMiddleTex, sampleUv - vec2(mShift, 0.006), uMiddleAspect, cardAspect, abAmount * 1.8, 0.012);
      f2GhostL *= vec3(0.75, 1.02, 1.12);
      f2GhostR *= vec3(1.10, 0.86, 1.05);

      // Sculptural iridescent rim glow flanking the middle portrait on pitch black
      vec3 p2 = samplePrismDispersion(
        uMiddleTex,
        sampleUv,
        uMiddleAspect,
        cardAspect,
        0.026 + 0.018 * abs(uTiltX) + 0.025 * (transitionProximity + glitchEnv),
        0.72 + 0.25 * uHover + 0.45 * glitchEnv
      );
      vec2 mLobeL = (uv - vec2(0.22, 0.80)) * vec2(2.8, 2.8);
      vec2 mLobeR = (uv - vec2(0.78, 0.80)) * vec2(2.8, 2.8);
      float mGlowL = exp(-dot(mLobeL, mLobeL) * 2.5);
      float mGlowR = exp(-dot(mLobeR, mLobeR) * 2.5);
      vec3 mSpec = spectrum(uv.y * 1.5 + uTiltX * 0.45 + 0.52);

      portrait2 = f2Center
        + (f2GhostL + f2GhostR) * 0.24 * (0.65 + uHover * 0.4 + glitchEnv * 0.6) * (1.0 - f2Mask * 0.88)
        + p2 * (1.0 - f2Mask * 0.86)
        + mSpec * (mGlowL + mGlowR) * 0.22 * (1.0 - f2Mask * 0.85);
    }

    // -------------------------------------------------------------------------
    // FACE 3 (Right): DIFFERENT person, eyes closed + rainbow prism lobes
    // -------------------------------------------------------------------------
    vec3 portrait3 = vec3(0.0);
    if (w23 > 0.001) {
      vec2 backUv = (sampleUv - vec2(0.5, 0.53)) * 0.94 + vec2(0.5, 0.54);
      vec3 backCenter = sampleChromatic(uBackTex, backUv, uBackAspect, cardAspect, abAmount * 1.2 + 0.002, blurAmount);

      float bGhostAmp = 0.16 + 0.24 * uVelocity + 0.22 * transitionProximity + 0.34 * glitchEnv;
      vec3 bGhostL = sampleChromatic(uBackTex, backUv + vec2(0.075 + ghostSpread, 0.012), uBackAspect, cardAspect, abAmount * 1.9, 0.014);
      vec3 bGhostR = sampleChromatic(uBackTex, backUv - vec2(0.075 + ghostSpread, 0.010), uBackAspect, cardAspect, abAmount * 1.9, 0.014);

      float backCenterLuma = luma(backCenter);
      float faceProtectMask = smoothstep(0.10, 0.46, backCenterLuma);
      float innerFaceEllipse = 1.0 - smoothstep(0.16, 0.34, length((uv - vec2(0.5, 0.50)) * vec2(1.55, 1.15)));
      float darkOuterMask = (1.0 - faceProtectMask * 0.85) * (1.0 - innerFaceEllipse * 0.82);

      float dispSpread = 0.030 + 0.022 * abs(uTiltY) + 0.024 * transitionProximity + 0.036 * glitchEnv + 0.012 * uHover;
      float dispStrength = 0.92 + 0.32 * abs(uTiltY) + 0.34 * transitionProximity + 0.38 * uHover + 0.65 * glitchEnv;

      vec3 prismMain = samplePrismDispersion(uBackTex, backUv, uBackAspect, cardAspect, dispSpread, dispStrength);
      vec3 prismLeft = samplePrismDispersion(
        uBackTex,
        backUv + vec2(0.085 + uTiltY * 0.02, -0.02),
        uBackAspect,
        cardAspect,
        dispSpread * 1.15,
        dispStrength * 0.85
      );
      vec3 prismRight = samplePrismDispersion(
        uBackTex,
        backUv + vec2(-0.085 + uTiltY * 0.02, 0.015),
        uBackAspect,
        cardAspect,
        dispSpread * 1.15,
        dispStrength * 0.78
      );

      vec2 lobeVecL = (uv - vec2(0.24, 0.80)) * vec2(2.6, 2.5);
      vec2 lobeVecR = (uv - vec2(0.66, 0.86)) * vec2(3.4, 3.6);
      vec2 lobeVecSideR = (uv - vec2(0.84, 0.76)) * vec2(4.2, 3.6);
      float lobeGaussL = exp(-dot(lobeVecL, lobeVecL) * 2.2);
      float lobeGaussR = exp(-dot(lobeVecR, lobeVecR) * 2.6);
      float lobeGaussSideR = exp(-dot(lobeVecSideR, lobeVecSideR) * 2.8);

      float phaseL = (uv.x * 3.8 + (uv.y - 0.8) * 1.6) + uTiltY * 0.25 + uTime * 0.04;
      float phaseR = (uv.x * 4.2 - (uv.y - 0.86) * 2.1) - uTiltY * 0.22 + 0.35 + uTime * 0.03;
      vec3 lobeRainbowL = spectrum(phaseL);
      vec3 lobeRainbowR = spectrum(phaseR);
      float lobeEnergy = 0.78 + 0.28 * abs(uTiltY) + 0.25 * transitionProximity + 0.28 * uHover + 0.35 * glitchEnv;

      vec3 edgeFringe = (prismMain * 0.75 + prismLeft * 0.70 + prismRight * 0.65) * darkOuterMask;

      portrait3 = backCenter
        + (bGhostL + bGhostR) * 0.22 * bGhostAmp * darkOuterMask
        + edgeFringe
        + lobeRainbowL * lobeGaussL * lobeEnergy * 0.62 * (1.0 - innerFaceEllipse)
        + lobeRainbowR * (lobeGaussR * 0.42 + lobeGaussSideR * 0.34) * lobeEnergy * (1.0 - innerFaceEllipse);
    }

    // Interlace all 3 faces seamlessly across the vertical lenticular ribs
    vec3 combined = mix(portrait1, portrait2, w12);
    combined = mix(combined, portrait3, w23);

    // Soft iridescent seam glint flowing organically as each rib flips between faces
    float seam1 = exp(-pow((ribPos + 0.5) * 5.8, 2.0));
    float seam2 = exp(-pow((ribPos - 0.5) * 5.8, 2.0));
    float seamBand = max(seam1, seam2);
    vec3 seamPrism = spectrum(ribId * 0.06 + uv.y * 0.85 + uTiltY * 0.8 + uTime * 0.12);
    combined += seamPrism * seamBand * (0.032 + 0.045 * transitionProximity + 0.10 * glitchEnv);

    // -------------------------------------------------------------------------
    // Tactile fluted lenticular lens shading (grooves + ridge highlight)
    // -------------------------------------------------------------------------
    float ribContrast = clamp(0.68 + 0.22 * abs(uTiltY) + 0.14 * transitionProximity, 0.62, 0.94);
    float ribLighting = mix(1.0, 0.20 + 0.80 * grooveMask * (0.74 + 0.28 * ridgeProfile), ribContrast);

    combined *= ribLighting;
    float imgLuma = luma(combined);
    combined += (combined * 0.16 + vec3(0.03) * imgLuma) * ribSpec * grooveMask;
    combined += vec3(0.045) * microShimmer * grooveMask * smoothstep(0.04, 0.25, imgLuma);

    // -------------------------------------------------------------------------
    // Delicate full-card glass sheen & soft highlight roll-off
    // -------------------------------------------------------------------------
    float glassBand = exp(-pow((uv.x * 0.85 + uv.y * 0.38 - (0.58 + uTiltY * 0.42 - uTiltX * 0.25)) * 3.4, 2.0));
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    combined += vec3(0.04, 0.042, 0.048) * glassBand * (0.40 + uHover * 0.28);
    combined += spectrum(uv.y * 0.7 + uTiltY * 0.5 + 0.15) * fresnel * 0.065;

    float grain = (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * 0.02;
    combined += grain;

    combined = max(combined, vec3(0.0));
    combined = (combined * 1.06) / (1.0 + combined * 0.22);

    float blackCrush = smoothstep(0.0, 0.028, luma(combined));
    combined *= mix(0.28, 1.0, blackCrush);

    gl_FragColor = vec4(clamp(combined, 0.0, 1.0), 1.0);
  }
`;
