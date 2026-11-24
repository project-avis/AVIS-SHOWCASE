// Adapted from the shader supplied by greenbird10.
// License: Creative Commons Attribution-NonCommercial-ShareAlike 3.0.
// Wave octave inspiration: Alexander Alekseev, Seascape (https://www.shadertoy.com/view/Ms2SD1).
// Vignette inspiration: Inigo Quilez (https://www.shadertoy.com/view/3dXGWB).

precision mediump float;

uniform float uTime;
uniform vec2 uResolution;
uniform int uRaySteps;
uniform int uWaveOctaves;
uniform int uFbmOctaves;
uniform float uWaveAmplitude;
uniform float uLightShaftIntensity;
uniform float uBubbleIntensity;
uniform float uBubbleScale;
uniform float uVignetteIntensity;
uniform vec3 uSeaColor;
uniform vec3 uHighlightColor;
uniform vec3 uLightColor;

float hash(vec2 p) {
  return 0.5 * sin(dot(p, vec2(271.319, 413.975)) + 1217.13 * p.x * p.y) + 0.5;
}

float noise(vec2 p) {
  vec2 w = fract(p);
  w = w * w * (3.0 - 2.0 * w);
  p = floor(p);
  return mix(
    mix(hash(p), hash(p + vec2(1.0, 0.0)), w.x),
    mix(hash(p + vec2(0.0, 1.0)), hash(p + vec2(1.0, 1.0)), w.x),
    w.y
  );
}

float mapOctave(vec2 uv) {
  uv = (uv + noise(uv)) / 2.5;
  uv = vec2(uv.x * 0.6 - uv.y * 0.8, uv.x * 0.8 + uv.y * 0.6);
  vec2 uvSin = 1.0 - abs(sin(uv));
  vec2 uvCos = abs(cos(uv));
  uv = mix(uvSin, uvCos, uvSin);
  return 1.0 - pow(uv.x * uv.y, 0.65);
}

float map(vec3 p) {
  vec2 uv = p.xz + uTime * 0.5;
  float amplitude = 0.6;
  float value = 0.0;
  for (int i = 0; i < 3; ++i) {
    if (i >= uWaveOctaves) break;
    value += mapOctave(uv) * amplitude;
    amplitude *= 0.3;
    uv *= 2.0;
  }
  uv = p.xz - 1000.0 - uTime * 0.5;
  amplitude = 0.6;
  for (int i = 0; i < 3; ++i) {
    if (i >= uWaveOctaves) break;
    value += mapOctave(uv) * amplitude;
    amplitude *= 0.3;
    uv *= 2.0;
  }
  return value * uWaveAmplitude + 3.0 - p.y;
}

vec3 getNormal(vec3 p) {
  float eps = 1.0 / uResolution.x;
  vec3 px = p + vec3(eps, 0.0, 0.0);
  vec3 pz = p + vec3(0.0, 0.0, eps);
  return normalize(vec3(map(px), eps, map(pz)));
}

float raymarch(vec3 ro, vec3 rd, out vec3 hitPoint, out float hitDistance) {
  float left = 0.0;
  float right = 26.0;
  float closest = 1000000.0;
  for (int i = 0; i < 24; ++i) {
    if (i >= uRaySteps) break;
    float middle = (right + left) * 0.5;
    float sampleDistance = map(ro + rd * middle);
    closest = min(closest, abs(sampleDistance));
    if (sampleDistance > 0.0) left = middle;
    else right = middle;
    if (right - left < 1.0 / uResolution.x) break;
  }
  hitPoint = ro + rd * left;
  hitDistance = left;
  return closest;
}

float fbm(vec2 n) {
  float total = 0.0;
  float amplitude = 1.0;
  for (int i = 0; i < 5; ++i) {
    if (i >= uFbmOctaves) break;
    total += noise(n) * amplitude;
    n += n;
    amplitude *= 0.4;
  }
  return total;
}

float lightShafts(vec2 st) {
  const float angle = -0.2;
  vec2 original = st;
  float t = uTime / 16.0;
  st = vec2(st.x * cos(angle) - st.y * sin(angle), st.x * sin(angle) + st.y * cos(angle));
  float value = fbm(vec2(st.x * 2.0 + 200.0 + t, st.y / 4.0));
  value += fbm(vec2(st.x * 2.0 + 200.0 - t, st.y / 4.0));
  value /= 3.0;
  float mask = pow(clamp(1.0 - abs(original.y - 0.15), 0.0, 1.0) * 0.49 + 0.5, 2.0);
  mask *= clamp(1.0 - abs(original.x + 0.2), 0.0, 1.0) * 0.49 + 0.5;
  return pow(value * mask, 2.0);
}

vec2 bubble(vec2 uv, float scale) {
  if (uv.y > 0.2 || uBubbleIntensity <= 0.0) return vec2(0.0);
  float t = uTime / 4.0;
  vec2 st = uv * scale;
  vec2 cell = floor(st);
  vec2 bias = vec2(0.0, 4.0 * sin(cell.x * 128.0 + t));
  float mask = smoothstep(0.1, 0.2, -cos(cell.x * 128.0 + t));
  st += bias;
  vec2 shiftedCell = floor(st);
  st = fract(st);
  float size = noise(shiftedCell) * 0.07 + 0.01;
  vec2 position = vec2(noise(vec2(t, shiftedCell.y * 64.1)) * 0.8 + 0.1, 0.5);
  if (length(st - position) < size) return (st + position) * vec2(0.1, 0.2) * mask * uBubbleIntensity;
  return vec2(0.0);
}

void main() {
  vec3 rayOrigin = vec3(0.0, 0.0, 2.0);
  vec2 uv = (2.0 * gl_FragCoord.xy - uResolution) / uResolution.y;
  uv.y *= 0.5;
  uv.x *= 0.45;
  uv += bubble(uv, uBubbleScale) + bubble(uv, uBubbleScale * 2.0);

  vec3 rayDirection = normalize(vec3(uv, -1.0));
  vec3 hitPoint;
  float hitDistance;
  float distanceToSurface = raymarch(rayOrigin, rayDirection, hitPoint, hitDistance);
  vec3 normal = getNormal(hitPoint);
  float diffuse = dot(normal, rayDirection) * 0.5 + 0.5;
  vec3 surfaceColor = mix(uSeaColor, uHighlightColor, diffuse);
  surfaceColor += vec3(pow(diffuse, 12.0));

  vec3 refracted = normalize(refract(hitPoint - vec3(8.0, 3.0, -3.0), normal, 0.05));
  float refraction = clamp(dot(refracted, rayDirection), 0.0, 1.0);
  surfaceColor += uLightColor * 0.6 * pow(refraction, 1.5);

  vec3 result = mix(surfaceColor, uSeaColor, pow(clamp(distanceToSurface, 0.0, 1.0), 0.2));
  result += uLightColor * lightShafts(uv) * uLightShaftIntensity;
  result = (result * result + sin(result)) / vec3(1.8, 1.8, 1.9);

  vec2 q = gl_FragCoord.xy / uResolution;
  float vignette = 0.7 + 0.3 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.2);
  result *= mix(1.0, vignette, uVignetteIntensity);
  gl_FragColor = vec4(result, 1.0);
}
