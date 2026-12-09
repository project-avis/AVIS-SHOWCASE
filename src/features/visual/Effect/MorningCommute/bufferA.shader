uniform sampler2D uPrev;
uniform sampler2D uBlueNoise;
uniform float uFrame;
uniform int uRaySteps;
uniform float uSunIntensity;

float trace(vec3 ro, vec3 rd, vec2 nearFar) {
  float t = nearFar.x;
  for (int i = 0; i < 128; i++) {
    if (i >= uRaySteps) break;
    float d = map(ro + rd * t);
    t += d;
    if (abs(d) < 0.001 || t > nearFar.y) break;
  }
  return t;
}

float traceFast(vec3 ro, vec3 rd, vec2 nearFar) {
  float t = nearFar.x;
  for (int i = 0; i < 64; i++) {
    if (i >= uRaySteps) break;
    float d = map(ro + rd * t);
    t += d;
    if (abs(d) < 0.001 || t > nearFar.y) break;
  }
  return t;
}

vec3 normalAt(vec3 p) {
  vec2 eps = vec2(0.01, 0.0);
  float d = map(p);
  vec3 n;
  n.x = d - map(p - eps.xyy);
  n.y = d - map(p - eps.yxy);
  n.z = d - map(p - eps.yyx);
  return normalize(n);
}

vec3 skyColor(vec3 rd) {
  vec3 sun = vec3(1.0, 0.3, 0.1) * uSunIntensity;
  vec3 col = FOGCOLOR;
  col += sun * pow(max(dot(rd, SUNDIR), 0.0), 30.0);
  col += sun * 10.0 * pow(max(dot(rd, SUNDIR), 0.0), 10000.0);
  return col;
}

float hash(float p) {
  return fract(sin(p) * 43758.5453123);
}

vec3 randomSphereDir(vec2 rnd) {
  float s = rnd.x * PI * 2.0;
  float t = rnd.y * 2.0 - 1.0;
  return vec3(sin(s), cos(s), t) / sqrt(1.0 + t * t);
}

vec3 randomHemisphereDir(vec3 dir, float i) {
  vec3 v = randomSphereDir(vec2(hash(i + 1.0), hash(i + 2.0)));
  return v * sign(dot(v, dir));
}

float ambientOcclusion(vec3 p, vec3 n, float maxDist, float falloff) {
  const int nbIte = 16;
  const float nbIteInv = 1.0 / float(nbIte);
  const float rad = 1.0 - nbIteInv;

  float ao = 0.0;
  for (int i = 0; i < nbIte; i++) {
    float l = hash(float(i)) * maxDist;
    vec3 rd = normalize(n + randomHemisphereDir(n, l) * rad) * l;
    ao += (l - max(map(p + rd), 0.0)) / maxDist * falloff;
  }
  return clamp(1.0 - ao * nbIteInv, 0.0, 1.0);
}

vec3 shade(vec3 p, vec3 n) {
  vec3 diff = vec3(1.0, 0.5, 0.3) * max(dot(n, SUNDIR), 0.0);
  vec3 amb = vec3(0.1, 0.15, 0.2) * ambientOcclusion(p, n, 0.75, 1.5);
  return (diff * 0.3 + amb * 0.3) * 0.02;
}

void main() {
  vec2 invRes = vec2(1.0) / uResolution;
  vec2 uv = gl_FragCoord.xy * invRes;

  float noiseA = texture2D(uBlueNoise, gl_FragCoord.xy / 128.0).r;
  float noiseB = texture2D(uBlueNoise, (gl_FragCoord.xy + vec2(53.0, 97.0)) / 128.0).r;
  vec2 blue = fract(vec2(noiseA, noiseB) + mod(uFrame, 256.0) * 0.61803398875);
  vec2 jitt = (blue - 0.5) * invRes;

  vec2 v = -1.0 + 2.0 * (uv + jitt);
  v.x *= uResolution.x / uResolution.y;

  vec3 ro = vec3(-1.5, -0.4, 1.2);
  vec3 rd = normalize(vec3(v, 2.5));
  rd.xz = rot(0.15) * rd.xz;
  rd.yz = rot(0.1) * rd.yz;

  float t = trace(ro, rd, vec2(0.0, 300.0));
  vec3 p = ro + rd * t;
  vec3 n = normalAt(p);
  vec3 col = skyColor(rd);

  if (t < 300.0) {
    col = shade(p, n);

    if (p.z < 6.0) {
      vec3 rrd = reflect(rd, n);
      float t2 = traceFast(p, rrd, vec2(0.1, 300.0));
      vec3 rp = p + rrd * t2;
      vec3 rn = normalAt(rp);
      float fre = pow(saturate(1.0 + dot(n, rd)), 8.0);
      vec3 rcol = skyColor(rrd);
      if (t2 < 300.0) {
        rcol = shade(rp, rn);
        rcol = mix(col, FOGCOLOR, smoothstep(100.0, 500.0, t2));
      }
      col = mix(col, rcol, fre * 0.1);
    }

    col = mix(col, FOGCOLOR, smoothstep(100.0, 500.0, t));
  }

  vec4 current = vec4(col, t);
  gl_FragColor = p.z < 6.0 ? mix(texture2D(uPrev, uv), current, 0.2) : current;
}
