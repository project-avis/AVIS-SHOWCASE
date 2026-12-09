float luminanceOf(vec3 color) {
  return dot(color, vec3(0.2126, 0.7152, 0.0722));
}

float quantizeCeil(float value, float levels) {
  return ceil(value * (levels - 1.0)) / (levels - 1.0);
}

// 对应 Unity ClampGrayscale：钳制 HSV 明度，保留色相与饱和度。
vec3 clampValue(vec3 color, float low, float high) {
  float value = max(max(color.r, color.g), color.b);
  if (value <= 1e-5) return vec3(low);
  return color * (clamp(value, low, high) / value);
}
