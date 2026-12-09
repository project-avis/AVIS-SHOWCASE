// 最终合成：量化亮度 × 源色（Source Color），与噪声 / Bayer 语义一致。
uniform sampler2D uDiffusion;
uniform sampler2D uSource;
uniform float uFollowSource;
uniform float uClampLow;
uniform float uClampHigh;
uniform vec3 uTint;

varying vec2 vUv;

void main() {
  float value = texture2D(uDiffusion, vUv).g;
  vec3 ink = mix(vec3(1.0), texture2D(uSource, vUv).rgb, uFollowSource);
  vec3 color = vec3(value) * ink;
  color = clampValue(color, uClampLow, uClampHigh);
  gl_FragColor = vec4(color * uTint, 1.0);
}
