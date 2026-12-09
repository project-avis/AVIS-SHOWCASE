// 量化并写入下一轮误差（Unity Error Map Pass）：r = 误差，g = 量化亮度。
uniform sampler2D uDiffused;
uniform sampler2D uPrev;
uniform sampler2D uLuminance;
uniform float uExposure;
uniform float uLevels;
uniform float uTemporal;
uniform float uSparseness;
uniform float uFrame;
uniform vec2 uGridSize;

varying vec2 vUv;

void main() {
  // Temporal：每帧只量化 1/Sparseness² 的像素，其余沿用上一帧的量化值与误差（Unity _DiffusionTemporal）。
  if (uTemporal > 0.5) {
    float s = max(2.0, uSparseness);
    vec2 cell = floor(vUv * uGridSize);
    vec2 frameCoord = vec2(mod(uFrame, s), floor(uFrame / s));
    if (any(notEqual(mod(cell, s), frameCoord))) {
      gl_FragColor = texture2D(uPrev, vUv);
      return;
    }
  }

  float lum = pow(clamp(texture2D(uLuminance, vUv).r, 0.0, 1.0), 1.0 / max(1e-5, uExposure));
  float levels = max(2.0, uLevels);
  float incoming = texture2D(uDiffused, vUv).r;
  float value = incoming + lum;
  float newLum = floor(clamp(value, 0.0, 1.0) * (levels - 1.0) + 0.5) / (levels - 1.0);
  float newError = (value - newLum) * 0.99;
  gl_FragColor = vec4(newError, newLum, 0.0, 1.0);
}
