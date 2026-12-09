// 半色调共享几何：Unity Dither.hlsl 的 Alignment / SDF / CMYK 辅助函数。
uniform vec2 uResolution;

const int HALFTONE_SHAPE_CIRCLE = 0;
const int HALFTONE_SHAPE_HEXAGON = 1;
const int HALFTONE_SHAPE_HEXAGRAM = 2;
const int HALFTONE_SHAPE_SQUARE = 3;
const int HALFTONE_SHAPE_HEART = 4;

const int HALFTONE_ALIGN_QUAD = 0;
const int HALFTONE_ALIGN_HEX = 1;
const int HALFTONE_ALIGN_STAGGERED = 2;

float applyExposure(float lum, float exposure) {
  return pow(abs(lum), 1.0 / max(1e-5, exposure));
}

// 抬升暗部亮度：网点面积与 Apply Lum 都使用提升后的值，避免暗部被压成纯黑。
float liftLuminance(float lum, float lift) {
  return mix(clamp(lum, 0.0, 1.0), 1.0, clamp(lift, 0.0, 0.9));
}

vec2 rotate2d(vec2 p, float sinAngle, float cosAngle) {
  return vec2(cosAngle * p.x - sinAngle * p.y, sinAngle * p.x + cosAngle * p.y);
}

vec3 axialToCube(vec2 axial) {
  return vec3(axial.x, axial.y, -axial.x - axial.y);
}

vec2 cubeToAxial(vec3 cube) {
  return cube.xy;
}

vec3 cubeRound(vec3 cube) {
  vec3 rounded = floor(cube + 0.5);
  vec3 diff = abs(rounded - cube);
  if (diff.x > diff.y && diff.x > diff.z) rounded.x = -rounded.y - rounded.z;
  else if (diff.y > diff.z) rounded.y = -rounded.x - rounded.z;
  else rounded.z = -rounded.x - rounded.y;
  return rounded;
}

vec2 pixelToHexPointyTop(vec2 p, float hexSize) {
  return vec2((sqrt(3.0) / 3.0 * p.x - 1.0 / 3.0 * p.y) / hexSize, (2.0 / 3.0 * p.y) / hexSize);
}

vec2 hexToPixelPointyTop(vec2 hex, float hexSize) {
  return vec2((sqrt(3.0) * hex.x + sqrt(3.0) / 2.0 * hex.y) * hexSize, 1.5 * hex.y * hexSize);
}

// 返回 xy = 单元中心 uv，zw = 单元局部坐标 [-1, 1]。
vec4 quadAlign(vec2 uv, float tileSize) {
  vec2 coord = uv * uResolution;
  vec2 tileId = floor(coord / tileSize);
  float halfTile = tileSize * 0.5;
  vec2 center = tileId * tileSize + halfTile;
  return vec4(center / uResolution, (coord - center) / halfTile);
}

vec4 staggerAlign(vec2 uv, float tileSize) {
  vec2 coord = uv * uResolution;
  vec2 tileId = floor(coord / tileSize);
  bool rowEven = mod(tileId.y, 2.0) < 0.5;
  uv += vec2(rowEven ? tileSize * 0.5 / uResolution.x : 0.0, 0.0);
  return quadAlign(uv, tileSize);
}

vec4 hexAlign(vec2 uv, float tileSize) {
  vec2 coord = uv * uResolution;
  float hexSize = tileSize / sqrt(3.0);
  vec2 fraction = pixelToHexPointyTop(coord, hexSize);
  vec2 tileId = cubeToAxial(cubeRound(axialToCube(fraction)));
  vec2 center = hexToPixelPointyTop(tileId, hexSize);
  return vec4(center / uResolution, (coord - center) / hexSize);
}

vec4 getAlignInfo(vec2 uv, float tileSize, int align) {
  if (align == HALFTONE_ALIGN_HEX) return hexAlign(uv, tileSize);
  if (align == HALFTONE_ALIGN_STAGGERED) return staggerAlign(uv, tileSize);
  return quadAlign(uv, tileSize);
}

// CMYK 各色版的网格按角度旋转后取对齐信息；xy 回到原空间供采样源图。
vec4 alignRotated(vec2 uv, float tileSize, int align, float angle, vec2 offsetInTiles) {
  vec2 origin = uResolution * 0.5;
  vec2 pixel = uv * uResolution;
  vec2 offsetPix = offsetInTiles * tileSize;
  float s = sin(angle);
  float c = cos(angle);

  vec2 gridPixel = rotate2d(pixel - origin, -s, c) + origin + offsetPix;
  vec4 alignInfo = getAlignInfo(gridPixel / uResolution, tileSize, align);
  vec2 centerPixel = rotate2d(alignInfo.xy * uResolution - origin - offsetPix, s, c) + origin;
  return vec4(clamp(centerPixel / uResolution, 0.0, 1.0), alignInfo.zw);
}

float sdCircle(vec2 p, float r) {
  return length(p) - r;
}

float sdHexagon(vec2 p, float r) {
  const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}

float sdHexagram(vec2 p, float r) {
  const vec4 k = vec4(-0.5, 0.8660254038, 0.5773502692, 1.7320508076);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= 2.0 * min(dot(k.yx, p), 0.0) * k.yx;
  p -= vec2(clamp(p.x, r * k.z, r * k.w), r);
  return length(p) * sign(p.y);
}

float sdSquare(vec2 p, float r) {
  const vec3 k = vec3(-0.7071067812, 0.7071067812, 1.0);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}

float sdHeart(vec2 pIn, float r) {
  if (r <= 0.0) return 1.0;
  vec2 p = pIn / r;
  p.x = abs(p.x);
  float d;
  if (p.y + p.x > 1.0) {
    vec2 q = p - vec2(0.25, 0.75);
    d = sqrt(dot(q, q)) - sqrt(2.0) / 4.0;
  } else {
    vec2 q = p - 0.5 * max(p.x + p.y, 0.0);
    vec2 c = p - vec2(0.0, 1.0);
    d = sqrt(min(dot(c, c), dot(q, q))) * sign(p.x - p.y);
  }
  return d * r;
}

// 返回 0 / 1 墨点；lum 越大点越大。
float sdfDot(vec2 local, float lum, int shape) {
  vec2 p = local * 0.5;
  float sdf;
  float k;
  float r;
  if (shape == HALFTONE_SHAPE_SQUARE) {
    k = 1.0;
    r = 0.5;
    sdf = sdSquare(p, r);
  } else if (shape == HALFTONE_SHAPE_HEXAGON) {
    k = 1.0;
    r = 0.5;
    sdf = sdHexagon(p, r);
  } else if (shape == HALFTONE_SHAPE_HEXAGRAM) {
    k = 1.1547;
    r = 0.35;
    sdf = sdHexagram(p, r);
  } else if (shape == HALFTONE_SHAPE_HEART) {
    k = 0.3536;
    r = 0.5;
    sdf = sdHeart(p, r);
  } else {
    k = 1.0;
    r = 0.5;
    sdf = sdCircle(p, r);
  }
  float level = -(1.0 - lum) * k * r;
  return step(sdf, level);
}

vec4 rgbToCmyk(vec3 rgb) {
  rgb = clamp(rgb, 0.0, 1.0);
  float k = 1.0 - max(max(rgb.r, rgb.g), rgb.b);
  float denom = 1.0 - k;
  float c = denom > 1e-5 ? (1.0 - rgb.r - k) / denom : 0.0;
  float m = denom > 1e-5 ? (1.0 - rgb.g - k) / denom : 0.0;
  float y = denom > 1e-5 ? (1.0 - rgb.b - k) / denom : 0.0;
  return clamp(vec4(c, m, y, k), 0.0, 1.0);
}
