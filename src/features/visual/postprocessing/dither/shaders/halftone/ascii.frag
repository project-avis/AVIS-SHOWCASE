// 文字 / ASCII 半色调：图集按字形亮度排序，查找纹理把 lum 映射到字形索引。
uniform sampler2D uSource;
uniform sampler2D uLuminance;
uniform sampler2D uAtlas;
uniform sampler2D uLookup;
uniform float uFollowSource;
uniform float uRows;
uniform vec4 uMargin;
uniform float uTileSize;
uniform float uAlign;
uniform float uExposure;
uniform float uLift;
uniform float uApplyLum;
uniform float uClampLow;
uniform float uClampHigh;
uniform vec3 uTint;

varying vec2 vUv;

const float ATLAS_COLUMNS = 8.0;
const float LOOKUP_SIZE = 1024.0;

void main() {
  vec4 alignInfo = getAlignInfo(vUv, uTileSize, int(uAlign));
  float lum = liftLuminance(applyExposure(texture2D(uLuminance, alignInfo.xy).r, uExposure), uLift);

  float lookupU = clamp(lum, 0.0, 1.0) * ((LOOKUP_SIZE - 1.0) / LOOKUP_SIZE) + 0.5 / LOOKUP_SIZE;
  float glyphIndex = floor(texture2D(uLookup, vec2(lookupU, 0.5)).r * 255.0 + 0.5);

  vec2 local = alignInfo.zw * 0.5 + 0.5;
  float width = max(0.0, 1.0 - uMargin.x - uMargin.z);
  float height = max(0.0, 1.0 - uMargin.y - uMargin.w);
  vec2 cell = vec2(uMargin.x + local.x * width, uMargin.y + (1.0 - local.y) * height);
  vec2 uv = (vec2(mod(glyphIndex, ATLAS_COLUMNS), floor(glyphIndex / ATLAS_COLUMNS)) + cell) / vec2(ATLAS_COLUMNS, uRows);

  vec3 ink = mix(vec3(1.0), texture2D(uSource, alignInfo.xy).rgb, uFollowSource);
  vec3 color = texture2D(uAtlas, uv).rgb * ink;
  color *= mix(1.0, lum, uApplyLum);
  color = clampValue(color, uClampLow, uClampHigh);
  gl_FragColor = vec4(color * uTint, 1.0);
}
