// Cloud Flight — Shane (Shadertoy), adapted for AVIS.
// Based on Cloudy Spikeball by Duke / Las and Volumetric Stanford Bunny by SebH.
// License: Creative Commons Attribution-NonCommercial-ShareAlike 3.0.

precision highp float;

uniform float uTime;
uniform vec2 uResolution;
uniform sampler2D uNoise;
uniform int uRaySteps;
uniform int uModeA;
uniform int uModeB;
uniform float uMorph;

#define FAR 60.

mat2 r2(in float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

float smax(float a, float b, float s) {
  float h = clamp(0.5 + 0.5 * (a - b) / s, 0.0, 1.0);
  return mix(b, a, h) + h * (1.0 - h) * s;
}

vec3 hash33(vec3 p) {
  float n = sin(dot(p, vec3(7.0, 157.0, 113.0)));
  return fract(vec3(2097152.0, 262144.0, 32768.0) * n);
}

// IQ's texture lookup noise: two interpolated channels of one 256x256 RGBA noise map.
float n3D(in vec3 p) {
  vec3 i = floor(p);
  p -= i;
  p *= p * (3.0 - 2.0 * p);
  p.xy = texture2D(uNoise, (p.xy + i.xy + vec2(37.0, 17.0) * i.z + 0.5) / 256.0).yx;
  return mix(p.x, p.y, p.z);
}

vec2 path(in float z) {
  return vec2(sin(z * 0.075) * 8.0, cos(z * 0.1) * 0.75 * 2.0);
}

// 0: layered, 1: square tunnel, 2: fluffy layered, 3: clouds only.
float arrangement(in vec3 p, in float clouds, in int mode) {
  if (mode == 3) return (clouds - 0.25) * 2.0;
  vec2 xy = p.xy - path(p.z);
  if (mode == 1) return smax((clouds - 0.25) * 2.0, -smax(abs(xy.x) - 0.5, abs(xy.y) - 0.5, 1.0), 2.0);
  float hole = -length(xy * vec2(1.0 / 32.0, 1.0)) + 1.1 + (clouds - 0.5);
  if (mode == 2) return smax(clouds - 0.075, hole, 0.5) + (clouds - 0.5) * 0.35;
  return smax(clouds, hole, 0.5) + (clouds - 0.5);
}

float map(vec3 p) {
  vec3 t = vec3(1.0, 0.5, 0.25) * uTime;
  float mainLayer = n3D(p * vec3(0.4, 1.0, 0.4)) * 0.66 + n3D(p * vec3(0.4, 1.0, 0.4) * 2.0 * 0.8) * 0.34;
  float detailLayer = n3D(p * 3.0 + t) * 0.57 + n3D(p * 6.015 + t * 2.0) * 0.28 + n3D(p * 12.01 + t * 4.0) * 0.15;
  float clouds = mainLayer * 0.84 + detailLayer * 0.16;
  float d = arrangement(p, clouds, uModeA);
  if (uMorph > 0.0) d = mix(d, arrangement(p, clouds, uModeB), uMorph);
  return d;
}

void main() {
  vec2 fragCoord = gl_FragCoord.xy;
  vec2 uv = (fragCoord - uResolution.xy * 0.5) / uResolution.y;

  vec3 ro = vec3(0.0, 0.0, uTime * 4.0);
  vec3 lk = ro + vec3(0.0, 0.0, 0.25);
  ro.xy += path(ro.z);
  lk.xy += path(lk.z);

  float FOV = 3.14159 / 2.75;
  vec3 forward = normalize(lk - ro);
  vec3 right = normalize(vec3(forward.z, 0.0, -forward.x));
  vec3 up = cross(forward, right);
  vec3 rd = normalize(forward + FOV * uv.x * right + FOV * uv.y * up);

  vec2 sw = path(lk.z);
  rd.xy *= r2(-sw.x / 24.0);
  rd.yz *= r2(-sw.y / 16.0);

  vec3 rnd = hash33(rd.yzx + fract(uTime));

  float td = 0.0;
  float w = 0.0;
  float d = 1.0;
  float d2 = 0.0;
  float t = dot(rnd, vec3(0.333));
  const float h = 0.5;

  vec3 col = vec3(0.0);
  vec3 sp;
  vec3 ld = normalize(vec3(-0.2, 0.3, 0.8));

  vec3 sky = mix(vec3(1.0, 1.0, 0.9), vec3(0.19, 0.35, 0.56), rd.y * 0.5 + 0.5);
  vec3 fakeLd = normalize(vec3(-0.2, 0.3, 0.8 * 1.5));
  float sun = clamp(dot(fakeLd, rd), 0.0, 1.0);
  sky += vec3(1.0, 0.3, 0.05) * pow(sun, 5.0) * 0.25;
  sky += vec3(1.0, 0.4, 0.05) * pow(sun, 8.0) * 0.35;
  sky += vec3(1.0, 0.9, 0.7) * pow(sun, 128.0) * 0.5;
  sky *= sqrt(sky);

  vec3 cloudCol = mix(sky, vec3(1.0, 0.9, 0.8), 0.66);

  for (int i = 0; i < 64; i++) {
    if (i >= uRaySteps) break;

    sp = ro + rd * t;
    d = map(sp);

    if (d < 0.001 * (1.0 + t * 0.125) || td > 1.0 || t > FAR) break;

    w = d < h ? (1.0 - td) * (h - d) : 0.0;
    td += w + 1.0 / 64.0;

    d2 = map(sp + ld * 0.2);
    float diff = max(d2 - d, 0.0) / 0.2;

    col += w * max(d * d * (1.0 - d2) * 3.0 - 0.05, 0.0) * (diff * cloudCol * 6.0 + sky) * 2.5;
    col *= 0.98 + fract(rnd * 289.0 + t * 41.13) * 0.04;

    d = max(-d + 2.0, 0.0);
    d = 1.0 - d * d / 3.0;
    t += clamp(d, 0.05, 0.5);
  }

  col = clamp(col, 0.0, 1.0);
  col = col + sky * (1.0 - col) * 0.1;
  col = mix(col, col + sky * (1.0 - col), smoothstep(0.0, 0.85, t / FAR));
  col = mix(col, col + sky * sky * 2.0 * (1.0 - col), 1.0 - 1.0 / (1.0 + t * t * 0.001));

  vec3 fCol = mix(pow(vec3(1.3, 1.0, 1.0) * col, vec3(1.0, 2.0, 10.0)), sky, 0.5);
  col = mix(fCol, col, dot(cos(rd * 6.0 + sin(rd.yzx * 6.0)), vec3(0.333)) * 0.1 + 0.9);

  uv = fragCoord / uResolution.xy;
  col = mix(pow(min(vec3(1.5, 1.0, 1.0).zyx * col, 1.0), vec3(1.0, 3.0, 16.0)), col,
            pow(16.0 * uv.x * uv.y * (1.0 - uv.x) * (1.0 - uv.y), 0.125) * 0.5 + 0.5);

  gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}
