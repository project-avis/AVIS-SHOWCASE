// CMYK 四色网点：15° / 75° / 0° / 45° 网屏角，随时间缓慢旋转。
uniform sampler2D uSource;
uniform float uFollowSource;
uniform sampler2D uLuminance;
uniform float uTime;
uniform float uTileSize;
uniform float uAlign;
uniform float uShape;
uniform float uExposure;
uniform float uLift;
uniform float uApplyLum;
uniform float uClampLow;
uniform float uClampHigh;
uniform vec3 uTint;

varying vec2 vUv;

// 循环展开成 4 份内联代码会触发 ANGLE Metal 编译器内部错误，改为数据驱动循环。
vec3 cmykColor(vec2 uv) {
  float tileSize = max(1.0, uTileSize);
  float exposure = max(1e-5, uExposure);
  const float DEG2RAD = 0.01745329252;
  const vec4 angles = vec4(15.0, 75.0, 0.0, 45.0);
  const vec4 offsetX = vec4(0.0, 0.33, 0.0, 0.33);
  const vec4 offsetY = vec4(0.0, 0.0, 0.33, 0.33);
  const mat4 selectors = mat4(1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0);

  vec3 color = vec3(1.0);
  for (int i = 0; i < 4; i++) {
    vec4 a = alignRotated(uv, tileSize, int(uAlign), (angles[i] + uTime) * DEG2RAD, vec2(offsetX[i], offsetY[i]));
    vec4 cmyk = rgbToCmyk(texture2D(uSource, a.xy).rgb);
    float amount = pow(abs(dot(cmyk, selectors[i])), 1.0 / exposure);
    float dotMask = sdfDot(a.zw, amount, int(uShape));
    vec3 ink = i == 0 ? vec3(0.0, 1.0, 1.0) : (i == 1 ? vec3(1.0, 0.0, 1.0) : (i == 2 ? vec3(1.0, 1.0, 0.0) : vec3(0.0)));
    color *= mix(vec3(1.0), ink, dotMask);
  }
  return color;
}

void main() {
  vec4 alignInfo = getAlignInfo(vUv, uTileSize, int(uAlign));
  float lum = liftLuminance(applyExposure(texture2D(uLuminance, alignInfo.xy).r, uExposure), uLift);
  vec3 color = cmykColor(vUv);
  if (uFollowSource < 0.5) color = vec3(luminanceOf(color));
  color *= mix(1.0, lum, uApplyLum);
  color = clampValue(color, uClampLow, uClampHigh);
  gl_FragColor = vec4(color * uTint, 1.0);
}
