uniform sampler2D uPassA;

void main() {
  vec2 invRes = vec2(1.0) / uResolution;
  vec2 uv = gl_FragCoord.xy * invRes;

  vec4 center = texture2D(uPassA, uv);
  vec4 acc = vec4(center.rgb, 1.0);
  if (center.w > 8.0) {
    for (int j = -3; j <= 3; j++) {
      for (int i = -3; i <= 3; i++) {
        vec2 offset = vec2(float(i), float(j)) * invRes;
        vec4 tap = texture2D(uPassA, uv + offset * 0.8);
        acc += vec4(tap.rgb, tap.w > 8.0 ? 1.0 : 0.0);
      }
    }
  }
  acc.rgb /= acc.w;

  gl_FragColor = vec4(acc.rgb, center.w);
}
