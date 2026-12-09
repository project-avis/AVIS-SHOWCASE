// 按 tile 下采样平均亮度，对应 Unity Lum Box Blur pass 的 _HalftoneLumTex。
uniform sampler2D uSource;
uniform vec2 uResolution;
uniform vec2 uLumSize;
uniform float uTileSize;
uniform float uSamples;

varying vec2 vUv;

void main() {
  vec2 tileOrigin = floor(vUv * uLumSize) * uTileSize;
  float stride = uTileSize / uSamples;
  float total = 0.0;

  for (int y = 0; y < 8; y++) {
    if (float(y) >= uSamples) break;
    for (int x = 0; x < 8; x++) {
      if (float(x) >= uSamples) break;
      vec2 pixel = tileOrigin + (vec2(float(x), float(y)) + 0.5) * stride;
      vec2 uv = clamp(pixel / uResolution, vec2(0.0), vec2(1.0));
      total += luminanceOf(texture2D(uSource, uv).rgb);
    }
  }

  gl_FragColor = vec4(total / (uSamples * uSamples), 0.0, 0.0, 1.0);
}
