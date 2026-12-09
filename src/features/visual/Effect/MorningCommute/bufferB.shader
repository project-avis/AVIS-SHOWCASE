uniform sampler2D uPassA;
uniform int uShadowSteps;

float shadow(vec3 ro, vec3 rd, float mint, float tmax) {
  float t = mint;
  for (int i = 0; i < 128; i++) {
    if (i >= uShadowSteps) break;
    float d = map(ro + rd * t);
    if (abs(d) < 0.01) break;
    t += d;
    if (t > 300.0) return 1.0;
  }
  return 0.0;
}

float phaseFunction(float lightDotView) {
  const float k = 0.9;
  float v = 1.0 - k * k;
  v /= 4.0 * PI * pow(1.0 + k * k - 2.0 * k * lightDotView, 1.5);
  return v;
}

float hash2Interleaved(vec2 x) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(x, magic.xy)));
}

void main() {
  vec2 invRes = vec2(1.0) / uResolution;
  vec2 uv = gl_FragCoord.xy * invRes * 2.0;
  if (uv.x > 1.0 || uv.y > 1.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float l = texture2D(uPassA, uv).a;

  vec2 v = -1.0 + 2.0 * uv;
  v.x *= uResolution.x / uResolution.y;

  vec3 ro = vec3(-1.5, -0.4, 1.2);
  vec3 rd = normalize(vec3(v, 2.5));
  rd.xz = rot(0.15) * rd.xz;
  rd.yz = rot(0.1) * rd.yz;

  float jitter = hash2Interleaved(gl_FragCoord.xy) * 0.2;
  float phase = phaseFunction(dot(SUNDIR, rd));
  vec3 godray = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    vec3 p = ro + rd * l * (float(i) * 0.2 + jitter);
    float d = shadow(p, SUNDIR, 0.1, 500.0);
    godray += d * phase;
  }

  gl_FragColor = vec4(godray, l);
}
