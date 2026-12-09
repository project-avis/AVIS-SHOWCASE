precision highp float;

uniform sampler2D uBase;
uniform sampler2D uLayer;
uniform int uMode;

varying vec2 vUv;

float saturate(float x) { return clamp(x, 0.0, 1.0); }
vec3 saturate3(vec3 x) { return clamp(x, 0.0, 1.0); }

float max3(vec3 v) { return max(v.r, max(v.g, v.b)); }
float min3(vec3 v) { return min(v.r, min(v.g, v.b)); }

float hueToRgb(float p, float q, float t) {
  t = fract(t);
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 1.0 / 2.0) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hslToRgb(vec3 hsl) {
  float h = fract(hsl.x);
  float s = saturate(hsl.y);
  float l = saturate(hsl.z);
  if (s <= 1e-5) return vec3(l);

  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return saturate3(vec3(
    hueToRgb(p, q, h + 1.0 / 3.0),
    hueToRgb(p, q, h),
    hueToRgb(p, q, h - 1.0 / 3.0)
  ));
}

vec3 rgbToHsl(vec3 c) {
  c = saturate3(c);
  float maxc = max3(c);
  float minc = min3(c);
  float d = maxc - minc;
  float l = (maxc + minc) * 0.5;

  float h = 0.0;
  float s = 0.0;
  if (d > 1e-5) {
    s = d / max(1.0 - abs(2.0 * l - 1.0), 1e-5);
    if (maxc == c.r) {
      h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    } else if (maxc == c.g) {
      h = (c.b - c.r) / d + 2.0;
    } else {
      h = (c.r - c.g) / d + 4.0;
    }
    h /= 6.0;
  }
  return vec3(fract(h), saturate(s), saturate(l));
}

vec4 compositeOver(vec3 base, vec3 blended, float alphaBase, float alphaBlend) {
  alphaBase = saturate(alphaBase);
  alphaBlend = saturate(alphaBlend);
  float outA = alphaBlend + alphaBase * (1.0 - alphaBlend);
  vec3 outPremul = blended * alphaBlend + base * alphaBase * (1.0 - alphaBlend);
  vec3 outRgb = outA > 1e-5 ? outPremul / outA : vec3(0.0);
  return vec4(saturate3(outRgb), saturate(outA));
}

vec3 vividLightColor(vec3 base, vec3 blend) {
  vec3 cb = saturate3(base);
  vec3 cs = saturate3(blend);
  vec3 burn = 1.0 - (1.0 - cb) / max(2.0 * cs, 1e-5);
  vec3 dodge = cb / max(2.0 * (1.0 - cs), 1e-5);
  return saturate3(mix(burn, dodge, step(0.5, cs)));
}

vec3 blendColor(vec3 base, vec3 blend) {
  if (uMode == 0) return saturate3(blend);
  if (uMode == 1 || uMode == 13) return saturate3(base + blend);
  if (uMode == 2) return saturate3(base - blend);
  if (uMode == 3) return saturate3(base * blend);
  if (uMode == 4) return saturate3(base / max(blend, 1e-5));
  if (uMode == 5) return min(base, blend);
  if (uMode == 6) return max(base, blend);
  if (uMode == 7) return saturate3(1.0 - (1.0 - base) * (1.0 - blend));
  if (uMode == 8) {
    vec3 low = 2.0 * base * blend;
    vec3 high = 1.0 - 2.0 * (1.0 - base) * (1.0 - blend);
    return saturate3(mix(low, high, step(0.5, base)));
  }
  if (uMode == 9) {
    vec3 low = 2.0 * base * blend;
    vec3 high = 1.0 - 2.0 * (1.0 - base) * (1.0 - blend);
    return saturate3(mix(low, high, step(0.5, blend)));
  }
  if (uMode == 10) {
    vec3 cb = saturate3(base);
    vec3 cs = saturate3(blend);
    vec3 d = mix(((16.0 * cb - 12.0) * cb + 4.0) * cb, sqrt(cb), step(0.25, cb));
    vec3 low = cb - (1.0 - 2.0 * cs) * cb * (1.0 - cb);
    vec3 high = cb + (2.0 * cs - 1.0) * (d - cb);
    return saturate3(mix(low, high, step(0.5, cs)));
  }
  if (uMode == 11) return saturate3(saturate3(base) / max(1.0 - saturate3(blend), 1e-5));
  if (uMode == 12) return saturate3(1.0 - (1.0 - saturate3(base)) / max(saturate3(blend), 1e-5));
  if (uMode == 14) return saturate3(base + blend - 1.0);
  if (uMode == 15) return vividLightColor(base, blend);
  if (uMode == 16) return saturate3(base + 2.0 * blend - 1.0);
  if (uMode == 17) {
    vec3 cb = saturate3(base);
    vec3 cs = saturate3(blend);
    vec3 low = min(cb, 2.0 * cs);
    vec3 high = max(cb, 2.0 * (cs - 0.5));
    return saturate3(mix(low, high, step(0.5, cs)));
  }
  if (uMode == 18) return step(0.5, vividLightColor(base, blend));
  if (uMode == 19) return abs(base - blend);
  if (uMode == 20) return saturate3(base + blend - 2.0 * base * blend);
  if (uMode == 21) return saturate3((base + blend) * 0.5);
  if (uMode == 22) return saturate3(1.0 - abs(1.0 - base - blend));

  vec3 baseHsl = rgbToHsl(base);
  vec3 blendHsl = rgbToHsl(blend);
  if (uMode == 23) return hslToRgb(vec3(blendHsl.x, baseHsl.y, baseHsl.z));
  if (uMode == 24) return hslToRgb(vec3(baseHsl.x, blendHsl.y, baseHsl.z));
  if (uMode == 25) return hslToRgb(vec3(blendHsl.x, blendHsl.y, baseHsl.z));
  if (uMode == 26) return hslToRgb(vec3(baseHsl.x, baseHsl.y, blendHsl.z));
  return saturate3(blend);
}

void main() {
  vec4 base = texture2D(uBase, vUv);
  vec4 layer = texture2D(uLayer, vUv);
  vec3 blended = blendColor(base.rgb, layer.rgb);
  gl_FragColor = compositeOver(base.rgb, blended, base.a, layer.a);
}
