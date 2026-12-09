// SDF 半色调（Circle / Hexagon / Hexagram / Square / Heart）。
uniform sampler2D uSource;
uniform sampler2D uLuminance;
uniform float uFollowSource;
uniform float uTileSize;
uniform float uAlign;
uniform float uShape;
uniform float uExposure;
uniform float uLift;
uniform float uApplyLum;
uniform float uClampLow;
uniform float uClampHigh;
uniform vec3 uTint;

varying vec2 vUv;

void main() {
  vec4 alignInfo = getAlignInfo(vUv, uTileSize, int(uAlign));
  float lum = liftLuminance(applyExposure(texture2D(uLuminance, alignInfo.xy).r, uExposure), uLift);
  float dotMask = sdfDot(alignInfo.zw, lum, int(uShape));
  vec3 ink = mix(vec3(1.0), texture2D(uSource, alignInfo.xy).rgb, uFollowSource);
  vec3 color = vec3(dotMask) * ink;
  color *= mix(1.0, lum, uApplyLum);
  color = clampValue(color, uClampLow, uClampHigh);
  gl_FragColor = vec4(color * uTint, 1.0);
}
