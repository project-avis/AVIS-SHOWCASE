// 误差扩散：收集邻居上一轮的量化误差（Unity ErrorDiffusing Pass）。
uniform sampler2D uError;
uniform vec2 uTexel;
uniform float uDirX[24];
uniform float uDirY[24];
uniform float uWeights[24];

varying vec2 vUv;

void main() {
  float errorSum = 0.0;
  for (int i = 0; i < 24; i++) {
    vec2 uv = vUv - vec2(uDirX[i], uDirY[i]) * uTexel;
    vec2 valid = step(vec2(0.0), uv) * step(uv, vec2(1.0));
    errorSum += valid.x * valid.y * texture2D(uError, uv).r * uWeights[i];
  }
  gl_FragColor = vec4(errorSum, 0.0, 0.0, 1.0);
}
