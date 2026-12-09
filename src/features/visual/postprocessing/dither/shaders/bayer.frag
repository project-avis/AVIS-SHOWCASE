// Bayer dither，来源：Unity Dither.shader Bayer pass。
uniform sampler2D uSource;
uniform sampler2D uBayer;
uniform float uAspect;
uniform float uTiling;
uniform float uExposure;
uniform float uCutOff;
uniform float uLevels;
uniform float uClampLow;
uniform float uClampHigh;
uniform float uFollowSource;

varying vec2 vUv;

void main() {
  vec4 source = texture2D(uSource, vUv);
  float lum = luminanceOf(source.rgb);
  vec2 uv = vec2(vUv.x, vUv.y / uAspect) * uTiling;
  float threshold = pow(abs(texture2D(uBayer, uv).r), uExposure);
  threshold = quantizeCeil(threshold + uCutOff, uLevels);
  float ink = step(threshold, lum);
  float amount = clamp(ink, uClampLow, uClampHigh);
  vec3 inkColor = mix(vec3(1.0), source.rgb, uFollowSource);
  gl_FragColor = vec4(inkColor * amount, 1.0);
}
