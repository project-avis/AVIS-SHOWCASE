precision highp float;

#define PI 3.14159265
#define saturate(x) clamp(x, 0.0, 1.0)
#define SUNDIR normalize(vec3(0.2, 0.3, 2.0))
#define FOGCOLOR vec3(1.0, 0.2, 0.1)

uniform float uTime;
uniform vec2 uResolution;

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0);
  return min(a, b) - h * h * 0.25 / k;
}

float smax(float a, float b, float k) {
  k *= 1.4;
  float h = max(k - abs(a - b), 0.0);
  return max(a, b) + h * h * h / (6.0 * k * k);
}

float box(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

float capsule(vec3 p, float h, float r) {
  p.x -= clamp(p.x, 0.0, h);
  return length(p) - r;
}

mat2 rot(float v) {
  float a = cos(v);
  float b = sin(v);
  return mat2(a, -b, b, a);
}

// 原 shader 使用 uint 位运算哈希；GLSL ES 1.00 不支持，改为浮点栅格哈希。
vec3 hash31(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

float train(vec3 p) {
  float d = abs(box(p - vec3(0.0, 0.0, 0.0), vec3(100.0, 1.5, 5.0), 0.0)) - 0.1;

  d = smax(d, -box(p - vec3(1.0, 0.25, 5.0), vec3(2.0, 0.5, 0.0), 0.3), 0.03);
  d = smax(d, -box(p - vec3(-3.0, 0.25, 5.0), vec3(0.2, 0.5, 0.0), 0.3), 0.03);
  d = smin(d, box(p - vec3(1.0, 0.57, 5.0), vec3(5.3, 0.05, 0.1), 0.0), 0.001);

  p.x = mod(p.x - 0.8, 2.0) - 1.0;
  p.z = abs(p.z - 4.3) - 0.3;
  d = smin(d, box(p - vec3(0.0, -1.0, 0.0), vec3(0.3, 0.1 - cos(p.z * PI * 4.0) * 0.01, 0.2), 0.05), 0.05);
  d = smin(d, box(p - vec3(0.4 + pow(p.y + 1.0, 2.0) * 0.1, -0.38, 0.0), vec3(0.1 - cos(p.z * PI * 4.0) * 0.01, 0.7, 0.2), 0.05), 0.1);
  d = smin(d, box(p - vec3(0.1, -1.3, 0.0), vec3(0.1, 0.2, 0.1), 0.05), 0.01);

  return d;
}

float catenary(vec3 p) {
  p.z -= 12.0;
  vec3 pp = p;
  p.x = mod(p.x, 10.0) - 5.0;

  float d = box(p - vec3(0.0, 0.0, 0.0), vec3(0.0, 3.0, 0.0), 0.1);
  d = smin(d, box(p - vec3(0.0, 2.0, 0.0), vec3(0.0, 0.0, 1.0), 0.1), 0.05);
  p.z = abs(p.z - 0.0) - 2.0;
  d = smin(d, box(p - vec3(0.0, 2.2, -1.0), vec3(0.0, 0.2, 0.0), 0.1), 0.01);

  pp.z = abs(pp.z - 0.0) - 2.0;
  d = min(d, capsule(p - vec3(-5.0, 2.4 - abs(cos(pp.x * 0.1 * PI)), -1.0), 10000.0, 0.02));
  d = min(d, capsule(p - vec3(-5.0, 2.9 - abs(cos(pp.x * 0.1 * PI)), -2.0), 10000.0, 0.02));

  return d;
}

float city(vec3 p) {
  vec3 pp = p;
  ivec2 pId = ivec2(p.xz / 30.0);
  vec3 rnd = hash31(vec2(pId));
  p.xz = mod(p.xz, vec2(30.0)) - 15.0;
  float h = 5.0 + float(pId.y - 3) * 5.0 + rnd.x * 20.0;
  float offset = (rnd.z * 2.0 - 1.0) * 10.0;
  float d = box(p - vec3(offset, -5.0, 0.0), vec3(5.0, h, 5.0), 0.1);
  d = min(d, box(p - vec3(offset, -5.0, 0.0), vec3(1.0, h + pow(rnd.y, 4.0) * 10.0, 1.0), 0.1));
  d = max(d, -pp.z + 100.0);
  d = max(d, pp.z - 300.0);

  return d * 0.6;
}

float map(vec3 p) {
  float d = train(p);
  p.x -= mix(0.0, uTime * 15.0, saturate(uTime * 0.02));
  d = min(d, catenary(p));
  d = min(d, city(p));
  d = min(d, city(p + 15.0));
  return d;
}
