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
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    // Soft rounded-rect / elliptical floating shadow
    vec2 q = abs(p) - vec2(0.36, 0.54);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float alpha = 1.0 - smoothstep(-0.18, uSoftness, d);
    alpha = pow(clamp(alpha, 0.0, 1.0), 2.1) * uOpacity;
    gl_FragColor = vec4(vec3(0.02, 0.02, 0.03), alpha);
  }
`;
