// Sky dome and the light that goes with it. One look per round, so a long run moves through the day.
// `height` is the sun above the horizon and `side` its angle to the right of the first street, both in degrees:
// low light down the length of the street gives long shadows and a lit road, whichever way the street runs.
import * as THREE from 'three';

const C = (hex) => new THREE.Color(hex);

export const LOOKS = [
  { name: 'afternoon', top: C('#2f7fd0'), low: C('#f8dfb8'), glow: C('#fff0c9'), far: C('#a9b9c6'), sun: C('#ffe3b3'), sunPower: 5.2, sky: C('#cfe0f2'), ground: C('#e2b088'), fill: 1.5, height: 48, side: 22, night: 0, exposure: 1.0 },
  { name: 'sunset', top: C('#4d5fa8'), low: C('#ffae78'), glow: C('#ffd08a'), far: C('#a67f93'), sun: C('#ffb067'), sunPower: 5, sky: C('#d3b9dc'), ground: C('#d98f6c'), fill: 2.1, height: 30, side: 10, night: 0.6, exposure: 1.0 },
  { name: 'blue hour', top: C('#152a63'), low: C('#e58f86'), glow: C('#ffb38a'), far: C('#4a4d7c'), sun: C('#a9b8ff'), sunPower: 1.7, sky: C('#97a8ee'), ground: C('#8d6a80'), fill: 2.2, height: 52, side: 24, night: 2.1, exposure: 1.12 },
];

export function makeSky() {
  const uniforms = { top: { value: C('#fff') }, low: { value: C('#fff') }, glow: { value: C('#fff') }, far: { value: C('#fff') }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, drift: { value: 0 }, night: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `
      uniform vec3 top, low, glow, far, sunDir; uniform float drift, night; varying vec3 vDir;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float clouds(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 3.0) * 0.28 + noise(p * 4.3 + 7.0) * 0.17; }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 c = mix(low, top, pow(smoothstep(0.0, 0.5, h), 0.5));
        float s = max(dot(d, sunDir), 0.0);
        c += glow * (pow(s, 6.0) * 0.28 + pow(s, 60.0) * 0.5);
        c = mix(c, glow * 1.6, smoothstep(0.9988, 0.9993, s) * (1.0 - night * 0.45));
        float k = smoothstep(0.52, 0.76, clouds(d.xz / (h + 0.16) * 1.15 + drift)) * smoothstep(0.02, 0.2, h);
        c = mix(c, mix(low, vec3(1.25), 0.72) * (1.0 - night * 0.45) + glow * pow(s, 4.0) * 0.3, k * 0.78);
        // Two hazy rows of far roofs and hills, only for depth. They are not map data.
        float a = atan(d.x, -d.z);
        for (int i = 0; i < 2; i++) {
          float f = float(i);
          float cell = floor(a * (46.0 + f * 30.0));
          float roof = 0.035 - f * 0.012 + hash(vec2(cell, f)) * 0.022 + noise(vec2(a * 3.0 + f * 9.0, f)) * 0.07 * (1.0 - f * 0.4);
          c = mix(c, mix(far, low, 0.45 - f * 0.35), 1.0 - smoothstep(roof, roof + 0.003, d.y));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return { dome, uniforms };
}
