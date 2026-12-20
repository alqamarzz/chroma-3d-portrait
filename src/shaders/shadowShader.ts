export const shadowVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const shadowFragmentShader = /* glsl */ `
  precision highp float;
  uniform float uOpacity;
  uniform float uSoftness;
  uniform float uCornerRadius;
  uniform vec2 uHalfSize;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    // True rounded-rectangle signed distance field matching the floating card silhouette
    vec2 q = abs(p) - uHalfSize;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uCornerRadius;
    float t = clamp(1.0 - smoothstep(-0.08, uSoftness, d), 0.0, 1.0);
    // Natural Gaussian-like optical penumbra falloff
    float alpha = pow(t, 1.95) * uOpacity;
    // Subtle cool-neutral gallery shadow tint (realistic ambient skylight)
    gl_FragColor = vec4(vec3(0.055, 0.06, 0.08), alpha);
  }
`;
