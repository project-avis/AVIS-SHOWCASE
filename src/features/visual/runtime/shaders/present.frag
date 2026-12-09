precision highp float;

uniform sampler2D uStack;
uniform sampler2D uPrevious;
uniform float uMix;

varying vec2 vUv;

void main() {
  vec4 stack = mix(texture2D(uPrevious, vUv), texture2D(uStack, vUv), uMix);
  vec3 background = vec3(5.0 / 255.0);
  gl_FragColor = vec4(mix(background, stack.rgb, stack.a), 1.0);
}
