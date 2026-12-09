uniform sampler2D uPassB;
uniform sampler2D uPassC;
uniform float uLightRayIntensity;
uniform float uBrightness;

void main() {
  vec2 invRes = vec2(1.0) / uResolution;
  vec2 uv = gl_FragCoord.xy / uResolution;

  vec2 offset = (uv * 2.0 - 1.0) * invRes * 1.3;
  vec3 col = vec3(0.0);
  col.r = texture2D(uPassC, uv + offset).r;
  col.g = texture2D(uPassC, uv - offset).g;
  col.b = texture2D(uPassC, uv + offset).b;

  float t = texture2D(uPassC, uv + offset).a;

  vec4 godray = vec4(0.0);
  for (int y = -3; y <= 3; y++) {
    for (int x = -3; x <= 3; x++) {
      vec4 tap = texture2D(uPassB, uv * 0.5 + vec2(float(x), float(y)) * invRes);
      float w = 1.0;
      if (tap.w > t + 1.0 && t < 8.0) w = 0.0;
      godray += vec4(tap.rgb, 1.0) * w;
    }
  }
  col += FOGCOLOR * godray.rgb / max(godray.w, 1.0) * uLightRayIntensity;

  col = pow(col, vec3(1.0 / 2.2));
  col = pow(col, vec3(0.6, 1.0, 0.8 * (uv.y * 0.2 + 0.8)));

  float vignetting = pow(uv.x * uv.y * (1.0 - uv.x) * (1.0 - uv.y), 0.3) * 2.5;
  col *= vignetting;

  gl_FragColor = vec4(col * uBrightness, 1.0);
}
